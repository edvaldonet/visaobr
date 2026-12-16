import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Layers, Plus, Sparkles, Trash2, Upload, Users } from 'lucide-react'
import type { AppState, Card } from './types'
import { api } from './api'
import { Kanban } from './components/Kanban'
import { CardModal } from './components/CardModal'
import { BatchImport } from './components/BatchImport'
import { Duplicates } from './components/Duplicates'
import { PreviewQ1 } from './components/PreviewQ1'
import { Team } from './components/Team'

type Tab = 'painel' | 'equipe' | 'duplicadas' | 'previa'

interface Toast {
  id: number
  msg: string
  kind: 'info' | 'warn' | 'error'
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null)
  const [tab, setTab] = useState<Tab>('painel')
  const [currentUser, setCurrentUser] = useState<string>(() => localStorage.getItem('bigroom-user') || '')
  const [openCardId, setOpenCardId] = useState<number | null>(null)
  const [showImport, setShowImport] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [connected, setConnected] = useState(false)
  const [quarter, setQuarter] = useState('Q1')
  const [year, setYear] = useState('2027')
  const toastId = useRef(0)

  const toast = useCallback((msg: string, kind: 'info' | 'warn' | 'error' = 'info') => {
    const id = ++toastId.current
    setToasts((t) => [...t, { id, msg, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500)
  }, [])

  const refresh = useCallback(async (q?: string) => {
    try {
      const s = await api.state(q || quarter)
      setState(s)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }, [toast, quarter])

  useEffect(() => {
    refresh()
  }, [refresh])

  useEffect(() => {
    if (state?.settings?.quarter) setQuarter(state.settings.quarter)
    if (state?.settings?.year) setYear(state.settings.year)
  }, [state?.settings?.quarter, state?.settings?.year])

  const changeQuarter = async (q: string) => {
    setQuarter(q)
    try {
      await api.putSettings({ quarter: q })
      await refresh(q)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  useEffect(() => {
    localStorage.setItem('bigroom-user', currentUser)
  }, [currentUser])

  // SSE with 2s polling fallback
  useEffect(() => {
    let es: EventSource | null = null
    let poll: number | null = null
    let closed = false

    const startPolling = () => {
      if (poll == null) poll = window.setInterval(refresh, 2000)
    }
    const stopPolling = () => {
      if (poll != null) {
        clearInterval(poll)
        poll = null
      }
    }

    try {
      es = new EventSource('/api/stream')
      es.onopen = () => {
        setConnected(true)
        stopPolling()
      }
      es.addEventListener('update', () => refresh())
      es.onerror = () => {
        setConnected(false)
        startPolling()
      }
    } catch {
      startPolling()
    }
    return () => {
      closed = true
      es?.close()
      stopPolling()
      void closed
    }
  }, [refresh])

  const openCard = state?.cards.find((c) => c.id === openCardId) || null

  const moveCard = async (card: Card, stage: string) => {
    try {
      const res = await api.moveCard(card.id, stage, currentUser || null)
      if (res.warning) toast(res.warning, 'warn')
      refresh()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  const newCard = async () => {
    try {
      const card = await api.createCard({ title: 'Novo card', stage: 'ideias', actor: currentUser || null, quarter })
      setOpenCardId(card.id)
      refresh()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  const deleteExamples = async () => {
    if (!confirm('Apagar todos os cards de exemplo? Cards reais não são afetados.')) return
    try {
      const res = await api.deleteExamples(currentUser || null)
      toast(`${res.deleted} card(s) de exemplo excluído(s)`)
      refresh()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  if (!state) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-400">
        Carregando painel...
      </div>
    )
  }

  const stats = state.stats

  return (
    <div className="min-h-full bg-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-panel/95 backdrop-blur">
        <div className="mx-auto max-w-[1600px] px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers size={18} className="text-cyan-400" />
              <h1 className="text-sm font-semibold text-slate-100">VisãoBR</h1>
              <select
                value={quarter}
                onChange={(e) => changeQuarter(e.target.value)}
                className="rounded-lg border border-line bg-panel2 px-2 py-1 text-xs text-slate-100 outline-none focus:border-cyan-500"
                title="Trimestre do planejamento"
              >
                {['Q1', 'Q2', 'Q3', 'Q4'].map((q) => (
                  <option key={q} value={q}>
                    {q} de {year}
                  </option>
                ))}
              </select>
              <span
                className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-amber-400'}`}
                title={connected ? 'Tempo real conectado' : 'Polling a cada 2s'}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
                Tratando agora:
                <select
                  value={currentUser}
                  onChange={(e) => setCurrentUser(e.target.value)}
                  className="rounded-lg border border-line bg-panel2 px-2 py-1 text-xs text-slate-100 outline-none focus:border-cyan-500"
                >
                  <option value="">— quem é você? —</option>
                  {state.participants.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                onClick={() => setShowImport(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
              >
                <Upload size={13} /> Ideias em lote
              </button>
              <button
                onClick={newCard}
                className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-2.5 py-1.5 text-xs font-semibold text-slate-900 hover:bg-cyan-400"
              >
                <Plus size={13} /> Card
              </button>
            </div>
          </div>

          <nav className="mt-2 flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: 'painel', label: 'Painel', icon: <Layers size={13} /> },
                { key: 'equipe', label: `Equipe ${stats.inTreatment} em tratamento`, icon: <Users size={13} /> },
                { key: 'duplicadas', label: 'Duplicadas', icon: <Sparkles size={13} /> },
                { key: 'previa', label: `Prévia ${quarter} ${stats.inCut} no corte`, icon: <CheckCircle2 size={13} /> },
              ] as { key: Tab; label: string; icon: ReactNode }[]
            ).map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-medium ${
                  tab === t.key
                    ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300'
                    : 'border-line bg-panel2 text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.icon} {t.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] space-y-3 px-3 py-3">
        {stats.examples > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
            <span>
              <strong>{stats.examples} cards de exemplo</strong> no painel — não são ideias reais do time. Apaga quando
              for colar as suas.
            </span>
            <button
              onClick={deleteExamples}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/50 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20"
            >
              <Trash2 size={12} /> Apagar exemplos
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line bg-panel px-3 py-2 text-[11px] text-slate-400">
          <span>
            <strong className="text-slate-200">{stats.imported}</strong> importada(s) ·{' '}
            <strong className="text-slate-200">{stats.active}</strong> ativa(s) ·{' '}
            <strong className="text-slate-200">{stats.consolidated}</strong> consolidada(s) ·{' '}
            <strong className="text-slate-200">{stats.total}</strong> no total rastreável ·{' '}
            <span className="text-violet-300">✦ {stats.aiRefined} refinada(s) com IA</span>
          </span>
          <span className="text-slate-500">
            Nenhuma ideia é excluída: duplicada entra sinalizada e consolidação guarda o histórico.
          </span>
        </div>

        {tab === 'painel' && (
          <Kanban
            cards={state.cards}
            votes={state.votes}
            quarter={quarter}
            year={year}
            onOpen={(c) => setOpenCardId(c.id)}
            onMove={moveCard}
            onNew={newCard}
          />
        )}
        {tab === 'equipe' && (
          <Team
            state={state}
            currentUser={currentUser}
            quarter={quarter}
            onOpenCard={(c) => setOpenCardId(c.id)}
            onRefresh={refresh}
            onToast={toast}
          />
        )}
        {tab === 'duplicadas' && (
          <Duplicates cards={state.cards} currentUser={currentUser} quarter={quarter} onRefresh={() => refresh()} onToast={toast} />
        )}
        {tab === 'previa' && (
          <PreviewQ1 state={state} currentUser={currentUser} onRefresh={refresh} onToast={toast} />
        )}
      </main>

      {openCard && (
        <CardModal
          card={openCard}
          activity={state.activity}
          participants={state.participants}
          currentUser={currentUser}
          quarter={quarter}
          year={year}
          onClose={() => setOpenCardId(null)}
          onRefresh={refresh}
          onToast={toast}
        />
      )}

      {showImport && (
        <BatchImport
          currentUser={currentUser}
          quarter={quarter}
          onClose={() => setShowImport(false)}
          onDone={() => refresh()}
          onToast={toast}
        />
      )}

      <div className="pointer-events-none fixed bottom-3 right-3 z-[60] flex w-80 flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] shadow-lg ${
              t.kind === 'error'
                ? 'border-red-500/50 bg-red-950/90 text-red-200'
                : t.kind === 'warn'
                  ? 'border-amber-500/50 bg-amber-950/90 text-amber-200'
                  : 'border-cyan-500/40 bg-slate-900/95 text-slate-200'
            }`}
          >
            {t.kind === 'warn' || t.kind === 'error' ? <AlertTriangle size={14} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-cyan-400" />}
            <span>{t.msg}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
