import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { useGarden } from './api/queries'
import { Splash, Spinner } from './components/Splash'
import { Button } from './components/ui'
import { FarmPage } from './farm/FarmPage'
import { Setup } from './setup/Setup'

const GalleryPage = lazy(() => import('./gallery/GalleryPage'))
const SoundPage = lazy(() => import('./audio/SoundPage'))

export default function App() {
  const garden = useGarden()
  const { pathname } = useLocation()
  if (pathname === '/gallery' || pathname === '/sound')
    return (
      <Suspense fallback={<p className="grid min-h-dvh place-items-center">Loading...</p>}>
        {pathname === '/sound' ? <SoundPage /> : <GalleryPage />}
      </Suspense>
    )
  if (garden.isPending)
    return (
      <Splash>
        <Spinner />
        <p className="font-display text-xl font-semibold">Loading...</p>
      </Splash>
    )
  // A failed refetch keeps the last good garden: only a garden that never loaded takes the whole screen.
  if (garden.isError && !garden.data)
    return (
      <Splash>
        <p className="max-w-sm font-display text-xl font-semibold">{garden.error.message}</p>
        <Button look="primary" onClick={() => garden.refetch()}>
          Try again
        </Button>
      </Splash>
    )
  return (
    <div
      key={pathname === '/setup' ? 'setup' : 'farm'}
      className="min-h-dvh animate-[route-in_240ms_ease_backwards] motion-reduce:animate-none"
    >
      <Routes>
        {garden.data && <Route path="/" element={<FarmPage garden={garden.data} />} />}
        <Route path="/setup" element={<Setup garden={garden.data} />} />
        <Route path="*" element={<Navigate to={garden.data ? '/' : '/setup'} replace />} />
      </Routes>
    </div>
  )
}
