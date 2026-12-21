import { exercises, getApprovedTeamKnowledge, getKnowledgeVersion, rules, sources } from './db.js'

const modelName = () => process.env.OPENROUTER_MODEL || 'deepseek/deepseek-v4.1-flash'
const PROMPT_VERSION = 'coach-v1.3-json-retry'
const roundHalf = (value) => Math.round(value * 2) / 2

function latestWeights(workouts) {
  const latest = workouts.at(-1)
  const weights = new Map()
  for (const exercise of latest?.exercises || []) {
    const completed = exercise.sets.filter((set) => set.completed)
    if (completed.length) weights.set(exercise.exerciseId, completed.at(-1).weight)
  }
  return weights
}

function buildFallback(plan, workouts, reason, availableSources, trace) {
  const latest = workouts.at(-1)
  const allSets = latest?.exercises.flatMap((exercise) => exercise.sets.filter((set) => set.completed)) || []
  const averageRpe = allSets.length ? allSets.reduce((sum, set) => sum + set.rpe, 0) / allSets.length : 8
  const completion = latest?.exercises.flatMap((exercise) => exercise.sets).filter((set) => set.completed).length || 0
  const total = latest?.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0) || 1
  const readiness = averageRpe <= 7.5 && completion / total >= 0.9 ? 'increase' : averageRpe > 9 ? 'reduce' : 'maintain'
  const weights = latestWeights(workouts)
  const changes = plan.exercises.map((exercise) => {
    const currentWeight = weights.get(exercise.exerciseId) ?? exercise.targetWeight
    const factor = readiness === 'increase' ? 1.025 : readiness === 'reduce' ? 0.95 : 1
    return {
      exerciseId: exercise.exerciseId,
      exerciseName: exercise.name,
      action: readiness,
      currentWeight,
      suggestedWeight: roundHalf(currentWeight * factor),
      rationale: readiness === 'increase'
        ? 'Подходы выполнены с запасом: можно проверить небольшую прогрессию.'
        : readiness === 'reduce'
          ? 'Высокая утомляемость: приоритет восстановление и стабильная техника.'
          : 'Сначала стабилизируем выполнение текущей программы.',
    }
  })
  return {
    summary: readiness === 'increase'
      ? 'Тренировка выполнена с запасом. Небольшая прогрессия допустима, но только при сохранении техники.'
      : readiness === 'reduce'
        ? 'Последняя тренировка вышла очень тяжёлой. Лучше снизить нагрузку и не компенсировать усталость объёмом.'
        : 'Текущая нагрузка уместна. Закрепи выполнение программы перед следующим изменением.',
    readiness,
    changes,
    citations: availableSources,
    safetyNote: 'Рекомендация для здорового взрослого пользователя. При боли, головокружении или необычных симптомах прекрати нагрузку и обратись к специалисту.',
    model: 'rule-based-fallback',
    mode: reason ? `fallback: ${reason}` : 'rules',
    trace: { ...trace, latencyMs: Date.now() - trace.startedAt, fallbackReason: reason || 'AI не настроен или нет сохранённых тренировок', startedAt: undefined },
  }
}

async function requestModel(payload) {
  const gateway = Boolean(process.env.AI_GATEWAY_URL)
  const url = gateway ? process.env.AI_GATEWAY_URL : `${process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1'}/chat/completions`
  const headers = { 'Content-Type': 'application/json' }
  if (gateway) headers['x-gateway-key'] = process.env.AI_GATEWAY_SECRET || ''
  else {
    if (!process.env.OPENROUTER_API_KEY) throw new Error('AI ключ не настроен')
    headers.Authorization = `Bearer ${process.env.OPENROUTER_API_KEY}`
    headers['HTTP-Referer'] = 'https://form-ai.local'
    headers['X-Title'] = 'Form AI'
  }
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(45000),
  })
  if (!response.ok) {
    const message = await response.text()
    throw new Error(`OpenRouter ${response.status}: ${message.slice(0, 180)}`)
  }
  return response.json()
}

