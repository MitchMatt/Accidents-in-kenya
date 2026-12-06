# Kenya Crash Risk Atlas

**Where, when and why Kenyan road crashes turn fatal** — an interactive map, an honest model, and an API that scores new crash reports and explains its reasoning.

Built on 31,064 crowdsourced [Ma3Route](https://www.ma3route.com/) crash reports from the Nairobi metropolitan region (2012–2023), published via the World Bank Microdata Library.

| | |
|---|---|
| **Dashboard** | Hexbin map (MapLibre + deck.gl) with year / hour / keyword filters, 500 m hotspot rankings, day×hour heatmap, relative-risk charts, model diagnostics. Dark & light themes. |
| **Model** | Soft-voting ensemble (gradient boosting + random forest + logistic regression) on leak-free features, trained on 2012–2020 and evaluated on 2021–2023. |
| **API** | FastAPI service: `POST /api/v1/predict` returns a probability, percentile, risk band and an **exact Shapley explanation** over the six inputs. |

---

## What the data says

- **7.4%** of crash reports mention a fatality.
- **Pedestrian** crashes are **4.3×** more likely to be fatal (28.6% vs 6.7%). **Motorcycle / boda boda** crashes: **2.4×**. Matatu: 1.5×.
- **Night** (21:00–05:00) reports are **1.6×** as likely to be fatal as daytime ones — volume peaks at the morning commute, deaths peak after dark.
- **The crowd is a signal.** A crash reported by one person is fatal 6% of the time; one reported by ten or more people, 33%.
- **Busy ≠ deadly.** The highest-volume cells are central Nairobi junctions with near-average fatal share; the deadliest (after statistical shrinkage) are mostly on the edges — near Ruiru, Karen and Langata, and on the far approaches toward Murang'a, Ngong and Machakos.
- **Rain season makes no measurable difference** to the fatal share.

## The model, honestly

| Model (tested on 2021–2023) | ROC-AUC | PR-AUC | Fatal crashes caught in top-10% riskiest |
|---|---|---|---|
| No skill (base rate) | 0.500 | 0.082 | 13% (≈10% expected) |
| Logistic regression | 0.639 | 0.173 | 27% |
| Random forest | 0.660 | 0.178 | 28% |
| Gradient boosting (tuned) | 0.652 | 0.173 | 26% |
| **Soft-vote ensemble (deployed)** | **0.658** | **0.179** | **27% (2.7× lift)** |

Calibrated (when it says 20%, ~20% are fatal), with bootstrap confidence intervals in [`artifacts/model_card.json`](artifacts/model_card.json).

### Why the 2024 version scored 100% — and why that was wrong

The [original notebook](notebooks/legacy/Accidents_2024.ipynb) reported **1.00** accuracy, precision, recall and ROC-AUC for every model. That was target leakage, not skill:

1. **`severity_index = fatal + pedestrian`** — the label was summed into a feature. On its own it scores ROC-AUC 0.99.
2. **`fatality_mention_ratio`** — the mean of the label by time of day, fed back as a predictor.
3. **SMOTE before the train/test split** — synthetic test rows were interpolated from training rows.
4. **IQR "outlier" removal on `n_crash_reports`** deleted every multi-report crash (Q1 = Q3 = 1) — throwing away the strongest real signal.

The rebuild reproduces the leak in `legacy_leakage_audit()` so the claim is checkable, then fixes all four: only inputs knowable when a report arrives, neighbourhood statistics computed **out-of-fold**, a **temporal** hold-out, class imbalance handled by probability ranking rather than synthetic rows, and a test (`test_spatial_prior_is_out_of_fold`) that fails if a crash can ever see its own label.

## Architecture

```mermaid
flowchart LR
  raw[(Ma3Route CSV<br/>31k reports)] --> data[data.py<br/>load + validate]
  data --> feat[features.py<br/>time · place · keywords<br/>out-of-fold spatial prior]
  feat --> model[model.py<br/>tune · compare · temporal test<br/>leakage audit]
  model --> art[(model.joblib<br/>model_card.json)]
  data --> ins[insights.py<br/>stats · 500 m hotspots · points]
  art --> api[FastAPI<br/>/predict + Shapley]
  ins --> json[(web/public/data/*.json)]
  json --> web[React 19 + deck.gl<br/>dashboard]
  api <--> web
```

## Quick start

Requires [uv](https://docs.astral.sh/uv/) and Node 22+.

```bash
uv sync                      # Python 3.13 env + deps
uv run kc all                # train (~3 min) + export dashboard data
uv run pytest                # 14 tests

cd web && npm ci && npm run build && cd ..
uv run kc serve              # API + dashboard on http://127.0.0.1:8000
```

For frontend development with hot reload, run `uv run kc serve` in one terminal and `npm run dev` in `web/` in another — Vite proxies `/api` to the Python service.

Or as a single container:

```bash
docker build -t kenya-crash-risk .
docker run -p 8000:8000 kenya-crash-risk
```

### Deploy to Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/MitchMatt/Accidents-in-kenya)

`render.yaml` defines a free Docker web service with a `/api/health` check. The image trains the model during the build, so the first deploy takes several minutes. On the free plan the service sleeps when idle and takes about a minute to wake.

## API

Interactive docs at `/docs`.

```bash
curl -s localhost:8000/api/v1/predict -H 'content-type: application/json' -d '{
  "timestamp": "2023-03-10T23:30:00",
  "latitude": -1.2187, "longitude": 36.8886,
  "n_reports": 4, "pedestrian": true
}'
```

```json
{
  "probability": 0.540,
  "percentile": 99,
  "risk_band": "critical",
  "relative_risk": 7.35,
  "explanation": {
    "baseline": 0.070,
    "contributions": [
      { "group": "pedestrian", "label": "Pedestrian involved", "value": 0.284 },
      { "group": "reports",    "label": "Number of reports",   "value": 0.151 },
      { "group": "time",       "label": "Time of day & week",  "value": 0.038 },
      ...
    ]
  }
}
```

Contributions are exact interventional Shapley values over the six input groups (2⁶ coalitions, one batched forward pass) and sum to `probability − baseline`.

| Endpoint | |
|---|---|
| `POST /api/v1/predict` | Score + explain one report |
| `POST /api/v1/predict/batch` | Score up to 5,000 reports (triage a queue) |
| `GET /api/v1/hotspots?sort=risk` | 500 m cells by crash count or shrunk fatal rate |
| `GET /api/v1/stats` | Aggregates behind the dashboard |
| `GET /api/v1/model` | Model card |
| `GET /api/health` | Liveness + model version |

## Project layout

```
src/kenya_crashes/   data · features · model · explain · insights · api · cli
tests/               feature, leakage and API tests
web/                 Vite + React 19 + TypeScript + Tailwind v4 + deck.gl dashboard
data/raw/            source CSV
artifacts/           model_card.json (versioned); model.joblib (rebuilt, git-ignored)
notebooks/legacy/    the original 2024 notebook, kept for reference
docs/legacy/         original report, slides and PDFs
```

## Limitations

- "Fatal" means the **report text mentions a death** — not a police or hospital record. Unmentioned deaths are false negatives in the labels.
- Coverage is concentrated in **Nairobi and its approach roads**; elsewhere the model extrapolates.
- No traffic volume, speed, weather or road-geometry data: the model **ranks reports for triage**; it does not explain causes.
- Ma3Route usage peaked in 2015 and declined after, so recent years have fewer examples.
- Hotspot place names are approximate, computed from a short list of reference landmarks.

## Data

Ma3Route crowdsourced road crash data, Kenya 2012–2023 — World Bank Microdata Library. Basemap © OpenStreetMap contributors © CARTO.

## License

MIT
