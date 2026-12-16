import { AlertTriangle, Clock, Sparkles, UserCheck } from 'lucide-react'
import type { Card } from '../types'
import { PILLARS, SQUADS, THEMES, WORK_TYPES, elapsed, fmtDate, monthLabel, splitValues } from '../labels'
import { MaturityBadge } from './MaturityBadge'

interface Props {
  card: Card
  onOpen: (card: Card) => void
  onDragStart: (card: Card) => void
  onMove: (card: Card, dir: -1 | 1) => void
  votes: number
}

export function CardTile({ card, onOpen, onDragStart, onMove, votes }: Props) {
  const missing = card.missing.length
  return (
    <div
      draggable
      onDragStart={() => onDragStart(card)}
      onClick={() => onOpen(card)}
      className="group cursor-pointer rounded-xl border border-line bg-panel2 p-3 shadow-sm transition hover:border-cyan-500/50"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold leading-snug text-cyan-300 underline decoration-cyan-500/40 underline-offset-2 group-hover:text-cyan-200">
          {card.title || '(sem título)'} <span className="no-underline">→</span>
        </h3>
        <span className="shrink-0 rounded-md bg-cyan-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-cyan-300">
          {card.score.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
        </span>
      </div>
      <p className="mt-1 text-[11px] text-slate-400">Toque para abrir e tratar</p>
      <div className="mt-1.5 flex items-center gap-2">
        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">{card.traceCode}</span>
        {votes > 0 && (
          <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] text-violet-300">{votes} voto(s)</span>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <MaturityBadge level={card.maturity} />
      </div>

      {card.aiImportedAt && (
        <div className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-300">
          <Sparkles size={11} /> Refinado com IA · {fmtDate(card.aiImportedAt)}
          {card.aiEditedAfter ? ' · editado depois' : ''}
        </div>
      )}

      {card.lastRefinedBy && (
        <div className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] text-cyan-300">
          <UserCheck size={11} /> Refinado por {card.lastRefinedBy} · {fmtDate(card.lastRefinedAt)}
        </div>
      )}

      {card.claimedByName && (
        <div className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-300">
          <Clock size={11} /> Em tratamento por {card.claimedByName} · {elapsed(card.claimedAt)}
        </div>
      )}

      <div className="mt-2 flex flex-wrap gap-1">
        {card.pillar && (
          <span className="rounded-full border border-slate-600 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
            {PILLARS[card.pillar]}
          </span>
        )}
        {card.theme && (
          <span className="rounded-full border border-slate-600 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
            {THEMES[card.theme]}
          </span>
        )}
        {card.workType && (
          <span className="rounded-full border border-slate-600 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
            {WORK_TYPES[card.workType]}
          </span>
        )}
        <span className="rounded-full border border-slate-600 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
          Squad {SQUADS[card.squad] || 'A definir'}
        </span>
      </div>

      {missing > 0 && (
        <div className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-300">
          <div className="flex items-center gap-1 font-medium">
            <AlertTriangle size={11} /> Falta{missing > 1 ? 'm' : ''} {missing} item{missing > 1 ? '(ns)' : ''} pra 4/4
          </div>
          <div className="mt-0.5 line-clamp-2 text-amber-200/80">
            {card.missing.slice(0, 3).map((m) => m.label).join(' · ')}
          </div>
        </div>
      )}

      {card.problem && <p className="mt-2 line-clamp-3 text-[11px] leading-relaxed text-slate-400">{card.problem}</p>}

      {card.notes && <p className="mt-1.5 line-clamp-2 text-[11px] italic text-slate-500">{card.notes}</p>}

      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-500">
        {card.size && <span>Tamanho {card.size}</span>}
        {card.month && <span>{monthLabel(card.month)}</span>}
        {card.impact && card.urgency && card.effort && (
          <span>
            I{card.impact}·U{card.urgency}·E{card.effort}
          </span>
        )}
        {card.responsible && <span>Resp.: {card.responsible}</span>}
      </div>

      {card.noDependency ? (
        <div className="mt-1 text-[10px] text-slate-500">Sem dependência</div>
      ) : (
        splitValues(card.depWho).length > 0 && (
          <div className="mt-1 text-[10px] text-slate-500">Depende de {splitValues(card.depWho).join(', ')}</div>
        )
      )}
      {card.decisionPending && (
        <div className="mt-1 text-[10px] text-amber-400/80">Decisão: {card.decisionPending}</div>
      )}

      <div className="mt-2 flex items-center justify-between border-t border-line pt-2">
        <button
          onClick={(e) => {
            e.stopPropagation()
            onOpen(card)
          }}
          className="text-[11px] font-medium text-cyan-400 hover:text-cyan-300"
        >
          Abrir e tratar →
        </button>
        <div className="flex gap-1">
          <button
            onClick={(e) => {
              e.stopPropagation()
              onMove(card, -1)
            }}
            className="rounded border border-line px-1.5 text-[11px] text-slate-400 hover:bg-slate-800"
            title="Mover para coluna anterior"
          >
            ←
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              onMove(card, 1)
            }}
            className="rounded border border-line px-1.5 text-[11px] text-slate-400 hover:bg-slate-800"
            title="Mover para próxima coluna"
          >
            →
          </button>
        </div>
      </div>
    </div>
  )
}
