import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'

const dbPath = process.env.DATABASE_PATH || './server/data/form-ai.db'
fs.mkdirSync(path.dirname(dbPath), { recursive: true })
export const db = new Database(dbPath)
db.pragma('journal_mode = WAL')

db.exec(`
  CREATE TABLE IF NOT EXISTS profiles (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT NOT NULL,
    goal TEXT NOT NULL,
    level TEXT NOT NULL,
    days_per_week INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    title TEXT NOT NULL,
    focus TEXT NOT NULL,
    exercises_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS workouts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    performed_at TEXT NOT NULL,
    duration INTEGER NOT NULL,
    exercises_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS recommendations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    summary TEXT NOT NULL,
    readiness TEXT NOT NULL,
    changes_json TEXT NOT NULL,
    citations_json TEXT NOT NULL,
    safety_note TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    model TEXT NOT NULL,
    mode TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`)

const readJson = (file) => JSON.parse(fs.readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8'))
export const exercises = readJson('exercises.json')
export const rules = readJson('progression_rules.json')
export const sources = readJson('sources.json')
const exerciseMap = new Map(exercises.map((exercise) => [exercise.id, exercise]))

const initialPlan = [
  { exerciseId: 'bench-press', targetSets: 3, targetReps: '8–10', targetWeight: 60, rest: 120 },
  { exerciseId: 'lat-pulldown', targetSets: 3, targetReps: '10–12', targetWeight: 45, rest: 90 },
  { exerciseId: 'seated-row', targetSets: 3, targetReps: '10–12', targetWeight: 42.5, rest: 90 },
  { exerciseId: 'overhead-press', targetSets: 3, targetReps: '8–10', targetWeight: 14, rest: 90 },
]

function sets(weight, reps, rpe, count = 3, completed = true) {
  return Array.from({ length: count }, (_, index) => ({
    id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
    weight,
    reps: Math.max(0, reps - (index === 2 && rpe > 8 ? 1 : 0)),
    rpe,
    completed,
  }))
}

function seed() {
  if (!db.prepare('SELECT id FROM profiles WHERE id = 1').get()) {
    db.prepare('INSERT INTO profiles VALUES (1, ?, ?, ?, ?)').run('Артём', 'Сила и мышечная масса', 'Средний', 4)
  }
  if (!db.prepare('SELECT id FROM plans WHERE id = 1').get()) {
    db.prepare('INSERT INTO plans VALUES (1, ?, ?, ?)').run('Верх тела · Сила', 'Тренировка A', JSON.stringify(initialPlan))
  }
  const count = db.prepare('SELECT COUNT(*) AS count FROM workouts').get().count
  if (count === 0) {
    const insert = db.prepare('INSERT INTO workouts (title, performed_at, duration, exercises_json) VALUES (?, ?, ?, ?)')
    const history = [
      { days: 18, factor: 0.9, reps: 8, rpe: 8 },
      { days: 15, factor: 0.925, reps: 8, rpe: 8 },
      { days: 12, factor: 0.95, reps: 9, rpe: 7.5 },
      { days: 9, factor: 0.975, reps: 9, rpe: 8 },
      { days: 6, factor: 1, reps: 9, rpe: 8 },
      { days: 3, factor: 1, reps: 10, rpe: 7.5 },
    ]
    for (const item of history) {
      const date = new Date(Date.now() - item.days * 86400000).toISOString()
      const data = initialPlan.map((exercise) => ({
        exerciseId: exercise.exerciseId,
        sets: sets(Math.round(exercise.targetWeight * item.factor * 2) / 2, item.reps, item.rpe, exercise.targetSets),
      }))
      insert.run('Верх тела · Сила', date, 48 + Math.round(Math.random() * 8), JSON.stringify(data))
    }
  }
}
seed()

function hydratePlan(planRow) {
  const planExercises = JSON.parse(planRow.exercises_json)
  return {
    id: planRow.id,
    title: planRow.title,
    focus: planRow.focus,
    exercises: planExercises.map((exercise) => ({
      ...exercise,
      name: exerciseMap.get(exercise.exerciseId)?.name || exercise.exerciseId,
      muscle: exerciseMap.get(exercise.exerciseId)?.muscle || '',
      sets: sets(exercise.targetWeight, Number.parseInt(exercise.targetReps, 10), 7.5, exercise.targetSets, false),
    })),
  }
}

function hydrateWorkout(row) {
  const data = JSON.parse(row.exercises_json)
  return {
    id: row.id,
    title: row.title,
    performedAt: row.performed_at,
    duration: row.duration,
    exercises: data.map((exercise) => ({
      ...exercise,
      name: exerciseMap.get(exercise.exerciseId)?.name || exercise.exerciseId,
    })),
  }
}

function volume(workout) {
  return workout.exercises.reduce((total, exercise) => total + exercise.sets.reduce((sum, set) => (
    set.completed ? sum + Number(set.weight) * Number(set.reps) : sum
  ), 0), 0)
}

function calculateStats(workouts, daysPerWeek) {
  const now = Date.now()
  const week = workouts.filter((workout) => now - new Date(workout.performedAt).getTime() <= 7 * 86400000)
  const previous = workouts.filter((workout) => {
    const age = now - new Date(workout.performedAt).getTime()
    return age > 7 * 86400000 && age <= 14 * 86400000
  })
  const weekVolume = week.reduce((sum, workout) => sum + volume(workout), 0)
  const previousVolume = previous.reduce((sum, workout) => sum + volume(workout), 0)
  const chart = workouts.slice(-8).map((workout) => ({
    date: new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(new Date(workout.performedAt)),
    volume: Math.round(volume(workout)),
  }))
  return {
    totalWorkouts: workouts.length,
    weekWorkouts: week.length,
    weekVolume: Math.round(weekVolume),
    volumeChange: previousVolume ? Math.round((weekVolume / previousVolume - 1) * 100) : 0,
    consistency: Math.min(100, Math.round((week.length / Math.max(1, daysPerWeek)) * 100)),
    chart,
  }
}

export function getBootstrap() {
  const profileRow = db.prepare('SELECT * FROM profiles WHERE id = 1').get()
  const profile = {
    name: profileRow.name,
    goal: profileRow.goal,
    level: profileRow.level,
    daysPerWeek: profileRow.days_per_week,
  }
  const workouts = db.prepare('SELECT * FROM workouts ORDER BY performed_at ASC').all().map(hydrateWorkout)
  const recommendationRow = db.prepare('SELECT * FROM recommendations ORDER BY id DESC LIMIT 1').get()
  return {
    profile,
    plan: hydratePlan(db.prepare('SELECT * FROM plans WHERE id = 1').get()),
    workouts,
    stats: calculateStats(workouts, profile.daysPerWeek),
    recommendation: recommendationRow ? serializeRecommendation(recommendationRow) : null,
    knowledge: { exercises: exercises.length, rules: rules.length, sources: sources.length },
    aiConfigured: Boolean(process.env.AI_GATEWAY_URL || process.env.OPENROUTER_API_KEY),
  }
}

export function getRecentWorkouts(limit = 6) {
  return db.prepare('SELECT * FROM workouts ORDER BY performed_at DESC LIMIT ?').all(limit).reverse().map(hydrateWorkout)
}

export function getPlan() {
  return hydratePlan(db.prepare('SELECT * FROM plans WHERE id = 1').get())
}

export function saveWorkout(payload) {
  const plan = getPlan()
  const duration = Math.min(300, Math.max(1, Number(payload.duration) || 45))
  const data = plan.exercises.map((planExercise) => {
    const incoming = payload.exercises?.find((item) => item.exerciseId === planExercise.exerciseId)
    return {
      exerciseId: planExercise.exerciseId,
      sets: planExercise.sets.map((fallback, index) => {
        const candidate = incoming?.sets?.[index] || fallback
        return {
          id: String(candidate.id || fallback.id),
          weight: Math.min(500, Math.max(0, Number(candidate.weight) || 0)),
          reps: Math.min(100, Math.max(0, Number(candidate.reps) || 0)),
          rpe: Math.min(10, Math.max(1, Number(candidate.rpe) || 7)),
          completed: Boolean(candidate.completed),
        }
      }),
    }
  })
  const performedAt = new Date().toISOString()
  const result = db.prepare('INSERT INTO workouts (title, performed_at, duration, exercises_json) VALUES (?, ?, ?, ?)')
    .run(plan.title, performedAt, duration, JSON.stringify(data))
  return db.prepare('SELECT * FROM workouts WHERE id = ?').get(result.lastInsertRowid)
}

export function updateProfile(payload) {
  db.prepare('UPDATE profiles SET name = ?, goal = ?, level = ?, days_per_week = ? WHERE id = 1').run(
    String(payload.name || 'Атлет').slice(0, 60),
    String(payload.goal || 'Сила и мышечная масса').slice(0, 100),
    String(payload.level || 'Средний').slice(0, 40),
    Math.min(7, Math.max(1, Number(payload.daysPerWeek) || 3)),
  )
}

function serializeRecommendation(row) {
  return {
    id: row.id,
    summary: row.summary,
    readiness: row.readiness,
    changes: JSON.parse(row.changes_json),
    citations: JSON.parse(row.citations_json),
    safetyNote: row.safety_note,
    status: row.status,
    model: row.model,
    mode: row.mode,
    createdAt: row.created_at,
  }
}

export function saveRecommendation(recommendation) {
  const result = db.prepare(`INSERT INTO recommendations
    (summary, readiness, changes_json, citations_json, safety_note, model, mode)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(
      recommendation.summary,
      recommendation.readiness,
      JSON.stringify(recommendation.changes),
      JSON.stringify(recommendation.citations),
      recommendation.safetyNote,
      recommendation.model,
      recommendation.mode,
    )
  return serializeRecommendation(db.prepare('SELECT * FROM recommendations WHERE id = ?').get(result.lastInsertRowid))
}

export function applyRecommendation(id) {
  const row = db.prepare('SELECT * FROM recommendations WHERE id = ?').get(id)
  if (!row) throw new Error('Рекомендация не найдена')
  const recommendation = serializeRecommendation(row)
  const planRow = db.prepare('SELECT * FROM plans WHERE id = 1').get()
  const planExercises = JSON.parse(planRow.exercises_json)
  for (const change of recommendation.changes) {
    const exercise = planExercises.find((item) => item.exerciseId === change.exerciseId)
    if (exercise && Number.isFinite(change.suggestedWeight) && change.suggestedWeight >= 0) {
      exercise.targetWeight = Math.round(change.suggestedWeight * 2) / 2
    }
  }
  const update = db.transaction(() => {
    db.prepare('UPDATE plans SET exercises_json = ? WHERE id = 1').run(JSON.stringify(planExercises))
    db.prepare('UPDATE recommendations SET status = ? WHERE id = ?').run('applied', id)
  })
  update()
  return serializeRecommendation(db.prepare('SELECT * FROM recommendations WHERE id = ?').get(id))
}
