import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ambience } from '../audio'
import { SoundControl } from '../audio/SoundControl'
import { useFarm, useGarden, useToday } from '../api/queries'
import type { FarmOut, Garden } from '../api/types'
import { CoinCounter } from '../components/CoinCounter'
import { BuildIcon, LayoutIcon, QuestsIcon, ShopIcon } from '../components/icons'
import { play } from '../components/sound'
import { useToast } from '../components/Toast'
import { Button, ErrorText, Sheet, useWide } from '../components/ui'
import { CoinFlight, type Flight, flightFromElement } from '../garden/CoinFlight'
import { PotSheet } from '../garden/PotSheet'
import { sunPhase } from '../world/sun'
import { bridge } from './bridge'
import { FarmEditor } from './FarmEditor'
import type { Interaction, Owned } from './grid'
import { Dock, DockButton, DockLink, GardenChip, Headline, useWeatherNow } from './Hud'
import { PlaceBanner } from './PlaceBanner'
import { ShedPanel } from './ShedPanel'
import { ShopPanel } from './ShopPanel'
import { TodayPanel } from './TodayPanel'
import { useWeatherChoice, weatherFor } from './weatherChoice'

function Farm({ farm, garden }: { farm: FarmOut; garden: Garden }) {
  const holder = useRef<HTMLDivElement>(null)
  const latest = useRef(farm)
  const today = useToday()
  const live = useWeatherNow().data
  const [choice, choose] = useWeatherChoice()
  const weather = useMemo(() => weatherFor(choice, live), [choice, live])
  const areas = useGarden().data?.areas ?? garden.areas
  const wide = useWide()
  const [interaction, setInteraction] = useState<Interaction | null>(null)
  const [closed, setClosed] = useState(false)
  const [placing, setPlacing] = useState<Owned>()
  const [potId, setPotId] = useState<number>()
  const [todayOpen, setTodayOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [flight, setFlight] = useState<Flight>()
  const [landed] = useState(() => () => setFlight(undefined))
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
        if (next?.kind === 'plant') return setPotId(next.potId)
        setInteraction(next)
        setClosed(false)
      }),
    [],
  )
  useEffect(() => {
    bridge.emit('set-edit-mode', editing)
    if (editing) return
    return bridge.on('open-pot', (id) => {
      play('open')
      setPotId(id)
    })
  }, [editing])
  useEffect(() => () => bridge.emit('set-edit-mode', false), [])
  useEffect(() => {
    const phase = () => ambience.set('farm', sunPhase(latitude, longitude, new Date()).phase)
    phase()
    const timer = setInterval(phase, 60_000)
    return () => {
      clearInterval(timer)
      ambience.set(null, 'day')
    }
  }, [latitude, longitude])
  useEffect(() => {
    if (!weather) return
    ambience.setWeather({ condition: weather.condition, wind_mph: weather.wind_mph ?? 0 })
    if (game === 'ready') bridge.emit('set-weather', weather)
  }, [weather, game])

  const pots = today.data?.areas.flatMap((area) => area.pots) ?? []
  const pot = potId === undefined ? undefined : pots.find(({ id }) => id === potId)
  const open = today.data?.quests.filter(({ status }) => status === 'open').length ?? 0
  const events = {
    onToast: show,
    onPaid: (from: Element | null) => setFlight(flightFromElement(from)),
  }
  const openPot = (id: number) => {
    play('open')
    setTodayOpen(false)
    setPotId(id)
  }
  const shop = interaction?.kind === 'shop' && !closed
  const panel = () => {
    if (placing) return <PlaceBanner chosen={placing} onDone={() => setPlacing(undefined)} />
    if (closed) return null
    if (interaction?.kind === 'shop') return <ShopPanel farm={farm} onToast={show} onClose={() => setClosed(true)} />
    if (interaction?.kind === 'shed')
      return <ShedPanel farm={farm} onPlace={setPlacing} onClose={() => setClosed(true)} />
    return null
  }
  const quests = (inSheet: boolean) =>
    today.data && <TodayPanel today={today.data} inSheet={inSheet} onOpen={openPot} {...events} />

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#9cc58f]">
      <div ref={holder} className="farm-scene size-full touch-none [&_canvas]:block [&_canvas]:touch-none" />
      {game !== 'ready' && (
        <div className="absolute inset-0 grid place-content-center justify-items-center gap-4 bg-linear-to-b from-[#bfe0f2] via-[#d8ecd2] to-[#9cc58f] p-6 text-center">
          {game === 'loading' ? (
            <>
              <span
                aria-hidden
                className="size-12 animate-spin rounded-full border-4 border-white/60 border-t-leaf motion-reduce:animate-none"
              />
              <p className="font-display text-xl font-semibold">Loading the farm...</p>
            </>
          ) : game === 'no-webgl' ? (
            <p role="alert" className="max-w-xs font-bold">
              This device cannot show the 3D farm.
            </p>
          ) : (
            <>
              <p role="alert" className="font-display text-xl font-semibold">
                The farm could not load.
              </p>
              <Button
                look="primary"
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

      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 px-3 pt-[calc(var(--spacing-safe-t)+0.75rem)] lg:px-5">
        <div className="pointer-events-auto grid min-w-0 gap-1.5">
          <GardenChip
            name={garden.name}
            latitude={latitude}
            longitude={longitude}
            today={today.data}
            now={weather}
            choice={choice}
            onChoose={(next) => {
              play('toggle')
              choose(next)
            }}
          />
          {today.data?.headline && <Headline text={today.data.headline} />}
        </div>
        <div className="pointer-events-auto flex shrink-0 items-center gap-2">
          <CoinCounter coins={farm.coins} />
          <SoundControl className="glass text-ink" />
        </div>
      </header>

      {wide && today.data && !editing && (
        <aside className="glass absolute top-[calc(var(--spacing-safe-t)+6.5rem)] bg-cream/92! bottom-28 left-5 z-10 w-[23rem] overflow-y-auto overscroll-contain rounded-panel p-4">
          {quests(false)}
        </aside>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 grid justify-items-center gap-3 px-3 pb-[calc(var(--spacing-safe-b)+0.75rem)]">
        {today.isError && !editing && (
          <div
            role="alert"
            className="glass pointer-events-auto flex w-full max-w-xl items-center gap-3 rounded-[1.25rem] p-2.5 pl-4"
          >
            <p className="flex-1 text-sm font-bold">Today's quests could not load. {today.error.message}</p>
            <Button size="sm" onClick={() => today.refetch()}>
              Try again
            </Button>
          </div>
        )}
        {!areas.length && !editing && (
          <div className="glass pointer-events-auto grid w-full max-w-xl gap-2 rounded-[1.25rem] p-4 text-center">
            <p className="font-display text-lg font-semibold">Your garden has no areas yet</p>
            <p className="text-sm text-ink-soft">Add a balcony or a bed in Setup, and it appears here as a yard.</p>
            <Link to="/setup" className="justify-self-center font-bold text-leaf-deep underline">
              Go to Setup
            </Link>
          </div>
        )}
        {editing ? (
          <FarmEditor areas={areas} onDone={() => setEditing(false)} />
        ) : (
          <div className="pointer-events-auto flex w-full max-w-xl justify-center empty:hidden">{panel()}</div>
        )}
        {!editing && (
          <Dock>
            {!wide && (
              <DockButton
                icon={<QuestsIcon />}
                label="Today"
                badge={open}
                aria-pressed={todayOpen}
                onClick={() => {
                  play('open')
                  setTodayOpen(true)
                }}
              />
            )}
            <DockButton
              icon={<ShopIcon />}
              label="Shop"
              aria-pressed={shop}
              onClick={() => {
                play(shop ? 'close' : 'open')
                setPlacing(undefined)
                setInteraction(shop ? null : { kind: 'shop' })
                setClosed(false)
              }}
            />
            <DockButton
              icon={<LayoutIcon />}
              label="Edit"
              onClick={() => {
                play('tap')
                setInteraction(null)
                setEditing(true)
              }}
            />
            <DockLink icon={<BuildIcon />} label="Setup" to="/setup" />
          </Dock>
        )}
      </div>

      {!wide && todayOpen && today.data && (
        <Sheet title="Today" onClose={() => setTodayOpen(false)}>
          {quests(true)}
        </Sheet>
      )}
      {pot && today.data && (
        <PotSheet
          key={pot.id}
          pot={pot}
          quests={today.data.quests}
          day={today.data.day}
          timezone={garden.timezone}
          {...events}
          onClose={() => setPotId(undefined)}
        />
      )}
      {toast}
      {flight && <CoinFlight key={flight.id} {...flight} onDone={landed} />}
    </div>
  )
}

export function FarmPage({ garden }: { garden: Garden }) {
  const farm = useFarm()
  if (!farm.data)
    return farm.isError ? (
      <div className="fixed inset-0 grid place-content-center justify-items-center gap-4 bg-paper p-6 text-center">
        <p className="font-display text-xl font-semibold">The farm could not load.</p>
        <ErrorText error={farm.error} />
        <Button look="primary" onClick={() => farm.refetch()}>
          Try again
        </Button>
      </div>
    ) : (
      <div className="fixed inset-0 grid place-content-center justify-items-center gap-4 bg-linear-to-b from-[#bfe0f2] via-[#d8ecd2] to-[#9cc58f]">
        <span
          aria-hidden
          className="size-12 animate-spin rounded-full border-4 border-white/60 border-t-leaf motion-reduce:animate-none"
        />
        <p className="font-display text-xl font-semibold">Loading...</p>
      </div>
    )
  return <Farm farm={farm.data} garden={garden} />
}
