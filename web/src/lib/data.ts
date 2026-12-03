// Typed loaders for the JSON written by `uv run kc export`.

export interface Rate {
  n: number
  fatal: number
  rate: number
  ci: [number, number]
}

export interface Stats {
  summary: Rate & {
    start: string
    end: string
    night_rate: number
    day_rate: number
    median_dist_cbd_km: number
  }
  yearly: (Rate & { year: number })[]
  monthly: { month: string; n: number; fatal: number }[]
  heatmap: { dow: number; hour: number; n: number; fatal: number }[]
  keywords: { key: string; label: string; with: Rate; without: Rate; relative_risk: number }[]
  reports: (Rate & { bucket: string })[]
  seasons: (Rate & { season: string })[]
  dow_labels: string[]
}

export interface Hotspot extends Rate {
  id: string
  lat: number
  lon: number
  label: string
  landmark_km: number
  shrunk_rate: number
  relative_risk: number
  night_share: number
  pedestrian_share: number
  motorcycle_share: number
  peak_hour: number
  years: [number, number]
}

export interface Points {
  lat: number[]
  lon: number[]
  year: number[]
  hour: number[]
  dow: number[]
  fatal: number[]
  flags: number[]
  reports: number[]
}

export interface Metrics {
  n: number
  base_rate: number
  roc_auc: number
  roc_auc_ci95: [number, number]
  pr_auc: number
  pr_auc_ci95: [number, number]
  brier: number
  recall_at_top10: number
  lift_at_top10: number
  recall_at_top20: number
  lift_at_top20: number
}

export interface ModelCard {
  model_version: string
  trained_at: string
  data: {
    rows: number
    date_range: [string, string]
    fatal_rate: number
    train_rows: number
    test_rows: number
    split: string
  }
  champion: string
  comparison: Record<string, Metrics>
  test_metrics: Metrics
  curves: {
    roc: [number, number][]
    pr: [number, number][]
    calibration: [number, number][]
    gains: [number, number][]
  }
  input_importance: { group: string; importance: number; std: number }[]
  feature_importance: { feature: string; importance: number }[]
  leakage_audit: {
    severity_index_alone_roc_auc: number
    legacy_style_rf_accuracy: number
    explanation: string
  }
  limitations: string[]
}

const cache = new Map<string, Promise<unknown>>()

/** Stable promise per file — pairs with React 19's `use()` + Suspense. */
export function load<T>(name: string): Promise<T> {
  if (!cache.has(name)) {
    cache.set(
      name,
      fetch(`${import.meta.env.BASE_URL}data/${name}`).then((r) => {
        if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`)
        return r.json()
      }),
    )
  }
  return cache.get(name) as Promise<T>
}

export const FLAG = { pedestrian: 1, matatu: 2, motorcycle: 4 } as const
export type FlagKey = keyof typeof FLAG
