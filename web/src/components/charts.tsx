import { useState } from 'react'
import type { Rate } from '../lib/data'
import { fmtHour, fmtInt, fmtPct, lerpColor, RAMPS } from '../lib/format'
import { useWidth } from '../lib/useWidth'
import { Segmented, Tip, TipRow, type TipState } from './ui'

const AXIS = 'fill-ink-3 text-[11px]'

// ------------------------------------------------------------------ Day × hour heatmap

export function Heatmap({
  cells,
  dowLabels,
  theme,
}: {
  cells: { dow: number; hour: number; n: number; fatal: number }[]
  dowLabels: string[]
  theme: 'dark' | 'light'
}) {
  const [mode, setMode] = useState<'count' | 'risk'>('count')
  const [ref, width] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<TipState | null>(null)
  const left = 36
  const top = 4
  const cw = Math.max(8, (width - left) / 24)
  const ch = 26
  const maxN = Math.max(...cells.map((c) => c.n))
  const total = cells.reduce((s, c) => s + c.fatal, 0) / cells.reduce((s, c) => s + c.n, 0)
  const rate = (c: { n: number; fatal: number }) => (c.fatal + 20 * total) / (c.n + 20)
  const ramp = RAMPS[mode][theme === 'dark' ? 'dark' : 'light']
  const color = (c: (typeof cells)[number]) =>
    `rgb(${lerpColor(ramp, mode === 'count' ? c.n / maxN : (rate(c) - 0.04) / 0.08).join(',')})`

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Segmented
          label="Heatmap shows"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'count', label: 'Crashes' },
            { value: 'risk', label: 'Fatal share' },
          ]}
        />
      </div>
      <div ref={ref} className="relative" onMouseLeave={() => setTip(null)}>
        {width > 0 && (
          <svg width={width} height={top + ch * 7 + 22} role="img" aria-label="Crashes by day of week and hour">
            {dowLabels.map((d, i) => (
              <text key={d} x={0} y={top + i * ch + ch / 2 + 4} className={AXIS}>
                {d}
              </text>
            ))}
            {cells.map((c) => (
              <rect
                key={`${c.dow}-${c.hour}`}
                x={left + c.hour * cw + 1}
                y={top + c.dow * ch + 1}
                width={cw - 2}
                height={ch - 2}
                rx={3}
                fill={color(c)}
                onMouseMove={() =>
                  setTip({
                    x: left + c.hour * cw + cw / 2,
                    y: top + c.dow * ch,
                    content: (
                      <>
                        <p className="mb-1 font-semibold">
                          {dowLabels[c.dow]} {fmtHour(c.hour)}–{fmtHour((c.hour + 1) % 24)}
                        </p>
                        <TipRow label="Crashes" value={fmtInt(c.n)} />
                        <TipRow label="Fatal mentions" value={fmtInt(c.fatal)} />
                        <TipRow label="Fatal share" value={fmtPct(c.fatal / c.n)} />
                      </>
                    ),
                  })
                }
              />
            ))}
            {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => (
              <text key={h} x={left + h * cw + 2} y={top + ch * 7 + 16} className={AXIS}>
                {fmtHour(h)}
              </text>
            ))}
          </svg>
        )}
        <Tip tip={tip} />
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ Yearly line with CI band

