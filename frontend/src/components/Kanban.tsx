import { useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import type { Card, Vote } from '../types'
import { MONTHS, PILLARS, QUARTERS, SQUADS, STAGES, THEMES, WORK_TYPES, monthLabel } from '../labels'
import { CardTile } from './CardTile'

interface Props {
  cards: Card[]
  votes: Vote[]
  quarter: string
  year: string
  onOpen: (card: Card) => void
  onMove: (card: Card, stage: string) => void
  onNew: () => void
}

export function Kanban({ cards, votes, quarter, year, onOpen, onMove, onNew }: Props) {
  const [query, setQuery] = useState('')
  const [pillar, setPillar] = useState('')
  const [theme, setTheme] = useState('')
  const [workType, setWorkType] = useState('')
  const [squad, setSquad] = useState('')
  const [month, setMonth] = useState('')
  const [treatment, setTreatment] = useState('')
  const [sort, setSort] = useState('score')
  const [dragId, setDragId] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState<string | null>(null)

  const voteCount = useMemo(() => {
    const map: Record<number, number> = {}
    for (const v of votes) map[v.card_id] = (map[v.card_id] || 0) + 1
    return map
  }, [votes])

  const active = useMemo(() => cards.filter((c) => c.status !== 'consolidated'), [cards])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = active.filter((c) => {
      if (q) {
        const hay = `${c.traceCode} ${c.title} ${c.problem} ${c.squad} ${c.responsible}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (pillar && c.pillar !== pillar) return false
      if (theme && c.theme !== theme) return false
      if (workType && c.workType !== workType) return false
      if (squad && c.squad !== squad) return false
      if (month && c.month !== month) return false
      if (treatment === 'claimed' && !c.claimedByName) return false
      if (treatment === 'free' && c.claimedByName) return false
      return true
    })
    list = [...list].sort((a, b) => {
      if (sort === 'score') return b.score - a.score || (voteCount[b.id] || 0) - (voteCount[a.id] || 0)
      if (sort === 'maturity') return b.maturity - a.maturity
      if (sort === 'title') return a.title.localeCompare(b.title)
      return a.traceCode.localeCompare(b.traceCode)
    })
    return list
  }, [active, query, pillar, theme, workType, squad, month, treatment, sort, voteCount])

  const selectCls =
    'rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-cyan-500'

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={14} className="absolute left-2.5 top-2.5 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar título, problema, squad, responsável ou ID"
            className="w-full rounded-lg border border-line bg-panel2 py-1.5 pl-8 pr-3 text-xs text-slate-200 outline-none focus:border-cyan-500"
          />
        </div>
        <select value={pillar} onChange={(e) => setPillar(e.target.value)} className={selectCls}>
          <option value="">Pilar: Todos</option>
          {Object.entries(PILLARS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select value={theme} onChange={(e) => setTheme(e.target.value)} className={selectCls}>
          <option value="">Tema: Todos</option>
          {Object.entries(THEMES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select value={workType} onChange={(e) => setWorkType(e.target.value)} className={selectCls}>
          <option value="">Tipo: Todos</option>
          {Object.entries(WORK_TYPES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select value={squad} onChange={(e) => setSquad(e.target.value)} className={selectCls}>
          <option value="">Squad: Todos</option>
          {Object.entries(SQUADS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select value={month} onChange={(e) => setMonth(e.target.value)} className={selectCls}>
          <option value="">Mês: Todos</option>
          {(QUARTERS[quarter] || QUARTERS.Q1).map((k) => (
            <option key={k} value={k}>
              {monthLabel(k, year)}
            </option>
          ))}
        </select>
        <select value={treatment} onChange={(e) => setTreatment(e.target.value)} className={selectCls}>
          <option value="">Tratamento: Todos</option>
          <option value="claimed">Em tratamento</option>
          <option value="free">Livres</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className={selectCls}>
          <option value="score">Ordenar: Maior nota</option>
          <option value="maturity">Maturidade</option>
          <option value="title">Título</option>
          <option value="id">ID</option>
        </select>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-4">
        {STAGES.map((stage) => {
          const list = filtered.filter((c) => c.stage === stage.key)
          return (
            <div
              key={stage.key}
              onDragOver={(e) => {
                e.preventDefault()
                setDragOver(stage.key)
              }}
              onDragLeave={() => setDragOver((s) => (s === stage.key ? null : s))}
              onDrop={() => {
                if (dragId != null) {
                  const card = cards.find((c) => c.id === dragId)
                  if (card && card.stage !== stage.key) onMove(card, stage.key)
                }
                setDragId(null)
                setDragOver(null)
              }}
              className={`flex w-[270px] shrink-0 flex-col rounded-xl border bg-panel/60 p-2 ${
                dragOver === stage.key ? 'border-cyan-500' : 'border-line'
              }`}
            >
              <div className="mb-2 px-1">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-slate-200">{stage.label}</h2>
                  <span className="rounded bg-slate-800 px-1.5 text-[11px] text-slate-400">{list.length}</span>
                </div>
                <p className="mt-0.5 text-[10px] text-slate-500">{stage.hint}</p>
              </div>
              <div className="flex flex-1 flex-col gap-2">
                {list.map((card) => (
                  <CardTile
                    key={card.id}
                    card={card}
                    votes={voteCount[card.id] || 0}
                    onOpen={onOpen}
                    onDragStart={(c) => setDragId(c.id)}
                    onMove={(c, dir) => {
                      const idx = STAGES.findIndex((s) => s.key === c.stage)
                      const next = STAGES[idx + dir]
                      if (next) onMove(c, next.key)
                    }}
                  />
                ))}
                {list.length === 0 && (
                  <div className="rounded-lg border border-dashed border-line p-3 text-center text-[11px] text-slate-500">
                    Vazia por enquanto.
                  </div>
                )}
                <button
                  onClick={onNew}
                  className="mt-1 flex items-center justify-center gap-1 rounded-lg border border-dashed border-line py-1.5 text-[11px] text-slate-400 hover:border-cyan-500/50 hover:text-cyan-300"
                >
                  <Plus size={12} /> Card aqui
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
