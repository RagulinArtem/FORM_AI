import { useCallback, useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { RefreshCw } from 'lucide-react'
import { api } from '@/lib/api'
import type { Bootstrap, ExerciseDetails, Source } from '@/types'
import { Layout, Logo } from '@/components/Layout'
import Today from '@/pages/Today'
import Progress from '@/pages/Progress'
import Coach from '@/pages/Coach'
import Profile from '@/pages/Profile'

export default function App() {
  const [data, setData] = useState<Bootstrap | null>(null)
  const [library, setLibrary] = useState<ExerciseDetails[]>([])
  const [sources, setSources] = useState<Source[]>([])
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const [bootstrap, knowledge] = await Promise.all([api.bootstrap(), api.exercises()])
      setError('')
      setData(bootstrap)
      setLibrary(knowledge.exercises)
      setSources(knowledge.sources)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось загрузить приложение')
    }
  }, [])

  // The request updates state only after awaiting the external API response.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load() }, [load])

  if (error && !data) return <div className="fatal-screen"><Logo /><h1>Не удалось загрузить данные</h1><p>{error}</p><button type="button" className="primary-button" onClick={load}><RefreshCw size={18} />Повторить</button></div>
  if (!data) return <div className="loading-screen"><Logo /><div className="loading-track"><i /></div><p>Загружаем твой тренировочный план</p></div>

  return (
    <Routes>
      <Route element={<Layout profile={data.profile} aiConfigured={data.aiConfigured} />}>
        <Route index element={<Today data={data} library={library} sources={sources} onUpdate={setData} />} />
        <Route path="progress" element={<Progress data={data} />} />
        <Route path="coach" element={<Coach data={data} onUpdate={setData} />} />
        <Route path="profile" element={<Profile data={data} sources={sources} onUpdate={setData} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
