import { useState } from 'react'
import { BookOpenCheck, Check, Database, Minus, Plus, Save, ShieldCheck } from 'lucide-react'
import { api } from '@/lib/api'
import type { Bootstrap, Profile as ProfileType, Source } from '@/types'
import { PageHeader } from '@/components/PageHeader'

export default function Profile({ data, sources, onUpdate }: { data: Bootstrap; sources: Source[]; onUpdate: (data: Bootstrap) => void }) {
  const [profile, setProfile] = useState<ProfileType>({ ...data.profile })
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setSaved(false)
    setError('')
    try {
      onUpdate(await api.updateProfile(profile))
      setSaved(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось сохранить профиль')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page profile-page">
      <PageHeader overline="Персональный контекст" title="Профиль и данные" description="Эти параметры попадают в программу и AI-запрос. История хранится в серверной SQLite-базе." />
      <div className="profile-layout">
        <form className="profile-form" onSubmit={submit}>
          <div className="form-heading"><div className="profile-avatar">{profile.name.slice(0, 1).toUpperCase()}</div><div><h2>Настройки атлета</h2><p>Без аккаунтов и лишнего onboarding в MVP</p></div></div>
          <label>Имя<input value={profile.name} maxLength={60} required onChange={(event) => setProfile({ ...profile, name: event.target.value })} /></label>
          <label>Цель<select value={profile.goal} onChange={(event) => setProfile({ ...profile, goal: event.target.value })}><option>Сила и мышечная масса</option><option>Сила</option><option>Мышечная масса</option><option>Общая физическая форма</option></select></label>
          <label>Опыт<select value={profile.level} onChange={(event) => setProfile({ ...profile, level: event.target.value })}><option>Новичок</option><option>Средний</option><option>Продвинутый</option></select></label>
          <div className="days-field"><span>Тренировок в неделю<small>Используется в цели регулярности</small></span><div><button type="button" aria-label="Уменьшить число тренировок" disabled={profile.daysPerWeek <= 1} onClick={() => setProfile({ ...profile, daysPerWeek: profile.daysPerWeek - 1 })}><Minus size={18} /></button><strong>{profile.daysPerWeek}</strong><button type="button" aria-label="Увеличить число тренировок" disabled={profile.daysPerWeek >= 7} onClick={() => setProfile({ ...profile, daysPerWeek: profile.daysPerWeek + 1 })}><Plus size={18} /></button></div></div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="primary-button" disabled={saving}>{saved ? <Check size={18} /> : <Save size={18} />}{saving ? 'Сохраняем…' : saved ? 'Сохранено' : 'Сохранить профиль'}</button>
        </form>

        <aside className="data-panel">
          <p className="overline">Data & RAG</p><h2>Что знает система</h2><p>Тренировки и знания разделены. Это снижает риск выдуманной статистики и позволяет проверить источник рекомендации.</p>
          <div className="data-metrics"><div><Database size={20} /><strong>{data.workouts.length}</strong><span>тренировок в журнале</span></div><div><BookOpenCheck size={20} /><strong>{data.knowledge.exercises}</strong><span>карточек упражнений</span></div><div><ShieldCheck size={20} /><strong>{data.knowledge.rules}</strong><span>правила адаптации</span></div></div>
          <h3>Базовые источники</h3>
          {sources.map((source) => <a key={source.id} href={source.url} target="_blank" rel="noreferrer" className="profile-source"><strong>{source.shortTitle}</strong><span>{source.authors}</span></a>)}
          <p className="privacy-note">Для production доступ к приложению закрывается на уровне Nginx. API-ключи не входят в клиентский bundle.</p>
        </aside>
      </div>
    </div>
  )
}
