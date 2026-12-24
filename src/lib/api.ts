import type { Bootstrap, ContributionInput, ExerciseDetails, FeedbackEntry, KnowledgeContribution, OperationalMetrics, Plan, Profile, Recommendation, Source, TechniqueAnswer } from '@/types'

const PROFILE_KEY = 'form-ai-demo-profile'
export const getActiveProfileId = () => window.localStorage.getItem(PROFILE_KEY) || 'artem'
export const setActiveProfileId = (id: string) => window.localStorage.setItem(PROFILE_KEY, id)

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Profile-Id': getActiveProfileId(),
      ...options?.headers,
    },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error || `Ошибка запроса: ${response.status}`)
  }
  return response.json()
}

export const api = {
  bootstrap: (profileId = getActiveProfileId()) => request<Bootstrap>('/api/bootstrap', { headers: { 'X-Profile-Id': profileId } }),
  exercises: () => request<{ exercises: ExerciseDetails[]; sources: Source[] }>('/api/exercises'),
  saveWorkout: (plan: Plan, duration: number) => request<Bootstrap>('/api/workouts', {
    method: 'POST',
    body: JSON.stringify({ duration, exercises: plan.exercises }),
  }),
  updateProfile: (profile: Profile) => request<Bootstrap>('/api/profile', {
    method: 'PUT',
    body: JSON.stringify(profile),
  }),
  resetDemo: () => request<Bootstrap>('/api/profile/reset', { method: 'POST', body: JSON.stringify({ confirm: true }) }),
  analyze: () => request<Recommendation>('/api/coach/analyze', { method: 'POST', body: '{}' }),
  generatePlan: () => request<Bootstrap>('/api/plan/generate', { method: 'POST', body: '{}' }),
  askTechnique: (question: string) => request<TechniqueAnswer>('/api/technique/ask', { method: 'POST', body: JSON.stringify({ question }) }),
  apply: (id: number) => request<Bootstrap>(`/api/coach/apply/${id}`, { method: 'POST', body: '{}' }),
  feedback: () => request<{ feedback: FeedbackEntry[] }>('/api/feedback'),
  metrics: () => request<OperationalMetrics>('/api/metrics'),
  submitFeedback: (payload: Pick<FeedbackEntry, 'scenario' | 'result' | 'rating' | 'comment' | 'device' | 'aiMode'>) => request<FeedbackEntry>('/api/feedback', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  contributions: () => request<{ contributions: KnowledgeContribution[] }>('/api/knowledge/contributions'),
  submitContribution: (payload: ContributionInput) => request<KnowledgeContribution>('/api/knowledge/contributions', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  moderateContribution: (id: string, status: KnowledgeContribution['status'], reviewNote = '') => request<{ contributions: KnowledgeContribution[] }>(`/api/knowledge/contributions/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ status, reviewNote }),
  }),
}
