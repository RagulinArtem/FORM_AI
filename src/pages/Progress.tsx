import { ArrowDownRight, ArrowUpRight, CalendarCheck, Dumbbell, Gauge, Weight } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Bootstrap } from '@/types'
import { PageHeader } from '@/components/PageHeader'

export default function Progress({ data }: { data: Bootstrap }) {
  const { stats } = data
  const bench = data.workouts.slice(-6).map((workout) => {
    const exercise = workout.exercises.find((item) => item.exerciseId === 'bench-press')
    const topWeight = Math.max(0, ...(exercise?.sets.filter((set) => set.completed).map((set) => set.weight) || [0]))
    return { date: workout.performedAt, weight: topWeight }
  }).filter((item) => item.weight > 0)
  const first = bench[0]?.weight || 0
  const last = bench.at(-1)?.weight || 0
  const progress = first ? Math.round((last / first - 1) * 100) : 0

  return (
    <div className="page progress-page">
      <PageHeader overline="Аналитика по фактическим подходам" title="Прогресс без догадок" description="Объём, регулярность и рабочие веса рассчитываются напрямую из журнала тренировок." />
      <section className="stats-grid">
        <article className="stat-card"><div className="stat-icon"><CalendarCheck size={20} /></div><span>Тренировки за 7 дней</span><strong>{stats.weekWorkouts}<small> / {data.profile.daysPerWeek}</small></strong><p>Цель по числу занятий</p></article>
        <article className="stat-card"><div className="stat-icon"><Weight size={20} /></div><span>Объём за 7 дней</span><strong>{stats.weekVolume.toLocaleString('ru-RU')}<small> кг</small></strong><p className={stats.volumeChange >= 0 ? 'positive' : 'negative'}>{stats.volumeChange >= 0 ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />}{Math.abs(stats.volumeChange)}% к прошлой неделе</p></article>
        <article className="stat-card"><div className="stat-icon"><Gauge size={20} /></div><span>Регулярность</span><strong>{stats.consistency}<small>%</small></strong><p>Выполнение недельной цели</p></article>
        <article className="stat-card accent-stat"><div className="stat-icon"><Dumbbell size={20} /></div><span>Всего тренировок</span><strong>{stats.totalWorkouts}</strong><p>История уже доступна AI</p></article>
      </section>

      <section className="chart-panel">
        <div className="section-heading"><div><h2>Тренировочный объём</h2><p>Сумма вес × повторения по завершённым подходам</p></div><span>Последние {stats.chart.length} занятий</span></div>
        <div className="chart-wrap" aria-label="График тренировочного объёма">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stats.chart} margin={{ top: 12, right: 0, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 6" />
              <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: 'var(--chart-text)', fontSize: 12 }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--chart-text)', fontSize: 12 }} />
              <Tooltip cursor={{ fill: 'var(--chart-hover)' }} contentStyle={{ background: 'var(--tooltip-bg)', border: '1px solid var(--tooltip-border)', borderRadius: 12, color: 'var(--tooltip-text)' }} formatter={(value) => [`${Number(value).toLocaleString('ru-RU')} кг`, 'Объём']} />
              <Bar dataKey="volume" fill="var(--chart-bar)" radius={[7, 7, 2, 2]} maxBarSize={44} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="progress-split">
        <article className="progress-detail">
          <div className="section-heading"><div><h2>Жим штанги лёжа</h2><p>Максимальный рабочий вес в тренировке</p></div><span className={progress >= 0 ? 'progress-badge positive' : 'progress-badge negative'}>{progress >= 0 ? '+' : ''}{progress}%</span></div>
          <div className="weight-trend">
            {bench.length ? bench.map((item, index) => <div key={item.date} className={index === bench.length - 1 ? 'trend-point current' : 'trend-point'}><span>{item.weight} кг</span><i style={{ height: `${Math.max(18, (item.weight / Math.max(...bench.map((point) => point.weight))) * 100)}%` }} /><small>{new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'numeric' }).format(new Date(item.date))}</small></div>) : <p className="empty-chart">Недостаточно выполненных подходов для динамики веса. Сохраните первую тренировку.</p>}
          </div>
        </article>
        <article className="insight-panel">
          <p className="overline">Что видно по данным</p><h2>{stats.consistency >= 75 ? 'Ритм уже сформирован' : 'Сначала — стабильный ритм'}</h2>
          <p>{stats.consistency >= 75 ? 'Ты выполняешь большую часть недельного плана. Следующий шаг — небольшая прогрессия без одновременного роста веса и объёма.' : 'Не компенсируй пропуски резким увеличением объёма. Сделай программу выполнимой и стабилизируй неделю.'}</p>
          <div className="consistency-track"><i style={{ width: `${stats.consistency}%` }} /></div><span>{stats.consistency}% недельной цели</span>
        </article>
      </section>
    </div>
  )
}
