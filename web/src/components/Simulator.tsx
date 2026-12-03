import { useEffect, useState } from 'react'
import { predict, type Prediction } from '../lib/api'
import { fmtPct } from '../lib/format'

const BAND_STYLE: Record<Prediction['risk_band'], { label: string; cls: string; icon: string }> = {
  typical: { label: 'Typical', cls: 'bg-good/15 text-good', icon: '●' },
  elevated: { label: 'Elevated', cls: 'bg-[#fbb315]/20 text-[#b07800] dark:text-[#fbb315]', icon: '▲' },
  high: { label: 'High', cls: 'bg-[#f18a59]/20 text-[#c2541f] dark:text-[#f18a59]', icon: '▲' },
  critical: { label: 'Critical', cls: 'bg-risk/15 text-risk', icon: '◆' },
}

function nowLocal() {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

export function Simulator({ pin }: { pin: [number, number] }) {
  const [when, setWhen] = useState(() => nowLocal().slice(0, 11) + '23:30')
  const [reports, setReports] = useState(3)
  const [flags, setFlags] = useState({ pedestrian: true, matatu: false, motorcycle: false })
  const [result, setResult] = useState<Prediction | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const ctrl = new AbortController()
    const t = setTimeout(async () => {
      setLoading(true)
      try {
        const r = await predict(
          { timestamp: when, latitude: pin[1], longitude: pin[0], n_reports: reports, ...flags },
          ctrl.signal,
        )
        setResult(r)
        setError(null)
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setError((e as Error).message)
      } finally {
        setLoading(false)
      }
    }, 250)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [when, reports, flags, pin])

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-sm">
      <p className="text-xs leading-relaxed text-ink-2">
        A crash has just been reported. <strong className="text-ink">Click the map</strong> to place it, then set what the
        report says. The model estimates how likely it is to involve a death, and explains why.
      </p>

      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 text-xs text-ink-2">
          When
          <input
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-sm text-ink"
          />
        </label>
        <label className="text-xs text-ink-2">
          Independent reports
          <input
            type="number"
            min={1}
            max={50}
            value={reports}
            onChange={(e) => setReports(Math.max(1, +e.target.value || 1))}
            className="tabular mt-1 block w-full rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-sm text-ink"
          />
        </label>
        <div className="text-xs text-ink-2">
          Location
          <p className="tabular mt-1 rounded-lg border border-line px-2.5 py-1.5 text-[13px] text-ink">
            {pin[1].toFixed(4)}, {pin[0].toFixed(4)}
          </p>
        </div>
      </div>

      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-1.5 text-xs text-ink-2">Report mentions</legend>
        {(Object.keys(flags) as (keyof typeof flags)[]).map((k) => (
          <label
            key={k}
            className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium capitalize ${
              flags[k] ? 'border-accent bg-accent/15' : 'border-line text-ink-2'
            }`}
          >
            <input
              type="checkbox"
              className="sr-only"
              checked={flags[k]}
              onChange={() => setFlags((f) => ({ ...f, [k]: !f[k] }))}
            />
            {k}
          </label>
        ))}
      </fieldset>

      {error ? (
        <div className="rounded-lg border border-line bg-surface-2 p-3 text-xs leading-relaxed">
          <p className="font-medium">The scoring API isn't reachable.</p>
          <p className="mt-1 text-ink-2">Start it locally, then this panel scores live:</p>
          <code className="mt-2 block rounded bg-bg px-2 py-1.5 font-mono text-[11px]">uv run kc serve</code>
        </div>
      ) : result ? (
        <Result r={result} loading={loading} />
      ) : (
        <p className="text-xs text-ink-3">Scoring…</p>
      )}
    </div>
  )
}

function Result({ r, loading }: { r: Prediction; loading: boolean }) {
  const band = BAND_STYLE[r.risk_band]
  const contribs = r.explanation?.contributions ?? []
  const maxAbs = Math.max(0.01, ...contribs.map((c) => Math.abs(c.value)))
  return (
    <div className={`space-y-4 transition-opacity ${loading ? 'opacity-60' : ''}`} aria-live="polite">
      <div className="rounded-xl border border-line bg-surface-2 p-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs text-ink-2">Probability report involves a fatality</p>
            <p className="tabular mt-1 text-4xl font-semibold tracking-tight">{fmtPct(r.probability)}</p>
          </div>
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${band.cls}`}>
            <span aria-hidden>{band.icon}</span> {band.label}
          </span>
        </div>
        <p className="tabular mt-2 text-xs text-ink-2">
          {r.relative_risk.toFixed(1)}× the average report · riskier than {r.percentile}% of historic reports
        </p>
      </div>

      {r.explanation && (
        <div>
          <p className="text-xs font-semibold">Why — exact Shapley attribution</p>
          <p className="mt-0.5 text-[11px] text-ink-3">
            Starts at the {fmtPct(r.explanation.baseline)} average; each bar is that input's push up or down.
          </p>
          <ul className="mt-3 space-y-1.5">
            {contribs.map((c) => {
              const w = (Math.abs(c.value) / maxAbs) * 50
              const pos = c.value >= 0
              return (
                <li key={c.group} className="grid grid-cols-[7.5rem_1fr_3.5rem] items-center gap-2 text-xs">
                  <span className="truncate text-ink-2">{c.label}</span>
                  <span className="relative h-3.5">
                    <span className="absolute inset-y-0 left-1/2 w-px bg-line" />
                    <span
                      className="absolute inset-y-0.5"
                      style={{
                        left: pos ? '50%' : `${50 - w}%`,
                        width: `${w}%`,
                        background: pos ? 'var(--div-pos)' : 'var(--div-neg)',
                        borderRadius: pos ? '0 4px 4px 0' : '4px 0 0 4px',
                      }}
                    />
                  </span>
                  <span className="tabular text-right font-medium">
                    {pos ? '+' : '−'}
                    {(Math.abs(c.value) * 100).toFixed(1)}
                    <span className="text-ink-3"> pp</span>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
