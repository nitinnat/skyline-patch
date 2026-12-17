import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { ambience } from '../audio'
import { api } from '../api/client'
import { keys, useAnimals, useFarm, useGarden, useMothSheet, useProjects, useRestoration, useSightings, useToday } from '../api/queries'
import type { FarmOut, Garden, Sighting, WrapUp } from '../api/types'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { CheckIcon, HomeIcon, QuestsIcon, StageIcon, WingIcon } from '../components/icons'
import { type Cover, Sheet } from '../components/Sheet'
import { buzz, play } from '../components/sound'
import { Splash, Spinner } from '../components/Splash'
import { Toast } from '../components/Toast'
import { Button, ErrorText, useWide } from '../components/ui'
import { count, grewLine, withArticle } from '../labels'
import { useUndo } from '../garden/care'
import { CoinFlight, centreOf } from '../garden/CoinFlight'
import { LookCloser } from '../garden/LookCloser'
import { PotSheet } from '../garden/PotSheet'
import { BedSheet } from '../beds/BedSheet'
import { bedOfPot } from '../beds/layout'
import type { Chosen } from '../setup/PlantPicker'
import { groundOf } from '../world/frost'
import { gardenDay, previewSeason, type Season, seasonNow } from '../world/season'
import { sunPhase } from '../world/sun'
import { type AlbumTab, AlbumSheet } from './Album'
import { useAnswerBeat } from './beat'
import { useBroodKeeper } from './useBroodKeeper'
import { useLampSwitch } from './useLampSwitch'
import { type Answered, bridge, type PlaceMode } from './bridge'
import { FarmDock, FarmHeader, headerEnd, headerGap, MapControls } from './FarmControls'
import { FarmEditor } from './FarmEditor'
import { FallenWoodSheet } from '../wood/FallenWood'
import { HenhouseSheet } from './HenhouseCard'
import { HiveSheet } from './HiveCard'
import { MothSheetSheet, mothSheetPlaced } from './MothSheetCard'
import { LandCard, LandSheet } from './LandSheet'
import { LandTags } from './LandTags'
import { PlotSheet } from './PlotSheet'
import { LevelUpCard } from './Level'
import { gardenPlace, LocationPrompt, placeholderLocation, useLocationAsk } from './LocationPrompt'
import { LocationSheet } from './LocationSheet'
import { MilestoneMoment } from './MilestoneMoment'
import { useYearFirsts, YearFirstMoment } from './YearFirst'
import { milestones } from './milestones'
import { farmReducer, startState } from './farmState'
import { placingOf } from './placement'
import { BUILD_S } from './home'
import { useWeatherNow, WeatherSheet } from './Hud'
import { PlaceBanner } from './PlaceBanner'
import { useSavePostcard } from './Postcards'
import { readyToClaim } from './Projects'
import { withSighting } from './SeenForReal'
import { SeasonTurnMoment, useSeasonTurn } from './SeasonTurn'
import { ShedPanel } from './ShedPanel'
import { GreenhouseSheet } from '../greenhouse/GreenhouseSheet'
import { SeedTinSheet } from '../greenhouse/SeedTinSheet'
import { Sketchbook } from './Sketchbook'
import { LarderSheet } from '../kitchen/LarderSheet'
import { GatherCard, type GatherOffer } from '../workshop/GatherCard'
import { WorkshopFrames } from '../workshop/WorkshopFrames'
import { WorkshopSheet } from '../workshop/WorkshopSheet'
import { ShopPanel } from './ShopPanel'
import { TodayPanel } from './TodayPanel'
import { QuickAdd, type QuickSpot } from './QuickAdd'
import { Watching } from './Watching'
import { type TakeBack, useRewards } from './rewards'
import { RoundCard, RoundFinish, useRound } from './MorningRound'
import { useFarmScene } from './useFarmScene'
import { isOpen, todayJobs, useFolded } from './jobs'
import { useFurnish } from '../interior/useFurnish'
import { CuttingLabel } from '../kitchen/CuttingLabel'
import { PantryJars } from '../kitchen/PantryJars'
import { QuietCountChip } from './QuietCount'
import { VisitorHint } from './VisitorHint'
import { OutsideTag } from '../interior/OutsideTag'
import { previewed, useWeatherChoice, weatherFor } from './weatherChoice'
import { KeyHint } from './KeyHint'
import { useTodayAsked, useWeatherAsked } from '../notifications/openToday'
import { WorldLabel } from './WorldLabel'
import { useWrapUpCard, WrapUpCard } from './WrapUp'

const sheetFallback = 'absolute inset-x-4 top-1/2 mx-auto max-w-sm -translate-y-1/2 z-30'

const askedToArrange = (state: unknown) =>
  typeof state === 'object' && state !== null && 'arrange' in state && state.arrange === true

function Notice({ children, onRetry }: { children: string; onRetry: () => void }) {
  return (
    <div role="alert" className="glass pointer-events-auto flex w-full max-w-xl items-center gap-3 rounded-[1.25rem] p-2.5 pl-4">
      <p className="flex-1 text-sm font-bold">{children}</p>
      <Button size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}

// Floats over the cottage once the new part has settled.
function BuiltLabel({ name, onDone }: { name: string; onDone: () => void }) {
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), BUILD_S * 1000)
    return () => clearTimeout(timer)
  }, [])
  return (
    settled && (
      <WorldLabel follow="home-at" icon={<HomeIcon size={16} />} onDone={onDone}>
        {`Built: ${name}`}
      </WorldLabel>
    )
  )
}

