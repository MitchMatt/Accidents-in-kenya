"""Feature engineering as scikit-learn transformers.

Every statistic that depends on other crashes (local density, local fatality
rate) is *learned from training rows only* and, while fitting, computed
out-of-fold so a crash never sees its own label. This is what the 2024
notebook got wrong: ``severity_index`` and ``fatality_mention_ratio`` were
built from the target itself, which is why every model scored 1.00.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.model_selection import StratifiedKFold
from sklearn.neighbors import BallTree

from .config import NAIROBI_CBD, RANDOM_STATE

EARTH_RADIUS_KM = 6371.0088


def haversine_km(lat: np.ndarray, lon: np.ndarray, lat0: float, lon0: float) -> np.ndarray:
    phi1, phi2 = np.radians(lat), np.radians(lat0)
    dphi = phi2 - phi1
    dlmb = np.radians(lon0) - np.radians(lon)
    a = np.sin(dphi / 2) ** 2 + np.cos(phi1) * np.cos(phi2) * np.sin(dlmb / 2) ** 2
    return 2 * EARTH_RADIUS_KM * np.arcsin(np.sqrt(a))


def kenya_season(month: pd.Series) -> pd.Series:
    """Kenya's bimodal rainfall: long rains Mar–May, short rains Oct–Dec."""
    return month.map(
        lambda m: 1 if m in (3, 4, 5) else 2 if m in (10, 11, 12) else 0  # 0 = dry
    ).astype("int8")


class TemporalSpatialFeatures(BaseEstimator, TransformerMixin):
    """Stateless features from a single crash's own time, place and keywords."""

    def fit(self, X: pd.DataFrame, y: object = None) -> TemporalSpatialFeatures:
        return self

    def transform(self, X: pd.DataFrame) -> pd.DataFrame:
        ts = pd.to_datetime(X["timestamp"])
        hour = ts.dt.hour + ts.dt.minute / 60
        dow = ts.dt.day_of_week
        lat, lon = X["latitude"].to_numpy(float), X["longitude"].to_numpy(float)
        dlat = lat - NAIROBI_CBD[0]
        dlon = (lon - NAIROBI_CBD[1]) * np.cos(np.radians(NAIROBI_CBD[0]))
        bearing = np.arctan2(dlon, dlat)

        out = pd.DataFrame(index=X.index)
        out["hour_sin"] = np.sin(2 * np.pi * hour / 24)
        out["hour_cos"] = np.cos(2 * np.pi * hour / 24)
        out["dow_sin"] = np.sin(2 * np.pi * dow / 7)
        out["dow_cos"] = np.cos(2 * np.pi * dow / 7)
        out["is_night"] = ((hour >= 21) | (hour < 5)).astype("int8")
        out["is_weekend"] = (dow >= 5).astype("int8")
        out["season"] = kenya_season(ts.dt.month)
        out["dist_cbd_km"] = haversine_km(lat, lon, *NAIROBI_CBD)
        out["bearing_sin"] = np.sin(bearing)
        out["bearing_cos"] = np.cos(bearing)
        out["log_reports"] = np.log1p(X["n_reports"].astype(float))
        for col in ("pedestrian", "matatu", "motorcycle"):
            out[col] = X[col].astype("int8")
        out["vulnerable_road_user"] = (out["pedestrian"] | out["motorcycle"]).astype("int8")
        return out


class SpatialRiskPrior(BaseEstimator, TransformerMixin):
    """Neighbourhood crash density and a smoothed neighbourhood fatality rate.

    For each crash we look at historic crashes within ``radius_km``:

    * ``local_density`` — log count of neighbouring crashes
    * ``local_fatal_rate`` — Bayesian-shrunk fatal share among neighbours

    During ``fit_transform`` the values for training rows come from K
    out-of-fold trees, so no row contributes to its own feature.
    """

    def __init__(self, radius_km: float = 1.0, prior_strength: float = 20.0, n_folds: int = 5):
        self.radius_km = radius_km
        self.prior_strength = prior_strength
        self.n_folds = n_folds

    @staticmethod
    def _coords(X: pd.DataFrame) -> np.ndarray:
        return np.radians(X[["latitude", "longitude"]].to_numpy(float))

    def _query(
        self, tree: BallTree, labels: np.ndarray, coords: np.ndarray, base: float
    ) -> np.ndarray:
        idx = tree.query_radius(coords, r=self.radius_km / EARTH_RADIUS_KM)
        counts = np.fromiter((len(i) for i in idx), float, len(idx))
        fatal = np.fromiter((labels[i].sum() for i in idx), float, len(idx))
        rate = (fatal + self.prior_strength * base) / (counts + self.prior_strength)
        return np.column_stack([np.log1p(counts), rate])

    def fit(self, X: pd.DataFrame, y: pd.Series) -> SpatialRiskPrior:
        self.labels_ = np.asarray(y, dtype=float)
        self.base_rate_ = float(self.labels_.mean())
        self.tree_ = BallTree(self._coords(X), metric="haversine")
        return self

    def fit_transform(self, X: pd.DataFrame, y: pd.Series | None = None, **_: object) -> np.ndarray:
        if y is None:
            raise ValueError("SpatialRiskPrior needs labels to fit")
        self.fit(X, y)
        coords = self._coords(X)
        out = np.zeros((len(X), 2))
        skf = StratifiedKFold(self.n_folds, shuffle=True, random_state=RANDOM_STATE)
        for fit_idx, oof_idx in skf.split(coords, self.labels_):
            tree = BallTree(coords[fit_idx], metric="haversine")
            # Rescale density so OOF counts match the full-data tree used at inference.
            res = self._query(tree, self.labels_[fit_idx], coords[oof_idx], self.base_rate_)
            res[:, 0] = np.log1p(np.expm1(res[:, 0]) * self.n_folds / (self.n_folds - 1))
            out[oof_idx] = res
        return out

    def transform(self, X: pd.DataFrame) -> np.ndarray:
        return self._query(self.tree_, self.labels_, self._coords(X), self.base_rate_)

    def get_feature_names_out(self, input_features: object = None) -> np.ndarray:
        return np.array(["local_density", "local_fatal_rate"])


FEATURE_NAMES = [
    "hour_sin", "hour_cos", "dow_sin", "dow_cos", "is_night", "is_weekend", "season",
    "dist_cbd_km", "bearing_sin", "bearing_cos", "log_reports",
    "pedestrian", "matatu", "motorcycle", "vulnerable_road_user",
    "local_density", "local_fatal_rate",
]  # fmt: skip
