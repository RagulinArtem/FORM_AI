import { useEffect, useMemo, useState } from 'react'
import { BellRing, Check, ChevronRight, CircleCheck, Clock3, Flame, Info, Play, RotateCcw, Sparkles } from 'lucide-react'
import { Link } from 'react-router'
import { api } from '@/lib/api'
import type { Bootstrap, ExerciseDetails, Plan, Source } from '@/types'
import { PageHeader } from '@/components/PageHeader'
import { Modal } from '@/components/Modal'

function clonePlan(plan: Plan) {
  return JSON.parse(JSON.stringify(plan)) as Plan
}

export default function Today({ data, library, sources, onUpdate }: {
  data: Bootstrap
  library: ExerciseDetails[]
  sources: Source[]
  onUpdate: (data: Bootstrap) => void
}) {
  const [plan, setPlan] = useState(() => clonePlan(data.plan))
  const [started, setStarted] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [saving, setSaving] = useState(false)
  const [showFinish, setShowFinish] = useState(false)
  const [finished, setFinished] = useState(false)
  const [notice, setNotice] = useState('')
  const [selectedExercise, setSelectedExercise] = useState<ExerciseDetails | null>(null)

  useEffect(() => { setPlan(clonePlan(data.plan)) }, [data.plan])
  useEffect(() => {
    if (!started) return
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [started])
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 4000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const completedSets = useMemo(() => plan.exercises.flatMap((exercise) => exercise.sets).filter((set) => set.completed).length, [plan])
  const totalSets = useMemo(() => plan.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0), [plan])
  const duration = Math.max(1, Math.round(seconds / 60))
  const timer = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

  function updateSet(exerciseId: string, setId: string, field: 'weight' | 'reps' | 'rpe', value: number) {
    setPlan((current) => ({
      ...current,
      exercises: current.exercises.map((exercise) => exercise.exerciseId !== exerciseId ? exercise : {
        ...exercise,
        sets: exercise.sets.map((set) => set.id === setId ? { ...set, [field]: value } : set),
      }),
    }))
  }

  function toggleSet(exerciseId: string, setId: string) {
    setStarted(true)
    setPlan((current) => ({
      ...current,
      exercises: current.exercises.map((exercise) => exercise.exerciseId !== exerciseId ? exercise : {
        ...exercise,
        sets: exercise.sets.map((set) => set.id === setId ? { ...set, completed: !set.completed } : set),
      }),
    }))
  }

  async function finishWorkout() {
    if (!completedSets) {
      setNotice('Отметь хотя бы один выполненный подход')
      setShowFinish(false)
      return
    }
    setSaving(true)
    try {
      const updated = await api.saveWorkout(plan, duration)
      onUpdate(updated)
      setStarted(false)
      setFinished(true)
      setShowFinish(false)
      setNotice('Тренировка сохранена. Данные уже доступны AI-тренеру.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Не удалось сохранить тренировку')
    } finally {
      setSaving(false)
    }
  }

  function resetWorkout() {
    setPlan(clonePlan(data.plan))
    setSeconds(0)
    setFinished(false)
    setStarted(false)
  }

  const source = selectedExercise ? sources.find((item) => item.id === selectedExercise.sourceId) : null

  return (
    <div className="page today-page">
      <PageHeader
        overline={new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}
        title={finished ? 'Тренировка завершена' : 'Твоя следующая тренировка'}
        description={finished ? 'Результаты сохранены. Можно разобрать их с AI-тренером.' : 'Фиксируй фактическую работу — рекомендация строится только на этих данных.'}
        action={finished
          ? <Link to="/coach" className="primary-button"><Sparkles size={18} />Разобрать с AI</Link>
          : <button type="button" className={started ? 'timer-button active' : 'timer-button'} onClick={() => setStarted((value) => !value)}><Clock3 size={18} />{started ? timer : 'Начать'}<span>{started ? 'Пауза' : <Play size={14} />}</span></button>}
      />

      {data.motivation && (
        <section className={data.motivation.due ? 'motivation-banner due' : 'motivation-banner'} aria-label="Мотивация и напоминание">
          {data.motivation.due ? <BellRing size={22} /> : <Flame size={22} />}
          <div>
            <strong>{data.motivation.due ? 'Напоминание о тренировке' : `Серия ${data.motivation.streakWeeks} нед. подряд`}</strong>
            <p>{data.motivation.message}</p>
          </div>
        </section>
      )}

      <section className="workout-banner">
        <div><span className="workout-label">{data.plan.focus}</span><h2>{data.plan.title}</h2><p>{data.plan.exercises.length} упражнения · {totalSets} подходов · цель {data.profile.goal.toLowerCase()}</p></div>
        <div className="workout-progress" aria-label={`Выполнено ${completedSets} из ${totalSets} подходов`}><strong>{completedSets}</strong><span>/ {totalSets}<small>подходов</small></span></div>
      </section>

      <div className="section-heading"><h2>Программа</h2><span>Вес в килограммах</span></div>
      <div className="exercise-list">
        {plan.exercises.map((exercise, exerciseIndex) => {
          const done = exercise.sets.filter((set) => set.completed).length
          const nextSetId = exercise.sets.find((set) => !set.completed)?.id
          return (
            <article className="exercise-card" key={exercise.exerciseId}>
              <header className="exercise-header">
                <span className="exercise-index">{String(exerciseIndex + 1).padStart(2, '0')}</span>
                <div><h3>{exercise.name}</h3><p>{exercise.muscle} · {exercise.targetReps} повторений</p></div>
                <span className={done === exercise.sets.length ? 'exercise-count done' : 'exercise-count'}>{done}/{exercise.sets.length}</span>
                <button type="button" className="icon-button" aria-label={`Техника: ${exercise.name}`} onClick={() => setSelectedExercise(library.find((item) => item.id === exercise.exerciseId) || null)}><Info size={19} /></button>
              </header>
              <div className="exercise-progress" aria-hidden="true"><i style={{ width: `${(done / exercise.sets.length) * 100}%` }} /></div>
              <div className="set-labels" aria-hidden="true"><span>Подход</span><span>Вес, кг</span><span>Повторы</span><span>RPE</span><span>Готово</span></div>
              <div className="sets-list">
                {exercise.sets.map((set, setIndex) => (
                  <div className={set.completed ? 'set-row completed' : set.id === nextSetId ? 'set-row next' : 'set-row'} key={set.id}>
                    <span className="set-number">{setIndex + 1}</span>
                    <input aria-label={`${exercise.name}, подход ${setIndex + 1}: вес`} type="number" min="0" max="500" step="0.5" value={set.weight} onChange={(event) => updateSet(exercise.exerciseId, set.id, 'weight', Number(event.target.value))} />
                    <input aria-label={`${exercise.name}, подход ${setIndex + 1}: повторения`} type="number" min="0" max="100" value={set.reps} onChange={(event) => updateSet(exercise.exerciseId, set.id, 'reps', Number(event.target.value))} />
                    <input aria-label={`${exercise.name}, подход ${setIndex + 1}: RPE`} type="number" min="1" max="10" step="0.5" value={set.rpe} onChange={(event) => updateSet(exercise.exerciseId, set.id, 'rpe', Number(event.target.value))} />
                    <button type="button" className="set-check" aria-label={set.completed ? 'Отменить выполнение подхода' : 'Отметить подход выполненным'} aria-pressed={set.completed} onClick={() => toggleSet(exercise.exerciseId, set.id)}>{set.completed ? <Check size={20} /> : <ChevronRight size={20} />}</button>
                  </div>
                ))}
              </div>
              <footer className="exercise-footer"><span>Отдых {exercise.rest} сек</span><span>RPE — субъективная тяжесть от 1 до 10</span></footer>
            </article>
          )
        })}
      </div>

      {!finished && <button type="button" className="primary-button finish-button" onClick={() => setShowFinish(true)}><CircleCheck size={20} />Завершить тренировку<span>{completedSets}/{totalSets}</span></button>}
      {finished && <button type="button" className="secondary-button reset-button" onClick={resetWorkout}><RotateCcw size={18} />Подготовить новую тренировку</button>}

      {showFinish && <Modal title="Завершить тренировку?" onClose={() => setShowFinish(false)}>
        <div className="finish-summary"><div><strong>{completedSets}</strong><span>подходов выполнено</span></div><div><strong>{duration}</strong><span>минут длительность</span></div></div>
        <p className="muted-copy">Незавершённые подходы тоже сохранятся — это поможет AI увидеть реальный объём работы.</p>
        <button type="button" className="primary-button w-full" disabled={saving} onClick={finishWorkout}>{saving ? 'Сохраняем…' : 'Сохранить результаты'}</button>
      </Modal>}

      {selectedExercise && <Modal title={selectedExercise.name} onClose={() => setSelectedExercise(null)}>
        <p className="exercise-meta">{selectedExercise.muscle} · {selectedExercise.equipment}</p>
        <div className="technique-block"><h3>Техника</h3><p>{selectedExercise.technique}</p></div>
        <div className="technique-block"><h3>Частые ошибки</h3><p>{selectedExercise.errors}</p></div>
        <div className="technique-grid"><div><h3>Регрессия</h3><p>{selectedExercise.regression}</p></div><div><h3>Прогрессия</h3><p>{selectedExercise.progression}</p></div></div>
        {source && <a className="source-link" href={source.url} target="_blank" rel="noreferrer">Источник: {source.shortTitle}<ChevronRight size={16} /></a>}
      </Modal>}
      {notice && <div className="toast" role="status" aria-live="polite">{notice}</div>}
    </div>
  )
}
