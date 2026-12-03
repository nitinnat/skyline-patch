import { useEffect, useRef, useState } from 'react'
import { useFarm } from '../api/queries'
import type { FarmOut } from '../api/types'
import { useToast } from '../components/Toast'
import { Button, ErrorText } from '../components/ui'
import { bridge } from './bridge'
import type { Interaction, Owned } from './grid'
import { PlaceBanner } from './PlaceBanner'
import { PlantCard } from './PlantCard'
import { ShedPanel } from './ShedPanel'
import { ShopPanel } from './ShopPanel'

function Farm({ farm, timezone }: { farm: FarmOut; timezone: string }) {
  const holder = useRef<HTMLDivElement>(null)
  const latest = useRef(farm)
  const [interaction, setInteraction] = useState<Interaction | null>(null)
  const [closed, setClosed] = useState(false)
  const [placing, setPlacing] = useState<Owned>()
  const [game, setGame] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [attempt, setAttempt] = useState(0)
  const { toast, show } = useToast()

  useEffect(() => {
    latest.current = farm
    bridge.emit('set-farm', farm)
  }, [farm])
  useEffect(() => {
    let stop: (() => void) | undefined
    let gone = false
    import('./game').then(
      ({ startGame }) => {
        if (gone || !holder.current) return
        stop = startGame(holder.current, latest.current)
        setGame('ready')
      },
      () => {
        if (!gone) setGame('failed')
      },
    )
    return () => {
      gone = true
      stop?.()
    }
  }, [attempt])
  useEffect(
    () =>
      bridge.on('interact', (next) => {
        setInteraction(next)
        setClosed(false)
      }),
    [],
  )

  const pot = interaction?.kind === 'plant' && farm.pots.find(({ id }) => id === interaction.potId)
  const close = () => setClosed(true)
  const overlay = () => {
    if (placing) return <PlaceBanner chosen={placing} onDone={() => setPlacing(undefined)} />
    if (pot) return <PlantCard pot={pot} timezone={timezone} />
    if (closed) return null
    if (interaction?.kind === 'shop') return <ShopPanel farm={farm} onToast={show} onClose={close} />
    if (interaction?.kind === 'shed') return <ShedPanel farm={farm} onPlace={setPlacing} onClose={close} />
    return null
  }
  return (
    <div className="absolute inset-x-0 top-0 bottom-nav overflow-hidden bg-leaf">
      <div ref={holder} className="size-full touch-none [&_canvas]:block [&_canvas]:touch-none" />
      {game !== 'ready' && (
        <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 p-4 text-paper">
          {game === 'loading' ? (
            <p>Loading the farm...</p>
          ) : (
            <>
              <p role="alert">The farm could not load.</p>
              <Button
                look="coin"
                onClick={() => {
                  setGame('loading')
                  setAttempt(attempt + 1)
                }}
              >
                Try again
              </Button>
            </>
          )}
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0 top-[55%] bottom-0 flex items-end justify-center p-2">
        {overlay()}
      </div>
      {toast}
    </div>
  )
}

export function FarmPage({ timezone }: { timezone: string }) {
  const farm = useFarm()
  if (!farm.data)
    return farm.isError ? (
      <div className="grid justify-items-start gap-3 p-4">
        <ErrorText error={farm.error} />
        <Button onClick={() => farm.refetch()}>Try again</Button>
      </div>
    ) : (
      <p className="p-4">Loading...</p>
    )
  return <Farm farm={farm.data} timezone={timezone} />
}
