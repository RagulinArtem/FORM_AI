import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs/promises'

// Unit checks for guardrails and the new MVP features. No LLM calls.
delete process.env.OPENROUTER_API_KEY
delete process.env.AI_GATEWAY_URL
const databasePath = path.resolve(`server/data/features-${process.pid}.db`)
process.env.DATABASE_PATH = databasePath

const { clampSuggestedWeight, findWeightMismatches, generateRecommendation } = await import('../server/coach.js')
const { buildPersonalPlan } = await import('../server/planBuilder.js')
const { findTechniqueCards, answerTechniqueQuestion } = await import('../server/technique.js')
const { getPlan, getBootstrap, db } = await import('../server/db.js')

const checks = []
async function check(name, fn) {
  await fn()
  checks.push(name)
}

// 1. Rounding never exceeds the +5% bound (the 45 → 47.25 → 47.5 defect).
await check('45 кг +5% rounds down to 47.0, never 47.5', () => {
  const result = clampSuggestedWeight(45, 'increase', 47.25)
  assert.equal(result.weight, 47)
  assert.ok(result.weight <= 45 * 1.05)
})
await check('Increase clamp rejects oversized candidate', () => {
  const result = clampSuggestedWeight(45, 'increase', 60)
  assert.ok(result.weight <= 45 * 1.05)
})
await check('Reduce clamp respects −10% bound', () => {
  const result = clampSuggestedWeight(45, 'reduce', 20)
  assert.ok(result.weight >= 45 * 0.9)
  assert.equal(result.weight, 40.5)
})
await check('Maintain keeps current weight', () => {
  assert.equal(clampSuggestedWeight(60, 'maintain', 999).weight, 60)
})
await check('Zero-weight exercise stays at zero', () => {
  const result = clampSuggestedWeight(0, 'increase', 10)
  assert.equal(result.action, 'maintain')
  assert.equal(result.weight, 0)
})
await check('Sweep: 200 weights × 3 actions stay within bounds', () => {
  for (let current = 2.5; current <= 200; current += 2.5) {
    for (const action of ['increase', 'maintain', 'reduce']) {
      for (const candidate of [0, current * 0.5, current, current * 1.02, current * 1.5, current * 2]) {
        const { weight } = clampSuggestedWeight(current, action, candidate)
        if (action === 'increase') assert.ok(weight >= current - 1e-9 && weight <= current * 1.05 + 1e-9, `${current} ${action} ${candidate} → ${weight}`)
        if (action === 'reduce') assert.ok(weight <= current + 1e-9 && weight >= current * 0.9 - 1e-9, `${current} ${action} ${candidate} → ${weight}`)
        if (action === 'maintain') assert.equal(weight, current)
      }
    }
  }
})

// 2. Narrative/plan consistency audit.
await check('Mismatch detector flags unknown weight in summary', () => {
  const issues = findWeightMismatches('Снизь до 45 кг в тяге.', [{ currentWeight: 50, suggestedWeight: 44.5 }])
  assert.equal(issues.length, 1)
  assert.equal(issues[0].value, 45)
})
await check('Mismatch detector accepts plan weights', () => {
  const issues = findWeightMismatches('Было 50 кг, стало 44,5 кг.', [{ currentWeight: 50, suggestedWeight: 44.5 }])
  assert.equal(issues.length, 0)
})

// 3. Personalized plan builder.
await check('Strength profile produces strength rep ranges', () => {
  const plan = buildPersonalPlan({ goal: 'Сила', level: 'Средний', daysPerWeek: 4 }, null)
  assert.equal(plan.exercises[0].targetReps, '5–6')
  assert.equal(plan.exercises.length, 4)
})
await check('Hypertrophy profile produces 8–12 reps', () => {
  const plan = buildPersonalPlan({ goal: 'Мышечная масса', level: 'Средний', daysPerWeek: 4 }, null)
  assert.equal(plan.exercises[0].targetReps, '8–12')
})
await check('Low frequency produces full-body plan with legs', () => {
  const plan = buildPersonalPlan({ goal: 'Сила', level: 'Новичок', daysPerWeek: 2 }, null)
  assert.equal(plan.exercises.length, 6)
  assert.ok(plan.exercises.some((exercise) => exercise.exerciseId === 'goblet-squat'))
})
await check('Existing plan weights are preserved', () => {
  const current = { exercises: [{ exerciseId: 'bench-press', targetWeight: 62.5 }] }
  const plan = buildPersonalPlan({ goal: 'Сила', level: 'Продвинутый', daysPerWeek: 4 }, current)
  assert.equal(plan.exercises.find((exercise) => exercise.exerciseId === 'bench-press').targetWeight, 62.5)
})
await check('Rationale explains goal, level and frequency', () => {
  const plan = buildPersonalPlan({ goal: 'Сила', level: 'Новичок', daysPerWeek: 2 }, null)
  assert.equal(plan.rationale.length, 4)
})

// 4. Technique retrieval and grounded fallback.
await check('Technique retrieval finds Romanian deadlift', () => {
  const cards = findTechniqueCards('Как правильно делать румынскую тягу?')
  assert.equal(cards[0]?.id, 'romanian-deadlift')
})
await check('Technique retrieval returns empty for unknown topic', () => {
  assert.equal(findTechniqueCards('Расскажи про квантовую физику').length, 0)
})
await check('Technique fallback answers strictly from cards', async () => {
  const answer = await answerTechniqueQuestion('Техника жима штанги лёжа')
  assert.ok(answer.answer.includes('Жим штанги лёжа'))
  assert.ok(answer.citations.length > 0)
  assert.equal(answer.model, 'rule-based-fallback')
})
await check('Unknown question gets honest scope answer', async () => {
  const answer = await answerTechniqueQuestion('Как плавать брассом?')
  assert.ok(answer.answer.includes('8 упражнений'))
  assert.equal(answer.citations.length, 0)
})

// 5. Motivation/reminders and profile-aware coach fallback.
await check('Bootstrap exposes motivation block', () => {
  const bootstrap = getBootstrap('artem')
  assert.ok(bootstrap.motivation)
  assert.ok(typeof bootstrap.motivation.message === 'string')
  assert.ok(bootstrap.motivation.expectedGapDays >= 1)
})
await check('Coach fallback runs with real profile and no LLM', async () => {
  const bootstrap = getBootstrap('artem')
  const recommendation = await generateRecommendation(getPlan('artem'), bootstrap.workouts.slice(-2), bootstrap.profile)
  assert.ok(recommendation.mode.startsWith('rules') || recommendation.mode.startsWith('fallback'))
  for (const change of recommendation.changes) {
    if (change.action === 'increase') assert.ok(change.suggestedWeight <= change.currentWeight * 1.05 + 1e-9)
    if (change.action === 'reduce') assert.ok(change.suggestedWeight >= change.currentWeight * 0.9 - 1e-9)
  }
})

console.log(JSON.stringify({ ok: true, suite: 'features-and-guardrails', total: checks.length, checks }, null, 2))
db.close()
await fs.rm(databasePath, { force: true })
await fs.rm(`${databasePath}-wal`, { force: true })
await fs.rm(`${databasePath}-shm`, { force: true })
