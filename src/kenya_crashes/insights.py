"""Export compact JSON that powers the static dashboard (``web/public/data``)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from .config import MODEL_CARD_PATH, TARGET, WEB_DATA_DIR
from .data import load_crashes, wilson_interval
from .features import haversine_km, kenya_season

# Approximate reference points used only to give hotspots a human-readable label.
LANDMARKS: dict[str, tuple[float, float]] = {
    "Nairobi CBD": (-1.2864, 36.8172),
    "Westlands": (-1.2676, 36.8108),
    "Upper Hill": (-1.2990, 36.8150),
    "Eastleigh": (-1.2754, 36.8459),
    "Kibera": (-1.3133, 36.7876),
    "Muthaiga": (-1.2550, 36.8330),
    "Gigiri": (-1.2340, 36.8030),
    "Roysambu (Thika Rd)": (-1.2190, 36.8885),
    "Kasarani": (-1.2219, 36.8975),
    "Githurai": (-1.2026, 36.9113),
    "Kahawa": (-1.1830, 36.9300),
    "Ruiru": (-1.1466, 36.9609),
    "Juja": (-1.1018, 37.0144),
    "Thika": (-1.0333, 37.0693),
    "JKIA": (-1.3192, 36.9278),
    "Mlolongo": (-1.3925, 36.9389),
    "Athi River": (-1.4560, 36.9780),
    "Kitengela": (-1.4763, 36.9604),
    "Langata": (-1.3320, 36.7700),
    "Karen": (-1.3197, 36.7073),
    "Ngong": (-1.3527, 36.6699),
    "Rongai": (-1.3963, 36.7448),
    "Kikuyu": (-1.2463, 36.6631),
    "Kangemi": (-1.2650, 36.7473),
    "Kawangware": (-1.2860, 36.7500),
    "Limuru": (-1.1136, 36.6420),
    "Kiambu": (-1.1714, 36.8356),
    "Ruaka": (-1.2083, 36.7766),
    "Donholm": (-1.2960, 36.8880),
    "Utawala": (-1.2850, 36.9600),
    "Machakos": (-1.5177, 37.2634),
    "Naivasha": (-0.7167, 36.4333),
    "Murang'a": (-0.7210, 37.1526),
    "Kajiado": (-1.8524, 36.7820),
    "Pangani": (-1.2680, 36.8370),
    "Ngara": (-1.2750, 36.8240),
    "Garden City (Thika Rd)": (-1.2320, 36.8780),
    "Kenyatta University": (-1.1800, 36.9270),
    "Nyayo Stadium": (-1.3050, 36.8250),
    "South B": (-1.3100, 36.8370),
    "Industrial Area": (-1.3080, 36.8500),
    "Embakasi": (-1.3200, 36.9000),
    "Kenyatta National Hospital": (-1.3010, 36.8070),
}

DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def _rate(group: pd.DataFrame) -> dict[str, Any]:
    n, k = len(group), int(group[TARGET].sum())
    lo, hi = wilson_interval(k, n)
    return {
        "n": n,
        "fatal": k,
        "rate": round(k / n, 4) if n else 0,
        "ci": [round(lo, 4), round(hi, 4)],
    }


def describe_location(lat: float, lon: float) -> tuple[str, float]:
    """Human label like '1.2 km NE of Westlands' (landmarks are approximate)."""
    names = list(LANDMARKS)
    coords = np.array([LANDMARKS[n] for n in names])
    d = haversine_km(coords[:, 0], coords[:, 1], lat, lon)
    i = int(np.argmin(d))
    name, dist = names[i], round(float(d[i]), 1)
    if dist < 0.6:
        return name, dist
    dy, dx = lat - coords[i, 0], (lon - coords[i, 1]) * np.cos(np.radians(lat))
    compass = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
    sector = compass[int(((np.degrees(np.arctan2(dx, dy)) + 360 + 22.5) % 360) // 45)]
    return f"{dist:g} km {sector} of {name}", dist


def hotspots(df: pd.DataFrame, cell_deg: float = 0.0045, min_n: int = 25) -> list[dict[str, Any]]:
    """Aggregate crashes into ~500 m grid cells and score each cell.

    Fatal share is shrunk towards the city-wide rate (empirical Bayes, prior
    weight 30) so a cell with 3 crashes and 2 deaths doesn't top the list.
    """
    base = float(df[TARGET].mean())
    gy = np.floor(df.latitude / cell_deg).astype(int)
    gx = np.floor(df.longitude / cell_deg).astype(int)
    out = []
    for (cy, cx), g in df.groupby([gy, gx]):
        if len(g) < min_n:
            continue
        lat, lon = float(g.latitude.median()), float(g.longitude.median())
        label, dist = describe_location(lat, lon)
        r = _rate(g)
        shrunk = (r["fatal"] + 30 * base) / (r["n"] + 30)
        out.append(
            {
                "id": f"{cy}_{cx}", "lat": round(lat, 5), "lon": round(lon, 5),
                "label": label, "landmark_km": dist, **r,
                "shrunk_rate": round(shrunk, 4),
                "relative_risk": round(shrunk / base, 2),
                "night_share": round(float(((g.timestamp.dt.hour >= 21)
                                            | (g.timestamp.dt.hour < 5)).mean()), 3),
                "pedestrian_share": round(float(g.pedestrian.mean()), 3),
                "motorcycle_share": round(float(g.motorcycle.mean()), 3),
                "peak_hour": int(g.timestamp.dt.hour.mode().iloc[0]),
                "years": [int(g.timestamp.dt.year.min()), int(g.timestamp.dt.year.max())],
            }
        )  # fmt: skip
    return sorted(out, key=lambda h: -h["n"])


def build_stats(df: pd.DataFrame) -> dict[str, Any]:
    ts = df.timestamp
    yearly = [{"year": int(y), **_rate(g)} for y, g in df.groupby(ts.dt.year)]
    monthly = (
        df.groupby(ts.dt.to_period("M"))
        .agg(n=(TARGET, "size"), fatal=(TARGET, "sum"))
        .reset_index(names="month")
    )
    heat = df.groupby([ts.dt.day_of_week, ts.dt.hour])[TARGET].agg(["size", "sum"])
    heatmap = [
        {"dow": int(d), "hour": int(h), "n": int(r["size"]), "fatal": int(r["sum"])}
        for (d, h), r in heat.iterrows()
    ]
    keywords = []
    for col, label in [
        ("pedestrian", "Pedestrian"),
        ("motorcycle", "Motorcycle / boda boda"),
        ("matatu", "Matatu"),
    ]:
        with_ = _rate(df[df[col] == 1])
        without = _rate(df[df[col] == 0])
        keywords.append(
            {"key": col, "label": label, "with": with_, "without": without,
             "relative_risk": round(with_["rate"] / without["rate"], 2)}
        )  # fmt: skip
    buckets = pd.cut(
        df.n_reports, [0, 1, 2, 3, 5, 9, 1000], labels=["1", "2", "3", "4–5", "6–9", "10+"]
    )
    reports = [{"bucket": str(b), **_rate(g)} for b, g in df.groupby(buckets, observed=True)]
    season_names = {
        0: "Dry (Jan–Feb, Jun–Sep)",
        1: "Long rains (Mar–May)",
        2: "Short rains (Oct–Dec)",
    }
    seasons = [
        {"season": season_names[int(s)], **_rate(g)}
        for s, g in df.groupby(kenya_season(ts.dt.month))
    ]
    night = (ts.dt.hour >= 21) | (ts.dt.hour < 5)
    return {
        "summary": {
            **_rate(df),
            "start": f"{ts.min():%Y-%m-%d}",
            "end": f"{ts.max():%Y-%m-%d}",
            "night_rate": _rate(df[night])["rate"],
            "day_rate": _rate(df[~night])["rate"],
            "median_dist_cbd_km": round(
                float(
                    np.median(
                        haversine_km(
                            df.latitude.to_numpy(), df.longitude.to_numpy(), -1.2864, 36.8172
                        )
                    )
                ),
                1,
            ),
        },
        "yearly": yearly,
        "monthly": [
            {"month": str(m), "n": int(n), "fatal": int(f)}
            for m, n, f in monthly.itertuples(index=False)
        ],
        "heatmap": heatmap,
        "keywords": keywords,
        "reports": reports,
        "seasons": seasons,
        "dow_labels": DOW,
    }


def build_points(df: pd.DataFrame) -> dict[str, list[int]]:
    """Columnar, integer-packed crash points for client-side filtering & hexbinning."""
    flags = df.pedestrian + 2 * df.matatu + 4 * df.motorcycle
    return {
        "lat": (df.latitude * 1e5).round().astype(int).tolist(),
        "lon": (df.longitude * 1e5).round().astype(int).tolist(),
        "year": df.timestamp.dt.year.tolist(),
        "hour": df.timestamp.dt.hour.tolist(),
        "dow": df.timestamp.dt.day_of_week.tolist(),
        "fatal": df[TARGET].astype(int).tolist(),
        "flags": flags.astype(int).tolist(),
        "reports": df.n_reports.clip(upper=99).astype(int).tolist(),
    }


def export(out_dir: Path = WEB_DATA_DIR, log: Any = print) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    df = load_crashes()
    files: dict[str, Any] = {
        "stats.json": build_stats(df),
        "hotspots.json": hotspots(df),
        "points.json": build_points(df),
    }
    if MODEL_CARD_PATH.exists():
        files["model.json"] = json.loads(MODEL_CARD_PATH.read_text())
    else:
        log("model card not found — run `kc train` first to include model results")
    for name, payload in files.items():
        path = out_dir / name
        path.write_text(json.dumps(payload, separators=(",", ":")))
        log(f"wrote {path.name:<14} {path.stat().st_size / 1024:>8.0f} KB")
