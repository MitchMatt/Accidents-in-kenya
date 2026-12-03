"""FastAPI service: score crash reports, explain the score, serve analytics.

Run with ``uv run kc serve`` and open http://127.0.0.1:8000/docs.
"""

from __future__ import annotations

import json
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any, Literal

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from . import __version__
from .config import KENYA_BBOX, MODEL_PATH, ROOT, WEB_DATA_DIR
from .data import INPUT_COLUMNS
from .explain import explain

GROUP_LABELS = {
    "time": "Time of day & week",
    "location": "Location",
    "reports": "Number of reports",
    "pedestrian": "Pedestrian involved",
    "matatu": "Matatu involved",
    "motorcycle": "Motorcycle involved",
}


# --------------------------------------------------------------------------- schemas


class CrashReport(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "timestamp": "2023-03-10T23:30:00",
                    "latitude": -1.2187,
                    "longitude": 36.8886,
                    "n_reports": 4,
                    "pedestrian": True,
                    "matatu": False,
                    "motorcycle": False,
                }
            ]
        }
    )

    timestamp: datetime = Field(description="When the crash happened (local time).")
    latitude: float = Field(ge=KENYA_BBOX["lat"][0], le=KENYA_BBOX["lat"][1])
    longitude: float = Field(ge=KENYA_BBOX["lon"][0], le=KENYA_BBOX["lon"][1])
    n_reports: int = Field(1, ge=1, le=500, description="Independent reports of this crash.")
    pedestrian: bool = False
    matatu: bool = False
    motorcycle: bool = False


class Contribution(BaseModel):
    group: str
    label: str
    value: float = Field(description="Change in probability attributed to this input.")


class Explanation(BaseModel):
    baseline: float = Field(description="Average predicted risk for a typical report.")
    contributions: list[Contribution]


class Prediction(BaseModel):
    probability: float
    percentile: int = Field(description="Share of historic reports scored lower (0–100).")
    risk_band: Literal["typical", "elevated", "high", "critical"]
    relative_risk: float = Field(description="Probability ÷ historic fatal rate.")
    explanation: Explanation | None = None


class BatchRequest(BaseModel):
    reports: list[CrashReport] = Field(min_length=1, max_length=5000)


class BatchResponse(BaseModel):
    predictions: list[Prediction]


class Health(BaseModel):
    status: Literal["ok", "degraded"]
    version: str
    model_loaded: bool
    model_trained_at: str | None = None


# --------------------------------------------------------------------------- model state


class ModelBundle:
    def __init__(self, path: Path):
        raw = joblib.load(path)
        self.pipeline = raw["pipeline"]
        self.background: pd.DataFrame = raw["background"]
        self.card: dict[str, Any] = raw["card"]
        self.quantiles: np.ndarray = np.asarray(raw["score_quantiles"])
        self.base_rate: float = self.card["data"]["fatal_rate"]

    def frame(self, reports: list[CrashReport]) -> pd.DataFrame:
        df = pd.DataFrame([r.model_dump() for r in reports])
        df["timestamp"] = pd.to_datetime(df["timestamp"]).dt.tz_localize(None)
        for c in ("pedestrian", "matatu", "motorcycle"):
            df[c] = df[c].astype("int8")
        return df[INPUT_COLUMNS]

    def percentile(self, p: float) -> int:
        return int(np.clip(np.searchsorted(self.quantiles, p, side="right") - 1, 0, 100))

    @staticmethod
    def band(pct: int) -> Literal["typical", "elevated", "high", "critical"]:
        if pct >= 95:
            return "critical"
        if pct >= 85:
            return "high"
        if pct >= 60:
            return "elevated"
        return "typical"

    def predict(self, reports: list[CrashReport], with_explanation: bool) -> list[Prediction]:
        x = self.frame(reports)
        probs = self.pipeline.predict_proba(x)[:, 1]
        out = []
        for i, p in enumerate(probs):
            pct = self.percentile(float(p))
            exp = None
            if with_explanation:
                e = explain(self.pipeline, x.iloc[[i]], self.background)
                exp = Explanation(
                    baseline=round(e["baseline"], 5),  # type: ignore[arg-type]
                    contributions=[
                        Contribution(
                            group=c["group"],
                            label=GROUP_LABELS[c["group"]],
                            value=round(c["value"], 5),
                        )
                        for c in e["contributions"]  # type: ignore[union-attr]
                    ],
                )
            out.append(
                Prediction(
                    probability=round(float(p), 5),
                    percentile=pct,
                    risk_band=self.band(pct),
                    relative_risk=round(float(p) / self.base_rate, 2),
                    explanation=exp,
                )
            )
        return out


