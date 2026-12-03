import type { ReactNode } from 'react'

export function Section({
  id,
  kicker,
  title,
  lede,
  children,
}: {
  id: string
  kicker: string
  title: string
  lede?: ReactNode
  children: ReactNode
}) {
  return (
    <section id={id} className="mx-auto max-w-7xl scroll-mt-20 px-4 py-14 sm:px-6">
      <p className="text-xs font-semibold tracking-[0.14em] text-ink-3 uppercase">{kicker}</p>
      <h2 className="mt-2 max-w-3xl text-2xl font-semibold tracking-tight text-balance sm:text-3xl">{title}</h2>
      {lede && <p className="mt-3 max-w-3xl text-[15px] leading-relaxed text-ink-2 text-pretty">{lede}</p>}
      <div className="mt-8">{children}</div>
    </section>
  )
}

export function Card({ title, sub, children, className = '' }: { title?: string; sub?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`card p-5 ${className}`}>
      {title && <h3 className="text-sm font-semibold">{title}</h3>}
      {sub && <p className="mt-0.5 text-xs text-ink-2">{sub}</p>}
      <div className={title ? 'mt-4' : ''}>{children}</div>
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-line bg-surface-2 p-0.5 text-xs">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-md px-2.5 py-1 font-medium whitespace-nowrap transition-colors ${
            value === o.value ? 'bg-surface text-ink shadow-sm' : 'text-ink-2 hover:text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
        active ? 'border-accent bg-accent/15 text-ink' : 'border-line text-ink-2 hover:border-ink-3 hover:text-ink'
      }`}
    >
      {children}
    </button>
  )
}

export interface TipState {
  x: number
  y: number
  content: ReactNode
}

/** Floating tooltip positioned inside a `relative` parent. */
export function Tip({ tip }: { tip: TipState | null }) {
  if (!tip) return null
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-20 min-w-36 -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-xl"
      style={{ left: tip.x, top: tip.y }}
    >
      {tip.content}
    </div>
  )
}

export function TipRow({ label, value, swatch }: { label: string; value: ReactNode; swatch?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-0.5">
      <span className="flex items-center gap-1.5 text-ink-2">
        {swatch && <span className="size-2 rounded-full" style={{ background: swatch }} />}
        {label}
      </span>
      <span className="tabular font-medium">{value}</span>
    </div>
  )
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="card p-4 sm:p-5">
      <p className="text-xs text-ink-2">{label}</p>
      <p className="tabular mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl">{value}</p>
      {note && <p className="mt-1 text-xs text-ink-3">{note}</p>}
    </div>
  )
}
