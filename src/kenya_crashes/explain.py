"""Exact Shapley explanations over human-meaningful input groups.

Rather than explaining 17 engineered columns (``hour_sin``…), we explain the six
things a person actually entered: time, location, number of reports and the
three keyword flags. With six players there are only 2⁶ = 64 coalitions, so we
compute *exact* interventional Shapley values against a background sample in a
single batched ``predict_proba`` call — no approximation, no extra dependency.
"""

from __future__ import annotations

from itertools import combinations
from math import factorial

import numpy as np
import pandas as pd

from .model import INPUT_GROUPS


def _shapley_weights(n: int) -> dict[int, float]:
    return {s: factorial(s) * factorial(n - s - 1) / factorial(n) for s in range(n)}


def explain(pipeline: object, row: pd.DataFrame, background: pd.DataFrame) -> dict[str, object]:
    """Return baseline, prediction and per-group contributions (probability points).

    Contributions sum exactly to ``prediction - baseline``.
    """
    groups = list(INPUT_GROUPS)
    n = len(groups)
    coalitions = [frozenset(c) for k in range(n + 1) for c in combinations(range(n), k)]
    index = {c: i for i, c in enumerate(coalitions)}

    nb = len(background)
    frames = []
    for c in coalitions:
        f = background.copy()
        for gi in c:
            for col in INPUT_GROUPS[groups[gi]]:
                f[col] = row[col].iloc[0]
        frames.append(f)
    batch = pd.concat(frames, ignore_index=True)
    probs = pipeline.predict_proba(batch)[:, 1].reshape(len(coalitions), nb).mean(axis=1)  # type: ignore[attr-defined]

    w = _shapley_weights(n)
    phi = np.zeros(n)
    for c in coalitions:
        for gi in range(n):
            if gi in c:
                continue
            phi[gi] += w[len(c)] * (probs[index[c | {gi}]] - probs[index[c]])

    baseline = float(probs[index[frozenset()]])
    prediction = float(probs[index[frozenset(range(n))]])
    return {
        "baseline": baseline,
        "prediction": prediction,
        "contributions": sorted(
            ({"group": g, "value": float(v)} for g, v in zip(groups, phi, strict=True)),
            key=lambda d: -abs(d["value"]),  # type: ignore[arg-type,operator]
        ),
    }
