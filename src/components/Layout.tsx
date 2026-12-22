import { BarChart3, Bot, Dumbbell, UserRound, UsersRound } from 'lucide-react'
import { NavLink, Outlet } from 'react-router'
import type { DemoProfile, Profile } from '@/types'

const navigation = [
  { to: '/', label: 'Тренировка', short: 'Сегодня', icon: Dumbbell },
  { to: '/progress', label: 'Прогресс', short: 'Прогресс', icon: BarChart3 },
  { to: '/coach', label: 'AI-тренер', short: 'AI-тренер', icon: Bot },
  { to: '/team', label: 'Тест и RAG', short: 'Команда', icon: UsersRound },
  { to: '/profile', label: 'Профиль', short: 'Профиль', icon: UserRound },
]

export function Logo() {
  return <NavLink to="/" className="logo" aria-label="Form AI — на главную"><span>FORM</span><i>AI</i></NavLink>
}

export function Layout({ profile, profiles, activeProfileId, aiConfigured, onSwitch }: {
  profile: Profile
  profiles: DemoProfile[]
  activeProfileId: string
  aiConfigured: boolean
  onSwitch: (id: string) => void
}) {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">К содержимому</a>
      <aside className="sidebar">
        <Logo />
        <span className="demo-tag">Командное демо</span>
        <nav className="side-nav" aria-label="Основная навигация">
          {navigation.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              {({ isActive }) => <><Icon size={20} strokeWidth={1.8} /><span>{label}</span>{isActive && <i className="nav-marker" aria-hidden="true" />}</>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="ai-status"><span className={aiConfigured ? 'status-dot' : 'status-dot offline'} />{aiConfigured ? 'AI на связи' : 'Локальные правила'}</div>
          <div className="profile-chip"><span>{profile.name.slice(0, 1).toUpperCase()}</span><div><select aria-label="Выбрать демо-профиль" value={activeProfileId} onChange={(event) => onSwitch(event.target.value)}>{profiles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><small>{activeProfileId === 'artem' ? 'Модератор демо' : 'Тестировщик'}</small></div></div>
        </div>
      </aside>
      <header className="mobile-header"><Logo /><span className="mobile-demo-tag">Демо</span><NavLink to="/profile" className="mobile-avatar" aria-label="Открыть профиль">{profile.name.slice(0, 1).toUpperCase()}</NavLink></header>
      <main className="main-content" id="main"><Outlet /></main>
      <nav className="bottom-nav" aria-label="Мобильная навигация">
        {navigation.map(({ to, short, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => isActive ? 'active' : ''}>
            {({ isActive }) => <><Icon size={21} /><span>{short}</span>{isActive && <i className="mobile-nav-dot" aria-hidden="true" />}</>}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
