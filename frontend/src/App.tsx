import { NavLink, Route, Routes } from 'react-router'

const tabs = [
  { to: '/', label: 'Garden' },
  { to: '/farm', label: 'Farm' },
  { to: '/setup', label: 'Setup' },
]

export default function App() {
  return (
    <div className="flex min-h-dvh flex-col">
      <main className="flex-1">
        <Routes>
          <Route path="/" element={null} />
          <Route path="/farm" element={null} />
          <Route path="/setup" element={null} />
        </Routes>
      </main>
      <nav className="sticky bottom-0 flex border-t border-stone-200 bg-white">
        {tabs.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              `flex-1 py-3 text-center text-sm ${isActive ? 'font-semibold text-emerald-700' : 'text-stone-500'}`
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
