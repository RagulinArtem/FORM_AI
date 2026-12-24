import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const dbPath = process.env.DATABASE_PATH || './server/data/form-ai.db'
fs.mkdirSync(path.dirname(dbPath), { recursive: true })
export const db = new Database(dbPath)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

const defaultProfiles = [
  { id: 'artem', name: 'Артём', isModerator: 1 },
  { id: 'teammate-2', name: 'Участник 2', isModerator: 0 },
  { id: 'teammate-3', name: 'Участник 3', isModerator: 0 },
  { id: 'teammate-4', name: 'Участник 4', isModerator: 0 },
]

// The first MVP used numeric singleton profile/plan rows. Preserve those rows
// while moving to four independent demo workspaces.
const oldProfileTable = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'profiles'").get()
if (oldProfileTable && !oldProfileTable.sql.includes('is_moderator')) {
  db.exec('ALTER TABLE profiles RENAME TO profiles_legacy; ALTER TABLE plans RENAME TO plans_legacy;')
}

db.exec(`
  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    goal TEXT NOT NULL,
    level TEXT NOT NULL,
    days_per_week INTEGER NOT NULL,
    is_moderator INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    focus TEXT NOT NULL,
    exercises_json TEXT NOT NULL,
    FOREIGN KEY (profile_id) REFERENCES profiles(id)
  );
  CREATE TABLE IF NOT EXISTS workouts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    performed_at TEXT NOT NULL,
    duration INTEGER NOT NULL,
    exercises_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    profile_id TEXT NOT NULL DEFAULT 'artem'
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
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    profile_id TEXT NOT NULL DEFAULT 'artem',
    trace_json TEXT NOT NULL DEFAULT '{}'
  );
  CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id TEXT NOT NULL,
    scenario TEXT NOT NULL,
    result TEXT NOT NULL,
    rating INTEGER,
    comment TEXT NOT NULL,
    device TEXT NOT NULL,
    ai_mode TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (profile_id) REFERENCES profiles(id)
  );
  CREATE TABLE IF NOT EXISTS knowledge_contributions (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    claim TEXT NOT NULL,
    exercise_id TEXT,
    source_title TEXT NOT NULL,
    source_url TEXT NOT NULL,
    source_identifier TEXT NOT NULL,
    locator TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    reviewer_id TEXT,
    reviewer_name TEXT,
    review_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (profile_id) REFERENCES profiles(id)
  );
  CREATE INDEX IF NOT EXISTS contributions_status_idx ON knowledge_contributions(status, updated_at);
`)

