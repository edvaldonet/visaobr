import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  History,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react'
import type { Activity, Card, JiraStory, Participant } from '../types'
import { api } from '../api'
import {
  MATURITY_NAMES,
  MONTHS,
  PILLARS,
  QUARTERS,
  SIZES,
  SQUADS,
  STAGES,
  THEMES,
  WORK_TYPES,
  elapsed,
  fmtDate,
  fmtDateTime,
  monthLabel,
  splitValues,
} from '../labels'
import { MaturityBadge } from './MaturityBadge'

interface Props {
  card: Card
  activity: Activity[]
  participants: Participant[]
  currentUser: string
  quarter: string
  year: string
  onClose: () => void
  onRefresh: () => void
  onToast: (msg: string, kind?: 'info' | 'warn' | 'error') => void
}

const FIELD_KEYS: Record<string, string> = {
  problem: 'problem',
  theme: 'theme',
  expectedResult: 'expectedResult',
  notes_iu: 'impact',
  pillar: 'pillar',
  workType: 'workType',
  size: 'size',
  smallestDelivery: 'smallestDelivery',
  month: 'month',
  squad: 'squad',
  dependency: 'depWho',
  risks: 'risks',
  decision: 'decisionPending',
}

const REFINE_FIELDS: { key: keyof Card; label: string }[] = [
  { key: 'title', label: 'Título' },
  { key: 'problem', label: 'Problema' },
  { key: 'expectedResult', label: 'Resultado esperado' },
  { key: 'smallestDelivery', label: 'Menor entrega' },
  { key: 'pillar', label: 'Pilar' },
  { key: 'theme', label: 'Tema' },
  { key: 'workType', label: 'Tipo de trabalho' },
  { key: 'size', label: 'Tamanho' },
  { key: 'month', label: 'Mês alvo' },
  { key: 'squad', label: 'Squad' },
  { key: 'responsible', label: 'Responsável por tocar' },
  { key: 'impact', label: 'Impacto' },
  { key: 'urgency', label: 'Urgência' },
  { key: 'effort', label: 'Esforço' },
  { key: 'scoreJustification', label: 'Justificativa das notas' },
  { key: 'doneCriteria', label: 'Critérios de pronto (fase Jira)' },
  { key: 'depWho', label: 'Depende de quem' },
  { key: 'depWhat', label: 'O quê' },
  { key: 'depWhen', label: 'Pra quando' },
  { key: 'depPlanB', label: 'Plano B' },
  { key: 'noDependency', label: 'Sem dependência' },
  { key: 'risks', label: 'Riscos' },
  { key: 'noRisks', label: 'Sem riscos conhecidos' },
  { key: 'decisionPending', label: 'Decisão pendente' },
  { key: 'noDecisionPending', label: 'Sem decisão pendente' },
  { key: 'openQuestions', label: 'Perguntas abertas' },
  { key: 'notes', label: 'Notas' },
]


function computeMaturityPreview(base: Card, parsed: Record<string, unknown>, selected: Record<string, boolean>): number {
  const merged: Record<string, unknown> = { ...base }
  for (const [k, v] of Object.entries(parsed)) {
    if (selected[k]) merged[k] = v
  }
  const filled = (v: unknown) => v !== null && v !== undefined && (typeof v !== 'string' || v.trim() !== '')
  const has = (k: string) => filled(merged[k])
  const notesIu = has('impact') && has('urgency') && has('effort')
  const squadOk = merged.squad === 'produtos' || merged.squad === 'servicos'
  const depOk = !!merged.noDependency || has('depWho') || has('depWhat') || has('depWhen') || has('depPlanB')
  const risksOk = !!merged.noRisks || has('risks')
  const decisionOk = !!merged.noDecisionPending || has('decisionPending')
  const all = has('problem') && has('pillar') && has('theme') && has('workType') && has('expectedResult') &&
    has('size') && notesIu && has('smallestDelivery') && has('month') && squadOk && depOk && risksOk && decisionOk
  if (all) return 4
  if (has('problem') && has('pillar') && has('theme') && has('workType') && has('expectedResult') && has('size') && notesIu) return 3
  if (has('pillar') && has('theme') && has('workType')) return 2
  if (has('problem')) return 1
  return 0
}

const ENUM_LABELS: Record<string, Record<string, string>> = {
  pillar: PILLARS,
  theme: THEMES,
  workType: WORK_TYPES,
  size: SIZES,
  month: MONTHS,
  squad: SQUADS,
  stage: Object.fromEntries(STAGES.map((s) => [s.key, s.label])),
}

function displayValue(v: unknown, key?: string): string {
  if (v === null || v === undefined || v === '') return '— (vazio)'
  if (typeof v === 'boolean') return v ? 'sim' : 'não'
  if (typeof v === 'object') return JSON.stringify(v)
  if (key && ENUM_LABELS[key]) return ENUM_LABELS[key][String(v)] || String(v)
  return String(v)
}

