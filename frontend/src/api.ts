import type { AppState, Card } from './types'

async function req<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (!res.ok) {
    let msg = `Erro ${res.status}`
    try {
      const data = await res.json()
      msg = data.detail || msg
    } catch {
      /* ignore */
    }
    throw new Error(msg)
  }
  return res.json() as Promise<T>
}

export const api = {
  state: (quarter?: string) => req<AppState>(quarter ? `/api/state?quarter=${encodeURIComponent(quarter)}` : '/api/state'),
  createCard: (data: Partial<Card> & { actor?: string | null; quarter?: string }) =>
    req<Card>('/api/cards', { method: 'POST', body: JSON.stringify(data) }),
  patchCard: (id: number, data: Record<string, unknown>) =>
    req<Card>(`/api/cards/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  moveCard: (id: number, stage: string, actor: string | null) =>
    req<{ card: Card; warning: string | null }>(`/api/cards/${id}/move`, {
      method: 'POST',
      body: JSON.stringify({ stage, actor }),
    }),
  claimCard: (id: number, name: string) =>
    req<Card>(`/api/cards/${id}/claim`, { method: 'POST', body: JSON.stringify({ name }) }),
  releaseCard: (id: number, actor: string | null) =>
    req<Card>(`/api/cards/${id}/release`, { method: 'POST', body: JSON.stringify({ actor }) }),
  completeCard: (id: number, actor: string | null, reviewer: string | null, moveTo?: string) =>
    req<Card>(`/api/cards/${id}/complete`, {
      method: 'POST',
      body: JSON.stringify({ actor, reviewer, moveTo }),
    }),
  setReviewer: (id: number, reviewer: string | null, actor: string | null) =>
    req<Card>(`/api/cards/${id}/reviewer`, { method: 'POST', body: JSON.stringify({ reviewer, actor }) }),
  deleteCard: (id: number, actor: string | null) =>
    req<{ ok: boolean }>(`/api/cards/${id}?actor=${encodeURIComponent(actor || '')}`, { method: 'DELETE' }),
  deleteExamples: (actor: string | null) =>
    req<{ deleted: number }>(`/api/examples/delete?actor=${encodeURIComponent(actor || '')}`, { method: 'POST' }),
  importBatch: (text: string, originAuthor: string, actor: string | null, quarter?: string) =>
    req<{ imported: number; cards: Card[] }>('/api/import', {
      method: 'POST',
      body: JSON.stringify({ text, originAuthor, actor, quarter }),
    }),
  duplicates: (threshold = 0.6, quarter?: string) =>
    req<{ groups: { cards: Card[]; similarity: number }[]; threshold: number }>(
      `/api/duplicates?threshold=${threshold}${quarter ? `&quarter=${encodeURIComponent(quarter)}` : ''}`,
    ),
  consolidate: (primaryId: number, duplicateIds: number[], actor: string | null, consolidatedTitle?: string) =>
    req<{ ok: boolean }>('/api/consolidate', {
      method: 'POST',
      body: JSON.stringify({ primaryId, duplicateIds, actor, consolidatedTitle }),
    }),
  undoConsolidate: (id: number, actor: string | null) =>
    req<Card>(`/api/consolidate/${id}/undo`, { method: 'POST', body: JSON.stringify({ actor }) }),
  vote: (participantName: string, cardId: number, roundId?: number | null) =>
    req<{ ok: boolean; votesUsed: number }>('/api/votes', {
      method: 'POST',
      body: JSON.stringify({ participantName, cardId, roundId }),
    }),
  unvote: (voteId: number) => req<{ ok: boolean }>(`/api/votes/${voteId}`, { method: 'DELETE' }),
  createRound: (name: string, targetMinutes: number, goal: number, quarter?: string) =>
    req('/api/rounds', { method: 'POST', body: JSON.stringify({ name, targetMinutes, goalCardsOutOfLowMaturity: goal, quarter }) }),
  finishRound: (id: number) => req(`/api/rounds/${id}/finish`, { method: 'POST' }),
  putSettings: (data: Record<string, string>) =>
    req('/api/settings', { method: 'PUT', body: JSON.stringify(data) }),
  addParticipant: (name: string) =>
    req('/api/participants', { method: 'POST', body: JSON.stringify({ name }) }),
  prompt: (cardId: number, kind: 'refine' | 'jira') =>
    req<{ prompt: string }>(`/api/cards/${cardId}/prompt/${kind}`),
  applyRefine: (cardId: number, data: Record<string, unknown>, fields: string[] | null, actor: string | null) =>
    req<Card>(`/api/cards/${cardId}/ai/refine`, {
      method: 'POST',
      body: JSON.stringify({ data, fields, actor }),
    }),
  applyJira: (cardId: number, data: Record<string, unknown>, actor: string | null, blocks?: string[]) =>
    req<Card>(`/api/cards/${cardId}/ai/jira`, {
      method: 'POST',
      body: JSON.stringify({ data, actor, blocks }),
    }),
  saveJira: (cardId: number, data: Record<string, unknown>, actor: string | null) =>
    req<Card>(`/api/cards/${cardId}/jira`, {
      method: 'PUT',
      body: JSON.stringify({ ...data, actor }),
    }),
  aiStatus: () => req<{ configured: boolean; model: string | null }>('/api/ai/status'),
  aiCall: (kind: 'refine' | 'jira', cardId: number) =>
    req<{ data: Record<string, unknown> }>('/api/ai/call', {
      method: 'POST',
      body: JSON.stringify({ kind, cardId }),
    }),
  importJson: (state: unknown) =>
    req<{ imported: number }>('/api/import/json', { method: 'POST', body: JSON.stringify({ state }) }),
}
