"""Train, evaluate and persist the fatality-risk model.

Framing: a crash has just been reported (time, place, keywords in the report,
how many people reported it). How likely is it to involve a fatality? A good
ranking lets dispatchers and NTSA triage the reports most likely to need an
ambulance first.
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.calibration import calibration_curve
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import (
    HistGradientBoostingClassifier,
    RandomForestClassifier,
    VotingClassifier,
)
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    brier_score_loss,
    log_loss,
    precision_recall_curve,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.preprocessing import StandardScaler

from . import __version__
from .config import (
    ARTIFACT_DIR,
    MODEL_CARD_PATH,
    MODEL_PATH,
    RANDOM_STATE,
    RAW_CSV,
    TARGET,
    TEST_START,
)
from .data import INPUT_COLUMNS, load_crashes, temporal_split
from .features import FEATURE_NAMES, SpatialRiskPrior, TemporalSpatialFeatures

#: How the 7 raw inputs map onto human-friendly explanation groups.
INPUT_GROUPS: dict[str, list[str]] = {
    "time": ["timestamp"],
    "location": ["latitude", "longitude"],
    "reports": ["n_reports"],
    "pedestrian": ["pedestrian"],
    "matatu": ["matatu"],
    "motorcycle": ["motorcycle"],
}


def feature_union() -> FeatureUnion:
    return FeatureUnion([("own", TemporalSpatialFeatures()), ("neighbourhood", SpatialRiskPrior())])


def make_pipeline(kind: str = "hgb", **params: Any) -> Pipeline:
    if kind == "hgb":
        clf = HistGradientBoostingClassifier(
            learning_rate=params.get("learning_rate", 0.05),
            max_leaf_nodes=params.get("max_leaf_nodes", 15),
            min_samples_leaf=params.get("min_samples_leaf", 80),
            l2_regularization=params.get("l2_regularization", 1.0),
            max_iter=params.get("max_iter", 300),
            early_stopping=True,
            validation_fraction=0.15,
            n_iter_no_change=30,
            scoring="loss",
            categorical_features=[FEATURE_NAMES.index("season")],
            random_state=RANDOM_STATE,
        )
        return Pipeline([("features", feature_union()), ("clf", clf)])
    if kind == "logreg":
        return Pipeline(
            [
                ("features", feature_union()),
                ("scale", StandardScaler()),
                ("clf", LogisticRegression(C=0.5, max_iter=2000)),
            ]
        )
    if kind == "rf":
        clf = RandomForestClassifier(
            n_estimators=200, min_samples_leaf=40, max_features=0.5,
            n_jobs=-1, random_state=RANDOM_STATE,
        )  # fmt: skip
        return Pipeline([("features", feature_union()), ("clf", clf)])
    if kind == "ensemble":
        # Soft vote of three diverse learners; each sees the same leak-free features.
        hgb = make_pipeline("hgb", **params)
        voters = [("logreg", make_pipeline("logreg")), ("rf", make_pipeline("rf")), ("hgb", hgb)]
        return Pipeline([("clf", VotingClassifier(voters, voting="soft"))])
    if kind == "dummy":
        return Pipeline([("features", feature_union()), ("clf", DummyClassifier(strategy="prior"))])
    raise ValueError(f"unknown model kind {kind!r}")


# --------------------------------------------------------------------------- metrics


def topk_capture(y: np.ndarray, p: np.ndarray, frac: float) -> tuple[float, float]:
    """Share of all fatal crashes found in the top ``frac`` riskiest, and lift."""
    k = max(1, round(len(p) * frac))
    tiebreak = np.random.default_rng(RANDOM_STATE).random(len(p))
    top = np.lexsort((tiebreak, -p))[:k]
    recall = float(y[top].sum() / max(1, y.sum()))
    return recall, recall / frac


def bootstrap_ci(
    y: np.ndarray, p: np.ndarray, fn: Any, n: int = 300, seed: int = RANDOM_STATE
) -> list[float]:
    rng = np.random.default_rng(seed)
    stats = []
    for _ in range(n):
        idx = rng.integers(0, len(y), len(y))
        if y[idx].min() == y[idx].max():
            continue
        stats.append(fn(y[idx], p[idx]))
    lo, hi = np.percentile(stats, [2.5, 97.5])
    return [round(float(lo), 4), round(float(hi), 4)]


def evaluate(y: np.ndarray, p: np.ndarray) -> dict[str, Any]:
    r10, lift10 = topk_capture(y, p, 0.10)
    r20, lift20 = topk_capture(y, p, 0.20)
    return {
        "n": len(y),
        "base_rate": round(float(y.mean()), 4),
        "roc_auc": round(float(roc_auc_score(y, p)), 4),
        "roc_auc_ci95": bootstrap_ci(y, p, roc_auc_score),
        "pr_auc": round(float(average_precision_score(y, p)), 4),
        "pr_auc_ci95": bootstrap_ci(y, p, average_precision_score),
        "brier": round(float(brier_score_loss(y, p)), 5),
        "log_loss": round(float(log_loss(y, p)), 5),
        "recall_at_top10": round(r10, 4),
        "lift_at_top10": round(lift10, 2),
        "recall_at_top20": round(r20, 4),
        "lift_at_top20": round(lift20, 2),
    }


def _downsample_curve(xs: np.ndarray, ys: np.ndarray, n: int = 120) -> list[list[float]]:
    idx = np.unique(np.linspace(0, len(xs) - 1, min(n, len(xs))).astype(int))
    return [[round(float(xs[i]), 4), round(float(ys[i]), 4)] for i in idx]


def curves(y: np.ndarray, p: np.ndarray) -> dict[str, Any]:
    fpr, tpr, _ = roc_curve(y, p)
    prec, rec, _ = precision_recall_curve(y, p)
    prob_true, prob_pred = calibration_curve(y, p, n_bins=10, strategy="quantile")
    order = np.argsort(-p)
    gains = np.cumsum(y[order]) / y.sum()
    frac = np.arange(1, len(y) + 1) / len(y)
    return {
        "roc": _downsample_curve(fpr, tpr),
        "pr": _downsample_curve(rec[::-1], prec[::-1]),
        "calibration": [
            [round(float(a), 4), round(float(b), 4)]
            for a, b in zip(prob_pred, prob_true, strict=True)
        ],
        "gains": _downsample_curve(frac, gains, 60),
    }


# --------------------------------------------------------------------------- leakage audit


def legacy_leakage_audit(df: pd.DataFrame) -> dict[str, Any]:
    """Reproduce why the 2024 notebook reported 100% accuracy.

    It engineered ``severity_index = fatal + pedestrian`` and
    ``fatality_mention_ratio = mean(fatal) by day_part`` and then fed them back
    in as predictors, after oversampling with SMOTE *before* the train/test split.
    """
    y = df[TARGET].to_numpy()
    severity_index = (df[TARGET] + df["pedestrian"]).to_numpy()
    leaky = pd.DataFrame(
        {
            "severity_index": severity_index,
            "n_reports": df["n_reports"],
            "pedestrian": df["pedestrian"],
        }
    )
    x_tr, x_te, y_tr, y_te = train_test_split(
        leaky, y, test_size=0.2, random_state=RANDOM_STATE, stratify=y
    )
    rf = RandomForestClassifier(n_estimators=50, random_state=RANDOM_STATE).fit(x_tr, y_tr)
    return {
        "severity_index_alone_roc_auc": round(float(roc_auc_score(y, severity_index)), 4),
        "legacy_style_rf_accuracy": round(float(accuracy_score(y_te, rf.predict(x_te))), 4),
        "explanation": (
            "severity_index contains the target, so any model that sees it is "
            "'perfect' on paper and useless in practice: you cannot know whether a "
            "crash was fatal before you predict whether it was fatal."
        ),
    }


# --------------------------------------------------------------------------- training


@dataclass
class TrainResult:
    card: dict[str, Any] = field(default_factory=dict)
    pipeline: Pipeline | None = None


def tune_hgb(x: pd.DataFrame, y: pd.Series, log: Any = print) -> dict[str, Any]:
    grid = [
        {"learning_rate": lr, "max_leaf_nodes": leaves, "min_samples_leaf": msl}
        for lr in (0.03, 0.06)
        for leaves in (7, 15)
        for msl in (60, 150)
    ]
    cv = StratifiedKFold(4, shuffle=True, random_state=RANDOM_STATE)
    best, best_score = grid[0], -np.inf
    for params in grid:
        score = cross_val_score(
            make_pipeline("hgb", **params), x, y, cv=cv, scoring="average_precision", n_jobs=-1
        ).mean()
        log(f"  hgb {params} -> PR-AUC {score:.4f}")
        if score > best_score:
            best, best_score = params, score
    return {"params": best, "cv_pr_auc": round(float(best_score), 4)}


def group_permutation_importance(
    pipe: Pipeline, x: pd.DataFrame, y: np.ndarray
) -> list[dict[str, Any]]:
    """Drop in PR-AUC when each *input group* is shuffled on the test set."""
    rng = np.random.default_rng(RANDOM_STATE)
    base = average_precision_score(y, pipe.predict_proba(x)[:, 1])
    rows = []
    for group, cols in INPUT_GROUPS.items():
        drops = []
        for _ in range(5):
            xs = x.copy()
            perm = rng.permutation(len(xs))
            for c in cols:
                xs[c] = xs[c].to_numpy()[perm]
            drops.append(base - average_precision_score(y, pipe.predict_proba(xs)[:, 1]))
        rows.append(
            {"group": group, "importance": round(float(np.mean(drops)), 5),
             "std": round(float(np.std(drops)), 5)}
        )  # fmt: skip
    return sorted(rows, key=lambda r: -r["importance"])


def train(log: Any = print) -> TrainResult:
    t0 = time.perf_counter()
    df = load_crashes()
    train_df, test_df = temporal_split(df, TEST_START)
    x_tr, y_tr = train_df[INPUT_COLUMNS], train_df[TARGET]
    x_te, y_te = test_df[INPUT_COLUMNS], test_df[TARGET].to_numpy()
    log(f"rows: train={len(x_tr):,} ({x_tr.timestamp.min():%Y}–{x_tr.timestamp.max():%Y}), "
        f"test={len(x_te):,} ({x_te.timestamp.min():%Y}–{x_te.timestamp.max():%Y})")  # fmt: skip

    log("tuning gradient boosting (4-fold CV on training years)…")
    tuned = tune_hgb(x_tr, y_tr, log)

    log("comparing candidates on the held-out future…")
    comparison = {}
    fitted: dict[str, Pipeline] = {}
    for name, pipe in {
        "Prior (no skill)": make_pipeline("dummy"),
        "Logistic regression": make_pipeline("logreg"),
        "Random forest": make_pipeline("rf"),
        "Gradient boosting (tuned)": make_pipeline("hgb", **tuned["params"]),
        "Soft-vote ensemble": make_pipeline("ensemble", **tuned["params"]),
    }.items():
        pipe.fit(x_tr, y_tr)
        p = pipe.predict_proba(x_te)[:, 1]
        comparison[name] = evaluate(y_te, p)
        fitted[name] = pipe
        log(f"  {name:<28} ROC-AUC {comparison[name]['roc_auc']:.3f}  "
            f"PR-AUC {comparison[name]['pr_auc']:.3f}  "
            f"top-10% recall {comparison[name]['recall_at_top10']:.1%}")  # fmt: skip

    champion_name = max(
        (k for k in comparison if k != "Prior (no skill)"), key=lambda k: comparison[k]["pr_auc"]
    )
    champion = fitted[champion_name]
    p_te = champion.predict_proba(x_te)[:, 1]
    log(f"champion: {champion_name}")

    log("permutation importance on test set…")
    importance = group_permutation_importance(champion, x_te, y_te)

    # Engineered-feature importance, read off the tuned boosting model.
    gbm = fitted["Gradient boosting (tuned)"]
    feats_te = gbm.named_steps["features"].transform(x_te)
    clf = gbm.named_steps["clf"]
    fi = permutation_importance(
        clf, feats_te, y_te, scoring="average_precision", n_repeats=5,
        random_state=RANDOM_STATE, n_jobs=-1,
    )  # fmt: skip
    feature_importance = sorted(
        (
            {"feature": f, "importance": round(float(m), 5)}
            for f, m in zip(FEATURE_NAMES, fi.importances_mean, strict=True)
        ),
        key=lambda r: -r["importance"],
    )

    log("refitting champion on all years for deployment…")
    final = clone(champion).fit(df[INPUT_COLUMNS], df[TARGET])
    background = df[INPUT_COLUMNS].sample(32, random_state=RANDOM_STATE).reset_index(drop=True)
    # Distribution of scores, used by the API to turn a probability into a percentile.
    score_quantiles = np.quantile(
        final.predict_proba(df[INPUT_COLUMNS])[:, 1], np.linspace(0, 1, 101)
    ).round(5)

    card = {
        "model_version": __version__,
        "trained_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "data": {
            "source": "World Bank Microdata — Ma3Route crowdsourced crash reports, Kenya",
            "file": RAW_CSV.name,
            "rows": len(df),
            "date_range": [f"{df.timestamp.min():%Y-%m-%d}", f"{df.timestamp.max():%Y-%m-%d}"],
            "fatal_rate": round(float(df[TARGET].mean()), 4),
            "train_rows": len(train_df),
            "test_rows": len(test_df),
            "split": f"temporal: train < {TEST_START} ≤ test",
        },
        "task": "Rank newly reported crashes by probability that the report mentions a fatality.",
        "inputs": INPUT_COLUMNS,
        "engineered_features": FEATURE_NAMES,
        "champion": champion_name,
        "tuning": tuned,
        "comparison": comparison,
        "test_metrics": comparison[champion_name],
        "curves": curves(y_te, p_te),
        "input_importance": importance,
        "feature_importance": feature_importance,
        "leakage_audit": legacy_leakage_audit(df),
        "limitations": [
            "Labels come from keywords in crowdsourced reports: a fatality not mentioned "
            "in text is a false negative in the data.",
            "Coverage is concentrated in Nairobi and its approach roads; risk elsewhere in "
            "Kenya is extrapolated.",
            "No traffic volume, weather, road geometry or speed data — the model ranks "
            "reports, it does not explain causes.",
            "Reporting volume fell after 2016, so recent years carry fewer examples.",
        ],
        "train_seconds": round(time.perf_counter() - t0, 1),
    }

    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {"pipeline": final, "background": background, "card": card,
         "score_quantiles": score_quantiles},
        MODEL_PATH, compress=3,
    )  # fmt: skip
    MODEL_CARD_PATH.write_text(json.dumps(card, indent=2))
    log(f"saved {MODEL_PATH.relative_to(ARTIFACT_DIR.parent)} in {card['train_seconds']}s")
    return TrainResult(card=card, pipeline=final)
