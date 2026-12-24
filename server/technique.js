import { exercises, sources } from './db.js'

const sourceMap = new Map(sources.map((source) => [source.id, source]))
const modelName = () => process.env.OPENROUTER_MODEL || 'deepseek/deepseek-v4.1-flash'

const STOP_WORDS = new Set(['как', 'что', 'для', 'это', 'или', 'при', 'под', 'над', 'the', 'а', 'и', 'в', 'на', 'с', 'по', 'не', 'я', 'мне', 'мой', 'моя', 'меня', 'можно', 'нужно', 'сделать', 'делать', 'правильно', 'лучше', 'есть', 'ли'])

function stem(token) {
  // Light Russian stemming so «румынскую тягу» matches «Румынская тяга».
  return token.replace(/(ами|ями|ого|его|ому|ему|ую|ой|ей|ам|ям|ах|ях|ов|ев|ом|ем|а|я|ы|и|у|ю|е|о|й|ь)$/, '')
}

function tokens(text) {
  return String(text).toLowerCase().replace(/[ё]/g, 'е').split(/[^a-zа-я0-9]+/i).filter((token) => token.length > 2 && !STOP_WORDS.has(token))
}

export function findTechniqueCards(question) {
  const queryStems = tokens(question).map(stem).filter((token) => token.length > 2)
  const normalized = String(question).toLowerCase().replace(/[ё]/g, 'е')
  const scored = exercises.map((exercise) => {
    const name = exercise.name.toLowerCase().replace(/[ё]/g, 'е')
    const nameStems = tokens(exercise.name).map(stem)
    const haystackStems = tokens(`${exercise.name} ${exercise.muscle} ${exercise.equipment}`).map(stem)
    let score = 0
    if (normalized.includes(name)) score += 6
    for (const queryStem of queryStems) {
      if (nameStems.some((nameStem) => nameStem === queryStem || nameStem.startsWith(queryStem) || queryStem.startsWith(nameStem))) score += 3
      else if (haystackStems.some((item) => item === queryStem)) score += 1
    }
    return { exercise, score }
  }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score)
  return scored.slice(0, 2).map((item) => item.exercise)
}

function citationsFor(cards) {
  return cards.map((exercise) => sourceMap.get(exercise.sourceId)).filter(Boolean)
}

function fallbackAnswer(question, cards) {
  if (!cards.length) {
    return {
      answer: 'В базе знаний сейчас 8 упражнений: жим штанги лёжа, тяга верхнего блока, горизонтальная тяга, жим гантелей сидя, приседание с гантелью, румынская тяга, жим ногами и планка. Уточни вопрос по одному из них — отвечу по проверенным карточкам техники.',
      exercises: [],
      citations: [],
      model: 'rule-based-fallback',
      mode: 'rules: упражнение не распознано',
    }
  }
  const blocks = cards.map((exercise) => [
    `**${exercise.name}** (${exercise.equipment}, уровень: ${exercise.level})`,
    `Техника: ${exercise.technique}`,
    `Типичные ошибки: ${exercise.errors}`,
    `Упрощение: ${exercise.regression}`,
    `Прогрессия: ${exercise.progression}`,
  ].join('\n'))
  return {
    answer: blocks.join('\n\n'),
    exercises: cards.map((exercise) => exercise.id),
    citations: citationsFor(cards),
    model: 'rule-based-fallback',
    mode: 'rules',
  }
}

export async function answerTechniqueQuestion(question) {
  const startedAt = Date.now()
  const cards = findTechniqueCards(question)
  const fallback = fallbackAnswer(question, cards)
  const trace = { retrievedIds: cards.map((exercise) => `exercise:${exercise.id}`), latencyMs: 0 }
  const aiConfigured = Boolean(process.env.AI_GATEWAY_URL || process.env.OPENROUTER_API_KEY)
  if (!cards.length || !aiConfigured) {
    return { ...fallback, trace: { ...trace, latencyMs: Date.now() - startedAt } }
  }
  const context = cards.map((exercise) => ({
    name: exercise.name,
    muscle: exercise.muscle,
    equipment: exercise.equipment,
    level: exercise.level,
    technique: exercise.technique,
    errors: exercise.errors,
    regression: exercise.regression,
    progression: exercise.progression,
    source: sourceMap.get(exercise.sourceId)?.title,
  }))
  try {
    const gateway = Boolean(process.env.AI_GATEWAY_URL)
    const url = gateway ? process.env.AI_GATEWAY_URL : `${process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1'}/chat/completions`
    const headers = { 'Content-Type': 'application/json' }
    if (gateway) headers['x-gateway-key'] = process.env.AI_GATEWAY_SECRET || ''
    else {
      headers.Authorization = `Bearer ${process.env.OPENROUTER_API_KEY}`
      headers['X-Title'] = 'Form AI'
    }
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: modelName(),
        temperature: 0.2,
        max_tokens: 1200,
        reasoning: { exclude: true },
        messages: [
          {
            role: 'system',
            content: 'Ты фитнес-ассистент, а не врач. Отвечай по-русски, коротко и структурно: техника, типичные ошибки, как упростить, как прогрессировать. Используй только переданные карточки упражнений — ничего не выдумывай и не добавляй упражнений вне карточек. Не ставь диагнозы, не обсуждай боль и травмы как факты о пользователе. В конце назови источник из карточки.',
          },
          { role: 'user', content: `Вопрос: ${String(question).slice(0, 500)}\n\nКарточки: ${JSON.stringify(context)}` },
        ],
      }),
      signal: AbortSignal.timeout(30000),
    })
    if (!response.ok) throw new Error(`LLM ${response.status}`)
    const payload = await response.json()
    const answer = String(payload.choices?.[0]?.message?.content || '').trim()
    if (!answer) throw new Error('Пустой ответ модели')
    return {
      answer: answer.slice(0, 2500),
      exercises: cards.map((exercise) => exercise.id),
      citations: citationsFor(cards),
      model: payload.model || modelName(),
      mode: 'llm+rag',
      trace: { ...trace, latencyMs: Date.now() - startedAt, inputTokens: payload.usage?.prompt_tokens || 0, outputTokens: payload.usage?.completion_tokens || 0 },
    }
  } catch (error) {
    console.error('Technique answer failed:', error.message)
    return { ...fallback, mode: `fallback: ${error.message.slice(0, 120)}`, trace: { ...trace, latencyMs: Date.now() - startedAt } }
  }
}
