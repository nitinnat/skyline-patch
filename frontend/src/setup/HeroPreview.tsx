import { useEffect, useRef, useState } from 'react'
import { useGarden } from '../api/queries'
import type { Outfit } from '../world/types'
import type { HeroView } from './heroView'

export function HeroPreview({
  outfit,
  beard,
  className = 'h-56 w-40',
}: {
  outfit: Outfit
  beard: boolean
  className?: string
}) {
  const garden = useGarden().data
  const holder = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<HeroView>()
  const [status, setStatus] = useState<'loading' | 'ready' | 'unsupported' | 'failed'>('loading')
  const [shown, setShown] = useState(false)
  const latitude = garden?.latitude
  const longitude = garden?.longitude

  useEffect(() => {
    if (latitude === undefined || longitude === undefined) return
    let gone = false
    let mounted: HeroView | null = null
    import('./heroView')
      .then(({ mountHero }) => {
        if (gone || !holder.current) return
        mounted = mountHero(holder.current, { latitude, longitude })
        setView(mounted ?? undefined)
        setStatus(mounted ? 'ready' : 'unsupported')
      })
      .catch((error: unknown) => {
        console.error('[hero-preview] the preview could not start', error)
        if (!gone) setStatus('failed')
      })
    return () => {
      gone = true
      mounted?.dispose()
      setView(undefined)
    }
  }, [latitude, longitude])

  useEffect(() => {
    view?.show({ outfit, beard }).then(
      () => setShown(true),
      (error: unknown) => {
        console.error('[hero-preview] the character could not load', error)
        setStatus('failed')
      },
    )
  }, [view, outfit, beard])

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-[1.25rem] bg-linear-to-b from-[#cfeaff] via-[#e9f3f5] to-[#f6eedd] ring-1 ring-line ${className}`}
    >
      <div ref={holder} role="img" aria-label="Your character" className="absolute inset-0" />
      {status === 'unsupported' || status === 'failed' ? (
        <p className="absolute inset-0 grid place-items-center p-2 text-center text-sm">
          {status === 'failed' ? 'Your character could not load.' : 'This device cannot show the 3D view.'}
        </p>
      ) : (
        !shown && (
          <div aria-hidden className="absolute inset-x-0 bottom-6 grid animate-pulse justify-items-center gap-1">
            <span className="size-12 rounded-full bg-wood/15" />
            <span className="h-24 w-16 rounded-t-3xl bg-wood/15" />
          </div>
        )
      )}
    </div>
  )
}
