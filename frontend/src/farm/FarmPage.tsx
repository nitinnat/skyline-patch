import { useEffect, useRef, useState } from 'react'
import { useFarm } from '../api/queries'
import type { FarmOut, Garden } from '../api/types'
import { useToast } from '../components/Toast'
import { Button, ErrorText } from '../components/ui'
import { bridge } from './bridge'
import type { Interaction, Owned } from './grid'
import { PlaceBanner } from './PlaceBanner'
import { PlantCard } from './PlantCard'
import { ShedPanel } from './ShedPanel'
import { ShopPanel } from './ShopPanel'

function Farm({ farm, garden }: { farm: FarmOut; garden: Garden }) {
  const holder = useRef<HTMLDivElement>(null)
  const latest = useRef(farm)
  const [interaction, setInteraction] = useState<Interaction | null>(null)
  const [closed, setClosed] = useState(false)
  const [placing, setPlacing] = useState<Owned>()
  const [game, setGame] = useState<'loading' | 'ready' | 'failed' | 'no-webgl'>('loading')
  const [attempt, setAttempt] = useState(0)
  const { toast, show } = useToast()
  const { latitude, longitude } = garden

  useEffect(() => {
    latest.current = farm
    bridge.emit('set-farm', farm)
  }, [farm])
  useEffect(() => {
    let stop: (() => void) | undefined
    let gone = false
    import('./FarmScene3D')
      .then(({ startFarm }) => {
        if (gone || !holder.current) return
        stop = startFarm(holder.current, latest.current, { latitude, longitude })
        setGame('ready')
      })
      .catch((error: Error) => {
        if (!gone) setGame(error.name === 'NoWebGL' ? 'no-webgl' : 'failed')
      })
    return () => {
      gone = true
      stop?.()
    }
  }, [attempt, latitude, longitude])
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
    if (pot) return <PlantCard pot={pot} timezone={garden.timezone} />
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
          ) : game === 'no-webgl' ? (
            <p role="alert">This device cannot show the 3D farm.</p>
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

export function FarmPage({ garden }: { garden: Garden }) {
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
  return <Farm farm={farm.data} garden={garden} />
}
