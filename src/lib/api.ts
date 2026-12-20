import type { Bootstrap, ExerciseDetails, Plan, Profile, Recommendation, Source } from '@/types'

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options?.headers },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error || `Ошибка запроса: ${response.status}`)
  }
  return response.json()
}

export const api = {
  bootstrap: () => request<Bootstrap>('/api/bootstrap'),
  exercises: () => request<{ exercises: ExerciseDetails[]; sources: Source[] }>('/api/exercises'),
  saveWorkout: (plan: Plan, duration: number) => request<Bootstrap>('/api/workouts', {
    method: 'POST',
    body: JSON.stringify({ duration, exercises: plan.exercises }),
  }),
  updateProfile: (profile: Profile) => request<Bootstrap>('/api/profile', {
    method: 'PUT',
    body: JSON.stringify(profile),
  }),
  analyze: () => request<Recommendation>('/api/coach/analyze', { method: 'POST', body: '{}' }),
  apply: (id: number) => request<Bootstrap>(`/api/coach/apply/${id}`, { method: 'POST', body: '{}' }),
}
