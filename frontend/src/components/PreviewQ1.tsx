import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Copy, Download, Upload } from 'lucide-react'
import type { AppState, Card } from '../types'
import { api } from '../api'
import { MONTHS, PILLARS, QUARTERS, SQUADS, monthLabel, splitValues } from '../labels'

interface Props {
  state: AppState
  currentUser: string
  onRefresh: () => void
  onToast: (msg: string, kind?: 'info' | 'warn' | 'error') => void
}

export function PreviewQ1({ state, currentUser, onRefresh, onToast }: Props) {
  const [notes, setNotes] = useState(state.settings.previewNotes || '')
  const quarter = state.settings.quarter || 'Q1'
  const year = state.settings.year || '2027'
  const months = QUARTERS[quarter] || QUARTERS.Q1
  const [savingNotes, setSavingNotes] = useState(false)

  const voteCount = useMemo(() => {
    const map: Record<number, number> = {}
    for (const v of state.votes) map[v.card_id] = (map[v.card_id] || 0) + 1
    return map
  }, [state.votes])

  const active = state.cards.filter((c) => c.status !== 'consolidated')
  const cut = useMemo(
    () =>
      active
        .filter((c) => c.stage === 'pronto' || c.maturity === 4)
        .sort((a, b) => b.score - a.score || (voteCount[b.id] || 0) - (voteCount[a.id] || 0)),
    [active, voteCount],
  )
  const outside = useMemo(
    () =>
      active
        .filter((c) => !(c.stage === 'pronto' || c.maturity === 4))
        .sort((a, b) => b.score - a.score || (voteCount[b.id] || 0) - (voteCount[a.id] || 0)),
    [active, voteCount],
  )

  const byMonth = (m: string) => cut.filter((c) => c.month === m)
  const byPillar = (p: string) => cut.filter((c) => c.pillar === p)
  const bySquad = (s: string) => cut.filter((c) => c.squad === s)

  const markdown = () => {
    const lines: string[] = []
    lines.push(`# Prévia ${quarter} ${year} — corte`)
    lines.push('')
    lines.push(`Corte: ${cut.length} card(s) · Fora do corte: ${outside.length} card(s)`)
    lines.push('')
    for (const m of months) {
      lines.push(`## ${monthLabel(m, year)} (${byMonth(m).length})`)
      byMonth(m).forEach((c) => {
        lines.push(`- **${c.traceCode}** ${c.title} — ${PILLARS[c.pillar || ''] || 'sem pilar'} · ${SQUADS[c.squad] || 'A definir'} · nota ${c.score.toFixed(1)} · ${voteCount[c.id] || 0} voto(s)`)
      })
      lines.push('')
    }
    lines.push('## Contagem por pilar')
    Object.entries(PILLARS).forEach(([k, v]) => lines.push(`- ${v}: ${byPillar(k).length}`))
    lines.push('')
    lines.push('## Contagem por squad')
    Object.entries(SQUADS).forEach(([k, v]) => lines.push(`- ${v}: ${bySquad(k).length}`))
    lines.push('')
    lines.push('## Dependências')
    cut.filter((c) => !c.noDependency && (c.depWho || c.depWhat)).forEach((c) => {
      lines.push(`- **${c.traceCode}** ${c.title}: depende de ${splitValues(c.depWho).join(', ') || '—'} — ${c.depWhat || '—'} (${c.depWhen || 'sem prazo'}) · plano B: ${c.depPlanB || '—'}`)
    })
    lines.push('')
    lines.push('## Decisões pendentes')
    cut.filter((c) => !c.noDecisionPending && c.decisionPending).forEach((c) => {
      lines.push(`- **${c.traceCode}** ${c.title}: ${c.decisionPending}`)
    })
    lines.push('')
    lines.push('## Fronteira do corte (primeiros de fora)')
    outside.slice(0, 5).forEach((c) => {
      lines.push(`- **${c.traceCode}** ${c.title} — nota ${c.score.toFixed(1)} · maturidade ${c.maturity}/4`)
    })
    lines.push('')
    lines.push('## Notas de capacidade')
    lines.push(notes || '—')
    return lines.join('\n')
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdown())
      onToast('Prévia copiada para a área de transferência')
    } catch {
      onToast('Não foi possível copiar', 'error')
    }
  }

  const download = () => {
    const blob = new Blob([markdown()], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'previa-q1-2027.md'
    a.click()
    URL.revokeObjectURL(url)
  }

  const saveNotes = async () => {
    setSavingNotes(true)
    try {
      await api.putSettings({ previewNotes: notes })
      onToast('Notas de capacidade salvas')
      onRefresh()
    } catch (e) {
      onToast((e as Error).message, 'error')
    } finally {
      setSavingNotes(false)
    }
  }

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'planejamento-q1-2027.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const exportCsv = () => {
    window.location.href = '/api/export/csv'
  }

  const importJson = (file: File) => {
    const reader = new FileReader()
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result))
        await api.importJson(parsed)
        onToast('Estado importado')
        onRefresh()
      } catch (e) {
        onToast((e as Error).message, 'error')
      }
    }
    reader.readAsText(file)
  }

  const Section = ({ title, children }: { title: string; children: ReactNode }) => (
    <div className="rounded-xl border border-line bg-panel p-3">
      <h3 className="mb-2 text-xs font-semibold text-slate-200">{title}</h3>
      {children}
    </div>
  )

  const CardLine = ({ c }: { c: Card }) => (
    <div className="flex items-start justify-between gap-2 border-b border-line/60 py-1.5 text-[11px] last:border-0">
      <span>
        <span className="font-mono text-slate-500">{c.traceCode}</span>{' '}
        <span className="text-slate-200">{c.title}</span>
        <span className="block text-slate-500">
          {PILLARS[c.pillar || ''] || 'sem pilar'} · {SQUADS[c.squad] || 'A definir'} · maturidade {c.maturity}/4
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block font-semibold text-cyan-300">{c.score.toFixed(1)}</span>
        <span className="text-slate-500">{voteCount[c.id] || 0} voto(s)</span>
      </span>
    </div>
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel p-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Prévia {quarter} {year} — {cut.length} no corte</h2>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Cards ativos em Pronto pra Big Room ou com maturidade 4/4, ordenados por nota (votos como desempate).
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button onClick={copy} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800">
            <Copy size={12} /> Copiar Markdown
          </button>
          <button onClick={download} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800">
            <Download size={12} /> Baixar Markdown
          </button>
          <button onClick={exportJson} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800">
            <Download size={12} /> Exportar JSON
          </button>
          <button onClick={exportCsv} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800">
            <Download size={12} /> Exportar CSV
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800">
            <Upload size={12} /> Importar JSON
            <input type="file" accept=".json" className="hidden" onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {months.map((m) => (
          <Section key={m} title={`${monthLabel(m, year)} (${byMonth(m).length})`}>
            {byMonth(m).length === 0 && <p className="text-[11px] text-slate-500">Nada neste mês.</p>}
            {byMonth(m).map((c) => (
              <CardLine key={c.id} c={c} />
            ))}
          </Section>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Section title="Contagem por pilar">
          {Object.entries(PILLARS).map(([k, v]) => (
            <div key={k} className="flex items-center justify-between py-1 text-[11px]">
              <span className="text-slate-300">{v}</span>
              <span className="font-semibold text-cyan-300">{byPillar(k).length}</span>
            </div>
          ))}
        </Section>
        <Section title="Contagem por squad">
          {Object.entries(SQUADS).map(([k, v]) => (
            <div key={k} className="flex items-center justify-between py-1 text-[11px]">
              <span className="text-slate-300">{v}</span>
              <span className="font-semibold text-cyan-300">{bySquad(k).length}</span>
            </div>
          ))}
        </Section>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Section title="Dependências">
          {cut.filter((c) => !c.noDependency && (c.depWho || c.depWhat)).length === 0 && (
            <p className="text-[11px] text-slate-500">Nenhuma dependência no corte.</p>
          )}
          {cut
            .filter((c) => !c.noDependency && (c.depWho || c.depWhat))
            .map((c) => (
              <div key={c.id} className="border-b border-line/60 py-1.5 text-[11px] last:border-0">
                <span className="font-mono text-slate-500">{c.traceCode}</span>{' '}
                <span className="text-slate-200">{c.title}</span>
                <span className="block text-slate-500">
                  Depende de {splitValues(c.depWho).join(', ') || '—'} — {c.depWhat || '—'} ({c.depWhen || 'sem prazo'}) · plano B:{' '}
                  {c.depPlanB || '—'}
                </span>
              </div>
            ))}
        </Section>
        <Section title="Decisões pendentes">
          {cut.filter((c) => !c.noDecisionPending && c.decisionPending).length === 0 && (
            <p className="text-[11px] text-slate-500">Nenhuma decisão pendente no corte.</p>
          )}
          {cut
            .filter((c) => !c.noDecisionPending && c.decisionPending)
            .map((c) => (
              <div key={c.id} className="border-b border-line/60 py-1.5 text-[11px] last:border-0">
                <span className="font-mono text-slate-500">{c.traceCode}</span>{' '}
                <span className="text-slate-200">{c.title}</span>
                <span className="block text-amber-300/80">{c.decisionPending}</span>
              </div>
            ))}
        </Section>
      </div>

      <Section title="Fronteira do corte (primeiros de fora)">
        {outside.slice(0, 5).map((c) => (
          <CardLine key={c.id} c={c} />
        ))}
        {outside.length === 0 && <p className="text-[11px] text-slate-500">Todos os cards ativos estão no corte.</p>}
      </Section>

      <Section title="Notas de capacidade">
        <textarea
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-500"
        />
        <button
          onClick={saveNotes}
          disabled={savingNotes}
          className="mt-2 rounded-lg bg-cyan-500 px-3 py-1 text-[11px] font-semibold text-slate-900 disabled:opacity-50"
        >
          {savingNotes ? 'Salvando...' : 'Salvar notas'}
        </button>
      </Section>
    </div>
  )
}