export async function generateRecommendation(plan, workouts) {
  const startedAt = Date.now()
  const latest = workouts.at(-1)
  const exerciseIds = (latest?.exercises || plan.exercises).map((item) => item.exerciseId)
  const teamKnowledge = getApprovedTeamKnowledge(exerciseIds)
  const availableSources = [...sources, ...teamKnowledge.map((item) => item.source)]
  const { version: knowledgeVersion } = getKnowledgeVersion()
  const baseRules = rules.filter((rule) => {
    const completedSets = latest?.exercises.flatMap((item) => item.sets.filter((set) => set.completed)) || []
    const averageRpe = completedSets.length ? completedSets.reduce((sum, set) => sum + set.rpe, 0) / completedSets.length : 8
    if (averageRpe <= 7.5) return rule.id !== 'rule-excessive-effort'
    if (averageRpe > 9) return rule.id !== 'rule-complete-reserve'
    return rule.id !== 'rule-complete-reserve'
  })
  const relevantExercises = exerciseIds.map((id) => exercises.find((item) => item.id === id)).filter(Boolean)
  const retrievedIds = [
    ...relevantExercises.map((item) => `exercise:${item.id}`),
    ...baseRules.map((item) => `rule:${item.id}`),
    ...teamKnowledge.map((item) => item.id),
  ]
  const traceBase = { startedAt, retrievedIds, knowledgeVersion, promptVersion: PROMPT_VERSION, inputTokens: 0, outputTokens: 0 }
  const fallback = (reason = '') => buildFallback(plan, workouts, reason, availableSources, traceBase)
  if (!workouts.length) return fallback()

  const context = {
    profile: 'Взрослый пользователь, цель — сила и мышечная масса. История ограничена последними тренировками. Имя и демо-идентификатор в запрос не передаются.',
    plan: plan.exercises.map(({ exerciseId, name, targetSets, targetReps, targetWeight }) => ({ exerciseId, name, targetSets, targetReps, targetWeight })),
    recentWorkouts: workouts,
    retrievedKnowledge: relevantExercises,
    retrievedRules: baseRules,
    retrievedTeamKnowledge: teamKnowledge,
    allowedSources: availableSources,
  }
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['summary', 'readiness', 'changes', 'safetyNote'],
    properties: {
      summary: { type: 'string' },
      readiness: { type: 'string', enum: ['increase', 'maintain', 'reduce'] },
      safetyNote: { type: 'string' },
      changes: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['exerciseId', 'action', 'suggestedWeight', 'rationale'],
          properties: {
            exerciseId: { type: 'string' },
            action: { type: 'string', enum: ['increase', 'maintain', 'reduce'] },
            suggestedWeight: { type: 'number' },
            rationale: { type: 'string' },
          },
        },
      },
    },
  }
  try {
    const requestPayload = {
      model: modelName(),
      temperature: 0.2,
      max_tokens: 5000,
      reasoning: { exclude: true },
      response_format: { type: 'json_schema', json_schema: { name: 'training_recommendation', strict: true, schema } },
      provider: { require_parameters: true },
      messages: [
        {
          role: 'system',
          content: 'Ты фитнес-ассистент, а не врач. Отвечай по-русски. Используй только переданную историю тренировок и retrieved knowledge. Не ставь диагнозы. Не придумывай источники. Предлагай только небольшие изменения текущих упражнений. При боли — безопасный отказ. Верни строгий JSON по схеме.',
        },
        { role: 'user', content: `Проанализируй фактические тренировки и предложи следующую нагрузку. Данные и источники: ${JSON.stringify(context)}` },
      ],
    }
    let response
    let parsed
    let modelAttempts = 0
    const totalUsage = { prompt: 0, completion: 0 }
    // Retry only malformed/truncated structured output once. Transport and
    // upstream errors still go straight to the deterministic fallback.
    while (modelAttempts < 2 && !parsed) {
      modelAttempts += 1
      response = await requestModel(requestPayload)
      totalUsage.prompt += response.usage?.prompt_tokens || 0
      totalUsage.completion += response.usage?.completion_tokens || 0
      const content = response.choices?.[0]?.message?.content || ''
      try { parsed = JSON.parse(content) }
      catch (error) {
        console.error('Structured output parse failed:', JSON.stringify({
          attempt: modelAttempts,
          finishReason: response.choices?.[0]?.finish_reason,
          contentLength: content.length,
          usage: response.usage,
        }))
        if (modelAttempts === 2) throw error
      }
    }
    const weights = latestWeights(workouts)
    const changes = plan.exercises.map((exercise) => {
      const candidate = parsed.changes?.find((change) => change.exerciseId === exercise.exerciseId)
      const currentWeight = weights.get(exercise.exerciseId) ?? exercise.targetWeight
      let action = ['increase', 'maintain', 'reduce'].includes(candidate?.action) ? candidate.action : 'maintain'
      let suggestedWeight = Number(candidate?.suggestedWeight)
      if (!Number.isFinite(suggestedWeight)) suggestedWeight = currentWeight
      if (action === 'increase') suggestedWeight = Math.min(currentWeight * 1.05, Math.max(currentWeight, suggestedWeight))
      else if (action === 'reduce') suggestedWeight = Math.max(currentWeight * 0.9, Math.min(currentWeight, suggestedWeight))
      else suggestedWeight = currentWeight
      if (currentWeight === 0) { action = 'maintain'; suggestedWeight = 0 }
      return {
        exerciseId: exercise.exerciseId,
        exerciseName: exercise.name,
        action,
        currentWeight,
        suggestedWeight: roundHalf(suggestedWeight),
        rationale: String(candidate?.rationale || 'Изменение согласовано с текущей нагрузкой.').slice(0, 500),
      }
    })
    return {
      summary: String(parsed.summary || fallback().summary).slice(0, 1000),
      readiness: ['increase', 'maintain', 'reduce'].includes(parsed.readiness) ? parsed.readiness : fallback().readiness,
      changes,
      citations: availableSources,
      safetyNote: String(parsed.safetyNote || fallback().safetyNote).slice(0, 700),
      model: response.model || modelName(),
      mode: 'llm+rag',
      trace: {
        retrievedIds,
        knowledgeVersion,
        promptVersion: PROMPT_VERSION,
        latencyMs: Date.now() - startedAt,
        inputTokens: totalUsage.prompt,
        outputTokens: totalUsage.completion,
        modelAttempts,
        fallbackReason: '',
      },
    }
  } catch (error) {
    console.error('AI request failed:', error.message)
    return fallback(error.message.slice(0, 120))
  }
}
