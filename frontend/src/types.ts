export type Stage = 'ideias' | 'refinando' | 'pronto' | 'fazendo' | 'validando' | 'feito'

export interface ChecklistItem {
  key: string
  label: string
  level: number
  done: boolean
}

export interface JiraSubtask {
  title: string
  responsible?: string
  jiraKey?: string
}

export interface JiraStory {
  title: string
  acceptanceCriteria?: string
  estimate?: string
  sprint?: string
  jiraKey?: string
  jiraUrl?: string
  subtasks?: JiraSubtask[]
}

export interface Card {
  id: number
  traceCode: string
  title: string
  problem: string
  expectedResult: string
  smallestDelivery: string
  pillar: string | null
  theme: string | null
  workType: string | null
  size: string | null
  month: string | null
  impact: number | null
  urgency: number | null
  effort: number | null
  score: number
  scoreJustification: string
  squad: string
  responsible: string
  originAuthor: string
  originalText: string
  importedAt: string | null
  stage: Stage
  sortOrder: number
  depWho: string
  depWhat: string
  depWhen: string
  depPlanB: string
  noDependency: boolean
  risks: string
  noRisks: boolean
  decisionPending: string
  noDecisionPending: boolean
  openQuestions: string
  notes: string
  claimedById: number | null
  claimedByName: string | null
  claimedAt: string | null
  claimedMaturity: number | null
  reviewerId: number | null
  reviewerName: string | null
  lastTreatedBy: string | null
  lastTreatedAt: string | null
  lastRefinedBy: string | null
  lastRefinedAt: string | null
  aiImportedAt: string | null
  aiEditedAfter: boolean
  isExample: boolean
  status: string
  consolidatedIntoId: number | null
  consolidatedAt: string | null
  consolidatedBy: string | null
  jiraEpicTitle: string
  jiraEpicDescription: string
  jiraEpicKey: string
  jiraEpicUrl: string
  jiraStories: JiraStory[]
  doneCriteria: string
  jiraBreakdownAiImportedAt: string | null
  jiraBreakdownAiEditedAfter: boolean
  createdAt: string | null
  updatedAt: string | null
  maturity: number
  maturityLabel: string
  checklist: ChecklistItem[]
  missing: ChecklistItem[]
}

export interface Participant {
  id: number
  name: string
  normalized_name: string
  color_index: number
}

export interface Activity {
  id: number
  card_id: number | null
  type: string
  participant_id: number | null
  participant_name: string | null
  detail: string
  maturity_before: number | null
  maturity_after: number | null
  round_id: number | null
  created_at: string
}

export interface Vote {
  id: number
  participant_id: number
  card_id: number
  round_id: number | null
  created_at: string
}

export interface Round {
  id: number
  name: string
  target_minutes: number
  goal_cards_out_of_low_maturity: number
  started_at: string
  finished_at: string | null
  summary: string | null
}

export interface Stats {
  imported: number
  active: number
  consolidated: number
  total: number
  aiRefined: number
  examples: number
  inTreatment: number
  inCut: number
}

export interface AppState {
  cards: Card[]
  participants: Participant[]
  activity: Activity[]
  votes: Vote[]
  rounds: Round[]
  settings: Record<string, string>
  stats: Stats
  serverTime: string
}
