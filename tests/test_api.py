import pytest
from fastapi.testclient import TestClient

from kenya_crashes.api import app
from kenya_crashes.config import MODEL_PATH

pytestmark = pytest.mark.skipif(not MODEL_PATH.exists(), reason="run `kc train` first")

REPORT = {
    "timestamp": "2023-03-10T23:30:00",
    "latitude": -1.2187,
    "longitude": 36.8886,
    "n_reports": 4,
    "pedestrian": True,
}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_health(client):
    r = client.get("/api/health").json()
    assert r["status"] == "ok" and r["model_loaded"]


def test_predict_with_exact_explanation(client):
    r = client.post("/api/v1/predict", json=REPORT)
    assert r.status_code == 200
    body = r.json()
    assert 0 <= body["probability"] <= 1
    assert body["risk_band"] in {"typical", "elevated", "high", "critical"}
    exp = body["explanation"]
    total = exp["baseline"] + sum(c["value"] for c in exp["contributions"])
    assert total == pytest.approx(body["probability"], abs=1e-3)  # Shapley efficiency


def test_risk_is_monotone_in_obvious_signals(client):
    calm = {**REPORT, "timestamp": "2023-03-10T10:00:00", "n_reports": 1, "pedestrian": False}
    p_calm = client.post("/api/v1/predict?explain=false", json=calm).json()["probability"]
    p_bad = client.post("/api/v1/predict?explain=false", json=REPORT).json()["probability"]
    assert p_bad > 2 * p_calm


def test_rejects_coordinates_outside_kenya(client):
    r = client.post("/api/v1/predict", json={**REPORT, "latitude": 51.5, "longitude": -0.12})
    assert r.status_code == 422


def test_batch(client):
    r = client.post("/api/v1/predict/batch", json={"reports": [REPORT] * 10})
    assert r.status_code == 200 and len(r.json()["predictions"]) == 10


def test_model_card_has_no_leaky_features(client):
    card = client.get("/api/v1/model").json()
    assert "severity_index" not in card["engineered_features"]
    assert "fatality_mention_ratio" not in card["engineered_features"]
    assert card["test_metrics"]["roc_auc"] < 0.95  # honest, not the leaky 1.00


def test_hotspots_sorted(client):
    rows = client.get("/api/v1/hotspots?sort=risk&limit=5").json()
    rates = [h["shrunk_rate"] for h in rows]
    assert rates == sorted(rates, reverse=True)