export function RateTrend({ rows, base }: { rows: (Rate & { year: number })[]; base: number }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const h = 220
  const m = { t: 12, r: 16, b: 26, l: 40 }
  const iw = width - m.l - m.r
  const ih = h - m.t - m.b
  const yMax = 0.14
  const x = (i: number) => m.l + (i / (rows.length - 1)) * iw
  const y = (v: number) => m.t + ih - (v / yMax) * ih
  const line = rows.map((r, i) => `${i ? 'L' : 'M'}${x(i)},${y(r.rate)}`).join('')
  const band =
    rows.map((r, i) => `${i ? 'L' : 'M'}${x(i)},${y(r.ci[1])}`).join('') +
    rows
      .map((_, i) => rows.length - 1 - i)
      .map((i) => `L${x(i)},${y(rows[i].ci[0])}`)
      .join('') +
    'Z'
  const hv = hover === null ? null : rows[hover]

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg
          width={width}
          height={h}
          role="img"
          aria-label="Fatal share by year with 95% confidence band"
          onMouseMove={(e) => {
            const px = e.clientX - e.currentTarget.getBoundingClientRect().left
            setHover(Math.max(0, Math.min(rows.length - 1, Math.round(((px - m.l) / iw) * (rows.length - 1)))))
          }}
          onMouseLeave={() => setHover(null)}
        >
          {[0, 0.04, 0.08, 0.12].map((t) => (
            <g key={t}>
              <line x1={m.l} x2={width - m.r} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
              <text x={m.l - 8} y={y(t) + 4} textAnchor="end" className={AXIS}>
                {fmtPct(t, 0)}
              </text>
            </g>
          ))}
          <line x1={m.l} x2={width - m.r} y1={y(base)} y2={y(base)} stroke="var(--text-tertiary)" strokeDasharray="0" strokeWidth={1} opacity={0.6} />
          <text x={width - m.r} y={y(base) - 6} textAnchor="end" className="fill-ink-3 text-[10px]">
            all-years {fmtPct(base)}
          </text>
          <path d={band} fill="var(--series-2)" opacity={0.14} />
          <path d={line} fill="none" stroke="var(--series-2)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {rows.map((r, i) =>
            i % 2 === 0 || i === rows.length - 1 ? (
              <text key={r.year} x={x(i)} y={h - 6} textAnchor="middle" className={AXIS}>
                {r.year}
              </text>
            ) : null,
          )}
          {hv && hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={m.t + ih} stroke="var(--text-tertiary)" />
              <circle cx={x(hover)} cy={y(hv.rate)} r={5} fill="var(--series-2)" stroke="var(--surface-1)" strokeWidth={2} />
            </g>
          )}
        </svg>
      )}
      {hv && hover !== null && (
        <Tip
          tip={{
            x: x(hover),
            y: y(hv.ci[1]),
            content: (
              <>
                <p className="mb-1 font-semibold">{hv.year}</p>
                <TipRow label="Fatal share" value={fmtPct(hv.rate)} swatch="var(--series-2)" />
                <TipRow label="95% CI" value={`${fmtPct(hv.ci[0])}–${fmtPct(hv.ci[1])}`} />
                <TipRow label="Crashes" value={fmtInt(hv.n)} />
              </>
            ),
          }}
        />
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Volume columns

export function VolumeColumns({ rows }: { rows: { year: number; n: number }[] }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<TipState | null>(null)
  const h = 220
  const m = { t: 18, r: 8, b: 26, l: 40 }
  const iw = width - m.l - m.r
  const ih = h - m.t - m.b
  const max = Math.ceil(Math.max(...rows.map((r) => r.n)) / 2000) * 2000
  const slot = iw / rows.length
  const bw = Math.min(24, slot - 6)
  const y = (v: number) => m.t + ih - (v / max) * ih
  const peak = rows.reduce((a, b) => (b.n > a.n ? b : a))
  return (
    <div ref={ref} className="relative" onMouseLeave={() => setTip(null)}>
      {width > 0 && (
        <svg width={width} height={h} role="img" aria-label="Crash reports per year">
          {[0, max / 2, max].map((t) => (
            <g key={t}>
              <line x1={m.l} x2={width - m.r} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
              <text x={m.l - 8} y={y(t) + 4} textAnchor="end" className={AXIS}>
                {t >= 1000 ? `${t / 1000}K` : t}
              </text>
            </g>
          ))}
          {rows.map((r, i) => {
            const cx = m.l + slot * i + slot / 2
            const top = y(r.n)
            return (
              <g key={r.year} onMouseMove={() => setTip({ x: cx, y: top, content: <TipRow label={`${r.year}`} value={`${fmtInt(r.n)} crashes`} /> })}>
                <rect x={cx - slot / 2} y={m.t} width={slot} height={ih} fill="transparent" />
                <path
                  d={`M${cx - bw / 2},${m.t + ih} V${top + 4} q0,-4 4,-4 H${cx + bw / 2 - 4} q4,0 4,4 V${m.t + ih} Z`}
                  fill="var(--series-1)"
                  opacity={r === peak ? 1 : 0.75}
                />
                {r === peak && (
                  <text x={cx} y={top - 5} textAnchor="middle" className="fill-ink text-[11px] font-medium">
                    {fmtInt(r.n)}
                  </text>
                )}
                {(i % 2 === 0 || i === rows.length - 1) && (
                  <text x={cx} y={h - 6} textAnchor="middle" className={AXIS}>
                    {r.year}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      )}
      <Tip tip={tip} />
    </div>
  )
}

// ------------------------------------------------------------------ Rate columns with CI whiskers

export function RateColumns({ rows, label }: { rows: (Rate & { bucket: string })[]; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<TipState | null>(null)
  const h = 230
  const m = { t: 22, r: 8, b: 40, l: 40 }
  const iw = width - m.l - m.r
  const ih = h - m.t - m.b
  const max = 0.45
  const slot = iw / rows.length
  const bw = Math.min(24, slot - 10)
  const y = (v: number) => m.t + ih - (v / max) * ih
  return (
    <div ref={ref} className="relative" onMouseLeave={() => setTip(null)}>
      {width > 0 && (
        <svg width={width} height={h} role="img" aria-label={label}>
          {[0, 0.1, 0.2, 0.3, 0.4].map((t) => (
            <g key={t}>
              <line x1={m.l} x2={width - m.r} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
              <text x={m.l - 8} y={y(t) + 4} textAnchor="end" className={AXIS}>
                {fmtPct(t, 0)}
              </text>
            </g>
          ))}
          {rows.map((r, i) => {
            const cx = m.l + slot * i + slot / 2
            const top = y(r.rate)
            return (
              <g
                key={r.bucket}
                onMouseMove={() =>
                  setTip({
                    x: cx,
                    y: y(r.ci[1]),
                    content: (
                      <>
                        <p className="mb-1 font-semibold">{r.bucket} report{r.bucket === '1' ? '' : 's'}</p>
                        <TipRow label="Fatal share" value={fmtPct(r.rate)} />
                        <TipRow label="95% CI" value={`${fmtPct(r.ci[0])}–${fmtPct(r.ci[1])}`} />
                        <TipRow label="Crashes" value={fmtInt(r.n)} />
                      </>
                    ),
                  })
                }
              >
                <rect x={cx - slot / 2} y={m.t} width={slot} height={ih} fill="transparent" />
                <path
                  d={`M${cx - bw / 2},${m.t + ih} V${top + 4} q0,-4 4,-4 H${cx + bw / 2 - 4} q4,0 4,4 V${m.t + ih} Z`}
                  fill="var(--series-2)"
                />
                <line x1={cx} x2={cx} y1={y(r.ci[0])} y2={y(r.ci[1])} stroke="var(--text-primary)" strokeWidth={1.25} />
                <line x1={cx - 4} x2={cx + 4} y1={y(r.ci[1])} y2={y(r.ci[1])} stroke="var(--text-primary)" strokeWidth={1.25} />
                <line x1={cx - 4} x2={cx + 4} y1={y(r.ci[0])} y2={y(r.ci[0])} stroke="var(--text-primary)" strokeWidth={1.25} />
                <text x={cx} y={h - 22} textAnchor="middle" className={AXIS}>
                  {r.bucket}
                </text>
                <text x={cx} y={h - 8} textAnchor="middle" className="fill-ink-3 text-[10px]">
                  n={fmtInt(r.n)}
                </text>
              </g>
            )
          })}
        </svg>
      )}
      <Tip tip={tip} />
    </div>
  )
}

// ------------------------------------------------------------------ Relative-risk dot plot

export function RelativeRisk({
  rows,
}: {
  rows: { key: string; label: string; with: Rate; without: Rate; relative_risk: number }[]
}) {
  const max = 5
  return (
    <ul className="space-y-5">
      {rows.map((r) => {
        const pct = (v: number) => `${(v / max) * 100}%`
        // Approximate CI on the ratio by dividing the interval ends by the reference rate.
        const lo = r.with.ci[0] / r.without.rate
        const hi = r.with.ci[1] / r.without.rate
        return (
          <li key={r.key}>
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-medium">{r.label}</span>
              <span className="tabular">
                <span className="text-lg font-semibold">{r.relative_risk.toFixed(1)}×</span>{' '}
                <span className="text-xs text-ink-2">
                  {fmtPct(r.with.rate)} vs {fmtPct(r.without.rate)}
                </span>
              </span>
            </div>
            <div className="relative mt-2 h-4">
              <div className="absolute top-1/2 h-px w-full bg-line" />
              <div className="absolute top-0 h-full w-px bg-ink-3" style={{ left: pct(1) }} title="No difference" />
              <div className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-risk/35" style={{ left: pct(lo), width: pct(hi - lo) }} />
              <div
                className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-risk"
                style={{ left: pct(r.relative_risk) }}
              />
            </div>
            <p className="tabular mt-1 text-[11px] text-ink-3">
              {fmtInt(r.with.n)} reports mention it · 95% CI {lo.toFixed(1)}–{hi.toFixed(1)}×
            </p>
          </li>
        )
      })}
      <li className="tabular flex justify-between text-[11px] text-ink-3">
        <span>0×</span>
        <span style={{ marginLeft: '12%' }}>1× = no difference</span>
        <span>5×</span>
      </li>
    </ul>
  )
}

// ------------------------------------------------------------------ Generic XY curve (ROC / gains / calibration)

export function Curve({
  series,
  diagonal = true,
  xLabel,
  yLabel,
  height = 220,
  xMax = 1,
  yMax = 1,
  points = false,
  percent = false,
}: {
  series: { name: string; data: [number, number][]; color: string }[]
  diagonal?: boolean
  xLabel: string
  yLabel: string
  height?: number
  xMax?: number
  yMax?: number
  points?: boolean
  percent?: boolean
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const m = { t: 10, r: 10, b: 34, l: 40 }
  const iw = width - m.l - m.r
  const ih = height - m.t - m.b
  const x = (v: number) => m.l + (v / xMax) * iw
  const y = (v: number) => m.t + ih - (v / yMax) * ih
  const ticks = [0, 0.25, 0.5, 0.75, 1]
  return (
    <div ref={ref}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`${yLabel} vs ${xLabel}`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={m.l} x2={width - m.r} y1={y(t * yMax)} y2={y(t * yMax)} stroke="var(--grid)" />
              <text x={m.l - 6} y={y(t * yMax) + 4} textAnchor="end" className={AXIS}>
                {yMax < 1 || percent ? fmtPct(t * yMax, 0) : t}
              </text>
              <text x={x(t * xMax)} y={m.t + ih + 14} textAnchor="middle" className={AXIS}>
                {xMax < 1 || percent ? fmtPct(t * xMax, 0) : t}
              </text>
            </g>
          ))}
          {diagonal && (
            <line x1={x(0)} y1={y(0)} x2={x(Math.min(xMax, yMax))} y2={y(Math.min(xMax, yMax))} stroke="var(--text-tertiary)" strokeDasharray="3 3" />
          )}
          {series.map((s) => (
            <g key={s.name}>
              <path
                d={s.data.map(([a, b], i) => `${i ? 'L' : 'M'}${x(a)},${y(b)}`).join('')}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {points && s.data.map(([a, b]) => <circle key={a} cx={x(a)} cy={y(b)} r={4} fill={s.color} stroke="var(--surface-1)" strokeWidth={2} />)}
            </g>
          ))}
          <text x={m.l + iw / 2} y={height - 4} textAnchor="middle" className="fill-ink-2 text-[11px]">
            {xLabel}
          </text>
        </svg>
      )}
    </div>
  )
}
