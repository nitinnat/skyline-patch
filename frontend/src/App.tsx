import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { useGarden } from './api/queries'
import { Splash, Spinner } from './components/Splash'
import { Button } from './components/ui'
import { FarmPage } from './farm/FarmPage'
import { LaptopScreen } from './pairing/LaptopScreen'
import { PairingScreen } from './pairing/PairingScreen'
import { useAccess, useAccessFollowsRefusals, useLaptopLink, useOnLaptop } from './pairing/queries'
import { Setup } from './setup/Setup'

const GalleryPage = lazy(() => import('./gallery/GalleryPage'))
const SoundPage = lazy(() => import('./audio/SoundPage'))

const loading = (
  <Splash>
    <Spinner />
    <p className="font-display text-xl font-semibold">Loading...</p>
  </Splash>
)

// A device that is neither the laptop nor paired gets the pairing screen, or on the laptop's own address the screen
// that says how to open the game there; if the check itself fails, the garden's own request shows the error, since
// every garden route is behind the same check.
export default function App() {
  const access = useAccess()
  const onLaptop = useOnLaptop().data
  const link = useLaptopLink()
  const { pathname } = useLocation()
  useAccessFollowsRefusals(access.data)
  if (pathname === '/gallery' || pathname === '/sound')
    return (
      <Suspense fallback={<p className="grid min-h-dvh place-items-center">Loading...</p>}>
        {pathname === '/sound' ? <SoundPage /> : <GalleryPage />}
      </Suspense>
    )
  if (access.isPending || link.isPending) return loading
  if (access.data === 'none') return <Splash>{onLaptop ? <LaptopScreen error={link.error} /> : <PairingScreen />}</Splash>
  return <Game />
}

function Game() {
  const garden = useGarden()
  const { pathname } = useLocation()
  if (garden.isPending) return loading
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
