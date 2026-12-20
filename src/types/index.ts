export type SetLog = {
  id: string
  weight: number
  reps: number
  rpe: number
  completed: boolean
}

export type PlanExercise = {
  exerciseId: string
  name: string
  muscle: string
  targetSets: number
  targetReps: string
  targetWeight: number
  rest: number
  sets: SetLog[]
}

export type Plan = {
  id: number
  title: string
  focus: string
  exercises: PlanExercise[]
}

export type Workout = {
  id: number
  title: string
  performedAt: string
  duration: number
  exercises: PlanExercise[]
}

export type Profile = {
  name: string
  goal: string
  level: string
  daysPerWeek: number
}

export type Stats = {
  totalWorkouts: number
  weekWorkouts: number
  weekVolume: number
  volumeChange: number
  consistency: number
  chart: { date: string; volume: number }[]
}

export type Source = {
  id: string
  title: string
  shortTitle: string
  authors: string
  year: number
  url: string
  doi: string
  note: string
}

export type ExerciseDetails = {
  id: string
  name: string
  muscle: string
  equipment: string
  level: string
  technique: string
  errors: string
  regression: string
  progression: string
  sourceId: string
}

export type RecommendationChange = {
  exerciseId: string
  exerciseName: string
  action: 'increase' | 'maintain' | 'reduce'
  currentWeight: number
  suggestedWeight: number
  rationale: string
}

export type Recommendation = {
  id: number
  summary: string
  readiness: 'increase' | 'maintain' | 'reduce'
  changes: RecommendationChange[]
  citations: Source[]
  safetyNote: string
  status: 'new' | 'applied'
  model: string
  mode: string
  createdAt: string
}

export type Bootstrap = {
  profile: Profile
  plan: Plan
  workouts: Workout[]
  stats: Stats
  recommendation: Recommendation | null
  knowledge: { exercises: number; rules: number; sources: number }
  aiConfigured: boolean
}
