import { useEffect, useState } from 'react'
import { GitMerge, Undo2 } from 'lucide-react'
import type { Card } from '../types'
import { api } from '../api'

interface Props {
  cards: Card[]
  currentUser: string
  quarter: string
  onRefresh: () => void
  onToast: (msg: string, kind?: 'info' | 'warn' | 'error') => void
}

export function Duplicates({ cards, currentUser, quarter, onRefresh, onToast }: Props) {
  const [threshold, setThreshold] = useState(60)
  const [groups, setGroups] = useState<{ cards: Card[]; similarity: number }[]>([])
  const [primary, setPrimary] = useState<Record<number, number>>({})
  const [consolidatedTitle, setConsolidatedTitle] = useState<Record<number, string>>({})
  const [loading, setLoading] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const res = await api.duplicates(threshold / 100, quarter)
      setGroups(res.groups)
    } catch (e) {
      onToast((e as Error).message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [threshold])

  const consolidated = cards.filter((c) => c.status === 'consolidated')

  const confirmGroup = async (group: { cards: Card[]; similarity: number }, idx: number) => {
    const primaryId = primary[idx] ?? group.cards[0].id
    const dupIds = group.cards.filter((c) => c.id !== primaryId).map((c) => c.id)
    try {
      await api.consolidate(primaryId, dupIds, currentUser || null, consolidatedTitle[idx] || undefined)
      onToast('Grupo consolidado')
      onRefresh()
      load()
    } catch (e) {
      onToast((e as Error).message, 'error')
    }
  }

  const undo = async (card: Card) => {
    try {
      await api.undoConsolidate(card.id, currentUser || null)
      onToast('Consolidação desfeita')
      onRefresh()
      load()
    } catch (e) {
      onToast((e as Error).message, 'error')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel p-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <GitMerge size={16} /> Duplicadas
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Semelhança por normalização (sem acento/caixa/pontuação) + Jaccard sobre tokens. Consolidadas saem do
            Kanban ativo, mas continuam no total rastreável.
          </p>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          Limiar
          <input
            type="range"
            min={30}
            max={95}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="accent-cyan-500"
          />
          <span className="w-10 text-right font-mono text-cyan-300">{threshold}%</span>
        </div>
      </div>

      {loading && <p className="text-xs text-slate-500">Analisando...</p>}
      {!loading && groups.length === 0 && (
        <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-slate-500">
          Nenhum grupo de duplicadas acima de {threshold}%.
        </div>
      )}

      {groups.map((g, idx) => (
        <div key={idx} className="rounded-xl border border-line bg-panel p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">Grupo {idx + 1}</span>
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-300">
              {g.similarity}% de semelhança
            </span>
          </div>
          <div className="space-y-1.5">
            {g.cards.map((c) => (
              <label
                key={c.id}
                className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                  (primary[idx] ?? g.cards[0].id) === c.id
                    ? 'border-cyan-500/60 bg-cyan-500/10'
                    : 'border-line bg-panel2'
                }`}
              >
                <input
                  type="radio"
                  name={`primary-${idx}`}
                  checked={(primary[idx] ?? g.cards[0].id) === c.id}
                  onChange={() => setPrimary((p) => ({ ...p, [idx]: c.id }))}
                  className="mt-0.5 accent-cyan-500"
                />
                <span className="flex-1">
                  <span className="font-mono text-[10px] text-slate-500">{c.traceCode}</span>{' '}
                  <span className="text-slate-200">{c.title}</span>
                  {c.problem && <span className="block text-[11px] text-slate-500">{c.problem}</span>}
                </span>
              </label>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              value={consolidatedTitle[idx] || ''}
              onChange={(e) => setConsolidatedTitle((t) => ({ ...t, [idx]: e.target.value }))}
              placeholder="Título consolidado (opcional)"
              className="flex-1 rounded-lg border border-line bg-panel2 px-2.5 py-1 text-[11px] text-slate-100 outline-none focus:border-cyan-500"
            />
            <button
              onClick={() => confirmGroup(g, idx)}
              className="rounded-lg bg-cyan-500 px-3 py-1 text-[11px] font-semibold text-slate-900 hover:bg-cyan-400"
            >
              Consolidar grupo
            </button>
          </div>
        </div>
      ))}

      {consolidated.length > 0 && (
        <div className="rounded-xl border border-line bg-panel p-3">
          <h3 className="mb-2 text-xs font-semibold text-slate-200">Consolidadas ({consolidated.length})</h3>
          <div className="space-y-1.5">
            {consolidated.map((c) => {
              const target = cards.find((x) => x.id === c.consolidatedIntoId)
              return (
                <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-xs">
                  <span>
                    <span className="font-mono text-[10px] text-slate-500">{c.traceCode}</span>{' '}
                    <span className="text-slate-300">{c.title}</span>{' '}
                    <span className="text-amber-300">→ Consolidada em {target?.traceCode || '—'}</span>
                  </span>
                  <button
                    onClick={() => undo(c)}
                    className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800"
                  >
                    <Undo2 size={12} /> Desfazer
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