function ensureColumn(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all()
  if (!columns.some((item) => item.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
}
ensureColumn('workouts', 'profile_id', "TEXT NOT NULL DEFAULT 'artem'")
ensureColumn('recommendations', 'profile_id', "TEXT NOT NULL DEFAULT 'artem'")
ensureColumn('recommendations', 'trace_json', "TEXT NOT NULL DEFAULT '{}'")
db.exec(`
  CREATE INDEX IF NOT EXISTS workouts_profile_idx ON workouts(profile_id, performed_at);
  CREATE INDEX IF NOT EXISTS recommendations_profile_idx ON recommendations(profile_id, id);
  CREATE INDEX IF NOT EXISTS feedback_profile_idx ON feedback(profile_id, id);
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

function insertDemoWorkouts(profileId) {
  const insert = db.prepare('INSERT INTO workouts (title, performed_at, duration, exercises_json, profile_id) VALUES (?, ?, ?, ?, ?)')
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
    insert.run('Верх тела · Сила', date, 48 + Math.round(Math.random() * 8), JSON.stringify(data), profileId)
  }
}

function tableExists(name) {
  return Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(name))
}

function seed() {
  const legacyProfile = tableExists('profiles_legacy') ? db.prepare('SELECT * FROM profiles_legacy WHERE id = 1').get() : null
  const insertProfile = db.prepare(`INSERT INTO profiles
    (id, name, goal, level, days_per_week, is_moderator) VALUES (?, ?, ?, ?, ?, ?)`)
  for (const item of defaultProfiles) {
    if (db.prepare('SELECT id FROM profiles WHERE id = ?').get(item.id)) continue
    const legacy = item.id === 'artem' ? legacyProfile : null
    insertProfile.run(
      item.id,
      legacy?.name || item.name,
      legacy?.goal || 'Сила и мышечная масса',
      legacy?.level || 'Средний',
      legacy?.days_per_week || 4,
      item.isModerator,
    )
  }

  const legacyPlan = tableExists('plans_legacy') ? db.prepare('SELECT * FROM plans_legacy WHERE id = 1').get() : null
  const insertPlan = db.prepare('INSERT INTO plans (profile_id, title, focus, exercises_json) VALUES (?, ?, ?, ?)')
  for (const item of defaultProfiles) {
    if (!db.prepare('SELECT id FROM plans WHERE profile_id = ?').get(item.id)) {
      const legacy = item.id === 'artem' ? legacyPlan : null
      insertPlan.run(item.id, legacy?.title || 'Верх тела · Сила', legacy?.focus || 'Тренировка A', legacy?.exercises_json || JSON.stringify(initialPlan))
    }
    const count = db.prepare('SELECT COUNT(*) AS count FROM workouts WHERE profile_id = ?').get(item.id).count
    if (count === 0) insertDemoWorkouts(item.id)
  }
}
seed()

function getProfileRow(profileId) {
  const row = db.prepare('SELECT * FROM profiles WHERE id = ?').get(profileId)
  if (!row) throw new Error('Демо-профиль не найден')
  return row
}

function serializeProfile(row) {
  return {
    name: row.name,
    goal: row.goal,
    level: row.level,
    daysPerWeek: row.days_per_week,
  }
}

export function getProfiles() {
  return db.prepare('SELECT id, name, is_moderator FROM profiles ORDER BY CASE id WHEN \'artem\' THEN 0 ELSE 1 END, id').all().map((row) => ({
    id: row.id,
    name: row.name,
    isModerator: Boolean(row.is_moderator),
  }))
}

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

function contributionSource(row) {
  return {
    id: `team-source-${row.id}`,
    title: row.source_title,
    shortTitle: row.title,
    authors: 'Проверенный материал команды FORM AI',
    year: new Date(`${row.updated_at.replace(' ', 'T')}Z`).getFullYear() || new Date().getFullYear(),
    url: row.source_url,
    doi: row.source_identifier,
    note: `${row.claim} Локатор: ${row.locator}`,
  }
}

export function getApprovedTeamKnowledge(exerciseIds = []) {
  const rows = db.prepare("SELECT * FROM knowledge_contributions WHERE status = 'approved' ORDER BY updated_at ASC").all()
  // Exercise-scoped cards (including rules tied to one exercise) are retrieved
  // only when that exercise is in the current plan. Generic rules apply to all.
  return rows.filter((row) => (row.exercise_id ? exerciseIds.includes(row.exercise_id) : row.kind === 'rule')).map((row) => ({
    id: `team-${row.id}`,
    kind: row.kind,
    title: row.title,
    recommendation: row.claim,
    condition: row.exercise_id ? `Применимо к упражнению ${exerciseMap.get(row.exercise_id)?.name || row.exercise_id}.` : 'Правило для силовой тренировки; применять только при соответствии условиям источника.',
    limit: `Проверить границы вывода по источнику. Локатор: ${row.locator}`,
    exerciseId: row.exercise_id,
    source: contributionSource(row),
  }))
}

export function getKnowledgeVersion() {
  const rows = db.prepare("SELECT id, kind, updated_at FROM knowledge_contributions WHERE status = 'approved' ORDER BY updated_at").all()
  const version = crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0, 12)
  return { rows, version: `kb-${version}` }
}

function getKnowledgeMetadata() {
  const { rows, version } = getKnowledgeVersion()
  return {
    exercises: exercises.length + rows.filter((row) => row.kind === 'exercise').length,
    rules: rules.length + rows.filter((row) => row.kind === 'rule').length,
    sources: sources.length + rows.length,
    contributions: rows.length,
    version,
  }
}

function buildMotivation(workouts, daysPerWeek) {
  const last = workouts.at(-1)
  const daysSinceLast = last ? Math.max(0, Math.floor((Date.now() - new Date(last.performedAt).getTime()) / 86400000)) : null
  const expectedGapDays = Math.max(1, Math.round(7 / Math.max(1, daysPerWeek)))
  let streakWeeks = 0
  for (let week = 0; week < 12; week += 1) {
    const from = Date.now() - (week + 1) * 7 * 86400000
    const to = Date.now() - week * 7 * 86400000
    const trained = workouts.some((workout) => {
      const time = new Date(workout.performedAt).getTime()
      return time > from && time <= to
    })
    if (!trained) break
    streakWeeks += 1
  }
  const due = daysSinceLast === null || daysSinceLast >= expectedGapDays
  let message
  if (daysSinceLast === null) message = 'Запиши первую тренировку: AI-тренер начнёт отслеживать прогресс уже после неё.'
  else if (daysSinceLast === 0) message = 'Тренировка уже в журнале. Восстановление — часть плана: следующий подход сделаем по графику.'
  else if (due) message = `Прошло ${daysSinceLast} дн. с последней тренировки при графике ${daysPerWeek}× в неделю. Запланируй следующую — короткая сессия лучше пропуска.`
  else message = `Темп держится: ${streakWeeks} нед. подряд с тренировками. Следующая сессия примерно через ${Math.max(1, expectedGapDays - daysSinceLast)} дн.`
  return { daysSinceLast, expectedGapDays, streakWeeks, due, message }
}

export function getBootstrap(profileId = 'artem') {
  const profileRow = getProfileRow(profileId)
  const profile = serializeProfile(profileRow)
  const workouts = db.prepare('SELECT * FROM workouts WHERE profile_id = ? ORDER BY performed_at ASC').all(profileId).map(hydrateWorkout)
  const recommendationRow = db.prepare('SELECT * FROM recommendations WHERE profile_id = ? ORDER BY id DESC LIMIT 1').get(profileId)
  return {
    activeProfileId: profileId,
    profiles: getProfiles(),
    isModerator: Boolean(profileRow.is_moderator),
    profile,
    plan: hydratePlan(db.prepare('SELECT * FROM plans WHERE profile_id = ?').get(profileId)),
    workouts,
    stats: calculateStats(workouts, profile.daysPerWeek),
    motivation: buildMotivation(workouts, profile.daysPerWeek),
    recommendation: recommendationRow ? serializeRecommendation(recommendationRow) : null,
    knowledge: getKnowledgeMetadata(),
    aiConfigured: Boolean(process.env.AI_GATEWAY_URL || process.env.OPENROUTER_API_KEY),
  }
}

export function replacePlan(profileId, { title, focus, exercises: planExercises }) {
  db.prepare('UPDATE plans SET title = ?, focus = ?, exercises_json = ? WHERE profile_id = ?')
    .run(String(title).slice(0, 120), String(focus).slice(0, 120), JSON.stringify(planExercises), profileId)
  return getPlan(profileId)
}

export function getRecentWorkouts(profileId, limit = 6) {
  return db.prepare('SELECT * FROM workouts WHERE profile_id = ? ORDER BY performed_at DESC LIMIT ?').all(profileId, limit).reverse().map(hydrateWorkout)
}

export function getPlan(profileId) {
  return hydratePlan(db.prepare('SELECT * FROM plans WHERE profile_id = ?').get(profileId))
}

export function saveWorkout(profileId, payload) {
  const plan = getPlan(profileId)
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
  const result = db.prepare('INSERT INTO workouts (title, performed_at, duration, exercises_json, profile_id) VALUES (?, ?, ?, ?, ?)')
    .run(plan.title, performedAt, duration, JSON.stringify(data), profileId)
  return db.prepare('SELECT * FROM workouts WHERE id = ?').get(result.lastInsertRowid)
}

export function updateProfile(profileId, payload) {
  db.prepare('UPDATE profiles SET name = ?, goal = ?, level = ?, days_per_week = ? WHERE id = ?').run(
    String(payload.name || 'Атлет').trim().slice(0, 60),
    String(payload.goal || 'Сила и мышечная масса').slice(0, 100),
    String(payload.level || 'Средний').slice(0, 40),
    Math.min(7, Math.max(1, Number(payload.daysPerWeek) || 3)),
    profileId,
  )
}

export function resetDemoData(profileId) {
  const reset = db.transaction(() => {
    db.prepare('DELETE FROM recommendations WHERE profile_id = ?').run(profileId)
    db.prepare('DELETE FROM workouts WHERE profile_id = ?').run(profileId)
    db.prepare('UPDATE plans SET title = ?, focus = ?, exercises_json = ? WHERE profile_id = ?')
      .run('Верх тела · Сила', 'Тренировка A', JSON.stringify(initialPlan), profileId)
    insertDemoWorkouts(profileId)
  })
  reset()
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
    trace: JSON.parse(row.trace_json || '{}'),
    createdAt: row.created_at,
  }
}

export function saveRecommendation(profileId, recommendation) {
  const result = db.prepare(`INSERT INTO recommendations
    (summary, readiness, changes_json, citations_json, safety_note, model, mode, profile_id, trace_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(
      recommendation.summary,
      recommendation.readiness,
      JSON.stringify(recommendation.changes),
      JSON.stringify(recommendation.citations),
      recommendation.safetyNote,
      recommendation.model,
      recommendation.mode,
      profileId,
      JSON.stringify(recommendation.trace || {}),
    )
  return serializeRecommendation(db.prepare('SELECT * FROM recommendations WHERE id = ?').get(result.lastInsertRowid))
}

export function applyRecommendation(profileId, id) {
  const row = db.prepare('SELECT * FROM recommendations WHERE id = ? AND profile_id = ?').get(id, profileId)
  if (!row) throw new Error('Рекомендация не найдена в этом профиле')
  const recommendation = serializeRecommendation(row)
  const planRow = db.prepare('SELECT * FROM plans WHERE profile_id = ?').get(profileId)
  const planExercises = JSON.parse(planRow.exercises_json)
  for (const change of recommendation.changes) {
    const exercise = planExercises.find((item) => item.exerciseId === change.exerciseId)
    if (!exercise || !Number.isFinite(change.suggestedWeight) || change.suggestedWeight < 0) continue
    const current = Number(change.currentWeight)
    // Re-validate bounds at apply time: an out-of-range or wrongly rounded
    // change is skipped instead of being written into the plan.
    if (change.action === 'increase' && Number.isFinite(current) && current > 0) {
      const bound = current * 1.05
      if (change.suggestedWeight > bound + 1e-9) continue
      exercise.targetWeight = Math.min(Math.floor(change.suggestedWeight * 2 + 1e-9) / 2, Math.floor(bound * 2 + 1e-9) / 2)
    } else if (change.action === 'reduce' && Number.isFinite(current) && current > 0) {
      const bound = current * 0.9
      if (change.suggestedWeight < bound - 1e-9) continue
      exercise.targetWeight = Math.max(Math.ceil(change.suggestedWeight * 2 - 1e-9) / 2, Math.ceil(bound * 2 - 1e-9) / 2)
    } else {
      exercise.targetWeight = Math.round(change.suggestedWeight * 2) / 2
    }
  }
  const update = db.transaction(() => {
    db.prepare('UPDATE plans SET exercises_json = ? WHERE profile_id = ?').run(JSON.stringify(planExercises), profileId)
    db.prepare('UPDATE recommendations SET status = ? WHERE id = ? AND profile_id = ?').run('applied', id, profileId)
  })
  update()
  return serializeRecommendation(db.prepare('SELECT * FROM recommendations WHERE id = ?').get(id))
}

export function getOperationalMetrics() {
  const rows = db.prepare('SELECT mode, trace_json FROM recommendations').all()
  const traces = rows.map((row) => {
    try { return JSON.parse(row.trace_json || '{}') } catch { return {} }
  })
  const latencies = traces.map((trace) => Number(trace.latencyMs) || 0).filter((value) => value > 0).sort((a, b) => a - b)
  const llm = rows.filter((row) => row.mode === 'llm+rag').length
  const feedback = db.prepare(`SELECT COUNT(*) AS total,
    SUM(CASE WHEN result = 'passed' THEN 1 ELSE 0 END) AS passed FROM feedback`).get()
  const pending = db.prepare("SELECT COUNT(*) AS count FROM knowledge_contributions WHERE status IN ('draft', 'reviewed')").get().count
  return {
    analyses: rows.length,
    llmAnalyses: llm,
    llmRate: rows.length ? Math.round((llm / rows.length) * 100) : 0,
    p95LatencyMs: latencies.length ? latencies[Math.max(0, Math.ceil(latencies.length * 0.95) - 1)] : 0,
    inputTokens: traces.reduce((sum, trace) => sum + (Number(trace.inputTokens) || 0), 0),
    outputTokens: traces.reduce((sum, trace) => sum + (Number(trace.outputTokens) || 0), 0),
    feedback: feedback.total || 0,
    feedbackPassRate: feedback.total ? Math.round(((feedback.passed || 0) / feedback.total) * 100) : 0,
    pendingContributions: pending,
  }
}

function serializeFeedback(row) {
  return {
    id: row.id,
    profileId: row.profile_id,
    profileName: row.profile_name,
    scenario: row.scenario,
    result: row.result,
    rating: row.rating,
    comment: row.comment,
    device: row.device,
    aiMode: row.ai_mode,
    createdAt: row.created_at,
  }
}

export function addFeedback(profileId, payload) {
  const scenarios = ['workout', 'coach', 'mobile', 'knowledge', 'other']
  const scenario = scenarios.includes(payload.scenario) ? payload.scenario : 'other'
  const result = payload.result === 'passed' ? 'passed' : 'issue'
  const comment = String(payload.comment || '').trim()
  if (comment.length < 3) throw new Error('Опишите результат хотя бы в нескольких словах')
  const rating = payload.rating ? Math.min(5, Math.max(1, Number(payload.rating) || 0)) : null
  const inserted = db.prepare(`INSERT INTO feedback (profile_id, scenario, result, rating, comment, device, ai_mode)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    profileId,
    scenario,
    result,
    rating,
    comment.slice(0, 3000),
    String(payload.device || 'Не указано').slice(0, 240),
    String(payload.aiMode || 'Не запускался').slice(0, 160),
  )
  return serializeFeedback(db.prepare(`SELECT feedback.*, profiles.name AS profile_name FROM feedback
    JOIN profiles ON profiles.id = feedback.profile_id WHERE feedback.id = ?`).get(inserted.lastInsertRowid))
}

export function listFeedback(profileId) {
  const moderator = Boolean(getProfileRow(profileId).is_moderator)
  const rows = db.prepare(`SELECT feedback.*, profiles.name AS profile_name FROM feedback
    JOIN profiles ON profiles.id = feedback.profile_id
    ${moderator ? '' : 'WHERE feedback.profile_id = ?'} ORDER BY feedback.id DESC LIMIT 100`).all(...(moderator ? [] : [profileId]))
  return rows.map(serializeFeedback)
}

function serializeContribution(row) {
  return {
    id: row.id,
    profileId: row.profile_id,
    profileName: row.profile_name,
    kind: row.kind,
    title: row.title,
    claim: row.claim,
    exerciseId: row.exercise_id,
    sourceTitle: row.source_title,
    sourceUrl: row.source_url,
    sourceIdentifier: row.source_identifier,
    locator: row.locator,
    status: row.status,
    reviewerName: row.reviewer_name,
    reviewNote: row.review_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function addKnowledgeContribution(profileId, payload) {
  const kind = ['exercise', 'rule'].includes(payload.kind) ? payload.kind : 'rule'
  const title = String(payload.title || '').trim()
  const claim = String(payload.claim || '').trim()
  const sourceTitle = String(payload.sourceTitle || '').trim()
  const sourceUrl = String(payload.sourceUrl || '').trim()
  const locator = String(payload.locator || '').trim()
  if (title.length < 3 || claim.length < 10 || sourceTitle.length < 3 || locator.length < 3) {
    throw new Error('Заполните название, вывод, источник и точный локатор')
  }
  let parsedUrl
  try { parsedUrl = new URL(sourceUrl) } catch { throw new Error('Укажите корректную ссылку на источник') }
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error('Источник должен использовать HTTP или HTTPS')
  const exerciseId = kind === 'exercise' && exerciseMap.has(payload.exerciseId) ? payload.exerciseId : null
  const id = crypto.randomUUID()
  db.prepare(`INSERT INTO knowledge_contributions
    (id, profile_id, kind, title, claim, exercise_id, source_title, source_url, source_identifier, locator)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    id,
    profileId,
    kind,
    title.slice(0, 180),
    claim.slice(0, 2400),
    exerciseId,
    sourceTitle.slice(0, 320),
    sourceUrl.slice(0, 1000),
    String(payload.sourceIdentifier || '').trim().slice(0, 240),
    locator.slice(0, 600),
  )
  return serializeContribution(db.prepare(`SELECT knowledge_contributions.*, profiles.name AS profile_name
    FROM knowledge_contributions JOIN profiles ON profiles.id = knowledge_contributions.profile_id
    WHERE knowledge_contributions.id = ?`).get(id))
}

export function listKnowledgeContributions(profileId) {
  const moderator = Boolean(getProfileRow(profileId).is_moderator)
  const rows = db.prepare(`SELECT knowledge_contributions.*, profiles.name AS profile_name
    FROM knowledge_contributions JOIN profiles ON profiles.id = knowledge_contributions.profile_id
    ${moderator ? '' : 'WHERE knowledge_contributions.profile_id = ?'}
    ORDER BY knowledge_contributions.updated_at DESC LIMIT 100`).all(...(moderator ? [] : [profileId]))
  return rows.map(serializeContribution)
}

export function moderateKnowledgeContribution(profileId, id, payload) {
  const moderator = getProfileRow(profileId)
  if (!moderator.is_moderator) throw new Error('Одобрять материалы может только модератор демо')
  const status = ['reviewed', 'approved', 'rejected', 'draft'].includes(payload.status) ? payload.status : 'reviewed'
  const row = db.prepare('SELECT id FROM knowledge_contributions WHERE id = ?').get(id)
  if (!row) throw new Error('Материал не найден')
  db.prepare(`UPDATE knowledge_contributions SET status = ?, reviewer_id = ?, reviewer_name = ?,
    review_note = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(
    status,
    profileId,
    moderator.name,
    String(payload.reviewNote || '').trim().slice(0, 1000),
    id,
  )
  return serializeContribution(db.prepare(`SELECT knowledge_contributions.*, profiles.name AS profile_name
    FROM knowledge_contributions JOIN profiles ON profiles.id = knowledge_contributions.profile_id
    WHERE knowledge_contributions.id = ?`).get(id))
}
