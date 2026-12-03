import { ColumnLayer, ScatterplotLayer } from '@deck.gl/layers'
import { MapboxOverlay, type MapboxOverlayProps } from '@deck.gl/mapbox'
import 'maplibre-gl/dist/maplibre-gl.css'
import '../lib/maplibre-worker'
import { use, useDeferredValue, useMemo, useRef, useState } from 'react'
import Map, { NavigationControl, useControl, type MapRef } from 'react-map-gl/maplibre'
import { FLAG, load, type FlagKey, type Hotspot, type Points } from '../lib/data'
import { fmtHour, fmtInt, fmtPct, lerpColor, RAMPS } from '../lib/format'
import { filterIndices, hexbin, type Filters, type HexBin } from '../lib/hex'
import { Chip, Segmented } from './ui'
import { Simulator } from './Simulator'

const STYLES = {
  dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  light: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
}

const INITIAL_VIEW = { longitude: 36.86, latitude: -1.27, zoom: 10.6, pitch: 0, bearing: 0 }

function DeckOverlay(props: MapboxOverlayProps) {
  const overlay = useControl<MapboxOverlay>(() => new MapboxOverlay(props))
  overlay.setProps(props)
  return null
}

type Metric = 'risk' | 'count'
type Tab = 'hotspots' | 'simulate'

