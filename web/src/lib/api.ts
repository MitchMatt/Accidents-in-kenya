const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? ''

export interface CrashReport {
  timestamp: string
  latitude: number
  longitude: number
  n_reports: number
  pedestrian: boolean
  matatu: boolean
  motorcycle: boolean
}

export interface Prediction {
  probability: number
  percentile: number
  risk_band: 'typical' | 'elevated' | 'high' | 'critical'
  relative_risk: number
  explanation: {
    baseline: number
    contributions: { group: string; label: string; value: number }[]
  } | null
}

export async function predict(report: CrashReport, signal?: AbortSignal): Promise<Prediction> {
  const r = await fetch(`${BASE}/api/v1/predict`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(report),
    signal,
  })
  if (!r.ok) throw new Error(`API ${r.status}: ${await r.text()}`)
  return r.json()
}
