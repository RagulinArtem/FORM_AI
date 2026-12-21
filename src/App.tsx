import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { RefreshCw } from 'lucide-react'
import { api, getActiveProfileId, setActiveProfileId } from '@/lib/api'
import type { Bootstrap, ExerciseDetails, Source } from '@/types'
import { Layout, Logo } from '@/components/Layout'
const Today = lazy(() => import('@/pages/Today'))
const Progress = lazy(() => import('@/pages/Progress'))
const Coach = lazy(() => import('@/pages/Coach'))
const Team = lazy(() => import('@/pages/Team'))
const Profile = lazy(() => import('@/pages/Profile'))

export default function App() {
  const [activeProfileId, setActive] = useState(getActiveProfileId)
  const [data, setData] = useState<Bootstrap | null>(null)
  const [library, setLibrary] = useState<ExerciseDetails[]>([])
  const [sources, setSources] = useState<Source[]>([])
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const [bootstrap, knowledge] = await Promise.all([api.bootstrap(activeProfileId), api.exercises()])
      setError('')
      setData(bootstrap)
      setLibrary(knowledge.exercises)
      setSources(knowledge.sources)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось загрузить приложение')
    }
  }, [activeProfileId])

  // The request updates state only after awaiting the external API response.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load() }, [load])

  function switchProfile(id: string) {
    setActiveProfileId(id)
    setData(null)
    setActive(id)
  }

  if (error && !data) return <div className="fatal-screen"><Logo /><h1>Не удалось загрузить данные</h1><p>{error}</p><button type="button" className="primary-button" onClick={load}><RefreshCw size={18} />Повторить</button></div>
  if (!data) return <div className="loading-screen"><Logo /><div className="loading-track"><i /></div><p>Загружаем отдельный демо-профиль</p></div>

  return (
    <Suspense fallback={<div className="loading-screen"><Logo /><div className="loading-track"><i /></div><p>Загружаем раздел</p></div>}>
      <Routes key={data.activeProfileId}>
      <Route element={<Layout profile={data.profile} profiles={data.profiles} activeProfileId={data.activeProfileId} aiConfigured={data.aiConfigured} onSwitch={switchProfile} />}>
        <Route index element={<Today data={data} library={library} sources={sources} onUpdate={setData} />} />
        <Route path="progress" element={<Progress data={data} />} />
        <Route path="coach" element={<Coach data={data} onUpdate={setData} />} />
        <Route path="team" element={<Team data={data} library={library} onUpdate={setData} />} />
        <Route path="profile" element={<Profile data={data} sources={sources} onUpdate={setData} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
      </Routes>
    </Suspense>
  )
}