export function CrashMap({ theme }: { theme: 'dark' | 'light' }) {
  const points = use(load<Points>('points.json'))
  const hotspots = use(load<Hotspot[]>('hotspots.json'))
  const mapRef = useRef<MapRef>(null)

  const [filters, setFilters] = useState<Filters>({ years: [2012, 2023], timeOfDay: 'all', flags: 0 })
  const [metric, setMetric] = useState<Metric>('risk')
  const [extrude, setExtrude] = useState(false)
  const [tab, setTab] = useState<Tab>('hotspots')
  const [hover, setHover] = useState<{ x: number; y: number; bin: HexBin } | null>(null)
  const [selected, setSelected] = useState<Hotspot | null>(null)
  const [pin, setPin] = useState<[number, number]>([36.8886, -1.2187])

  const deferred = useDeferredValue(filters)
  const idx = useMemo(() => filterIndices(points, deferred), [points, deferred])
  const bins = useMemo(() => hexbin(points, idx, 420), [points, idx])
  const fatalInView = useMemo(() => idx.reduce((s, i) => s + points.fatal[i], 0), [idx, points])

  const maxCount = useMemo(() => bins.reduce((m, b) => Math.max(m, b.count), 1), [bins])
  const ramp = RAMPS[metric][theme]
  const riskDomain: [number, number] = [0.03, 0.16]
  const colorOf = (b: HexBin) =>
    metric === 'risk'
      ? lerpColor(ramp, (b.rate - riskDomain[0]) / (riskDomain[1] - riskDomain[0]))
      : lerpColor(ramp, Math.log1p(b.count) / Math.log1p(maxCount))

  const layers = [
    new ColumnLayer<HexBin>({
      id: 'hex',
      data: bins,
      diskResolution: 6,
      radius: 420,
      angle: 90,
      coverage: 0.88,
      extruded: extrude,
      elevationScale: extrude ? 14 : 0,
      getPosition: (d) => d.position,
      getElevation: (d) => d.count,
      // In risk mode, opacity encodes evidence: a 2-crash hexagon is a whisper, a 200-crash one a shout.
      getFillColor: (d) =>
        [...colorOf(d), metric === 'risk' ? Math.round(45 + 200 * Math.min(1, Math.sqrt(d.count / 60))) : 210] as [
          number,
          number,
          number,
          number,
        ],
      pickable: true,
      autoHighlight: true,
      highlightColor: theme === 'dark' ? [255, 255, 255, 90] : [0, 0, 0, 60],
      onHover: (info) => setHover(info.object ? { x: info.x, y: info.y, bin: info.object } : null),
      updateTriggers: { getFillColor: [metric, theme, maxCount], getElevation: [extrude] },
      transitions: { getElevation: 400 },
    }),
    new ScatterplotLayer({
      id: 'selection',
      data: [
        ...(selected ? [{ p: [selected.lon, selected.lat], kind: 'hot' }] : []),
        ...(tab === 'simulate' ? [{ p: pin, kind: 'pin' }] : []),
      ],
      getPosition: (d: { p: [number, number] }) => d.p,
      getRadius: (d: { kind: string }) => (d.kind === 'pin' ? 7 : 16),
      radiusUnits: 'pixels',
      stroked: true,
      filled: true,
      getFillColor: (d: { kind: string }) => (d.kind === 'pin' ? [51, 140, 237, 255] : [0, 0, 0, 0]),
      getLineColor: theme === 'dark' ? [255, 255, 255, 230] : [25, 25, 25, 230],
      lineWidthUnits: 'pixels',
      getLineWidth: 2,
      updateTriggers: { getLineColor: theme },
    }),
  ]

  const flyTo = (h: Hotspot) => {
    setSelected(h)
    mapRef.current?.flyTo({ center: [h.lon, h.lat], zoom: 14, duration: 1400, essential: true })
  }

  const toggleFlag = (k: FlagKey) => setFilters((f) => ({ ...f, flags: f.flags ^ FLAG[k] }))
  const [hotspotSort, setHotspotSort] = useState<'n' | 'risk'>('n')
  const rankedSorted = useMemo(
    () =>
      [...hotspots]
        .sort((a, b) => (hotspotSort === 'n' ? b.n - a.n : b.shrunk_rate - a.shrunk_rate))
        .slice(0, 12),
    [hotspots, hotspotSort],
  )

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="card overflow-hidden">
        {/* Filters: one row above the map */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-line px-4 py-3">
          <YearRange value={filters.years} onChange={(years) => setFilters((f) => ({ ...f, years }))} />
          <Segmented
            label="Time of day"
            value={filters.timeOfDay}
            onChange={(timeOfDay) => setFilters((f) => ({ ...f, timeOfDay }))}
            options={[
              { value: 'all', label: 'All day' },
              { value: 'am-rush', label: '6–10' },
              { value: 'day', label: '10–16' },
              { value: 'pm-rush', label: '16–21' },
              { value: 'night', label: 'Night' },
            ]}
          />
          <div className="flex gap-1.5" aria-label="Report mentions">
            <Chip active={!!(filters.flags & FLAG.pedestrian)} onClick={() => toggleFlag('pedestrian')}>Pedestrian</Chip>
            <Chip active={!!(filters.flags & FLAG.motorcycle)} onClick={() => toggleFlag('motorcycle')}>Motorcycle</Chip>
            <Chip active={!!(filters.flags & FLAG.matatu)} onClick={() => toggleFlag('matatu')}>Matatu</Chip>
          </div>
        </div>

        <div className="relative h-[560px] sm:h-[640px]">
          <Map
            ref={mapRef}
            initialViewState={INITIAL_VIEW}
            mapStyle={STYLES[theme]}
            maxPitch={60}
            attributionControl={{ compact: true }}
            cursor={tab === 'simulate' ? 'crosshair' : hover ? 'pointer' : 'grab'}
            onClick={(e) => tab === 'simulate' && setPin([e.lngLat.lng, e.lngLat.lat])}
          >
            <DeckOverlay layers={layers} interleaved={false} />
            <NavigationControl position="top-right" visualizePitch />
          </Map>

          {/* Map controls */}
          <div className="absolute top-3 left-3 flex flex-col items-start gap-2">
            <Segmented
              label="Colour hexagons by"
              value={metric}
              onChange={setMetric}
              options={[
                { value: 'risk', label: 'Fatal share' },
                { value: 'count', label: 'Crash count' },
              ]}
            />
            <button
              onClick={() => {
                setExtrude((e) => !e)
                mapRef.current?.easeTo({ pitch: extrude ? 0 : 50, duration: 800 })
              }}
              className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-xs font-medium text-ink-2 hover:text-ink"
            >
              {extrude ? '2D view' : '3D: height = crashes'}
            </button>
          </div>

          <Legend metric={metric} ramp={ramp} domain={riskDomain} maxCount={maxCount} />

          <div className="tabular absolute right-3 bottom-8 rounded-lg border border-line bg-surface/90 px-3 py-2 text-xs backdrop-blur">
            <span className="font-semibold">{fmtInt(idx.length)}</span> <span className="text-ink-2">crashes ·</span>{' '}
            <span className="font-semibold">{idx.length ? fmtPct(fatalInView / idx.length) : '—'}</span>{' '}
            <span className="text-ink-2">fatal</span>
          </div>

          {hover && (
            <div
              className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%+12px)] rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-xl"
              style={{ left: hover.x, top: hover.y }}
            >
              <p className="font-semibold">{fmtInt(hover.bin.count)} crashes in this ~0.5 km² cell</p>
              <p className="mt-1 text-ink-2">
                {hover.bin.fatal} mention a fatality ({fmtPct(hover.bin.raw)} raw, {fmtPct(hover.bin.rate)} smoothed)
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Side panel */}
      <div className="card flex max-h-[700px] flex-col overflow-hidden">
        <div className="flex gap-1 border-b border-line p-2">
          {(['hotspots', 'simulate'] as const).map((t) => (
            <button
              key={t}
              onClick={() => {
                setTab(t)
                if (t === 'simulate' && selected) setPin([selected.lon, selected.lat])
              }}
              className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                tab === t ? 'bg-surface-2 text-ink' : 'text-ink-2 hover:text-ink'
              }`}
            >
              {t === 'hotspots' ? 'Hotspots' : 'Risk simulator'}
            </button>
          ))}
        </div>
        {tab === 'hotspots' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center justify-between px-4 pt-3 pb-2">
              <p className="text-xs text-ink-2">~500 m cells, 25+ crashes</p>
              <Segmented
                label="Rank hotspots by"
                value={hotspotSort}
                onChange={setHotspotSort}
                options={[
                  { value: 'n', label: 'Most crashes' },
                  { value: 'risk', label: 'Deadliest' },
                ]}
              />
            </div>
            <ol className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
              {rankedSorted.map((h, i) => (
                <li key={h.id}>
                  <button
                    onClick={() => flyTo(h)}
                    className={`group grid w-full grid-cols-[1.5rem_1fr_auto] items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface-2 ${
                      selected?.id === h.id ? 'bg-surface-2' : ''
                    }`}
                  >
                    <span className="tabular text-xs text-ink-3">{i + 1}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{h.label}</span>
                      <span className="tabular block text-xs text-ink-2">
                        {fmtInt(h.n)} crashes · peak {fmtHour(h.peak_hour)} · {fmtPct(h.night_share, 0)} at night
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="tabular block text-sm font-semibold">{fmtPct(h.rate)}</span>
                      <span className="tabular block text-[11px] text-ink-3">{h.relative_risk.toFixed(2)}× avg</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <p className="border-t border-line px-4 py-2.5 text-[11px] leading-snug text-ink-3">
              "Deadliest" ranks by fatal share shrunk toward the city average, so small cells need real evidence to rank.
              Place names are approximate.
            </p>
          </div>
        ) : (
          <Simulator pin={pin} />
        )}
      </div>
    </div>
  )
}

function YearRange({ value, onChange }: { value: [number, number]; onChange: (v: [number, number]) => void }) {
  const [lo, hi] = value
  const min = 2012
  const max = 2023
  const pct = (v: number) => ((v - min) / (max - min)) * 100
  return (
    <div className="flex items-center gap-3 text-xs">
      <span className="tabular w-8 text-ink-2">{lo}</span>
      <div className="dual-range w-36">
        <div className="absolute top-1/2 h-1 w-full -translate-y-1/2 rounded bg-line" />
        <div
          className="absolute top-1/2 h-1 -translate-y-1/2 rounded bg-accent"
          style={{ left: `${pct(lo)}%`, right: `${100 - pct(hi)}%` }}
        />
        <input
          type="range" min={min} max={max} value={lo} aria-label="From year"
          onChange={(e) => onChange([Math.min(+e.target.value, hi), hi])}
        />
        <input
          type="range" min={min} max={max} value={hi} aria-label="To year"
          onChange={(e) => onChange([lo, Math.max(+e.target.value, lo)])}
        />
      </div>
      <span className="tabular w-8 text-ink-2">{hi}</span>
    </div>
  )
}

function Legend({
  metric,
  ramp,
  domain,
  maxCount,
}: {
  metric: Metric
  ramp: string[]
  domain: [number, number]
  maxCount: number
}) {
  return (
    <div className="absolute bottom-8 left-3 rounded-lg border border-line bg-surface/90 px-3 py-2 text-[11px] backdrop-blur">
      <p className="mb-1.5 font-medium">{metric === 'risk' ? 'Fatal share (faint = few crashes)' : 'Crashes per cell (log scale)'}</p>
      <div className="h-2 w-60 rounded-full" style={{ background: `linear-gradient(90deg, ${ramp.join(',')})` }} />
      <div className="tabular mt-1 flex justify-between text-ink-2">
        {metric === 'risk' ? (
          <>
            <span>≤{fmtPct(domain[0], 0)}</span>
            <span>{fmtPct((domain[0] + domain[1]) / 2, 0)}</span>
            <span>≥{fmtPct(domain[1], 0)}</span>
          </>
        ) : (
          <>
            <span>1</span>
            <span>{Math.round(Math.sqrt(maxCount))}</span>
            <span>{fmtInt(maxCount)}</span>
          </>
        )}
      </div>
    </div>
  )
}
