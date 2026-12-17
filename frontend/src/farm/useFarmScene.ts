import { useEffect, useRef, useState } from 'react'
import type { Animals, Brood, FarmOut, WeatherNow } from '../api/types'
import type { InteriorKey } from '../interior/plan'
import type { Place } from '../interior/scenes'
import type { Ground } from '../world/frost'
import type { SeasonNow } from '../world/season'
import { bridge, type PlaceMode } from './bridge'
import type { CameraView } from './farmCamera'
import type { Meadows } from './meadowPlot'

export type Game = 'loading' | 'ready' | 'recovering' | 'failed' | 'no-webgl'

const afterContext = { lost: 'recovering', gone: 'failed', back: 'ready' } as const satisfies Record<string, Game>

export const sceneModules = () =>
  [
    import('./world'),
    import('./treeModels'),
    import('./buildingModels'),
    import('./decorModels'),
    import('./yardModels'),
    import('../interior/roomModels'),
    import('../world/catBody'),
    import('./potModels'),
    import('./meadowModels'),
    import('./landscapeModels'),
    import('../world/heroBody'),
    import('./groundsModels'),
  ] as const

interface SceneState {
  farm: FarmOut
  editing: boolean
  placing: PlaceMode | null
  weather: WeatherNow | undefined
  ground: Ground
  sheetPot: number | null
  season: SeasonNow
  sightings: string[] | undefined
  meadows: Meadows | undefined
  broods: Brood[] | undefined
  mice: Animals['mice'] | undefined
}

// Owns the 3D scene's life: loads and starts it, restarts it on Try again or a new place, and keeps it in step with
// the page. Each start takes the page's current state, so nothing sent before the scene listens is lost. `generation`
// counts the starts, for effects that must repeat themselves to every new scene. A restart keeps the farm's view, and
// the building he was in. A scene whose WebGL context is lost is recovering until the context is back, or failed once it
// has not soon come back, until it does or Try again starts a new one.
export function useFarmScene(where: { latitude: number; longitude: number; timezone: string }, state: SceneState) {
  const holder = useRef<HTMLDivElement>(null)
  const latest = useRef(state)
  const view = useRef<CameraView>(undefined)
  const room = useRef<InteriorKey>(undefined)
  const [game, setGame] = useState<Game>('loading')
  const [generation, setGeneration] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [place, setPlace] = useState<Place>({ kind: 'farm' })
  const { latitude, longitude, timezone } = where
  const { farm, editing, placing, weather, ground, sheetPot, sightings, meadows, broods, mice } = state

  useEffect(() => {
    latest.current = state
  })
  useEffect(() => {
    let stop: (() => void) | undefined
    let gone = false
    const off = bridge.on('place-changed', (next) => {
      room.current = next.kind === 'inside' ? next.key : undefined
      setPlace(next)
    })
    const offContext = bridge.on('scene-context', (context) => setGame(afterContext[context]))
    // The woods are a third of the first frame, so the scene waits for their trees as it does for its own code, and
    // for the shed, the shop, the cottage, the Shop's authored pieces, the balconies, the cottage's fittings inside,
    // the cat, the pots, the meadow's detail, the landscaping, the gardener and the grounds' beds, door dressing and
    // land extras, which would otherwise stand built in code until their models arrived.
    const [world, trees, buildings, decor, yards, rooms, cat, pots, meadow, landscaping, hero, grounds] = sceneModules()
    Promise.all([
      world,
      trees.then(({ loadTreeModels }) => loadTreeModels()),
      buildings.then(({ loadBuildingModels }) => loadBuildingModels()),
      decor.then(({ loadDecorModels }) => loadDecorModels()),
      yards.then(({ loadYardModels }) => loadYardModels()),
      rooms.then(({ loadRoomModels }) => loadRoomModels()),
      cat.then(({ loadCatModel }) => loadCatModel()),
      pots.then(({ loadPotModels }) => loadPotModels()),
      meadow.then(({ loadMeadowModels }) => loadMeadowModels()),
      landscaping.then(({ loadLandscapeModels }) => loadLandscapeModels()),
      hero.then(({ loadHeroModel }) => loadHeroModel()),
      grounds.then(({ loadGroundsModels }) => loadGroundsModels()),
    ])
      .then(([{ startWorld }]) => {
        if (gone || !holder.current) return
        const { farm: current, editing: arranging, placing: chosen, season } = latest.current
        setPlace({ kind: 'farm' })
        stop = startWorld(
          holder.current,
          current,
          { latitude, longitude, timezone },
          { editing: arranging, placing: chosen, season, view },
          room.current,
        )
        setGame('ready')
        setGeneration((count) => count + 1)
      })
      .catch((error: unknown) => {
        console.error('[farm] the scene could not start', error)
        if (!gone) setGame(error instanceof Error && error.name === 'NoWebGL' ? 'no-webgl' : 'failed')
      })
    return () => {
      gone = true
      off()
      offContext()
      stop?.()
    }
  }, [attempt, latitude, longitude, timezone])
  useEffect(() => bridge.emit('set-farm', farm), [farm])
  useEffect(() => bridge.emit('set-edit-mode', editing), [editing])
  useEffect(() => bridge.emit('set-place-mode', placing), [placing])
  useEffect(() => {
    if (generation && weather) bridge.emit('set-weather', weather)
  }, [generation, weather])
  useEffect(() => {
    if (generation) bridge.emit('set-ground', ground)
  }, [generation, ground])
  useEffect(() => {
    if (generation) bridge.emit('sheet-pot', sheetPot)
  }, [generation, sheetPot])
  useEffect(() => {
    if (generation && sightings) bridge.emit('set-sightings', sightings)
  }, [generation, sightings])
  useEffect(() => {
    if (generation && meadows) bridge.emit('set-meadows', meadows)
  }, [generation, meadows])
  useEffect(() => {
    if (generation && broods) bridge.emit('set-broods', broods)
  }, [generation, broods])
  useEffect(() => {
    if (generation && mice) bridge.emit('set-mice', mice)
  }, [generation, mice])

  return {
    holder,
    game,
    generation,
    place,
    retry() {
      setGame('loading')
      setAttempt((count) => count + 1)
    },
  }
}
