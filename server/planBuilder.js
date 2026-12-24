import { exercises } from './db.js'

const exerciseMap = new Map(exercises.map((exercise) => [exercise.id, exercise]))

// Deterministic plan templates. Weight adaptation stays with the LLM coach;
// plan construction is rule-based so every choice can be explained on defense.
const GOAL_PRESETS = {
  strength: { label: 'Сила', sets: 4, reps: '5–6', accessorySets: 3, accessoryReps: '8–10', rest: 150, factor: 1 },
  hypertrophy: { label: 'Мышечная масса', sets: 3, reps: '8–12', accessorySets: 3, accessoryReps: '10–12', rest: 90, factor: 0.95 },
  endurance: { label: 'Выносливость и тонус', sets: 3, reps: '12–15', accessorySets: 2, accessoryReps: '12–15', rest: 60, factor: 0.85 },
}

const STARTING_WEIGHTS = {
  'bench-press': { novice: 30, intermediate: 50, advanced: 70 },
  'lat-pulldown': { novice: 25, intermediate: 40, advanced: 55 },
  'seated-row': { novice: 25, intermediate: 35, advanced: 50 },
  'overhead-press': { novice: 8, intermediate: 12, advanced: 18 },
  'goblet-squat': { novice: 12, intermediate: 20, advanced: 28 },
  'romanian-deadlift': { novice: 14, intermediate: 24, advanced: 36 },
  'leg-press': { novice: 40, intermediate: 70, advanced: 110 },
  plank: { novice: 0, intermediate: 0, advanced: 0 },
}

const FULL_BODY = ['goblet-squat', 'bench-press', 'lat-pulldown', 'romanian-deadlift', 'overhead-press', 'plank']
const UPPER_BODY = ['bench-press', 'lat-pulldown', 'seated-row', 'overhead-press']

function goalPreset(goal) {
  const value = String(goal || '').toLowerCase()
  if (value.includes('вынослив') || value.includes('тонус') || value.includes('похуд')) return GOAL_PRESETS.endurance
  if (value.includes('масса') || value.includes('мышечн') || value.includes('гипертроф')) return GOAL_PRESETS.hypertrophy
  return GOAL_PRESETS.strength
}

function levelKey(level) {
  const value = String(level || '').toLowerCase()
  if (value.includes('нович') || value.includes('начал')) return 'novice'
  if (value.includes('продвин') || value.includes('опыт')) return 'advanced'
  return 'intermediate'
}

export function buildPersonalPlan(profile, currentPlan) {
  const preset = goalPreset(profile.goal)
  const level = levelKey(profile.level)
  const daysPerWeek = Math.min(7, Math.max(1, Number(profile.daysPerWeek) || 3))
  const fullBody = daysPerWeek <= 3
  const exerciseIds = fullBody ? FULL_BODY : UPPER_BODY
  const currentWeights = new Map((currentPlan?.exercises || []).map((exercise) => [exercise.exerciseId, exercise.targetWeight]))

  const planExercises = exerciseIds.map((exerciseId, index) => {
    const isMain = index < 2
    const baseWeight = STARTING_WEIGHTS[exerciseId]?.[level] ?? 0
    const keptWeight = currentWeights.get(exerciseId)
    return {
      exerciseId,
      targetSets: isMain ? preset.sets : preset.accessorySets,
      targetReps: isMain ? preset.reps : preset.accessoryReps,
      targetWeight: keptWeight !== undefined ? keptWeight : Math.round(baseWeight * preset.factor * 2) / 2,
      rest: preset.rest,
    }
  })

  const title = fullBody ? `Всё тело · ${preset.label}` : `Верх тела · ${preset.label}`
  const focus = fullBody ? `Фулбоди ${daysPerWeek}×/нед` : `Сплит верх/низ ${daysPerWeek}×/нед`
  const rationale = [
    `Цель «${profile.goal || preset.label}» → диапазоны повторений ${preset.reps} (основные) и ${preset.accessoryReps} (вспомогательные), отдых ${preset.rest} с.`,
    `Уровень «${profile.level || 'Средний'}» → стартовые веса из таблицы уровней; веса упражнений, которые уже были в плане, сохранены.`,
    fullBody
      ? `${daysPerWeek} тренировки в неделю → фулбоди: все группы мышц в одной сессии, ${planExercises.length} упражнений.`
      : `${daysPerWeek} тренировки в неделю → сплит: этот план покрывает день верха тела, день ног добавляется следующим этапом.`,
    'План составлен детерминированным конструктором по шаблонам; дальнейшую адаптацию весов выполняет AI-тренер с лимитами −10%…+5%.',
  ]
  return { title, focus, exercises: planExercises, rationale }
}

export function describePlanExercises(planExercises) {
  return planExercises.map((exercise) => ({
    ...exercise,
    name: exerciseMap.get(exercise.exerciseId)?.name || exercise.exerciseId,
  }))
}
