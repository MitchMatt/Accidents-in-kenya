"""Project-wide paths and domain constants."""

from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(os.environ.get("KC_ROOT", Path(__file__).resolve().parents[2]))
DATA_DIR = ROOT / "data"
RAW_CSV = DATA_DIR / "raw" / "ma3route_crashes_algorithmcode.csv"
ARTIFACT_DIR = Path(os.environ.get("KC_ARTIFACTS", ROOT / "artifacts"))
MODEL_PATH = ARTIFACT_DIR / "model.joblib"
MODEL_CARD_PATH = ARTIFACT_DIR / "model_card.json"
WEB_DATA_DIR = ROOT / "web" / "public" / "data"

TARGET = "fatal"

# Nairobi CBD (Kenyatta Avenue / Moi Avenue junction).
NAIROBI_CBD = (-1.2864, 36.8172)

# Rough bounding box for Kenya: used for validating coordinates.
KENYA_BBOX = {"lat": (-4.9, 5.1), "lon": (33.8, 42.0)}

# Temporal hold-out: train on the past, evaluate on the future.
TEST_START = "2021-01-01"

RANDOM_STATE = 42
