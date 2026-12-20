import { BarChart3, Bot, Dumbbell, UserRound } from 'lucide-react'
import { NavLink, Outlet } from 'react-router'
import type { Profile } from '@/types'

const navigation = [
  { to: '/', label: 'Тренировка', short: 'Сегодня', icon: Dumbbell },
  { to: '/progress', label: 'Прогресс', short: 'Прогресс', icon: BarChart3 },
  { to: '/coach', label: 'AI-тренер', short: 'AI-тренер', icon: Bot },
  { to: '/profile', label: 'Профиль', short: 'Профиль', icon: UserRound },
]

export function Logo() {
  return <NavLink to="/" className="logo" aria-label="Form AI — на главную"><span>FORM</span><i>AI</i></NavLink>
}

export function Layout({ profile, aiConfigured }: { profile: Profile; aiConfigured: boolean }) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Logo />
        <nav className="side-nav" aria-label="Основная навигация">
          {navigation.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <Icon size={20} strokeWidth={1.8} /><span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="ai-status"><span className={aiConfigured ? 'status-dot' : 'status-dot offline'} />{aiConfigured ? 'AI на связи' : 'Локальные правила'}</div>
          <div className="profile-chip"><span>{profile.name.slice(0, 1).toUpperCase()}</span><div><b>{profile.name}</b><small>{profile.level}</small></div></div>
        </div>
      </aside>
      <header className="mobile-header"><Logo /><NavLink to="/profile" className="mobile-avatar" aria-label="Открыть профиль">{profile.name.slice(0, 1).toUpperCase()}</NavLink></header>
      <main className="main-content"><Outlet /></main>
      <nav className="bottom-nav" aria-label="Мобильная навигация">
        {navigation.map(({ to, short, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => isActive ? 'active' : ''}>
            <Icon size={21} /><span>{short}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
