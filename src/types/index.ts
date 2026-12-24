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
  trace?: AiTrace
}

export type AiTrace = {
  retrievedIds: string[]
  knowledgeVersion: string
  promptVersion?: string
  latencyMs: number
  inputTokens: number
  outputTokens: number
  modelAttempts?: number
  fallbackReason: string
}

export type DemoProfile = {
  id: string
  name: string
  isModerator: boolean
}

export type FeedbackEntry = {
  id: number
  profileId: string
  profileName: string
  scenario: 'workout' | 'coach' | 'mobile' | 'knowledge' | 'other'
  result: 'passed' | 'issue'
  rating: number | null
  comment: string
  device: string
  aiMode: string
  createdAt: string
}

export type KnowledgeContribution = {
  id: string
  profileId: string
  profileName: string
  kind: 'exercise' | 'rule'
  title: string
  claim: string
  exerciseId: string | null
  sourceTitle: string
  sourceUrl: string
  sourceIdentifier: string
  locator: string
  status: 'draft' | 'reviewed' | 'approved' | 'rejected'
  reviewerName: string | null
  reviewNote: string
  createdAt: string
  updatedAt: string
}

export type ContributionInput = Pick<KnowledgeContribution, 'kind' | 'title' | 'claim' | 'exerciseId' | 'sourceTitle' | 'sourceUrl' | 'sourceIdentifier' | 'locator'>

export type OperationalMetrics = {
  analyses: number
  llmAnalyses: number
  llmRate: number
  p95LatencyMs: number
  inputTokens: number
  outputTokens: number
  feedback: number
  feedbackPassRate: number
  pendingContributions: number
}

export type Motivation = {
  daysSinceLast: number | null
  expectedGapDays: number
  streakWeeks: number
  due: boolean
  message: string
}

export type TechniqueAnswer = {
  answer: string
  exercises: string[]
  citations: Source[]
  model: string
  mode: string
  trace?: { retrievedIds: string[]; latencyMs: number; inputTokens?: number; outputTokens?: number }
}

export type Bootstrap = {
  activeProfileId: string
  profiles: DemoProfile[]
  isModerator: boolean
  profile: Profile
  plan: Plan
  workouts: Workout[]
  stats: Stats
  recommendation: Recommendation | null
  knowledge: { exercises: number; rules: number; sources: number; contributions: number; version: string }
  aiConfigured: boolean
  motivation: Motivation
  planRationale?: string[]
}
