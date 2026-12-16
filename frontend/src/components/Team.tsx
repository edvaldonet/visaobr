import { useEffect, useMemo, useState } from 'react'
import { Clock, Copy, Play, Square, Trophy, Users, Vote } from 'lucide-react'
import type { AppState, Card } from '../types'
import { api } from '../api'
import { MATURITY_NAMES, PARTICIPANT_COLORS, elapsed, fmtDateTime, initials } from '../labels'

interface Props {
  state: AppState
  currentUser: string
  quarter: string
  onOpenCard: (card: Card) => void
  onRefresh: () => void
  onToast: (msg: string, kind?: 'info' | 'warn' | 'error') => void
}

export function Team({ state, currentUser, quarter, onOpenCard, onRefresh, onToast }: Props) {
  const [roundName, setRoundName] = useState('Rodada de refinamento')
  const [targetMinutes, setTargetMinutes] = useState(25)
  const [goal, setGoal] = useState(5)
  const [now, setNow] = useState(Date.now())
  const [voteName, setVoteName] = useState(currentUser)

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const active = state.cards.filter((c) => c.status !== 'consolidated')
  const claimed = active.filter((c) => c.claimedByName)
  const currentRound = state.rounds.find((r) => !r.finished_at)

  const voteCount = useMemo(() => {
    const map: Record<number, number> = {}
    for (const v of state.votes) map[v.card_id] = (map[v.card_id] || 0) + 1
    return map
  }, [state.votes])

  const votesByParticipant = useMemo(() => {
    const map: Record<number, number> = {}
    for (const v of state.votes) map[v.participant_id] = (map[v.participant_id] || 0) + 1
    return map
  }, [state.votes])

  const ranking = useMemo(
    () =>
      active
        .filter((c) => c.stage === 'pronto' || c.maturity === 4)
        .sort((a, b) => (voteCount[b.id] || 0) - (voteCount[a.id] || 0) || b.score - a.score),
    [active, voteCount],
  )

  const participation = useMemo(() => {
    const map: Record<string, number> = {}
    for (const a of state.activity) {
      if (a.participant_name) map[a.participant_name] = (map[a.participant_name] || 0) + 1
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1])
  }, [state.activity])

  const maturityCounts = [0, 1, 2, 3, 4].map((m) => active.filter((c) => c.maturity === m).length)

  const startRound = async () => {
    try {
      await api.createRound(roundName, targetMinutes, goal, quarter)
      onToast('Rodada iniciada')
      onRefresh()
    } catch (e) {
      onToast((e as Error).message, 'error')
    }
  }

  const finishRound = async () => {
    if (!currentRound) return
    try {
      await api.finishRound(currentRound.id)
      onToast('Rodada encerrada')
      onRefresh()
    } catch (e) {
      onToast((e as Error).message, 'error')
    }
  }

  const doVote = async (cardId: number) => {
    const name = (voteName || currentUser).trim()
    if (!name) {
      onToast('Selecione seu nome em "Tratando agora" para votar', 'warn')
      return
    }
    try {
      const res = await api.vote(name, cardId, currentRound?.id ?? null)
      onToast(`Voto registrado (${res.votesUsed}/5)`)
      onRefresh()
    } catch (e) {
      onToast((e as Error).message, 'error')
    }
  }

  const bossSummary = () => {
    const lines: string[] = []
    lines.push('# Resumo pro chefe — Planejamento Q1 2027')
    lines.push('')
    lines.push(`Ativos: ${state.stats.active} · Consolidados: ${state.stats.consolidated} · Total rastreável: ${state.stats.total} · Refinados com IA: ${state.stats.aiRefined}`)
    lines.push('')
    lines.push('## Maturidade')
    maturityCounts.forEach((n, i) => lines.push(`- ${i}/4 ${MATURITY_NAMES[i]}: ${n}`))
    lines.push('')
    lines.push('## Quem está tratando o quê')
    claimed.forEach((c) => lines.push(`- ${c.traceCode} ${c.title} — ${c.claimedByName} (${elapsed(c.claimedAt)})`))
    if (claimed.length === 0) lines.push('- Ninguém com card em tratamento agora.')
    lines.push('')
    lines.push('## Corte atual (ranking por votos e nota)')
    ranking.forEach((c) => lines.push(`- ${c.traceCode} ${c.title} — ${voteCount[c.id] || 0} voto(s) · nota ${c.score.toFixed(1)}`))
    lines.push('')
    lines.push('## Participação')
    participation.forEach(([name, n]) => lines.push(`- ${name}: ${n} ação(ões)`))
    return lines.join('\n')
  }

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(bossSummary())
      onToast('Resumo copiado para a área de transferência')
    } catch {
      onToast('Não foi possível copiar', 'error')
    }
  }

  const remaining = currentRound
    ? Math.max(0, currentRound.target_minutes * 60 - Math.floor((now - new Date(currentRound.started_at).getTime()) / 1000))
    : 0
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0')
  const ss = String(remaining % 60).padStart(2, '0')

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div className="rounded-xl border border-line bg-panel p-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Users size={16} /> Equipe · {claimed.length} em tratamento
          </h2>
          <div className="mt-2 space-y-1.5">
            {claimed.length === 0 && <p className="text-[11px] text-slate-500">Ninguém tratando card agora.</p>}
            {claimed.map((c) => (
              <button
                key={c.id}
                onClick={() => onOpenCard(c)}
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-left text-[11px] hover:border-cyan-500/50"
              >
                <span>
                  <span className="font-mono text-slate-500">{c.traceCode}</span>{' '}
                  <span className="text-slate-200">{c.title}</span>
                </span>
                <span className="shrink-0 text-amber-300">
                  {c.claimedByName} · {elapsed(c.claimedAt)}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-line bg-panel p-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Clock size={16} /> Rodada
          </h2>
          {currentRound ? (
            <div className="mt-2">
              <p className="text-xs text-slate-200">{currentRound.name}</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-cyan-300">
                {mm}:{ss}
              </p>
              <p className="text-[11px] text-slate-500">
                Meta: {currentRound.goal_cards_out_of_low_maturity} cards saindo de 0/4–1/4 · iniciada {fmtDateTime(currentRound.started_at)}
              </p>
              <button
                onClick={finishRound}
                className="mt-2 inline-flex items-center gap-1 rounded-lg bg-red-500/80 px-2.5 py-1 text-[11px] font-semibold text-white"
              >
                <Square size={12} /> Encerrar rodada
              </button>
            </div>
          ) : (
            <div className="mt-2 space-y-2">
              <input
                value={roundName}
                onChange={(e) => setRoundName(e.target.value)}
                className="w-full rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-500"
              />
              <div className="flex gap-2">
                <label className="flex-1 text-[11px] text-slate-400">
                  Duração (min)
                  <input
                    type="number"
                    value={targetMinutes}
                    onChange={(e) => setTargetMinutes(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-line bg-panel2 px-2 py-1 text-xs text-slate-100"
                  />
                </label>
                <label className="flex-1 text-[11px] text-slate-400">
                  Meta de cards
                  <input
                    type="number"
                    value={goal}
                    onChange={(e) => setGoal(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-line bg-panel2 px-2 py-1 text-xs text-slate-100"
                  />
                </label>
              </div>
              <button
                onClick={startRound}
                className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-2.5 py-1 text-[11px] font-semibold text-slate-900"
              >
                <Play size={12} /> Iniciar rodada
              </button>
            </div>
          )}
          {state.rounds.filter((r) => r.finished_at).length > 0 && (
            <div className="mt-3 border-t border-line pt-2">
              <p className="text-[11px] font-medium text-slate-400">Rodadas encerradas</p>
              {state.rounds
                .filter((r) => r.finished_at)
                .slice(0, 3)
                .map((r) => {
                  let summary = ''
                  try {
                    const s = JSON.parse(r.summary || '{}')
                    summary = `${s.treated ?? 0} card(s) tratado(s) · ${(s.participants || []).join(', ') || 'sem participantes'}`
                  } catch {
                    summary = r.summary || ''
                  }
                  return (
                    <p key={r.id} className="mt-1 text-[11px] text-slate-500">
                      {r.name}: {summary}
                    </p>
                  )
                })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-line bg-panel p-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Trophy size={16} /> Placar de maturidade
          </h2>
          <div className="mt-2 space-y-1">
            {maturityCounts.map((n, i) => (
              <div key={i} className="flex items-center gap-2 text-[11px]">
                <span className="w-28 text-slate-400">
                  {i}/4 {MATURITY_NAMES[i]}
                </span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-cyan-400"
                    style={{ width: `${active.length ? (n / active.length) * 100 : 0}%` }}
                  />
                </div>
                <span className="w-5 text-right text-slate-300">{n}</span>
              </div>
            ))}
          </div>
          <button
            onClick={copySummary}
            className="mt-3 inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
          >
            <Copy size={12} /> Copiar resumo pro chefe
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-line bg-panel p-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Vote size={16} /> Votação (5 votos por pessoa)
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              value={voteName}
              onChange={(e) => setVoteName(e.target.value)}
              placeholder="Seu nome"
              className="w-40 rounded-lg border border-line bg-panel2 px-2.5 py-1 text-xs text-slate-100 outline-none focus:border-cyan-500"
            />
            <span className="text-[11px] text-slate-500">
              {state.participants.find((p) => p.name === voteName)
                ? `${votesByParticipant[state.participants.find((p) => p.name === voteName)!.id] || 0}/5 votos usados`
                : '0/5 votos usados'}
            </span>
          </div>
          <div className="mt-2 space-y-1.5">
            {ranking.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-[11px]">
                <span>
                  <span className="font-mono text-slate-500">{c.traceCode}</span>{' '}
                  <span className="text-slate-200">{c.title}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-violet-300">{voteCount[c.id] || 0} voto(s)</span>
                  <button
                    onClick={() => doVote(c.id)}
                    className="rounded-lg bg-violet-500 px-2 py-0.5 text-[10px] font-semibold text-slate-900"
                  >
                    Votar
                  </button>
                </span>
              </div>
            ))}
            {ranking.length === 0 && <p className="text-[11px] text-slate-500">Nenhum candidato no corte ainda.</p>}
          </div>
        </div>

        <div className="rounded-xl border border-line bg-panel p-3">
          <h2 className="text-sm font-semibold text-slate-100">Participação e atividade recente</h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {state.participants.map((p) => (
              <span
                key={p.id}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${
                  PARTICIPANT_COLORS[p.color_index % PARTICIPANT_COLORS.length]
                }`}
              >
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-black/30 text-[9px] font-bold">
                  {initials(p.name)}
                </span>
                {p.name} · {participation.find(([n]) => n === p.name)?.[1] || 0}
              </span>
            ))}
          </div>
          <div className="mt-3 max-h-56 space-y-1 overflow-y-auto">
            {state.activity.slice(0, 30).map((a) => (
              <p key={a.id} className="text-[11px] text-slate-400">
                <span className="font-mono text-slate-600">{fmtDateTime(a.created_at)}</span>{' '}
                <span className="text-slate-300">{a.participant_name || 'Sem nome informado'}</span> {a.detail}
              </p>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
