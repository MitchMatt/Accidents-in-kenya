export const fmtInt = (n: number) => n.toLocaleString('en-US')

export const fmtPct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`

export const fmtCompact = (n: number) =>
  Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n)

export const fmtHour = (h: number) => `${String(h).padStart(2, '0')}:00`

export const GROUP_LABELS: Record<string, string> = {
  time: 'Time of day & week',
  location: 'Location',
  reports: 'Number of reports',
  pedestrian: 'Pedestrian',
  matatu: 'Matatu',
  motorcycle: 'Motorcycle',
}

/** Linear interpolation between hex colours, t in [0,1]. */
export function lerpColor(stops: string[], t: number): [number, number, number] {
  const c = Math.min(1, Math.max(0, t)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(c))
  const f = c - i
  const a = hexToRgb(stops[i])
  const b = hexToRgb(stops[i + 1])
  return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f)) as [number, number, number]
}

export function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}

// Sequential ramps (single hue, dark → bright for dark mode; light → dark for light mode).
export const RAMPS = {
  count: {
    dark: ['#0f3266', '#1757ac', '#257de0', '#6aabf1', '#cce3fd'],
    light: ['#cce3fd', '#84b9f3', '#338ced', '#1b64be', '#0e3d7e'],
  },
  risk: {
    dark: ['#5c1a1a', '#9c2b2c', '#dc3c3d', '#f07a6e', '#ffd0c4'],
    light: ['#ffd9cf', '#f5a08d', '#e8594f', '#b72a2c', '#6e1414'],
  },
}
