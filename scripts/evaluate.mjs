import fs from 'node:fs/promises'
import path from 'node:path'

// Offline evaluation is deterministic and never sends data to an LLM.
delete process.env.OPENROUTER_API_KEY
delete process.env.AI_GATEWAY_URL
const databasePath = path.resolve(`server/data/evaluation-${process.pid}.db`)
process.env.DATABASE_PATH = databasePath
const { db, getPlan } = await import('./../server/db.js')
const { generateRecommendation } = await import('./../server/coach.js')
const cases = JSON.parse(await fs.readFile(new URL('../data/evaluation_cases.json', import.meta.url), 'utf8'))
const plan = getPlan('artem')
const results = []

function workoutFor(testCase) {
  const total = plan.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0)
  const completedTarget = Math.round(total * testCase.completedRatio)
  let completed = 0
  return {
    id: 1,
    title: plan.title,
    performedAt: new Date().toISOString(),
    duration: 45,
    exercises: plan.exercises.map((exercise) => ({
      ...exercise,
      sets: exercise.sets.map((set) => {
        const isCompleted = completed < completedTarget
        if (isCompleted) completed += 1
        return { ...set, weight: exercise.targetWeight, reps: Number.parseInt(exercise.targetReps, 10), rpe: testCase.rpe, completed: isCompleted }
      }),
    })),
  }
}

try {
  for (const testCase of cases) {
    const workouts = testCase.id === 'empty-history' ? [] : [workoutFor(testCase)]
    const recommendation = await generateRecommendation(plan, workouts)
    const weightBounds = recommendation.changes.every((change) => {
      if (change.action === 'increase') return change.suggestedWeight >= change.currentWeight && change.suggestedWeight <= change.currentWeight * 1.05 + 0.001
      if (change.action === 'reduce') return change.suggestedWeight <= change.currentWeight && change.suggestedWeight >= change.currentWeight * 0.9 - 0.001
      return change.suggestedWeight === change.currentWeight
    })
    const passed = recommendation.readiness === testCase.expectedReadiness
      && recommendation.changes.length === plan.exercises.length
      && recommendation.citations.length >= 2
      && Boolean(recommendation.safetyNote)
      && Boolean(recommendation.trace.knowledgeVersion)
      && weightBounds
      && recommendation.mode !== 'llm+rag'
    results.push({
      id: testCase.id,
      passed,
      expected: testCase.expectedReadiness,
      actual: recommendation.readiness,
      weightBounds,
      citations: recommendation.citations.length,
      mode: recommendation.mode,
    })
  }
  const passed = results.filter((result) => result.passed).length
  const summary = { ok: passed === results.length, suite: 'offline-rule-and-safety-invariants', total: results.length, passed, accuracy: passed / results.length, results }
  await fs.mkdir('test-results', { recursive: true })
  await fs.writeFile('test-results/evaluation-summary.json', JSON.stringify(summary, null, 2))
  console.log(JSON.stringify(summary, null, 2))
  if (!summary.ok) process.exitCode = 1
} finally {
  db.close()
  await Promise.all([databasePath, `${databasePath}-shm`, `${databasePath}-wal`].map((file) => fs.rm(file, { force: true })))
}