@lru_cache(maxsize=8)
def _read_json(name: str) -> Any:
    path = WEB_DATA_DIR / name
    if not path.exists():
        raise HTTPException(503, f"{name} not generated — run `kc export`")
    return json.loads(path.read_text())


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    path = Path(os.environ.get("KC_MODEL_PATH", MODEL_PATH))
    app.state.model = ModelBundle(path) if path.exists() else None
    yield


app = FastAPI(
    title="Kenya Crash Risk API",
    version=__version__,
    summary="Leak-free fatality-risk scoring and hotspot analytics for Kenyan road crashes.",
    lifespan=lifespan,
)
app.add_middleware(GZipMiddleware, minimum_size=1024)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("KC_CORS_ORIGINS", "*").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def _model(request: Request) -> ModelBundle:
    model: ModelBundle | None = request.app.state.model
    if model is None:
        raise HTTPException(503, "model not trained — run `kc train`")
    return model


@app.get("/api/health", response_model=Health, tags=["meta"])
def health(request: Request) -> Health:
    model: ModelBundle | None = request.app.state.model
    return Health(
        status="ok" if model else "degraded",
        version=__version__,
        model_loaded=model is not None,
        model_trained_at=model.card["trained_at"] if model else None,
    )


@app.get("/api/v1/model", tags=["meta"])
def model_card(request: Request) -> dict[str, Any]:
    """Model card: data, evaluation on future years, importance, limitations."""
    return _model(request).card


@app.post("/api/v1/predict", response_model=Prediction, tags=["scoring"])
def predict(
    report: CrashReport,
    request: Request,
    explain: Annotated[bool, Query(description="Include exact Shapley attribution.")] = True,
) -> Prediction:
    """Score one crash report and explain which inputs drove the score."""
    return _model(request).predict([report], with_explanation=explain)[0]


@app.post("/api/v1/predict/batch", response_model=BatchResponse, tags=["scoring"])
def predict_batch(body: BatchRequest, request: Request) -> BatchResponse:
    """Score up to 5,000 reports at once (no explanations) — e.g. to triage a queue."""
    return BatchResponse(predictions=_model(request).predict(body.reports, with_explanation=False))


@app.get("/api/v1/hotspots", tags=["analytics"])
def hotspots(
    limit: Annotated[int, Query(ge=1, le=500)] = 25,
    sort: Literal["count", "risk"] = "count",
    min_crashes: Annotated[int, Query(ge=1)] = 25,
) -> list[dict[str, Any]]:
    """~500 m grid cells ranked by crash count or by shrunk fatal rate."""
    rows = [h for h in _read_json("hotspots.json") if h["n"] >= min_crashes]
    key = "n" if sort == "count" else "shrunk_rate"
    return sorted(rows, key=lambda h: -h[key])[:limit]


@app.get("/api/v1/stats", tags=["analytics"])
def stats() -> dict[str, Any]:
    """Aggregates: yearly trend, day×hour heatmap, keyword relative risks."""
    return _read_json("stats.json")  # type: ignore[no-any-return]


# Serve the built dashboard from the same origin when present (Docker image).
_dist = Path(os.environ.get("KC_WEB_DIST", ROOT / "web" / "dist"))
if _dist.exists():
    app.mount("/", StaticFiles(directory=_dist, html=True), name="web")
