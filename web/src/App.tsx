import { Suspense, use, useEffect, useState } from 'react'
import { Heatmap, RateColumns, RateTrend, RelativeRisk, VolumeColumns } from './components/charts'
import { CrashMap } from './components/CrashMap'
import { ModelPanel } from './components/ModelPanel'
import { Card, Section, Stat } from './components/ui'
import { load, type Stats } from './lib/data'
import { fmtInt, fmtPct } from './lib/format'

type Theme = 'dark' | 'light'

function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme as Theme) ?? 'dark')
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('theme', theme)
  }, [theme])
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))]
}

const NAV = [
  ['map', 'Map'],
  ['when', 'When'],
  ['why', 'Why'],
  ['model', 'Model'],
] as const

export default function App() {
  const [theme, toggle] = useTheme()
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-bg/80 backdrop-blur-lg">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 sm:px-6">
          <a href="#top" className="flex items-center gap-2 text-sm font-semibold">
            <img src="/favicon.svg" alt="" className="size-6" />
            Kenya Crash Risk Atlas
          </a>
          <nav className="hidden gap-1 text-sm text-ink-2 sm:flex">
            {NAV.map(([id, label]) => (
              <a key={id} href={`#${id}`} className="rounded-md px-2.5 py-1 hover:bg-surface-2 hover:text-ink">
                {label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <a href="/docs" className="hidden rounded-md px-2.5 py-1 text-sm text-ink-2 hover:text-ink sm:block">
              API
            </a>
            <button
              onClick={toggle}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="grid size-8 place-items-center rounded-lg border border-line text-ink-2 hover:text-ink"
            >
              {theme === 'dark' ? (
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        <Suspense fallback={<Loading />}>
          <Content theme={theme} />
        </Suspense>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto max-w-7xl px-4 py-8 text-xs leading-relaxed text-ink-3 sm:px-6">
          Data: Ma3Route crowdsourced crash reports, Kenya 2012–2023, via the World Bank Microdata Library. "Fatal" means
          the report text mentions a death — not an official police record. Basemap © OpenStreetMap contributors © CARTO.
          Built with scikit-learn, FastAPI, React 19, deck.gl and MapLibre.
        </div>
      </footer>
    </>
  )
}

function Loading() {
  return (
    <div className="mx-auto max-w-7xl animate-pulse px-6 py-24">
      <div className="h-10 w-2/3 rounded-lg bg-surface-2" />
      <div className="mt-4 h-5 w-1/2 rounded bg-surface-2" />
      <div className="mt-10 h-[520px] rounded-2xl bg-surface-2" />
    </div>
  )
}

function Content({ theme }: { theme: Theme }) {
  const s = use(load<Stats>('stats.json'))
  const sum = s.summary
  const ped = s.keywords.find((k) => k.key === 'pedestrian')!
  const moto = s.keywords.find((k) => k.key === 'motorcycle')!
  const yearsOfData = sum.end.slice(0, 4)

  return (
    <div className="fade-in">
      {/* Hero */}
      <div className="mx-auto max-w-7xl px-4 pt-14 pb-4 sm:px-6 sm:pt-20">
        <p className="text-xs font-semibold tracking-[0.14em] text-risk uppercase">Road safety · Nairobi metropolitan region</p>
        <h1 className="mt-3 max-w-4xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          Where, when and why Kenyan road crashes turn fatal
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-2 text-pretty sm:text-lg">
          {fmtInt(sum.n)} crowdsourced crash reports from {sum.start.slice(0, 4)} to {yearsOfData}, mapped and modelled to
          help dispatchers decide which report needs an ambulance first.
        </p>
        <div className="mt-10 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Crashes reported" value={fmtInt(sum.n)} note={`median ${sum.median_dist_cbd_km} km from the CBD`} />
          <Stat label="Mention a fatality" value={fmtPct(sum.rate)} note={`${fmtInt(sum.fatal)} reports`} />
          <Stat
            label="Fatal share at night vs day"
            value={`${fmtPct(sum.night_rate)}`}
            note={`vs ${fmtPct(sum.day_rate)} in daytime (21:00–05:00 counts as night)`}
          />
          <Stat
            label="Pedestrian crashes"
            value={`${ped.relative_risk.toFixed(1)}× deadlier`}
            note={`motorcycle ${moto.relative_risk.toFixed(1)}× · matatu ${s.keywords.find((k) => k.key === 'matatu')!.relative_risk.toFixed(1)}×`}
          />
        </div>
      </div>

      <Section
        id="map"
        kicker="01 · Where"
        title="Volume clusters on the arterials; deaths cluster on the edges"
        lede="Each hexagon is roughly half a square kilometre. Switch between crash count and fatal share — the busiest junctions in the core are rarely the deadliest. Filter by year, hour or what the report mentions; pick a hotspot to fly there, or open the simulator to score a hypothetical report."
      >
        <CrashMap theme={theme} />
      </Section>

      <Section
        id="when"
        kicker="02 · When"
        title="Rush hours bring volume; the night brings deaths"
        lede={`Crashes peak with weekday commutes, but a report filed between 21:00 and 05:00 is ${(sum.night_rate / sum.day_rate).toFixed(1)}× as likely to mention a fatality — fewer vehicles, higher speeds, less light, more alcohol.`}
      >
        <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
          <Card title="Crashes by day and hour" sub="Hover a cell for counts. Fatal share is smoothed toward the overall rate.">
            <Heatmap cells={s.heatmap} dowLabels={s.dow_labels} theme={theme} />
          </Card>
          <div className="grid gap-4">
            <Card title="Reports per year" sub="Ma3Route usage peaked in 2015">
              <VolumeColumns rows={s.yearly} />
            </Card>
          </div>
        </div>
        <Card className="mt-4" title="Share of reports mentioning a fatality, by year" sub="Line with 95% Wilson confidence band — narrower years had more reports">
          <RateTrend rows={s.yearly} base={sum.rate} />
        </Card>
      </Section>

      <Section
        id="why"
        kicker="03 · Why"
        title="Who was hit matters more than where"
        lede="Vulnerable road users dominate the risk. And the crowd is a signal: the more independent people report a crash, the more likely it was serious — something the 2024 analysis threw away as 'outliers'."
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Relative risk when the report mentions…" sub="Fatal share with vs without the keyword; bar is the 95% interval">
            <RelativeRisk rows={s.keywords} />
          </Card>
          <Card title="Fatal share by number of independent reports" sub="Columns with 95% confidence whiskers">
            <RateColumns rows={s.reports} label="Fatal share by number of reports" />
          </Card>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {s.seasons.map((x) => (
            <div key={x.season} className="card flex items-baseline justify-between p-4 text-sm">
              <span className="text-ink-2">{x.season}</span>
              <span className="tabular font-semibold">{fmtPct(x.rate)}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-ink-3">
          Rain season makes no measurable difference to the fatal share — a useful null result.
        </p>
      </Section>

      <Section
        id="model"
        kicker="04 · Model"
        title="A model that tells the truth about itself"
        lede="Gradient boosting, random forest and logistic regression, soft-voted, on leak-free features. Trained on 2012–2020, tested on 2021–2023. It is a triage aid, not an oracle."
      >
        <ModelPanel />
      </Section>
    </div>
  )
}