export function CardModal({ card, activity, participants, currentUser, quarter, year, onClose, onRefresh, onToast }: Props) {
  const [form, setForm] = useState<Card>(card)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showHistory, setShowHistory] = useState(true)
  const [showJira, setShowJira] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const [aiPrompt, setAiPrompt] = useState('')
  const [aiJson, setAiJson] = useState('')
  const [aiParsed, setAiParsed] = useState<Record<string, unknown> | null>(null)
  const [aiSelected, setAiSelected] = useState<Record<string, boolean>>({})
  const [aiError, setAiError] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiConfigured, setAiConfigured] = useState(false)
  const [jiraOpen, setJiraOpen] = useState(false)
  const [jiraPrompt, setJiraPrompt] = useState('')
  const [jiraJson, setJiraJson] = useState('')
  const [jiraParsed, setJiraParsed] = useState<Record<string, unknown> | null>(null)
  const [jiraError, setJiraError] = useState('')
  const [jiraModalOpen, setJiraModalOpen] = useState(false)
  const [jiraBlocks, setJiraBlocks] = useState<Record<string, boolean>>({
    epic: true,
    stories: true,
    doneCriteria: true,
    openQuestions: true,
  })
  const jiraFileRef = useRef<HTMLInputElement>(null)
  const [claimOpen, setClaimOpen] = useState(false)
  const [claimName, setClaimName] = useState(currentUser)
  const [completeOpen, setCompleteOpen] = useState(false)
  const [reviewer, setReviewer] = useState('')
  const [reviewerName, setReviewerName] = useState('')
  const [jiraForm, setJiraForm] = useState({
    jiraEpicTitle: card.jiraEpicTitle || '',
    jiraEpicDescription: card.jiraEpicDescription || '',
    jiraEpicKey: card.jiraEpicKey || '',
    jiraEpicUrl: card.jiraEpicUrl || '',
    doneCriteria: card.doneCriteria || '',
    jiraStories: card.jiraStories || [],
  })
  const bodyRef = useRef<HTMLDivElement>(null)
  const aiFileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setForm(card)
    setDirty(false)
    setJiraForm({
      jiraEpicTitle: card.jiraEpicTitle || '',
      jiraEpicDescription: card.jiraEpicDescription || '',
      jiraEpicKey: card.jiraEpicKey || '',
      jiraEpicUrl: card.jiraEpicUrl || '',
      doneCriteria: card.doneCriteria || '',
      jiraStories: card.jiraStories || [],
    })
  }, [card.id])

  useEffect(() => {
    if (!dirty) setForm(card)
  }, [card, dirty])

  useEffect(() => {
    api.aiStatus().then((s) => setAiConfigured(s.configured)).catch(() => {})
  }, [])

  const cardActivity = useMemo(
    () => activity.filter((a) => a.card_id === card.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    [activity, card.id],
  )

  const set = <K extends keyof Card>(key: K, value: Card[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setDirty(true)
  }

  const missingKeys = new Set(form.missing.map((m) => m.key))
  const amber = (key: string) =>
    missingKeys.has(key) ? 'border-amber-500/60 bg-amber-500/5' : 'border-line bg-panel2'

  const focusField = (key: string) => {
    const fieldKey = FIELD_KEYS[key] || key
    const el = document.getElementById(`field-${fieldKey}`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el.classList.add('flash')
      setTimeout(() => el.classList.remove('flash'), 1900)
      const input = el.querySelector('input, textarea, select') as HTMLElement | null
      input?.focus()
    }
  }

  const save = async (): Promise<boolean> => {
    setSaving(true)
    try {
      const changes: Record<string, unknown> = {}
      const keys: (keyof Card)[] = [
        'title', 'problem', 'expectedResult', 'smallestDelivery', 'pillar', 'theme', 'workType',
        'size', 'month', 'impact', 'urgency', 'effort', 'scoreJustification', 'squad', 'responsible',
        'depWho', 'depWhat', 'depWhen', 'depPlanB', 'noDependency', 'risks', 'noRisks',
        'decisionPending', 'noDecisionPending', 'openQuestions', 'notes',
      ]
      for (const k of keys) {
        if (form[k] !== card[k]) changes[k] = form[k]
      }
      if (Object.keys(changes).length === 0) {
        onToast('Nada alterado')
        setDirty(false)
        return true
      }
      changes.actor = currentUser || null
      if (form.stage !== card.stage) {
        const res = await api.moveCard(card.id, form.stage, currentUser || null)
        if (res.warning) onToast(res.warning, 'warn')
      }
      if (Object.keys(changes).length > 0) await api.patchCard(card.id, changes)
      setDirty(false)
      onToast('Card salvo')
      onRefresh()
      return true
    } catch (e) {
      onToast((e as Error).message, 'error')
      return false
    } finally {
      setSaving(false)
    }
  }

  const doClaim = async () => {
    const name = claimName.trim()
    if (!name) {
      onToast('Digite seu nome para pegar o card', 'warn')
      return
    }
    try {
      await api.claimCard(card.id, name)
      setClaimOpen(false)
      onToast(`Card em tratamento por ${name}`)
      onRefresh()
    } catch (e) {
      onToast((e as Error).message, 'error')
    }
  }

  const doRelease = async () => {
    try {
      await api.releaseCard(card.id, currentUser || null)
      onToast('Card liberado')
      onRefresh()
    } catch (e) {
      onToast((e as Error).message, 'error')
    }
  }

  const doComplete = async () => {
    try {
      await api.completeCard(card.id, currentUser || card.claimedByName || null, reviewer.trim() || null)
      setCompleteOpen(false)
      onToast('Tratamento concluído')
      onRefresh()
    } catch (e) {
      onToast((e as Error).message, 'error')
    }
  }

  const doReviewer = async () => {
    try {
      await api.setReviewer(card.id, reviewerName.trim() || null, currentUser || null)
      onToast('Revisor salvo')
      onRefresh()
    } catch (e) {
      onToast((e as Error).message, 'error')
    }
  }

  const doDelete = async () => {
    if (!confirm(`Excluir o card de exemplo ${card.traceCode}?`)) return
    try {
      await api.deleteCard(card.id, currentUser || null)
      onToast('Card de exemplo excluído')
      onClose()
      onRefresh()
    } catch (e) {
      onToast((e as Error).message, 'error')
    }
  }

  const openRefine = async () => {
    setAiOpen(true)
    setAiError('')
    setAiParsed(null)
    setAiJson('')
    try {
      const { prompt } = await api.prompt(card.id, 'refine')
      setAiPrompt(prompt)
    } catch (e) {
      onToast((e as Error).message, 'error')
    }
  }

  const downloadPrompt = () => {
    const blob = new Blob([aiPrompt], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `prompt-refinar-${card.traceCode}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  const readAiFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result || '')
      setAiJson(text)
      parseRefineJson(text)
    }
    reader.readAsText(file)
  }

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      onToast(`${label} copiado para a área de transferência`)
    } catch {
      onToast('Não foi possível copiar', 'error')
    }
  }

  const parseRefineJson = (raw: string) => {
    setAiError('')
    try {
      const data = JSON.parse(raw)
      if (typeof data !== 'object' || data === null || Array.isArray(data)) {
        throw new Error('JSON deve ser um objeto')
      }
      const errors: string[] = []
      for (const k of ['impact', 'urgency', 'effort']) {
        if (k in data && data[k] !== null && data[k] !== undefined) {
          if (!Number.isInteger(data[k]) || data[k] < 1 || data[k] > 5) {
            errors.push(`${k} deve ser inteiro de 1 a 5 (recebido: ${data[k]})`)
          }
        }
      }
      if (errors.length) {
        setAiError(errors.join('; '))
        setAiParsed(null)
        return
      }
      const sel: Record<string, boolean> = {}
      for (const f of REFINE_FIELDS) {
        if (f.key in data) sel[f.key as string] = true
      }
      setAiParsed(data)
      setAiSelected(sel)
    } catch (e) {
      setAiError(`JSON inválido: ${(e as Error).message}`)
      setAiParsed(null)
    }
  }

  const callAi = async () => {
    setAiBusy(true)
    setAiError('')
    try {
      const { data } = await api.aiCall('refine', card.id)
      setAiJson(JSON.stringify(data, null, 2))
      parseRefineJson(JSON.stringify(data))
    } catch (e) {
      setAiError((e as Error).message)
    } finally {
      setAiBusy(false)
    }
  }

  const applyRefine = async () => {
    if (!aiParsed) return
    const fields = Object.entries(aiSelected).filter(([, v]) => v).map(([k]) => k)
    if (fields.length === 0) {
      onToast('Selecione ao menos um campo', 'warn')
      return
    }
    try {
      await api.applyRefine(card.id, aiParsed, fields, currentUser || null)
      setAiOpen(false)
      onToast(`Refinamento aplicado (${fields.length} campo(s))`)
      onRefresh()
    } catch (e) {
      setAiError((e as Error).message)
    }
  }

  const openJira = async () => {
    setJiraModalOpen(true)
    setJiraError('')
    setJiraParsed(null)
    setJiraJson('')
    setJiraBlocks({ epic: true, stories: true, doneCriteria: true, openQuestions: true })
    try {
      const { prompt } = await api.prompt(card.id, 'jira')
      setJiraPrompt(prompt)
    } catch (e) {
      onToast((e as Error).message, 'error')
    }
  }

  const downloadJiraPrompt = () => {
    const blob = new Blob([jiraPrompt], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `prompt-desmembrar-${card.traceCode}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  const readJiraFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result || '')
      setJiraJson(text)
      parseJiraJson(text)
    }
    reader.readAsText(file)
  }

  const parseJiraJson = (raw: string) => {
    setJiraError('')
    try {
      const data = JSON.parse(raw)
      if (typeof data !== 'object' || data === null) throw new Error('JSON deve ser um objeto')
      setJiraParsed(data)
    } catch (e) {
      setJiraError(`JSON inválido: ${(e as Error).message}`)
      setJiraParsed(null)
    }
  }

  const applyJira = async () => {
    if (!jiraParsed) return
    const blocks = Object.entries(jiraBlocks).filter(([, v]) => v).map(([k]) => k)
    if (blocks.length === 0) {
      onToast('Selecione ao menos um bloco', 'warn')
      return
    }
    try {
      await api.applyJira(card.id, jiraParsed, currentUser || null, blocks)
      setJiraModalOpen(false)
      onToast(`Desmembramento aplicado (${blocks.length} bloco(s))`)
      onRefresh()
    } catch (e) {
      setJiraError((e as Error).message)
    }
  }

  const saveJira = async () => {
    try {
      await api.saveJira(card.id, jiraForm, currentUser || null)
      onToast('Desmembramento Jira salvo')
      onRefresh()
    } catch (e) {
      onToast((e as Error).message, 'error')
    }
  }

  const jiraMarkdown = () => {
    const lines: string[] = []
    lines.push(`# Épico: ${jiraForm.jiraEpicTitle || form.title}`)
    if (jiraForm.jiraEpicDescription) lines.push('', jiraForm.jiraEpicDescription)
    if (jiraForm.jiraEpicKey) lines.push('', `Chave: ${jiraForm.jiraEpicKey}${jiraForm.jiraEpicUrl ? ` (${jiraForm.jiraEpicUrl})` : ''}`)
    jiraForm.jiraStories.forEach((s, i) => {
      lines.push('', `## História ${i + 1}: ${s.title}`)
      if (s.acceptanceCriteria) lines.push(`Critérios de aceite: ${s.acceptanceCriteria}`)
      if (s.estimate) lines.push(`Estimativa: ${s.estimate}`)
      if (s.sprint) lines.push(`Sprint: ${s.sprint}`)
      if (s.jiraKey) lines.push(`Chave: ${s.jiraKey}`)
      ;(s.subtasks || []).forEach((st) => {
        lines.push(`- [ ] ${st.title}${st.responsible ? ` — ${st.responsible}` : ''}${st.jiraKey ? ` (${st.jiraKey})` : ''}`)
      })
    })
    if (jiraForm.doneCriteria) lines.push('', `Critérios de pronto: ${jiraForm.doneCriteria}`)
    return lines.join('\n')
  }

  const updateStory = (idx: number, patch: Partial<JiraStory>) => {
    setJiraForm((f) => ({
      ...f,
      jiraStories: f.jiraStories.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }))
  }

  const inputCls = (key: string) =>
    `w-full rounded-lg border bg-panel2 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-500 ${amber(key)}`
  const labelCls = 'mb-1 block text-[11px] font-medium text-slate-400'

  const filledCount = form.checklist.filter((i) => i.done).length

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-2 sm:p-6" onClick={onClose}>
      <div
        className="relative w-full max-w-3xl rounded-2xl border border-line bg-panel shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between rounded-t-2xl border-b border-line bg-panel px-4 py-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-100">Editar card</h2>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">{card.traceCode}</span>
            {dirty && <span className="text-[10px] text-amber-400">alterações não salvas</span>}
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200">
            <X size={18} />
          </button>
        </div>

        <div ref={bodyRef} className="max-h-[80vh] space-y-4 overflow-y-auto p-4">
          {/* Maturity summary */}
          <div className="rounded-xl border border-line bg-panel2 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <MaturityBadge level={form.maturity} />
              <div className="text-[11px] text-slate-400">
                {form.maturity < 4
                  ? `Pra maturidade 4/4 · pronto pra big room: falta ${form.missing.length} item(ns)`
                  : 'Pronto pra Big Room'}
              </div>
              {form.missing.length > 0 && (
                <button
                  onClick={() => focusField(form.missing[0].key)}
                  className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-900 hover:bg-amber-400"
                >
                  Ir para o que falta →
                </button>
              )}
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-cyan-400 transition-all"
                style={{ width: `${(filledCount / 13) * 100}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              {filledCount} de 13 itens preenchidos · toca num item em âmbar pra ir direto ao campo
            </p>
            <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
              {form.checklist.map((item) => (
                <button
                  key={item.key}
                  onClick={() => focusField(item.key)}
                  className={`flex items-start gap-1.5 rounded-lg border px-2 py-1 text-left text-[11px] ${
                    item.done
                      ? 'border-line bg-panel text-slate-300'
                      : 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                  }`}
                >
                  {item.done ? <Check size={12} className="mt-0.5 text-emerald-400" /> : <AlertTriangle size={12} className="mt-0.5" />}
                  <span className="flex-1">
                    <span className="font-medium">nível {item.level}/4</span> {item.label}
                  </span>
                  {!item.done && (
                    <span className="ml-auto shrink-0 rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-semibold text-slate-900">
                      precisa pra avançar
                    </span>
                  )}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
              A tag de maturidade vai de 0/4 a 4/4 (pontinhos cheios = progresso): 0/4 Ideia crua · 1/4 Problema definido ·
              2/4 Classificado · 3/4 Refinado · 4/4 Pronto pra Big Room. O 4/4 é elegibilidade: problema, classificação,
              resultado mensurável, tamanho, notas, menor entrega/escopo do Q1, mês, squad, dependência tratada e
              riscos/decisão explicitados — pronto pra defender na Big Room e desmembrar depois. Critérios de pronto,
              histórias e subtasks são fase Jira, depois do corte aprovado.
            </p>
          </div>

          {/* Traceability */}
          <div className="rounded-xl border border-line bg-panel2 p-3">
            <div className="flex flex-wrap items-center gap-2">
              {form.aiImportedAt && (
                <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-300">
                  <Sparkles size={11} /> Refinado com IA · {fmtDate(form.aiImportedAt)}
                  {form.aiEditedAfter ? ' · editado depois' : ''}
                </span>
              )}
              {form.lastRefinedBy && (
                <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] text-cyan-300">
                  <UserCheck size={11} /> Refinado por {form.lastRefinedBy} · {fmtDate(form.lastRefinedAt)}
                </span>
              )}
              <span className="text-[10px] text-slate-500">
                {form.status === 'consolidated' ? 'Consolidada' : 'ativa no fluxo'}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-2">
              <div>
                <span className="text-slate-500">Origem/autor da ideia (quem deu a ideia)</span>
                <div className="text-slate-200">{form.originAuthor || '—'}</div>
              </div>
              <div>
                <span className="text-slate-500">Importada em</span>
                <div className="text-slate-200">{fmtDateTime(form.importedAt)}</div>
              </div>
            </div>
            <div className="mt-2">
              <span className="text-[11px] text-slate-500">Texto original importado (não muda, mesmo editando o card)</span>
              <div className="mt-1 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[11px] text-slate-300">
                {form.originalText || '—'}
              </div>
            </div>
          </div>

          {/* Claim / treatment */}
          <div className="rounded-xl border border-line bg-panel2 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-slate-300">
                {form.claimedByName ? (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <Clock size={12} /> Em tratamento por {form.claimedByName} · {elapsed(form.claimedAt)}
                  </span>
                ) : (
                  <span className="text-slate-500">Livre pra pegar</span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {!form.claimedByName ? (
                  <button
                    onClick={() => {
                      setClaimName(currentUser)
                      setClaimOpen(true)
                    }}
                    className="rounded-lg bg-cyan-500 px-2.5 py-1 text-[11px] font-semibold text-slate-900 hover:bg-cyan-400"
                  >
                    Pegar pra tratar
                  </button>
                ) : (
                  <>
                    <button
                      onClick={doRelease}
                      className="rounded-lg border border-line px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                    >
                      Liberar
                    </button>
                    <button
                      onClick={() => {
                        setReviewer('')
                        setCompleteOpen(true)
                      }}
                      className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-900 hover:bg-emerald-400"
                    >
                      Concluir tratamento
                    </button>
                  </>
                )}
              </div>
            </div>
            {claimOpen && (
              <div className="mt-2 rounded-lg border border-line bg-panel p-2">
                <label className={labelCls}>Digite seu nome</label>
                <input
                  autoFocus
                  value={claimName}
                  onChange={(e) => setClaimName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && doClaim()}
                  placeholder="Digite um nome novo..."
                  className="w-full rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-500"
                />
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {participants.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setClaimName(p.name)}
                      className="rounded-full border border-line bg-panel2 px-2 py-0.5 text-[10px] text-slate-300 hover:border-cyan-500"
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex gap-1.5">
                  <button onClick={doClaim} className="rounded-lg bg-cyan-500 px-2.5 py-1 text-[11px] font-semibold text-slate-900">
                    Confirmar
                  </button>
                  <button onClick={() => setClaimOpen(false)} className="rounded-lg border border-line px-2.5 py-1 text-[11px] text-slate-300">
                    Cancelar
                  </button>
                </div>
              </div>
            )}
            {completeOpen && (
              <div className="mt-2 rounded-lg border border-line bg-panel p-2">
                <label className={labelCls}>Revisor em par (outra pessoa, opcional)</label>
                <input
                  autoFocus
                  value={reviewer}
                  onChange={(e) => setReviewer(e.target.value)}
                  placeholder="Digite o nome do revisor"
                  className="w-full rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-500"
                />
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {participants
                    .filter((p) => p.name !== (currentUser || form.claimedByName))
                    .map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setReviewer(p.name)}
                        className="rounded-full border border-line bg-panel2 px-2 py-0.5 text-[10px] text-slate-300 hover:border-cyan-500"
                      >
                        {p.name}
                      </button>
                    ))}
                </div>
                <div className="mt-2 flex gap-1.5">
                  <button onClick={doComplete} className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-900">
                    Concluir
                  </button>
                  <button onClick={() => setCompleteOpen(false)} className="rounded-lg border border-line px-2.5 py-1 text-[11px] text-slate-300">
                    Cancelar
                  </button>
                </div>
              </div>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500">Revisor em par:</span>
              <input
                value={reviewerName || form.reviewerName || ''}
                onChange={(e) => setReviewerName(e.target.value)}
                placeholder="outra pessoa"
                className="w-36 rounded-lg border border-line bg-panel px-2 py-1 text-[11px] text-slate-200 outline-none focus:border-cyan-500"
              />
              <button onClick={doReviewer} className="rounded-lg border border-line px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800">
                Salvar revisor
              </button>
            </div>
          </div>

          {/* AI buttons */}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={openRefine}
              disabled={!form.title.trim() && !form.problem.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/50 bg-violet-500/15 px-3 py-1.5 text-xs font-medium text-violet-300 hover:bg-violet-500/25 disabled:cursor-not-allowed disabled:opacity-40"
              title={!form.title.trim() && !form.problem.trim() ? 'Preenche o título ou o problema' : ''}
            >
              <Sparkles size={14} /> Refinar com IA
            </button>
            <button
              onClick={openJira}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel2 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-cyan-500/50"
            >
              <Sparkles size={14} /> Desmembrar com IA
            </button>
          </div>

          {/* Form fields */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelCls}>Título *</label>
              <input id="field-title" value={form.title} onChange={(e) => set('title', e.target.value)} className={inputCls('title')} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>Problema (1 frase)</label>
              <textarea
                id="field-problem"
                rows={2}
                value={form.problem}
                onChange={(e) => set('problem', e.target.value)}
                className={inputCls('problem')}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>Resultado esperado (com número, se der)</label>
              <textarea
                id="field-expectedResult"
                rows={2}
                value={form.expectedResult}
                onChange={(e) => set('expectedResult', e.target.value)}
                className={inputCls('expectedResult')}
              />
            </div>
            <div>
              <label className={labelCls}>Etapa (coluna)</label>
              <select
                id="field-stage"
                value={form.stage}
                onChange={(e) => set('stage', e.target.value as Card['stage'])}
                className={inputCls('stage')}
              >
                {STAGES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Pilar da Diretoria</label>
              <select id="field-pillar" value={form.pillar || ''} onChange={(e) => set('pillar', e.target.value || null)} className={inputCls('pillar')}>
                <option value="">— selecione —</option>
                {Object.entries(PILLARS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Tema</label>
              <select id="field-theme" value={form.theme || ''} onChange={(e) => set('theme', e.target.value || null)} className={inputCls('theme')}>
                <option value="">— selecione —</option>
                {Object.entries(THEMES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Tipo de trabalho</label>
              <select id="field-workType" value={form.workType || ''} onChange={(e) => set('workType', e.target.value || null)} className={inputCls('workType')}>
                <option value="">— selecione —</option>
                {Object.entries(WORK_TYPES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Tamanho</label>
              <select id="field-size" value={form.size || ''} onChange={(e) => set('size', e.target.value || null)} className={inputCls('size')}>
                <option value="">— selecione —</option>
                {Object.entries(SIZES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Mês alvo (Q1/2027)</label>
              <select id="field-month" value={form.month || ''} onChange={(e) => set('month', e.target.value || null)} className={inputCls('month')}>
                <option value="">— selecione —</option>
                {(QUARTERS[quarter] || QUARTERS.Q1).map((k) => (
                  <option key={k} value={k}>
                    {monthLabel(k, year)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Squad responsável</label>
              <select id="field-squad" value={form.squad || 'a_definir'} onChange={(e) => set('squad', e.target.value)} className={inputCls('squad')}>
                {Object.entries(SQUADS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-slate-500">
                Produtos ou Serviços — a pessoa responsável pode vir depois.
              </p>
            </div>
            <div>
              <label className={labelCls}>Responsável por tocar (opcional)</label>
              <input
                id="field-responsible"
                value={form.responsible}
                onChange={(e) => set('responsible', e.target.value)}
                placeholder="A definir depois"
                className={inputCls('responsible')}
              />
            </div>
          </div>

          {/* Priority */}
          <div className="rounded-xl border border-line bg-panel2 p-3">
            <div className="mb-2 text-[11px] text-slate-300">
              Priorização — nota = Impacto × Urgência ÷ Esforço ={' '}
              <span className="font-semibold text-cyan-300">
                {form.score.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(['impact', 'urgency', 'effort'] as const).map((k) => (
                <div key={k} id={`field-${k}`} className={`rounded-lg border p-2 ${amber('notes_iu')}`}>
                  <label className={labelCls}>
                    {k === 'impact' ? 'Impacto' : k === 'urgency' ? 'Urgência' : 'Esforço'} (1–5)
                  </label>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        onClick={() => set(k, form[k] === n ? null : n)}
                        className={`h-7 w-7 rounded-md border text-[11px] ${
                          form[k] === n
                            ? 'border-cyan-400 bg-cyan-500/30 text-cyan-200'
                            : 'border-line bg-panel text-slate-400 hover:border-cyan-500/50'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-2">
              <label className={labelCls}>Justificativa das notas</label>
              <textarea
                id="field-scoreJustification"
                rows={2}
                value={form.scoreJustification}
                onChange={(e) => set('scoreJustification', e.target.value)}
                className={inputCls('scoreJustification')}
              />
            </div>
          </div>

          <div>
            <label className={labelCls}>Menor entrega / escopo do Q1</label>
            <textarea
              id="field-smallestDelivery"
              rows={2}
              value={form.smallestDelivery}
              onChange={(e) => set('smallestDelivery', e.target.value)}
              className={inputCls('smallestDelivery')}
            />
            <p className="mt-1 text-[10px] text-slate-500">
              O menor recorte que já entrega valor no trimestre — é o que depois desmembra em histórias/subtasks no Jira.
            </p>
          </div>

          {/* Dependency */}
          <div className="rounded-xl border border-line bg-panel2 p-3">
            <div className="mb-2 text-[11px] font-medium text-slate-300">Dependência de outro time/fornecedor (se houver)</div>
            <label className="mb-2 flex items-center gap-2 text-[11px] text-slate-300">
              <input
                type="checkbox"
                checked={form.noDependency}
                onChange={(e) => set('noDependency', e.target.checked)}
                className="accent-cyan-500"
              />
              Sem dependência — não depende de outro time/fornecedor
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Dependemos de quem</label>
                <input
                  id="field-depWho"
                  value={form.depWho}
                  onChange={(e) => set('depWho', e.target.value)}
                  disabled={form.noDependency}
                  className={inputCls('dependency')}
                />
                <p className="mt-1 text-[10px] text-slate-500">Pode ter vários valores: separe por ponto e vírgula (;) — ex.: Time de rede; Compras; Janela de manutenção</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {splitValues(form.depWho).map((v) => (
                    <span key={v} className="rounded-full border border-line bg-panel px-2 py-0.5 text-[10px] text-slate-300">
                      {v}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelCls}>O quê, exatamente</label>
                <input
                  id="field-depWhat"
                  value={form.depWhat}
                  onChange={(e) => set('depWhat', e.target.value)}
                  disabled={form.noDependency}
                  className={inputCls('dependency')}
                />
              </div>
              <div>
                <label className={labelCls}>Pra quando</label>
                <input
                  id="field-depWhen"
                  value={form.depWhen}
                  onChange={(e) => set('depWhen', e.target.value)}
                  disabled={form.noDependency}
                  className={inputCls('dependency')}
                />
              </div>
              <div>
                <label className={labelCls}>Se atrasar, plano B</label>
                <input
                  id="field-depPlanB"
                  value={form.depPlanB}
                  onChange={(e) => set('depPlanB', e.target.value)}
                  disabled={form.noDependency}
                  className={inputCls('dependency')}
                />
              </div>
            </div>
          </div>

          {/* Decision / risks / questions */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Decisões pendentes (quem decide cada uma)</label>
              <textarea
                id="field-decisionPending"
                rows={2}
                value={form.decisionPending}
                onChange={(e) => set('decisionPending', e.target.value)}
                disabled={form.noDecisionPending}
                className={inputCls('decision')}
              />
              <label className="mt-1 flex items-center gap-2 text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  checked={form.noDecisionPending}
                  onChange={(e) => set('noDecisionPending', e.target.checked)}
                  className="accent-cyan-500"
                />
                Sem decisão pendente — nada aguardando decisão
              </label>
            </div>
            <div>
              <label className={labelCls}>Notas / motivo de não evoluir</label>
              <textarea
                id="field-notes"
                rows={2}
                value={form.notes}
                onChange={(e) => set('notes', e.target.value)}
                className={inputCls('notes')}
              />
            </div>
            <div>
              <label className={labelCls}>Riscos</label>
              <textarea
                id="field-risks"
                rows={2}
                value={form.risks}
                onChange={(e) => set('risks', e.target.value)}
                disabled={form.noRisks}
                className={inputCls('risks')}
              />
              <p className="mt-1 text-[10px] text-slate-500">Pode ter vários valores: separe por ponto e vírgula (;)</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {splitValues(form.risks).map((v) => (
                  <span key={v} className="rounded-full border border-line bg-panel px-2 py-0.5 text-[10px] text-slate-300">
                    {v}
                  </span>
                ))}
              </div>
              <label className="mt-1 flex items-center gap-2 text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  checked={form.noRisks}
                  onChange={(e) => set('noRisks', e.target.checked)}
                  className="accent-cyan-500"
                />
                Sem riscos conhecidos
              </label>
            </div>
            <div>
              <label className={labelCls}>Perguntas abertas</label>
              <textarea
                id="field-openQuestions"
                rows={2}
                value={form.openQuestions}
                onChange={(e) => set('openQuestions', e.target.value)}
                className={inputCls('openQuestions')}
              />
              <p className="mt-1 text-[10px] text-slate-500">Pode ter vários valores: separe por ponto e vírgula (;)</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {splitValues(form.openQuestions).map((v) => (
                  <span key={v} className="rounded-full border border-line bg-panel px-2 py-0.5 text-[10px] text-slate-300">
                    {v}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Jira collapsible */}
          <div className="rounded-xl border border-line bg-panel2">
            <button
              onClick={() => (jiraOpen ? setJiraOpen(false) : openJira())}
              className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-slate-300"
            >
              <span className="flex items-center gap-1.5">
                {jiraOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                Desmembramento Jira — preencher na Big Room/depois
              </span>
              <span className="text-[10px] text-slate-500">
                {form.jiraBreakdownAiImportedAt
                  ? `✦ Desmembrado com IA · ${fmtDate(form.jiraBreakdownAiImportedAt)}`
                  : form.jiraEpicTitle
                    ? `Jira: épico · ${form.jiraStories.length} histórias · ${form.jiraStories.reduce((n, s) => n + (s.subtasks?.length || 0), 0)} subtasks`
                    : 'ainda não desmembrado'}
              </span>
            </button>
            {jiraOpen && (
              <div className="space-y-3 border-t border-line p-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={openJira}
                    className="inline-flex items-center gap-1 rounded-lg border border-violet-500/50 bg-violet-500/15 px-2.5 py-1 text-[11px] text-violet-300 hover:bg-violet-500/25"
                  >
                    <Sparkles size={12} /> Desmembrar com IA
                  </button>
                  <button
                    onClick={() => copyText(jiraMarkdown(), 'Markdown do Jira')}
                    className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                  >
                    <Copy size={12} /> Copiar Markdown
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className={labelCls}>Épico — título</label>
                    <input
                      value={jiraForm.jiraEpicTitle}
                      onChange={(e) => setJiraForm((f) => ({ ...f, jiraEpicTitle: e.target.value }))}
                      className="w-full rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Épico — chave/link</label>
                    <div className="flex gap-1">
                      <input
                        value={jiraForm.jiraEpicKey}
                        onChange={(e) => setJiraForm((f) => ({ ...f, jiraEpicKey: e.target.value }))}
                        placeholder="INFRA-123"
                        className="w-28 rounded-lg border border-line bg-panel px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-500"
                      />
                      <input
                        value={jiraForm.jiraEpicUrl}
                        onChange={(e) => setJiraForm((f) => ({ ...f, jiraEpicUrl: e.target.value }))}
                        placeholder="https://..."
                        className="flex-1 rounded-lg border border-line bg-panel px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-500"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelCls}>Épico — objetivo/descrição</label>
                    <textarea
                      rows={2}
                      value={jiraForm.jiraEpicDescription}
                      onChange={(e) => setJiraForm((f) => ({ ...f, jiraEpicDescription: e.target.value }))}
                      className="w-full rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  {jiraForm.jiraStories.map((s, i) => (
                    <div key={i} className="rounded-lg border border-line bg-panel p-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-slate-300">História {i + 1}</span>
                        <button
                          onClick={() => setJiraForm((f) => ({ ...f, jiraStories: f.jiraStories.filter((_, j) => j !== i) }))}
                          className="text-[10px] text-red-400"
                        >
                          remover
                        </button>
                      </div>
                      <input
                        value={s.title}
                        onChange={(e) => updateStory(i, { title: e.target.value })}
                        placeholder="Como..., quero..., para..."
                        className="mt-1 w-full rounded-lg border border-line bg-panel2 px-2 py-1 text-xs text-slate-100 outline-none focus:border-cyan-500"
                      />
                      <div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-3">
                        <input
                          value={s.acceptanceCriteria || ''}
                          onChange={(e) => updateStory(i, { acceptanceCriteria: e.target.value })}
                          placeholder="Critérios de aceite (;)"
                          className="rounded-lg border border-line bg-panel2 px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-cyan-500"
                        />
                        <input
                          value={s.estimate || ''}
                          onChange={(e) => updateStory(i, { estimate: e.target.value })}
                          placeholder="Estimativa"
                          className="rounded-lg border border-line bg-panel2 px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-cyan-500"
                        />
                        <input
                          value={s.sprint || ''}
                          onChange={(e) => updateStory(i, { sprint: e.target.value })}
                          placeholder="Sprint alvo"
                          className="rounded-lg border border-line bg-panel2 px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-cyan-500"
                        />
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {(s.subtasks || []).map((st, j) => (
                          <span key={j} className="rounded-full border border-line bg-panel2 px-2 py-0.5 text-[10px] text-slate-300">
                            {st.title}
                            {st.responsible ? ` — ${st.responsible}` : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                  <button
                    onClick={() =>
                      setJiraForm((f) => ({ ...f, jiraStories: [...f.jiraStories, { title: '', subtasks: [] }] }))
                    }
                    className="rounded-lg border border-dashed border-line px-2.5 py-1 text-[11px] text-slate-400 hover:border-cyan-500"
                  >
                    + História
                  </button>
                </div>
                <div>
                  <label className={labelCls}>Critérios de pronto (separados por ;)</label>
                  <textarea
                    rows={2}
                    value={jiraForm.doneCriteria}
                    onChange={(e) => setJiraForm((f) => ({ ...f, doneCriteria: e.target.value }))}
                    className="w-full rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-500"
                  />
                </div>
                <button onClick={saveJira} className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-900">
                  Salvar desmembramento
                </button>
              </div>
            )}
          </div>

          {/* History */}
          <div className="rounded-xl border border-line bg-panel2">
            <button
              onClick={() => setShowHistory((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-slate-300"
            >
              <span className="flex items-center gap-1.5">
                <History size={14} /> Histórico completo do card · {cardActivity.length} evento(s), em ordem cronológica
              </span>
              {showHistory ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {showHistory && (
              <div className="max-h-64 space-y-2 overflow-y-auto border-t border-line p-3">
                {cardActivity.length === 0 && <p className="text-[11px] text-slate-500">Sem eventos ainda.</p>}
                {cardActivity.map((a) => (
                  <div key={a.id} className="text-[11px]">
                    <span className="font-mono text-slate-500">{fmtDateTime(a.created_at)}</span>{' '}
                    <span className="font-medium text-slate-200">{a.participant_name || 'Sem nome informado'}</span>{' '}
                    <span className="text-slate-400">{a.detail}</span>
                    {a.maturity_before != null && a.maturity_after != null && a.maturity_before !== a.maturity_after && (
                      <span className="ml-1 text-cyan-400">
                        (maturidade {a.maturity_before}/4 → {a.maturity_after}/4)
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="sticky bottom-0 flex items-center justify-between gap-2 rounded-b-2xl border-t border-line bg-panel px-4 py-3">
          <div>
            {form.isExample && (
              <button
                onClick={doDelete}
                className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 px-2.5 py-1.5 text-xs text-red-400 hover:bg-red-500/10"
              >
                <Trash2 size={13} /> Apagar
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-lg border border-line px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800">
              Fechar card
            </button>
            <button
              onClick={save}
              disabled={saving}
              className="rounded-lg border border-cyan-500/50 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
            >
              {saving ? 'Salvando...' : 'Salvar'}
            </button>
            <button
              onClick={async () => {
                const ok = await save()
                if (ok) onClose()
              }}
              disabled={saving}
              className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-cyan-400 disabled:opacity-50"
            >
              {saving ? 'Salvando...' : 'Salvar e fechar'}
            </button>
          </div>
        </div>

        {/* AI refine overlay */}
        {aiOpen && (
          <div className="absolute inset-0 z-20 flex items-start justify-center overflow-y-auto rounded-2xl bg-black/80 p-3">
            <div className="w-full max-w-2xl rounded-xl border border-violet-500/40 bg-panel p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-violet-300">
                  <Sparkles size={15} /> Refinar com IA — {card.title || card.traceCode}
                </h3>
                <button onClick={() => setAiOpen(false)} className="text-slate-400 hover:text-slate-200">
                  <X size={16} />
                </button>
              </div>

              <div className="mt-3 rounded-xl border border-line bg-panel2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <MaturityBadge level={form.maturity} />
                  <div className="text-[11px] text-slate-400">
                    {form.maturity < 4
                      ? `Pra maturidade 4/4 · pronto pra big room falta: ${form.missing.map((m) => m.label).join('; ')}`
                      : 'Pronto pra Big Room'}
                  </div>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-cyan-400 transition-all"
                    style={{ width: `${(filledCount / 13) * 100}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">{filledCount} de 13 itens preenchidos</p>
                <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {form.checklist.map((item) => (
                    <div
                      key={item.key}
                      className={`flex items-start gap-1.5 rounded-lg border px-2 py-1 text-[11px] ${
                        item.done
                          ? 'border-line bg-panel text-slate-300'
                          : 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                      }`}
                    >
                      {item.done ? (
                        <Check size={12} className="mt-0.5 text-emerald-400" />
                      ) : (
                        <AlertTriangle size={12} className="mt-0.5" />
                      )}
                      <span>
                        <span className="font-medium">nível {item.level}/4</span> {item.label}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
                  A tag de maturidade vai de 0/4 a 4/4 (pontinhos cheios = progresso): 0/4 Ideia crua · 1/4 Problema
                  definido · 2/4 Classificado · 3/4 Refinado · 4/4 Pronto pra Big Room. O 4/4 é elegibilidade: problema,
                  classificação, resultado mensurável, tamanho, notas, menor entrega/escopo do Q1, mês, squad,
                  dependência tratada e riscos/decisão explicitados — pronto pra defender na Big Room e desmembrar
                  depois. Critérios de pronto, histórias e subtasks são fase Jira, depois do corte aprovado.
                </p>
              </div>

              <div className="mt-4">
                <p className="text-xs font-semibold text-slate-200">1. Copia o prompt e cola na sua IA</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Já vai preenchido com os dados do card e pede a resposta só em JSON (arquivo .json ou bloco copiável),
                  sem inventar fato — o que faltar vira "a confirmar".
                </p>
                <textarea
                  rows={6}
                  value={aiPrompt}
                  readOnly
                  className="mt-2 w-full rounded-lg border border-line bg-panel2 px-2.5 py-1.5 font-mono text-[10px] text-slate-300"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    onClick={() => copyText(aiPrompt, 'Prompt')}
                    className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-3 py-1.5 text-[11px] font-semibold text-slate-900 hover:bg-cyan-400"
                  >
                    <Copy size={12} /> Copiar prompt
                  </button>
                  <button
                    onClick={downloadPrompt}
                    className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800"
                  >
                    <Download size={12} /> Baixar prompt.txt
                  </button>
                  {aiConfigured && (
                    <button
                      onClick={callAi}
                      disabled={aiBusy}
                      className="rounded-lg border border-violet-500/50 bg-violet-500/15 px-3 py-1.5 text-[11px] text-violet-300 disabled:opacity-50"
                    >
                      {aiBusy ? 'Chamando IA...' : 'Chamar IA'}
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-4">
                <p className="text-xs font-semibold text-slate-200">2. Cola aqui o JSON que a IA devolveu</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Ou envia o arquivo .json. Nada é aplicado ainda — primeiro você confere o antes × depois e escolhe
                  campo a campo.
                </p>
                <textarea
                  rows={5}
                  value={aiJson}
                  onChange={(e) => setAiJson(e.target.value)}
                  placeholder={'{\n  "title": "...",\n  "problem": "...",\n  ...\n}'}
                  className="mt-2 w-full rounded-lg border border-line bg-panel2 px-2.5 py-1.5 font-mono text-[11px] text-slate-200 outline-none focus:border-violet-500"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    onClick={() => parseRefineJson(aiJson)}
                    className="rounded-lg bg-cyan-500 px-3 py-1.5 text-[11px] font-semibold text-slate-900 hover:bg-cyan-400"
                  >
                    Comparar antes × depois
                  </button>
                  <button
                    onClick={() => aiFileRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 px-3 py-1.5 text-[11px] text-cyan-300 hover:bg-cyan-500/10"
                  >
                    <Upload size={12} /> Enviar arquivo .json
                  </button>
                  <input
                    ref={aiFileRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) readAiFile(f)
                      e.target.value = ''
                    }}
                  />
                </div>
                {aiError && <p className="mt-1 text-[11px] text-red-400">{aiError}</p>}
              </div>

              {aiParsed && (() => {
                const parsedFields = REFINE_FIELDS.filter((f) => f.key in aiParsed)
                const selectedCount = parsedFields.filter((f) => aiSelected[f.key as string]).length
                const maturityAfter = computeMaturityPreview(card, aiParsed, aiSelected)
                return (
                  <div className="mt-4">
                    <p className="text-xs font-semibold text-slate-200">3. Antes × depois — você decide o que entra</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                      <span>Maturidade:</span>
                      <MaturityBadge level={card.maturity} />
                      <span>→</span>
                      <MaturityBadge level={maturityAfter} />
                    </div>
                    <p className="mt-1 text-[10px] text-slate-500">(recalcula conforme você marca/desmarca os campos)</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => {
                          const all: Record<string, boolean> = {}
                          for (const f of parsedFields) all[f.key as string] = true
                          setAiSelected(all)
                        }}
                        className="rounded-full border border-line px-3 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                      >
                        Aceitar todos ({parsedFields.length})
                      </button>
                      <button
                        onClick={() => {
                          const none: Record<string, boolean> = {}
                          for (const f of parsedFields) none[f.key as string] = false
                          setAiSelected(none)
                        }}
                        className="rounded-full border border-line px-3 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                      >
                        Recusar todos
                      </button>
                      <span className="text-[11px] text-slate-500">
                        {selectedCount} de {parsedFields.length} selecionado(s)
                      </span>
                    </div>
                    <div className="mt-2 space-y-2">
                      {parsedFields.map((f) => {
                        const before = displayValue(card[f.key], f.key as string)
                        const after = displayValue(aiParsed[f.key as string], f.key as string)
                        return (
                          <label
                            key={f.key as string}
                            className="block cursor-pointer rounded-xl border border-line bg-panel2 p-2.5"
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={!!aiSelected[f.key as string]}
                                onChange={(e) =>
                                  setAiSelected((s) => ({ ...s, [f.key as string]: e.target.checked }))
                                }
                                className="accent-violet-500"
                              />
                              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                                {f.label}
                              </span>
                            </div>
                            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <div className="rounded-lg border border-line bg-panel px-2.5 py-2">
                                <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500">Antes</div>
                                <div className="mt-1 whitespace-pre-wrap break-words text-[11px] text-slate-300">{before}</div>
                              </div>
                              <div className="rounded-lg border border-cyan-500/40 bg-cyan-500/5 px-2.5 py-2">
                                <div className="text-[10px] font-medium uppercase tracking-wide text-cyan-400">Depois (IA)</div>
                                <div className="mt-1 whitespace-pre-wrap break-words text-[11px] text-slate-100">{after}</div>
                              </div>
                            </div>
                          </label>
                        )
                      })}
                    </div>
                    <div className="mt-3 flex gap-2">
                      <button
                        onClick={applyRefine}
                        className="rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-slate-900"
                      >
                        Importar selecionados
                      </button>
                      <button
                        onClick={() => {
                          setAiParsed(null)
                          setAiJson('')
                        }}
                        className="rounded-lg border border-line px-3 py-1.5 text-xs text-slate-300"
                      >
                        Descartar
                      </button>
                    </div>
                  </div>
                )
              })()}
            </div>
          </div>
        )}

        {/* Jira breakdown AI overlay */}
        {jiraModalOpen && (() => {
          const parsed = jiraParsed as Record<string, any> | null
          const epic = parsed?.epic || {}
          const stories = parsed?.stories || []
          const blocks = [
            { key: 'epic', label: 'Épico', before: form.jiraEpicTitle || '— (vazio)', after: epic.title || '—' },
            {
              key: 'stories',
              label: 'Histórias e subtasks',
              before: form.jiraStories.length ? `${form.jiraStories.length} história(s)` : '— (vazio)',
              after: stories.length ? `${stories.length} história(s)` : '—',
            },
            { key: 'doneCriteria', label: 'Critérios de pronto', before: form.doneCriteria || '— (vazio)', after: parsed?.doneCriteria || '—' },
            { key: 'openQuestions', label: 'Perguntas abertas', before: form.openQuestions || '— (vazio)', after: parsed?.openQuestions || '—' },
          ]
          return (
            <div className="absolute inset-0 z-20 flex items-start justify-center overflow-y-auto rounded-2xl bg-black/80 p-3">
              <div className="w-full max-w-2xl rounded-xl border border-violet-500/40 bg-panel p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-violet-300">
                    <Sparkles size={15} /> Desmembrar com IA — {card.title || card.traceCode}
                  </h3>
                  <button onClick={() => setJiraModalOpen(false)} className="text-slate-400 hover:text-slate-200">
                    <X size={16} />
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Ideal em 4/4. Gera Épico + Histórias + Subtasks para o Jira. Copie o prompt, cole na sua IA e traga o JSON de volta — ou chame a API se houver chave configurada.
                </p>
                {form.maturity < 4 && (
                  <div className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-300">
                    Aviso: card em {form.maturity}/4. O ideal é desmembrar em 4/4 (faltam {form.missing.length} item(ns)).
                  </div>
                )}

                <div className="mt-3">
                  <p className="text-xs font-semibold text-slate-200">1. Copia o prompt e cola na sua IA</p>
                  <textarea
                    rows={5}
                    value={jiraPrompt}
                    readOnly
                    className="mt-2 w-full rounded-lg border border-line bg-panel2 px-2.5 py-1.5 font-mono text-[10px] text-slate-300"
                  />
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      onClick={() => copyText(jiraPrompt, 'Prompt Jira')}
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-3 py-1.5 text-[11px] font-semibold text-slate-900 hover:bg-cyan-400"
                    >
                      <Copy size={12} /> Copiar prompt
                    </button>
                    <button
                      onClick={downloadJiraPrompt}
                      className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800"
                    >
                      <Download size={12} /> Baixar prompt.txt
                    </button>
                    {aiConfigured && (
                      <button
                        onClick={async () => {
                          try {
                            const { data } = await api.aiCall('jira', card.id)
                            setJiraJson(JSON.stringify(data, null, 2))
                            parseJiraJson(JSON.stringify(data))
                          } catch (e) {
                            setJiraError((e as Error).message)
                          }
                        }}
                        className="rounded-lg border border-violet-500/50 bg-violet-500/15 px-3 py-1.5 text-[11px] text-violet-300"
                      >
                        Chamar IA
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-3">
                  <p className="text-xs font-semibold text-slate-200">2. Cola aqui o JSON que a IA devolveu</p>
                  <textarea
                    rows={4}
                    value={jiraJson}
                    onChange={(e) => setJiraJson(e.target.value)}
                    placeholder={'{\n  "epic": { "title": "...", "description": "..." },\n  "stories": [...],\n  "doneCriteria": "...",\n  "openQuestions": "..."\n}'}
                    className="mt-2 w-full rounded-lg border border-line bg-panel2 px-2.5 py-1.5 font-mono text-[11px] text-slate-200 outline-none focus:border-violet-500"
                  />
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      onClick={() => parseJiraJson(jiraJson)}
                      className="rounded-lg bg-cyan-500 px-3 py-1.5 text-[11px] font-semibold text-slate-900 hover:bg-cyan-400"
                    >
                      Comparar antes × depois
                    </button>
                    <button
                      onClick={() => jiraFileRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 px-3 py-1.5 text-[11px] text-cyan-300 hover:bg-cyan-500/10"
                    >
                      <Upload size={12} /> Enviar arquivo .json
                    </button>
                    <input
                      ref={jiraFileRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) readJiraFile(f)
                        e.target.value = ''
                      }}
                    />
                  </div>
                  {jiraError && <p className="mt-1 text-[11px] text-red-400">{jiraError}</p>}
                </div>

                {parsed && (
                  <div className="mt-4">
                    <p className="text-xs font-semibold text-slate-200">3. Antes × depois por bloco — você decide o que entra</p>
                    <div className="mt-2 space-y-2">
                      {blocks.map((b) => (
                        <label key={b.key} className="block cursor-pointer rounded-xl border border-line bg-panel2 p-2.5">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={!!jiraBlocks[b.key]}
                              onChange={(e) => setJiraBlocks((s) => ({ ...s, [b.key]: e.target.checked }))}
                              className="accent-violet-500"
                            />
                            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-300">{b.label}</span>
                          </div>
                          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <div className="rounded-lg border border-line bg-panel px-2.5 py-2">
                              <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500">Antes</div>
                              <div className="mt-1 whitespace-pre-wrap break-words text-[11px] text-slate-300">{b.before}</div>
                            </div>
                            <div className="rounded-lg border border-cyan-500/40 bg-cyan-500/5 px-2.5 py-2">
                              <div className="text-[10px] font-medium uppercase tracking-wide text-cyan-400">Depois (IA)</div>
                              <div className="mt-1 whitespace-pre-wrap break-words text-[11px] text-slate-100">{b.after}</div>
                            </div>
                          </div>
                          {b.key === 'stories' && stories.length > 0 && (
                            <div className="mt-2 space-y-1">
                              {stories.map((st: any, i: number) => (
                                <div key={i} className="rounded-lg border border-line bg-panel px-2 py-1 text-[11px] text-slate-300">
                                  <span className="font-medium text-slate-200">{i + 1}. {st.title}</span>
                                  {st.acceptanceCriteria && <span className="block text-slate-500">Aceite: {st.acceptanceCriteria}</span>}
                                  {(st.subtasks || []).length > 0 && (
                                    <span className="block text-slate-500">
                                      Subtasks: {(st.subtasks || []).map((x: any) => x.title).join(' · ')}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </label>
                      ))}
                    </div>
                    <div className="mt-3 flex gap-2">
                      <button onClick={applyJira} className="rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-slate-900">
                        Importar selecionados
                      </button>
                      <button
                        onClick={() => {
                          setJiraParsed(null)
                          setJiraJson('')
                        }}
                        className="rounded-lg border border-line px-3 py-1.5 text-xs text-slate-300"
                      >
                        Descartar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )
        })()}
      </div>
    </div>
  )
}
