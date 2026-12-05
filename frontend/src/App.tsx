import { lazy, type ReactNode, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { useGarden } from './api/queries'
import { Button } from './components/ui'
import { FarmPage } from './farm/FarmPage'
import { Setup } from './setup/Setup'

const GalleryPage = lazy(() => import('./gallery/GalleryPage'))
const SoundPage = lazy(() => import('./audio/SoundPage'))

function Splash({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh place-content-center justify-items-center gap-4 bg-linear-to-b from-[#bfe0f2] via-[#d8ecd2] to-[#9cc58f] p-6 text-center">
      {children}
    </div>
  )
}

const spinner = (
  <span
    aria-hidden
    className="size-12 animate-spin rounded-full border-4 border-white/60 border-t-leaf motion-reduce:animate-none"
  />
)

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
        {spinner}
        <p className="font-display text-xl font-semibold">Loading...</p>
      </Splash>
    )
  if (garden.isError)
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
