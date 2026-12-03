import type { Points } from './data'

export interface Filters {
  years: [number, number]
  timeOfDay: 'all' | 'am-rush' | 'day' | 'pm-rush' | 'night'
  flags: number // bitmask: crash must contain every selected keyword
}

export interface HexBin {
  position: [number, number]
  count: number
  fatal: number
  /** Fatal share shrunk toward the city-wide base rate — stops 1/1 hexes glowing red. */
  rate: number
  raw: number
}

const TOD: Record<Filters['timeOfDay'], (h: number) => boolean> = {
  all: () => true,
  'am-rush': (h) => h >= 6 && h < 10,
  day: (h) => h >= 10 && h < 16,
  'pm-rush': (h) => h >= 16 && h < 21,
  night: (h) => h >= 21 || h < 5,
}

export function filterIndices(p: Points, f: Filters): number[] {
  const tod = TOD[f.timeOfDay]
  const out: number[] = []
  for (let i = 0; i < p.lat.length; i++) {
    if (p.year[i] < f.years[0] || p.year[i] > f.years[1]) continue
    if (!tod(p.hour[i])) continue
    if ((p.flags[i] & f.flags) !== f.flags) continue
    out.push(i)
  }
  return out
}

const LAT0 = -1.2864
const M_PER_DEG_LAT = 110_574
const M_PER_DEG_LON = 111_320 * Math.cos((LAT0 * Math.PI) / 180)
const SQRT3 = Math.sqrt(3)

/** Pointy-top hexagonal binning in a local metric projection around Nairobi. */
export function hexbin(p: Points, idx: number[], radiusM: number, priorWeight = 15): HexBin[] {
  const bins = new Map<string, { q: number; r: number; count: number; fatal: number }>()
  let totalFatal = 0
  for (const i of idx) {
    const x = (p.lon[i] / 1e5) * M_PER_DEG_LON
    const y = (p.lat[i] / 1e5) * M_PER_DEG_LAT
    // axial coordinates
    const qf = ((SQRT3 / 3) * x - (1 / 3) * y) / radiusM
    const rf = ((2 / 3) * y) / radiusM
    // cube rounding
    const sf = -qf - rf
    let q = Math.round(qf)
    let r = Math.round(rf)
    const s = Math.round(sf)
    const dq = Math.abs(q - qf)
    const dr = Math.abs(r - rf)
    const ds = Math.abs(s - sf)
    if (dq > dr && dq > ds) q = -r - s
    else if (dr > ds) r = -q - s
    const key = `${q},${r}`
    let b = bins.get(key)
    if (!b) bins.set(key, (b = { q, r, count: 0, fatal: 0 }))
    b.count++
    b.fatal += p.fatal[i]
    totalFatal += p.fatal[i]
  }
  const base = idx.length ? totalFatal / idx.length : 0
  return [...bins.values()].map(({ q, r, count, fatal }) => {
    const x = radiusM * SQRT3 * (q + r / 2)
    const y = radiusM * 1.5 * r
    return {
      position: [x / M_PER_DEG_LON, y / M_PER_DEG_LAT],
      count,
      fatal,
      raw: fatal / count,
      rate: (fatal + priorWeight * base) / (count + priorWeight),
    }
  })
}
