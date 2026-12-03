import { use } from 'react'
import { load, type ModelCard } from '../lib/data'
import { fmtInt, fmtPct, GROUP_LABELS } from '../lib/format'
import { Curve } from './charts'
import { Card } from './ui'

export function ModelPanel() {
  const card = use(load<ModelCard>('model.json'))
  const t = card.test_metrics
  const leak = card.leakage_audit
  const maxImp = Math.max(...card.input_importance.map((r) => r.importance))
  const models = Object.entries(card.comparison)

  return (
    <div className="space-y-4">
      {/* The headline correction */}
      <div className="card grid gap-6 overflow-hidden p-6 md:grid-cols-[auto_1fr] md:items-center">
        <div className="flex items-end gap-5">
          <div>
            <p className="text-xs text-ink-2">2024 notebook</p>
            <p className="tabular text-5xl font-semibold tracking-tight text-ink-3 line-through decoration-risk decoration-2">
              {leak.legacy_style_rf_accuracy.toFixed(2)}
            </p>
            <p className="text-xs text-ink-3">accuracy</p>
          </div>
          <span className="pb-6 text-2xl text-ink-3" aria-hidden>
            →
          </span>
          <div>
            <p className="text-xs text-ink-2">2026, honest</p>
            <p className="tabular text-5xl font-semibold tracking-tight">{t.roc_auc.toFixed(2)}</p>
            <p className="text-xs text-ink-3">ROC-AUC on unseen years</p>
          </div>
        </div>
        <div className="text-sm leading-relaxed text-ink-2">
          <p>
            <strong className="text-ink">The original model was perfect because it was cheating.</strong> Its
            <code className="mx-1 rounded bg-surface-2 px-1 font-mono text-[12px]">severity_index</code>
            feature was literally <em>fatal + pedestrian</em> — the answer baked into the question (alone it scores ROC-AUC{' '}
            {leak.severity_index_alone_roc_auc.toFixed(2)}). SMOTE was also applied before the train/test split, so test rows
            were synthetic copies of training rows.
          </p>
          <p className="mt-2">
            The rebuild uses only what is knowable when a report arrives, learns neighbourhood statistics out-of-fold, and is
            scored on {fmtInt(card.data.test_rows)} crashes from 2021–2023 — years it never saw.
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <MetricTile
          label="Fatal crashes in the top 10% riskiest reports"
          value={fmtPct(t.recall_at_top10, 0)}
          note={`${t.lift_at_top10.toFixed(1)}× better than random triage`}
        />
        <MetricTile
          label="Precision–recall AUC"
          value={t.pr_auc.toFixed(3)}
          note={`vs ${t.base_rate.toFixed(3)} for no skill · 95% CI ${t.pr_auc_ci95[0].toFixed(3)}–${t.pr_auc_ci95[1].toFixed(3)}`}
        />
        <MetricTile
          label="ROC-AUC"
          value={t.roc_auc.toFixed(3)}
          note={`95% CI ${t.roc_auc_ci95[0].toFixed(3)}–${t.roc_auc_ci95[1].toFixed(3)} · ${fmtInt(t.n)} test crashes`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Triage gains" sub="Review reports riskiest-first: share of fatal crashes found">
          <Curve
            series={[{ name: 'Model', data: card.curves.gains, color: 'var(--series-1)' }]}
            xLabel="Share of reports reviewed"
            yLabel="Share of fatal crashes found"
            percent
          />
          <p className="mt-2 text-xs text-ink-3">Dashed line = reviewing in random order.</p>
        </Card>
        <Card title="Calibration" sub="When it says 20%, about 20% are fatal">
          <Curve
            series={[{ name: 'Model', data: card.curves.calibration, color: 'var(--series-3)' }]}
            xLabel="Predicted probability"
            yLabel="Observed fatal share"
            xMax={0.24}
            yMax={0.24}
            points
          />
          <p className="mt-2 text-xs text-ink-3">Deciles of the test set; dashed line = perfect calibration.</p>
        </Card>
        <Card title="What drives the score" sub="Drop in PR-AUC when each input is shuffled (test set)">
          <ul className="space-y-3 pt-1">
            {card.input_importance.map((r) => (
              <li key={r.group} className="grid grid-cols-[8.5rem_1fr_3rem] items-center gap-2 text-xs">
                <span className="text-ink-2">{GROUP_LABELS[r.group] ?? r.group}</span>
                <span className="h-3">
                  <span
                    className="block h-full rounded-r bg-accent"
                    style={{ width: `${Math.max(2, (r.importance / maxImp) * 100)}%` }}
                  />
                </span>
                <span className="tabular text-right">{r.importance.toFixed(3)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Card title="Model comparison" sub={`Trained on ${fmtInt(card.data.train_rows)} crashes, tested on ${fmtInt(card.data.test_rows)} later ones`}>
          <div className="overflow-x-auto">
            <table className="tabular w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-ink-2">
                  <th className="py-2 pr-3 font-medium">Model</th>
                  <th className="py-2 pr-3 text-right font-medium">ROC-AUC</th>
                  <th className="py-2 pr-3 text-right font-medium">PR-AUC</th>
                  <th className="py-2 pr-3 text-right font-medium">Top-10% recall</th>
                  <th className="py-2 text-right font-medium">Brier</th>
                </tr>
              </thead>
              <tbody>
                {models.map(([name, m]) => (
                  <tr key={name} className={`border-b border-line/60 ${name === card.champion ? 'font-semibold' : ''}`}>
                    <td className="py-2 pr-3">
                      {name}
                      {name === card.champion && (
                        <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-semibold text-accent">deployed</span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-right">{m.roc_auc.toFixed(3)}</td>
                    <td className="py-2 pr-3 text-right">{m.pr_auc.toFixed(3)}</td>
                    <td className="py-2 pr-3 text-right">{fmtPct(m.recall_at_top10)}</td>
                    <td className="py-2 text-right">{m.brier.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Limitations" sub="Read before acting on a score">
          <ul className="list-disc space-y-2 pl-4 text-xs leading-relaxed text-ink-2">
            {card.limitations.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  )
}

function MetricTile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="card p-5">
      <p className="text-xs text-ink-2">{label}</p>
      <p className="tabular mt-1.5 text-3xl font-semibold tracking-tight">{value}</p>
      <p className="mt-1 text-xs text-ink-3">{note}</p>
    </div>
  )
}
