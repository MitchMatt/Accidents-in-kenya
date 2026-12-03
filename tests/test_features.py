import numpy as np
import pandas as pd
import pytest

from kenya_crashes.config import NAIROBI_CBD
from kenya_crashes.data import load_crashes, temporal_split, wilson_interval
from kenya_crashes.features import (
    FEATURE_NAMES,
    SpatialRiskPrior,
    TemporalSpatialFeatures,
    haversine_km,
    kenya_season,
)


def make_frame(n: int = 400, seed: int = 0) -> tuple[pd.DataFrame, pd.Series]:
    rng = np.random.default_rng(seed)
    x = pd.DataFrame(
        {
            "timestamp": pd.Timestamp("2018-01-01")
            + pd.to_timedelta(rng.integers(0, 10**6, n), "m"),
            "latitude": NAIROBI_CBD[0] + rng.normal(0, 0.05, n),
            "longitude": NAIROBI_CBD[1] + rng.normal(0, 0.05, n),
            "n_reports": rng.integers(1, 6, n),
            "pedestrian": rng.integers(0, 2, n),
            "matatu": rng.integers(0, 2, n),
            "motorcycle": rng.integers(0, 2, n),
        }
    )
    y = pd.Series(rng.integers(0, 2, n))
    return x, y


def test_haversine_known_distance():
    # Nairobi CBD to Thika town is ~41 km as the crow flies.
    assert 38 < haversine_km(np.array([-1.0333]), np.array([37.0693]), *NAIROBI_CBD)[0] < 44


def test_kenya_seasons():
    s = kenya_season(pd.Series(range(1, 13))).tolist()
    assert s == [0, 0, 1, 1, 1, 0, 0, 0, 0, 2, 2, 2]


def test_own_features_have_no_target_and_are_bounded():
    x, _ = make_frame()
    f = TemporalSpatialFeatures().fit_transform(x)
    assert "fatal" not in f.columns
    for c in ("hour_sin", "hour_cos", "dow_sin", "dow_cos"):
        assert f[c].between(-1, 1).all()
    assert (f["vulnerable_road_user"] == (f["pedestrian"] | f["motorcycle"])).all()


def test_spatial_prior_is_out_of_fold():
    """An isolated fatal crash must not see its own label in its training-time feature."""
    x, y = make_frame()
    x.loc[0, ["latitude", "longitude"]] = [0.5, 38.0]  # ~150 km from every other crash
    y.iloc[0] = 1
    prior = SpatialRiskPrior(radius_km=1.0, prior_strength=20.0)
    feats = prior.fit_transform(x, y)
    assert feats[0, 0] == 0  # no neighbours (it does not count itself)
    assert feats[0, 1] == pytest.approx(prior.base_rate_)  # falls back to the prior
    # At inference time a *new* crash at the same spot does see the historic one.
    assert prior.transform(x.iloc[[0]])[0, 0] > 0


def test_feature_name_count_matches_union():
    from kenya_crashes.model import feature_union

    x, y = make_frame()
    assert feature_union().fit_transform(x, y).shape[1] == len(FEATURE_NAMES)


def test_wilson_interval_contains_point_estimate():
    lo, hi = wilson_interval(30, 100)
    assert lo < 0.3 < hi
    assert wilson_interval(0, 0) == (0.0, 0.0)


def test_real_data_contract():
    df = load_crashes()
    assert len(df) > 30_000
    assert df["fatal"].isin([0, 1]).all()
    assert df["n_reports"].min() >= 1 and df["n_reports"].max() > 1  # multi-report crashes kept
    train, test = temporal_split(df, "2021-01-01")
    assert train.timestamp.max() < test.timestamp.min()