// The name of the building just walked into, shown for a moment under the header.
function PlaceTitle({ name }: { name: string }) {
  const [shown, setShown] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setShown(false), 2400)
    return () => clearTimeout(timer)
  }, [])
  return (
    <p
      role="status"
      className={`glass pointer-events-none absolute top-[calc(var(--hud-bottom)+0.75rem)] left-1/2 z-10 -translate-x-1/2 rounded-full px-5 py-1.5 font-display text-lg font-semibold transition-opacity duration-500 ease-(--ease-out) starting:opacity-0 ${shown ? 'opacity-100' : 'opacity-0'}`}
    >
      {name}
    </p>
  )
}

function Farm({ farm, garden }: { farm: FarmOut; garden: Garden }) {
  const today = useToday()
  const live = useWeatherNow().data
  const [choice, choose] = useWeatherChoice()
  const weather = useMemo(() => previewed(weatherFor(choice, live), previewSeason()), [choice, live])
  const areas = useGarden().data?.areas ?? garden.areas
  const sightings = useSightings().data
  const ready = useProjects().data?.some(readyToClaim) ?? false
  const met = useMemo(() => sightings?.filter(({ first_seen_at }) => first_seen_at).map(({ kind }) => kind), [sightings])
  const broods = useBroodKeeper()
  const mice = useAnimals().data?.mice
  useMothSheet(mothSheetPlaced(farm))
  const client = useQueryClient()
  const { mutate: record } = useMutation({
    mutationFn: api.recordSighting,
    onSuccess: (saved) =>
      client.setQueryData<Sighting[]>(keys.sightings, (list = []) => withSighting(list, saved)),
  })
  const wide = useWide()
  const navigate = useNavigate()
  const location = useLocation()
  const [arrange] = useState(() => askedToArrange(location.state))
  const [{ mode, overlay }, dispatch] = useReducer(farmReducer, arrange, startState)
  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth >= 1440)
  useTodayAsked(!!today.data, () => (wide ? setPanelOpen(true) : dispatch({ type: 'open', overlay: { kind: 'today' } })))
  const [yards, setYards] = useState<{ areaId: number; name: string }[]>([])
  const [yard, setYard] = useState<number>()
  const [heroFailed, setHeroFailed] = useState(false)
  const [cover, setCover] = useState<Cover>({ bottom: 0, right: 0 })
  const [visiting, setVisiting] = useState(false)
  const [mowing, setMowing] = useState<string | null>(null)
  const [spot, setSpot] = useState<QuickSpot | null>(null)
  const [growing, setGrowing] = useState<Chosen>()
  const [offer, setOffer] = useState<GatherOffer | null>(null)
  const locationAsk = useLocationAsk()
  const header = useRef<HTMLElement>(null)
  const aside = useRef<HTMLElement>(null)
  const pill = useRef<HTMLButtonElement>(null)
  const base = useRef<HTMLDivElement>(null)
  const pots = useRef(new Set<number>())
  const land = useRef(farm.land)
  const beat = useAnswerBeat(farm)
  const rewards = useRewards(beat.busy)
  const { add, next, visited } = rewards
  const { landed, released, withdraw } = beat
  const show = useCallback(
    (message: string, coins = 0, undo?: TakeBack) => add({ kind: 'toast', id: performance.now(), message, coins, undo }),
    [add],
  )
  const fail = useCallback(
    (message: string) => add({ kind: 'toast', id: performance.now(), message, coins: 0, failed: true }),
    [add],
  )
  const undo = useUndo(show, fail)
  useLampSwitch(fail)
  const closeSpot = useCallback(() => setSpot(null), [])
  const closeOffer = useCallback(() => setOffer(null), [])
  const { latitude, longitude, timezone } = garden
  const season = useMemo(() => seasonNow(latitude, timezone), [latitude, timezone])
  const restoration = useRestoration().data
  const meadows = useMemo(
    () =>
      restoration && {
        plots: restoration.plots,
        region: restoration.region?.key ?? null,
        natives: restoration.natives,
        pondEdge: restoration.pond_edge,
        shrubs: restoration.shrubs,
        today: gardenDay(timezone, new Date()),
      },
    [restoration, timezone],
  )
  const editing = mode.kind === 'arranging'
  useEffect(() => {
    if (editing) return
    setMowing(null)
    setGrowing(undefined)
  }, [editing])
  const placing = placingOf(mode)
  const placeId = placing?.id
  const placeAt = placing?.at ?? null
  const placeTurns = placing?.turns ?? 0
  const placeMode = useMemo<PlaceMode | null>(
    () => (placeId === undefined ? null : { id: placeId, at: placeAt, turns: placeTurns }),
    [placeId, placeAt, placeTurns],
  )
  const scene = useFarmScene(garden, {
    farm,
    editing,
    placing: placeMode,
    weather,
    ground: groundOf(weather, today.data?.weather ?? null),
    sheetPot: overlay.kind === 'pot' ? overlay.id : null,
    season,
    sightings: met,
    meadows,
    broods,
    mice,
  })
  const inside = scene.place.kind === 'inside'
  const home = scene.place.kind === 'inside' && scene.place.key === 'cottage'
  const furnish = useFurnish(farm, scene.place, {
    onToast: show,
    onFail: fail,
    onShop: () => dispatch({ type: 'open', overlay: { kind: 'shop', tab: 'cottage' } }),
    onGarden: () => dispatch({ type: 'edit' }),
  })
  const savePostcard = useSavePostcard()
  const year = Number(gardenDay(timezone, new Date()).slice(0, 4))
  const snapPostcard = (shot: HTMLCanvasElement, kind: 'season' | 'manual') =>
    savePostcard.mutate({ shot, season: season.season, year, kind })
  const { folded, fold } = useFolded(today.data?.day)
  const round = useRound(
    today.data?.quests,
    folded,
    inside || mode.kind !== 'idle' || furnish.busy || scene.game !== 'ready',
    add,
  )
  const { mutate: saveCard } = savePostcard
  const snapMoment = useCallback(
    (shot: HTMLCanvasElement, caption: string) => saveCard({ shot, season: season.season, year, kind: 'moment', caption }),
    [saveCard, season.season, year],
  )
  const blocked = round.active || mode.kind !== 'idle' || overlay.kind !== 'none'
  useYearFirsts(scene.game === 'ready' && !inside, add)
  const turning = useSeasonTurn(
    garden,
    season.season,
    scene.game === 'ready' && !inside,
    blocked,
    useCallback((turned: Season) => add({ kind: 'season', season: turned }), [add]),
  )
  const wrapUp = useWrapUpCard(
    !!today.data,
    turning || blocked || rewards.queue.length > 0 || beat.beats.length > 0 || scene.game !== 'ready',
    useCallback((wrap: WrapUp) => add({ kind: 'wrap', wrap }), [add]),
  )

  useEffect(() => {
    pots.current = new Set(today.data?.areas.flatMap((area) => area.pots.map(({ id }) => id)))
  }, [today.data])
  useEffect(() => {
    land.current = farm.land
  }, [farm.land])
  useEffect(() => {
    if (arrange) void navigate('.', { replace: true, state: null })
  }, [arrange, navigate])
  useEffect(() => {
    if (wide) dispatch({ type: 'close', kind: 'today' })
  }, [wide])
  useEffect(() => {
    const offs = [
      bridge.on('interact', (interaction) => {
        if (interaction?.kind !== 'plant' || pots.current.has(interaction.potId)) dispatch({ type: 'interact', interaction })
      }),
      bridge.on('yard-focused', setYard),
      bridge.on('yards', (next) => {
        setYards(next)
        setYard((current) => (next.some(({ areaId }) => areaId === current) ? current : next[0]?.areaId))
      }),
      bridge.on('pot-long-press', () => {
        play('pick')
        dispatch({ type: 'edit' })
        show('Arranging is on. Drag the pot to a free square.')
      }),
      bridge.on('quick-add', ({ fits, ...at }) => {
        if (!fits) {
          play('deny')
          return show('Nothing can grow there. Pick free grass or an empty yard square.')
        }
        play('pick')
        buzz(10)
        setSpot(at)
      }),
      bridge.on('gather-offer', (at) => {
        play('pick')
        buzz(10)
        setOffer(at)
      }),
      bridge.on('hero-failed', () => setHeroFailed(true)),
      bridge.on('visit-landed', ({ potId, at }) => landed(potId, at)),
      bridge.on('answers-undone', withdraw),
      bridge.on('visits-pending', (pending) => {
        setVisiting(pending)
        if (pending) return add({ kind: 'visit' })
        visited()
        released()
      }),
      bridge.on('level-up', ({ level, unlocked }) => add({ kind: 'level', level, unlocked })),
      bridge.on('land-cleared', (key) => {
        const cleared = land.current.find((plot) => plot.key === key)
        if (cleared) add({ kind: 'land', land: cleared })
      }),
      bridge.on('plant-grew', (grew) => {
        const due = milestones.take(grew.plantId)
        add(due ? { kind: 'milestone', ...due } : { kind: 'grow', ...grew })
      }),
      bridge.on('visitor-met', ({ key, name, slot }) => {
        if (!previewSeason()) record(key)
        add({ kind: 'visitor', slot, name })
      }),
      bridge.on('place-aim', (aim) => dispatch({ type: 'aim', at: aim?.at ?? null, fits: aim?.fits ?? false })),
    ]
    return () => offs.forEach((off) => off())
  }, [show, add, visited, landed, released, withdraw, record])
  useEffect(() => {
    if (editing) return
    return bridge.on('open-pot', (id) => {
      if (!pots.current.has(id)) return
      play('open')
      dispatch({ type: 'open', overlay: { kind: 'pot', id } })
    })
  }, [editing])
  // Toasts drop in below the header, so they never cover a control in it, and the map controls stop below the buttons
  // above them.
  useEffect(() => {
    const node = header.current
    if (!node) return
    const root = document.documentElement.style
    const place = () => {
      root.setProperty('--hud-bottom', `${node.getBoundingClientRect().bottom}px`)
      root.setProperty('--hud-end', `${headerEnd(node)}px`)
    }
    const observer = new ResizeObserver(place)
    observer.observe(node)
    place()
    return () => {
      observer.disconnect()
      root.removeProperty('--hud-bottom')
      root.removeProperty('--hud-end')
    }
  }, [])
  const arranging = mode.kind !== 'idle' || furnish.busy
  // Today collapses to its pill under another side panel, and out of the way of a morning round, and comes back after.
  const sidePanel = !['none', 'today', 'pot'].includes(overlay.kind)
  const todaySheet = !wide && overlay.kind === 'today' && !!today.data
  useEffect(() => {
    if (scene.generation) bridge.emit('sheet-today', todaySheet)
  }, [scene.generation, todaySheet])
  const panelShown = wide && panelOpen && !!today.data && !arranging && !sidePanel && !round.active
  const pillShown = wide && !!today.data && (!panelOpen || sidePanel) && !arranging && !round.active
  // The farm hears everything that covers it: the HUD, the Today pill and every notice above the dock, and any open
  // panel or sheet. The camera leaves a view at rest where it is as a panel opens; it frames the gardener, his visits
  // and a pot sheet's pot in what is left open. The sun and the moon keep to the gap the header leaves at the top.
  useEffect(() => {
    if (!scene.generation) return
    const report = () => {
      const left = aside.current?.getBoundingClientRect().right ?? 0
      bridge.emit('set-view-inset', {
        left,
        right: cover.right,
        top: Math.max(header.current?.getBoundingClientRect().bottom ?? 0, pill.current?.getBoundingClientRect().bottom ?? 0),
        bottom: Math.max(cover.bottom, window.innerHeight - (base.current?.getBoundingClientRect().top ?? window.innerHeight)),
      })
      if (!header.current) return
      const gap = headerGap(header.current)
      bridge.emit('set-sky-gap', {
        left: Math.max(gap.left, left, pill.current?.getBoundingClientRect().right ?? 0),
        right: Math.min(gap.right, window.innerWidth - cover.right),
        bottom: gap.bottom,
      })
    }
    report()
    const observer = new ResizeObserver(report)
    for (const element of [header.current, aside.current, pill.current, base.current]) if (element) observer.observe(element)
    window.addEventListener('resize', report)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', report)
    }
  }, [scene.generation, panelShown, pillShown, editing, cover, inside])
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
    if (weather) ambience.setWeather({ condition: weather.condition, wind_mph: weather.wind_mph ?? 0, temperature_f: weather.temperature_f })
  }, [weather])

  const sheeted = overlay.kind !== 'none' && !placing
  const { current } = rewards
  const undoable = current?.kind === 'toast' ? current.undo : undefined
  const hud = current?.kind === 'season' ? 'pointer-events-none opacity-0' : ''
  const unlocked =
    current?.kind === 'level'
      ? [...farm.catalogue, ...farm.pieces].filter(({ name }) =>
          current.unlocked.some((named) => named.toLowerCase() === name.toLowerCase()),
        )
      : []
  const opened = overlay.kind === 'land' ? farm.land.find(({ key }) => key === overlay.key) : undefined
  const pot =
    overlay.kind === 'pot' ? today.data?.areas.flatMap((area) => area.pots).find(({ id }) => id === overlay.id) : undefined
  const bed = pot && bedOfPot(farm, pot.id)
  const open = today.data && todayJobs(today.data.quests, folded).filter(isOpen).length
  const events = {
    onToast: show,
    onPaid: ({ potIds, care }: Answered, from: Element | null) => {
      beat.paid({ id: performance.now(), pots: potIds, care, from: centreOf(from) })
      if (scene.game !== 'ready') released()
    },
  }
  const held = { hold: visiting, onCover: setCover, onLift: () => bridge.emit('resolve-visits', null) }
  const openToday = () => {
    if (!today.data) return
    play('open')
    dispatch({ type: 'open', overlay: { kind: 'today' } })
  }
  const openShop = (focus?: string[]) => {
    play('open')
    const indoor = focus?.every((key) => farm.pieces.some((piece) => piece.key === key))
    dispatch({ type: 'open', overlay: { kind: 'shop', focus, tab: indoor ? 'cottage' : undefined } })
  }
  const openAlbum = (tab: AlbumTab) => {
    play('open')
    dispatch({ type: 'open', overlay: { kind: 'album', tab } })
  }
  const openLocation = () => {
    play('open')
    dispatch({ type: 'open', overlay: { kind: 'location' } })
  }
  const openWeather = () => {
    play('open')
    dispatch({ type: 'open', overlay: { kind: 'weather' } })
  }
  useWeatherAsked(!!today.data, openWeather)
  // One banner at most sits above the dock, a placement's first, so the bottom never stacks three bars.
  const banner = placing ? (
    (mode.kind === 'aim' || mode.kind === 'save') && (
      <div className="pointer-events-auto flex w-full max-w-xl justify-center">
        <PlaceBanner
          farm={farm}
          placement={mode}
          dispatch={dispatch}
          onKeep={({ decoration, item }) => {
            if (overlay.kind !== 'shed' && decoration.x === null && !mode.back)
              show(`Kept ${withArticle(item.name)} in your shed. Find it from the Shop.`)
          }}
        />
      </div>
    )
  ) : furnish.banner ? (
    <div className="pointer-events-auto flex w-full max-w-xl justify-center">{furnish.banner}</div>
  ) : today.isError && !editing ? (
    <Notice onRetry={() => today.refetch()}>{`Today's quests could not load. ${today.error.message}`}</Notice>
  ) : heroFailed ? (
    <Notice
      onRetry={() => {
        setHeroFailed(false)
        bridge.emit('retry-hero', null)
      }}
    >
      Your character could not load.
    </Notice>
  ) : !areas.length && !editing ? (
    <div className="glass pointer-events-auto grid w-full max-w-xl gap-2 rounded-[1.25rem] p-4 text-center">
      <p className="font-display text-lg font-semibold">Your garden has no areas yet</p>
      <p className="text-sm text-ink-soft">Add a balcony or a bed in Setup, and it appears here as a yard.</p>
      <Link to="/setup" className="justify-self-center font-bold text-leaf-deep underline">
        Go to Setup
      </Link>
    </div>
  ) : locationAsk.asking && placeholderLocation(latitude, longitude) && !editing && !sheeted ? (
    <LocationPrompt onSet={openLocation} onDismiss={locationAsk.dismiss} />
  ) : !inside && !arranging && !sheeted ? (
    <QuietCountChip>
      <VisitorHint />
    </QuietCountChip>
  ) : null
  const { start } = round
  const startRound =
    start &&
    (() => {
      dispatch({ type: 'close', kind: 'today' })
      start()
    })
  const quests = (inSheet: boolean) =>
    today.data && (
      <ErrorBoundary label="Today">
        <TodayPanel
          today={today.data}
          folded={folded}
          inSheet={inSheet}
          onFold={fold}
          onOpen={(id) => {
            play('open')
            dispatch({ type: 'open', overlay: { kind: 'pot', id } })
          }}
          onRound={startRound}
          onWrapUp={
            wrapUp &&
            (() => {
              dispatch({ type: 'close', kind: 'today' })
              wrapUp()
            })
          }
          onCollapse={
            inSheet
              ? undefined
              : () => {
                  play('close')
                  setPanelOpen(false)
                }
          }
          {...events}
        />
      </ErrorBoundary>
    )

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#9cc58f]">
      <div ref={scene.holder} className="size-full touch-none [&_canvas]:block [&_canvas]:touch-none" />
      {scene.game !== 'ready' && (
        <Splash
          className={`absolute inset-0 ${scene.game === 'recovering' ? 'animate-[fade-in_400ms_var(--ease-out)_both] motion-reduce:animate-none' : ''}`}
        >
          {scene.game === 'loading' ? (
            <>
              <Spinner />
              <p className="font-display text-xl font-semibold">Loading the farm...</p>
            </>
          ) : scene.game === 'recovering' ? (
            <p role="status" className="font-display text-xl font-semibold">
              One moment...
            </p>
          ) : scene.game === 'no-webgl' ? (
            <p role="alert" className="max-w-xs font-bold">
              This device cannot show the 3D farm.
            </p>
          ) : (
            <>
              <p role="alert" className="font-display text-xl font-semibold">
                The farm could not load.
              </p>
              <Button look="primary" onClick={scene.retry}>
                Try again
              </Button>
            </>
          )}
        </Splash>
      )}

      <ErrorBoundary label="The farm's header" className="absolute top-[calc(var(--spacing-safe-t)+1rem)] inset-x-5 z-20">
        <FarmHeader
          ref={header}
          garden={garden}
          coins={beat.coins}
          coinsSettled={beat.settled}
          progress={beat.progress}
          celebrating={rewards.current?.kind === 'level'}
          today={today.data}
          now={weather}
          choice={choice}
          yards={inside ? [] : yards}
          yard={yard}
          onWeather={openWeather}
          ready={ready}
          onAlbum={() => openAlbum(ready ? 'projects' : 'level')}
          hidden={current?.kind === 'season'}
          onYard={(areaId) => {
            play('toggle')
            setYard(areaId)
            bridge.emit('focus-yard', areaId)
          }}
        />
      </ErrorBoundary>

      {pillShown && (
        <button
          ref={pill}
          data-hint-clear
          type="button"
          aria-expanded={false}
          aria-label={open ? `Today, ${count(open, 'job')}` : 'Today, all done'}
          className={`glass pressable absolute top-[calc(var(--spacing-safe-t)+6.5rem)] left-5 z-10 flex min-h-11 w-fit items-center gap-2 rounded-full py-1 pr-4 pl-1.5 font-extrabold animate-[card-in_280ms_var(--ease-out)_both] motion-reduce:animate-none ${hud}`}
          onClick={() => {
            play('open')
            if (sidePanel) dispatch({ type: 'close', kind: overlay.kind })
            setPanelOpen(true)
          }}
        >
          <span className="grid size-8 place-items-center rounded-full bg-leaf-soft text-leaf-deep">
            <QuestsIcon size={18} />
          </span>
          Today
          {open ? (
            <span className="tabular rounded-full bg-leaf-soft px-2 py-0.5 text-xs text-ink">{open}</span>
          ) : (
            <span className="grid size-6 place-items-center rounded-full bg-leaf-soft text-leaf-deep">
              <CheckIcon size={14} strokeWidth={3} />
            </span>
          )}
        </button>
      )}
      {panelShown && (
        <aside
          ref={aside}
          className={`glass absolute top-[calc(var(--spacing-safe-t)+6.5rem)] left-5 z-10 max-h-[calc(100dvh-var(--spacing-safe-t)-13.5rem)] w-[23rem] overflow-y-auto overscroll-contain rounded-panel bg-cream/92! p-4 animate-[card-in_280ms_var(--ease-out)_both] motion-reduce:animate-none ${hud}`}
        >
          {quests(false)}
        </aside>
      )}

      {/* The map controls ride on the bottom stack, but never onto the header: past it they sit beside the card. */}
      <div
        className={`pointer-events-none absolute inset-y-0 right-safe-r left-safe-l z-20 grid grid-rows-[minmax(0,1fr)_auto] content-end gap-3 px-3 pb-[calc(var(--spacing-safe-b)+0.75rem)] transition-opacity duration-500 ${hud}`}
      >
        {scene.game === 'ready' && current?.kind !== 'season' && !inside && (
          <MapControls
            className="mt-[calc(var(--hud-end,0px)+0.75rem)] justify-self-end self-end-safe transition-transform duration-300 ease-(--ease-out)"
            style={{ transform: `translateX(${-cover.right}px)` }}
          />
        )}
        <div ref={base} className="row-start-2 grid justify-items-center gap-3">
          {banner}
          <div className="grid w-full justify-items-center gap-3">
            {editing ? (
              <FarmEditor
                areas={areas}
                farm={farm}
                picked={mode.picked}
                dispatch={dispatch}
                scene={scene.generation}
                mowing={mowing}
                growing={growing}
                onGrown={() => setGrowing(undefined)}
                onDone={() => dispatch({ type: 'play' })}
                onCover={setCover}
              />
            ) : round.round.phase === 'walking' || round.round.phase === 'asking' ? (
              <RoundCard round={round.round} events={events} onSkip={round.skip} onLeave={round.leave} />
            ) : (
              !arranging && (
                <FarmDock
                  wide={wide}
                  open={open}
                  todayOpen={overlay.kind === 'today'}
                  weatherOpen={overlay.kind === 'weather'}
                  shopOpen={overlay.kind === 'shop'}
                  onToday={openToday}
                  onWeather={openWeather}
                  onShop={() => openShop()}
                  onArrange={() => {
                    if (inside) return furnish.arrange()
                    play('tap')
                    dispatch({ type: 'edit' })
                  }}
                />
              )
            )}
          </div>
        </div>
      </div>

      {!wide && overlay.kind === 'today' && today.data && (
        <Sheet title="Today" snap {...held} onClose={() => dispatch({ type: 'close', kind: 'today' })}>
          {quests(true)}
        </Sheet>
      )}
      {pot && today.data && (
        <ErrorBoundary label="This pot" className={sheetFallback}>
          {bed ? (
            <BedSheet
              key={pot.id}
              bed={bed}
              pot={pot}
              quests={today.data.quests}
              day={today.data.day}
              timezone={garden.timezone}
              greenhouse={farm.layout.greenhouse !== null}
              {...held}
              {...events}
              onClose={() => dispatch({ type: 'close', kind: 'pot' })}
              onGrow={(plant) => {
                play('open')
                setGrowing(plant)
                dispatch({ type: 'edit' })
              }}
            />
          ) : (
            <PotSheet
              key={pot.id}
              pot={pot}
              quests={today.data.quests}
              day={today.data.day}
              timezone={garden.timezone}
              season={farm.indoor_pots.some(({ id }) => id === pot.id) ? undefined : season}
              {...held}
              {...events}
              onClose={() => dispatch({ type: 'close', kind: 'pot' })}
            />
          )}
        </ErrorBoundary>
      )}
      {overlay.kind === 'weather' && (
        <ErrorBoundary label="The weather" className={sheetFallback}>
          <WeatherSheet
            name={garden.name}
            latitude={latitude}
            longitude={longitude}
            today={today.data}
            now={weather}
            live={live}
            timezone={garden.timezone}
            choice={choice}
            season={season}
            place={gardenPlace(garden)}
            onChoose={(next) => {
              play('toggle')
              choose(next)
            }}
            onLocation={openLocation}
            onClose={() => dispatch({ type: 'close', kind: 'weather' })}
            onCover={setCover}
          />
        </ErrorBoundary>
      )}
      {overlay.kind === 'shop' && (
        <ErrorBoundary label="The shop" className={sheetFallback}>
          <ShopPanel
            key={overlay.tab ?? (home ? 'cottage' : 'shop')}
            farm={farm}
            season={season.season}
            focus={overlay.focus}
            tab={overlay.tab ?? (home ? 'cottage' : undefined)}
            dismissed={placing !== null}
            openQuests={open ?? 0}
            onBought={(chosen) => dispatch({ type: 'bought', chosen })}
            onBuilt={(level, { name }) => {
              dispatch({ type: 'close', kind: 'shop' })
              add({ kind: 'home', level, name })
            }}
            onShed={() => {
              play('open')
              dispatch({ type: 'open', overlay: { kind: 'shed' } })
            }}
            onToday={() => {
              dispatch({ type: 'close', kind: 'shop' })
              if (wide) setPanelOpen(true)
              else openToday()
            }}
            onClose={() => dispatch({ type: 'close', kind: 'shop' })}
            onCover={setCover}
          />
        </ErrorBoundary>
      )}
      {overlay.kind === 'land' && opened?.owned && (
        <ErrorBoundary label="This land" className={sheetFallback}>
          <PlotSheet
            land={opened}
            onMow={() => {
              setMowing(opened.key)
              dispatch({ type: 'edit' })
            }}
            onClose={() => dispatch({ type: 'close', kind: 'land' })}
            onCover={setCover}
          />
        </ErrorBoundary>
      )}
      {overlay.kind === 'land' && opened && !opened.owned && (
        <ErrorBoundary label="This land" className={sheetFallback}>
          <LandSheet
            farm={farm}
            land={opened}
            onBought={(land) => {
              dispatch({ type: 'close', kind: 'land' })
              bridge.emit('clear-land', land.key)
            }}
            onToday={() => {
              dispatch({ type: 'close', kind: 'land' })
              if (wide) setPanelOpen(true)
              else openToday()
            }}
            onClose={() => dispatch({ type: 'close', kind: 'land' })}
            onCover={setCover}
          />
        </ErrorBoundary>
      )}
      {overlay.kind === 'shed' && !placing && (
        <ErrorBoundary label="The shed" className={sheetFallback}>
          <ShedPanel
            farm={farm}
            season={season.season}
            onPlace={({ decoration: { id, turns } }) => dispatch({ type: 'start', id, turns })}
            onPostcards={() => openAlbum('postcards')}
            onClose={() => dispatch({ type: 'close', kind: 'shed' })}
            onCover={setCover}
          />
        </ErrorBoundary>
      )}
      {overlay.kind === 'greenhouse' && (
        <ErrorBoundary label="The greenhouse" className={sheetFallback}>
          <GreenhouseSheet
            farm={farm}
            today={today.data}
            focus={overlay.tray}
            onCare={(id) => dispatch({ type: 'open', overlay: { kind: 'pot', id } })}
            onToast={show}
            onClose={() => dispatch({ type: 'close', kind: 'greenhouse' })}
            onCover={setCover}
          />
        </ErrorBoundary>
      )}
      {overlay.kind === 'larder' && (
        <ErrorBoundary label="The larder" className={sheetFallback}>
          <LarderSheet onClose={() => dispatch({ type: 'close', kind: 'larder' })} onCover={setCover} />
        </ErrorBoundary>
      )}
      {overlay.kind === 'press' && (
        <ErrorBoundary label="The flower press" className={sheetFallback}>
          <WorkshopSheet onClose={() => dispatch({ type: 'close', kind: 'press' })} onCover={setCover} />
        </ErrorBoundary>
      )}
      {overlay.kind === 'seedTin' && (
        <ErrorBoundary label="The seed tin" className={sheetFallback}>
          <SeedTinSheet onClose={() => dispatch({ type: 'close', kind: 'seedTin' })} onCover={setCover} />
        </ErrorBoundary>
      )}
      {overlay.kind === 'sketchbook' && (
        <ErrorBoundary label="The sketchbook" className={sheetFallback}>
          <Sketchbook timezone={garden.timezone} onClose={() => dispatch({ type: 'close', kind: 'sketchbook' })} />
        </ErrorBoundary>
      )}
      {overlay.kind === 'hive' && (
        <ErrorBoundary label="The beehive" className={sheetFallback}>
          <HiveSheet onClose={() => dispatch({ type: 'close', kind: 'hive' })} onCover={setCover} />
        </ErrorBoundary>
      )}
      {overlay.kind === 'henhouse' && (
        <ErrorBoundary label="The henhouse" className={sheetFallback}>
          <HenhouseSheet onClose={() => dispatch({ type: 'close', kind: 'henhouse' })} onCover={setCover} />
        </ErrorBoundary>
      )}
      {overlay.kind === 'wood' && (
        <ErrorBoundary label="The fallen sticks" className={sheetFallback}>
          <FallenWoodSheet
            wood={farm.wood}
            onGathered={(bundles) => {
              show(`${count(bundles, 'bundle')} of sticks to the shed`)
              dispatch({ type: 'close', kind: 'wood' })
            }}
            onClose={() => dispatch({ type: 'close', kind: 'wood' })}
            onCover={setCover}
          />
        </ErrorBoundary>
      )}
      {overlay.kind === 'mothSheet' && (
        <ErrorBoundary label="The moth sheet" className={sheetFallback}>
          <MothSheetSheet met={met} onMet={record} onClose={() => dispatch({ type: 'close', kind: 'mothSheet' })} onCover={setCover} />
        </ErrorBoundary>
      )}
      {overlay.kind === 'album' && (
        <ErrorBoundary label="Your album" className={sheetFallback}>
          <AlbumSheet
            open={overlay.tab}
            farm={farm}
            sightings={sightings ?? []}
            latitude={latitude}
            longitude={longitude}
            timezone={garden.timezone}
            season={season.season}
            postcards={{
              canSnap: scene.game === 'ready' && !inside,
              snapping: savePostcard.isPending,
              onSnap: () => {
                play('tap')
                bridge.emit('snap-postcard', (shot) =>
                  shot ? snapPostcard(shot, 'manual') : fail("Couldn't take the picture, try again in a moment."),
                )
              },
            }}
            onItem={(key) => openShop([key])}
            onClaimed={(paid, from) => {
              const spot = centreOf(from)
              if (paid.coins_earned && spot) beat.claimed(spot)
              show(paid.message, paid.coins_earned)
              if (paid.leveled_up) bridge.emit('level-up', { level: paid.level, unlocked: paid.unlocked })
            }}
            onClose={() => dispatch({ type: 'close', kind: 'album' })}
            onCover={setCover}
          />
        </ErrorBoundary>
      )}
      {overlay.kind === 'location' && (
        <LocationSheet
          garden={garden}
          onSaved={() => {
            dispatch({ type: 'close', kind: 'location' })
            show('Location saved.')
          }}
          onClose={() => dispatch({ type: 'close', kind: 'location' })}
          onCover={setCover}
        />
      )}
      <LookCloser />
      {!inside && <Watching show={show} />}
      {spot && (
        <QuickAdd
          key={`${spot.tile.x},${spot.tile.y}`}
          at={spot}
          onClose={closeSpot}
          onPlanted={(message, takeBack) => show(message, 0, takeBack)}
          onFail={fail}
        />
      )}
      {offer && (
        <GatherCard
          key={offer.kind === 'pot' ? `pot:${offer.potId}` : `plot:${offer.key}`}
          at={offer}
          onClose={closeOffer}
          onGathered={show}
          onArrange={() => dispatch({ type: 'edit' })}
        />
      )}
      {current?.kind === 'toast' && (
        <Toast
          key={current.id}
          message={current.message}
          coins={current.coins}
          failed={current.failed}
          cover={cover}
          onUndo={undoable && (() => (typeof undoable === 'function' ? undoable() : undo.mutate(undoable)))}
          onDone={next}
        />
      )}
      {current?.kind === 'level' && (
        <LevelUpCard
          key={current.level}
          level={current.level}
          unlocked={unlocked}
          onShop={() => openShop(unlocked.map(({ key }) => key))}
          onDone={next}
        />
      )}
      {!inside && !editing && <LandTags
          land={farm.land}
          level={farm.level}
          onOpen={(key) => {
            play('open')
            dispatch({ type: 'open', overlay: { kind: 'land', key } })
          }}
        />}
      {scene.place.kind === 'inside' && <PlaceTitle key={scene.place.key} name={scene.place.name} />}
      {inside && !arranging && <OutsideTag />}
      <PantryJars />
      <WorkshopFrames />
      <CuttingLabel />
      {scene.game === 'ready' && !sheeted && !arranging && <KeyHint />}
      {current?.kind === 'grow' && (
        <WorldLabel key={current.plantId} follow="growth-at" icon={<StageIcon stage={current.stage} size={16} />} onDone={next}>
          {grewLine(current.name, current.stage)}
        </WorldLabel>
      )}
      {current?.kind === 'first' && (
        <YearFirstMoment key={`${current.first.kind}-${current.first.year}`} first={current.first} onSnap={snapMoment} onDone={next} />
      )}
      {current?.kind === 'milestone' && (
        <MilestoneMoment key={current.plantId} moment={current} onSnap={snapMoment} onDone={next} />
      )}
      {current?.kind === 'visitor' && (
        <WorldLabel key={current.name} follow="visitor-at" icon={<WingIcon size={16} />} onDone={next}>
          {`New visitor: ${current.name}`}
        </WorldLabel>
      )}
      {current?.kind === 'home' && <BuiltLabel key={current.level} name={current.name} onDone={next} />}
      {current?.kind === 'land' && <LandCard key={current.land.key} land={current.land} onDone={next} />}
      {current?.kind === 'round' && (
        <RoundFinish looked={current.looked} done={current.done} of={current.of} coins={current.coins} onDone={next} />
      )}
      {current?.kind === 'wrap' && <WrapUpCard wrap={current.wrap} onDone={next} />}
      {current?.kind === 'season' && (
        <SeasonTurnMoment
          season={current.season}
          year={year}
          gardenName={garden.name}
          onPostcard={(shot) => snapPostcard(shot, 'season')}
          onAlbum={openAlbum}
          onDone={next}
        />
      )}
      {beat.beats.map(
        (flying) =>
          flying.phase !== 'waiting' && (
            <CoinFlight key={flying.id} id={flying.id} from={flying.from} onLand={beat.arrived} onDone={beat.done} />
          ),
      )}
    </div>
  )
}

export function FarmPage({ garden }: { garden: Garden }) {
  const farm = useFarm()
  if (farm.data)
    return (
      <ErrorBoundary label="The farm" className="fixed top-1/2 inset-x-4 mx-auto max-w-sm -translate-y-1/2">
        <Farm farm={farm.data} garden={garden} />
      </ErrorBoundary>
    )
  if (farm.isError)
    return (
      <div className="fixed inset-0 grid place-content-center justify-items-center gap-4 bg-paper p-6 text-center">
        <p className="font-display text-xl font-semibold">The farm could not load.</p>
        <ErrorText error={farm.error} />
        <Button look="primary" onClick={() => farm.refetch()}>
          Try again
        </Button>
      </div>
    )
  return (
    <Splash className="fixed inset-0">
      <Spinner />
      <p className="font-display text-xl font-semibold">Loading...</p>
    </Splash>
  )
}
