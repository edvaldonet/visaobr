export const STAGES = [
  { key: 'ideias', label: 'Ideias/Problemas', hint: 'entrou cru, sem filtro' },
  { key: 'refinando', label: 'Refinando', hint: 'pilar, resultado, tamanho, dependência' },
  { key: 'pronto', label: 'Pronto pra Big Room', hint: 'refinado e priorizado — pronto pra defender na Big Room' },
  { key: 'fazendo', label: 'Fazendo', hint: 'em execução, com squad e prazo' },
  { key: 'validando', label: 'Validando', hint: 'entregue, esperando confirmação' },
  { key: 'feito', label: 'Feito', hint: 'concluído' },
] as const

export const PILLARS: Record<string, string> = {
  centralidade: 'Centralidade no cliente',
  ai_first: 'AI First',
  aceleracao: 'Aceleração do negócio',
  eficiencia: 'Eficiência operacional',
}

export const THEMES: Record<string, string> = {
  seguranca_compliance: 'Segurança e compliance',
  automacao: 'Automação',
  capacidade_performance: 'Capacidade/performance',
  lifecycle_hardware: 'Lifecycle de hardware',
  observabilidade: 'Observabilidade',
  processo_documentacao: 'Processo/documentação',
}

export const WORK_TYPES: Record<string, string> = {
  projeto: 'Projeto',
  melhoria: 'Melhoria',
  correcao_risco: 'Correção de risco',
  obrigacao_regulatoria: 'Obrigação regulatória',
}

export const SQUADS: Record<string, string> = {
  produtos: 'Produtos',
  servicos: 'Serviços',
  a_definir: 'A definir',
}

export const MONTHS: Record<string, string> = {
  jan: 'Janeiro', fev: 'Fevereiro', mar: 'Março',
  abr: 'Abril', mai: 'Maio', jun: 'Junho',
  jul: 'Julho', ago: 'Agosto', set: 'Setembro',
  out: 'Outubro', nov: 'Novembro', dez: 'Dezembro',
}

export const QUARTERS: Record<string, string[]> = {
  Q1: ['jan', 'fev', 'mar'],
  Q2: ['abr', 'mai', 'jun'],
  Q3: ['jul', 'ago', 'set'],
  Q4: ['out', 'nov', 'dez'],
}

export function monthLabel(month: string | null | undefined, year = '2027'): string {
  if (!month) return '—'
  return `${MONTHS[month] || month}/${year}`
}

export const SIZES: Record<string, string> = {
  P: 'P — pequeno',
  M: 'M — médio',
  G: 'G — grande',
}

export const MATURITY_NAMES = ['Ideia crua', 'Problema definido', 'Classificado', 'Refinado', 'Pronto pra Big Room']

export const PARTICIPANT_COLORS = [
  'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
  'bg-violet-500/20 text-violet-300 border-violet-500/40',
  'bg-orange-500/20 text-orange-300 border-orange-500/40',
  'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  'bg-pink-500/20 text-pink-300 border-pink-500/40',
  'bg-amber-500/20 text-amber-300 border-amber-500/40',
  'bg-blue-500/20 text-blue-300 border-blue-500/40',
  'bg-lime-500/20 text-lime-300 border-lime-500/40',
]

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return d.toLocaleDateString('pt-BR')
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
}

export function elapsed(iso: string | null | undefined): string {
  if (!iso) return ''
  const ms = Date.now() - new Date(iso).getTime()
  const min = Math.max(0, Math.floor(ms / 60000))
  if (min < 1) return 'agora'
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  return `${h}h${min % 60 ? ` ${min % 60}min` : ''}`
}

export function splitValues(value: string | null | undefined): string[] {
  if (!value) return []
  return value.split(';').map((v) => v.trim()).filter(Boolean)
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')
}
