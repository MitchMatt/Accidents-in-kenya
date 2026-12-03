"""Load and validate the Ma3Route crash dataset.

Source: World Bank Microdata Library, "Kenya — Ma3Route crowdsourced road crash
reports, 2012–2023". Each row is a crash event clustered from one or more
crowdsourced reports; keyword flags are derived from the report text.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from .config import KENYA_BBOX, RAW_CSV, TARGET

RAW_COLUMNS = {
    "crash_id": "int64",
    "crash_datetime": "string",
    "latitude": "float64",
    "longitude": "float64",
    "n_crash_reports": "int64",
    "contains_fatality_words": "int8",
    "contains_pedestrian_words": "int8",
    "contains_matatu_words": "int8",
    "contains_motorcycle_words": "int8",
}

#: Columns a caller must supply to score a new crash. Nothing derived from the outcome.
INPUT_COLUMNS = [
    "timestamp",
    "latitude",
    "longitude",
    "n_reports",
    "pedestrian",
    "matatu",
    "motorcycle",
]


class DataValidationError(ValueError):
    """Raised when the raw file does not match the expected contract."""


def load_crashes(path: Path | str = RAW_CSV) -> pd.DataFrame:
    """Read the raw CSV and return a clean, typed frame with tidy column names.

    Unlike the 2024 notebook this does **not** drop crashes with more than one
    report as "outliers": report count is one of the strongest legitimate
    signals of severity.
    """
    raw = pd.read_csv(path, usecols=list(RAW_COLUMNS), dtype=RAW_COLUMNS)
    missing = set(RAW_COLUMNS) - set(raw.columns)
    if missing:
        raise DataValidationError(f"missing columns: {sorted(missing)}")

    df = pd.DataFrame(
        {
            "crash_id": raw["crash_id"],
            "timestamp": pd.to_datetime(raw["crash_datetime"], format="%d/%m/%Y %H:%M"),
            "latitude": raw["latitude"],
            "longitude": raw["longitude"],
            "n_reports": raw["n_crash_reports"].clip(lower=1),
            "pedestrian": raw["contains_pedestrian_words"].astype("int8"),
            "matatu": raw["contains_matatu_words"].astype("int8"),
            "motorcycle": raw["contains_motorcycle_words"].astype("int8"),
            TARGET: raw["contains_fatality_words"].astype("int8"),
        }
    )

    lat_ok = df["latitude"].between(*KENYA_BBOX["lat"])
    lon_ok = df["longitude"].between(*KENYA_BBOX["lon"])
    df = df[lat_ok & lon_ok & df["timestamp"].notna()]
    df = df.drop_duplicates(subset=["timestamp", "latitude", "longitude"])
    return df.sort_values("timestamp").reset_index(drop=True)


def temporal_split(df: pd.DataFrame, test_start: str) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Split by time so the model is always evaluated on crashes from its future."""
    cutoff = pd.Timestamp(test_start)
    return df[df["timestamp"] < cutoff].copy(), df[df["timestamp"] >= cutoff].copy()


def wilson_interval(successes: int, n: int, z: float = 1.96) -> tuple[float, float]:
    """95% Wilson score interval for a binomial proportion."""
    if n == 0:
        return (0.0, 0.0)
    p = successes / n
    denom = 1 + z**2 / n
    centre = (p + z**2 / (2 * n)) / denom
    half = z * np.sqrt(p * (1 - p) / n + z**2 / (4 * n**2)) / denom
    return (float(max(0.0, centre - half)), float(min(1.0, centre + half)))
