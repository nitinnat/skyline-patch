import { lazy, Suspense } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import { useGarden, useToday } from './api/queries'
import { FarmPage } from './farm/FarmPage'
import { GardenPage } from './garden/GardenPage'
import { Setup } from './setup/Setup'

const GalleryPage = lazy(() => import('./gallery/GalleryPage'))
const SoundPage = lazy(() => import('./audio/SoundPage'))

const tabs = [
  { to: '/', label: 'Garden' },
  { to: '/farm', label: 'Farm' },
  { to: '/setup', label: 'Setup' },
]

function Coins() {
  const { data } = useToday()
  if (!data) return null
  return (
    <p data-coins className="flex items-center gap-1.5 font-semibold tabular-nums">
      <span aria-hidden className="size-3.5 rounded-full bg-coin ring-1 ring-ink" />
      {data.garden.coins}
      <span className="sr-only"> coins</span>
    </p>
  )
}

export default function App() {
  const garden = useGarden()
  const { pathname } = useLocation()
  if (pathname === '/gallery' || pathname === '/sound')
    return (
      <Suspense fallback={<p className="grid min-h-dvh place-items-center">Loading...</p>}>
        {pathname === '/sound' ? <SoundPage /> : <GalleryPage />}
      </Suspense>
    )
  if (garden.isPending) return <p className="grid min-h-dvh place-items-center">Loading...</p>
  if (garden.isError)
    return (
      <div className="grid min-h-dvh place-content-center justify-items-center gap-4 p-4 text-center">
        <p>{garden.error.message}</p>
        <button
          type="button"
          className="min-h-11 rounded-md bg-leaf px-5 font-semibold text-paper"
          onClick={() => garden.refetch()}
        >
          Try again
        </button>
      </div>
    )
  return (
    <div className="flex min-h-dvh flex-col">
      <header
        className={
          'flex h-header items-center justify-between gap-4 bg-wood px-4 pt-[env(safe-area-inset-top)] text-paper'
        }
      >
        <h1 className="truncate py-3 text-lg font-semibold">{garden.data?.name ?? 'Garden Game'}</h1>
        {garden.data && <Coins />}
      </header>
      <main className="relative flex-1 pb-nav">
        <Routes>
          {garden.data && (
            <>
              <Route path="/" element={<GardenPage timezone={garden.data.timezone} />} />
              <Route path="/farm" element={<FarmPage garden={garden.data} />} />
            </>
          )}
          <Route path="/setup" element={<Setup garden={garden.data} />} />
          <Route path="*" element={<Navigate to={garden.data ? '/' : '/setup'} replace />} />
        </Routes>
      </main>
      <nav
        className="fixed inset-x-0 bottom-0 flex h-nav border-t-2 border-wood bg-paper pb-[env(safe-area-inset-bottom)]"
      >
        {tabs.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              `flex flex-1 items-center justify-center text-sm ${
                isActive ? 'bg-leaf font-semibold text-paper' : 'text-wood'
              }`
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
