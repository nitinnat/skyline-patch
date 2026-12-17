import type { FarmOut, WeatherNow } from '../api/types'
import { startInterior } from '../interior/InteriorScene'
import { INTERIORS } from '../interior/registry'
import type { InteriorKey } from '../interior/plan'
import { type SceneEvent, type SceneState, sceneStep } from '../interior/scenes'
import type { Ground } from '../world/frost'
import { createTheatre } from '../world/stage'
import { bridge, type FurnishMode, type PlaceMode, type SkyGap, type ViewInset } from './bridge'
import { type StartState, startFarm, type Where } from './FarmScene3D'
import { pointOf } from './grid'
import type { Meadows } from './meadowPlot'

export const FADE_MS = 420
// How long a lost WebGL context has to come back before the page is told the scene is gone.
export const RESTORE_MS = 2000

type Walk = 'cottage' | 'farm' | null

// The game's one running scene, the farm or a building's inside, and the fade between them. Every scene plays in the
// one theatre, so walking through a door makes no new WebGL context. It keeps what the page last sent, so the scene it
// starts after a fade begins in step with the page, and says when the veil is down (`veiled`), from the start of a
// fade until it has lifted. Arranging the farm or placing a decoration from inside walks the gardener back out, and
// placing furniture walks him into the cottage, out of the shed or the shop first. Asked for mid-fade, either walk
// waits for the swap, and the one asked for last wins. The page hears `scene-context` when the browser takes the WebGL
// context, again if it does not soon give it back, so the page offers to start again, and when it does come back. Started
// again while he was in a building (`room`), the world begins inside it.
export function startWorld(parent: HTMLElement, farm: FarmOut, where: Where, start: StartState, room?: InteriorKey) {
  const kept: {
    farm: FarmOut
    editing: boolean
    placing: PlaceMode | null
    furnishing: FurnishMode | null
    arranging: boolean
    weather?: WeatherNow
    ground?: Ground
    sightings?: string[]
    sketched?: string[]
    meadows?: Meadows
    sheetPot?: number | null
    sheetToday?: boolean
    inset?: ViewInset
    skyGap?: SkyGap
  } = { farm, editing: start.editing, placing: start.placing, furnishing: null, arranging: false }
  let state: SceneState = room ? { kind: 'inside', at: room } : { kind: 'farm' }
  const canvas = document.createElement('canvas')
  canvas.className = 'size-full'
  let losing = 0
  const theatre = createTheatre(canvas, {
    lost() {
      window.clearTimeout(losing)
      bridge.emit('scene-context', 'lost')
      losing = window.setTimeout(() => bridge.emit('scene-context', 'gone'), RESTORE_MS)
    },
    restored() {
      window.clearTimeout(losing)
      bridge.emit('scene-context', 'back')
    },
  })
  parent.append(canvas)
  const goIn = (at: InteriorKey) => {
    const stopRoom = startInterior(theatre, at, kept.farm, where, { ...kept, season: start.season })
    bridge.emit('place-changed', { kind: 'inside', key: at, name: INTERIORS[at].plan.name })
    return stopRoom
  }
  let stop = room ? goIn(room) : startFarm(theatre, farm, where, start)
  let timer = 0
  let lifting = 0
  // The walk queued behind the fade, and after the swap the one about to begin.
  let then: Walk = null
  let due: Walk = null
  const veil = document.createElement('div')
  veil.className = 'absolute inset-0 bg-[#1b1512] transition-opacity duration-[420ms] ease-(--ease-in-out)'
  const fade = (dark: boolean) => {
    veil.style.opacity = dark ? '1' : '0'
    veil.style.pointerEvents = dark ? 'auto' : 'none'
    window.clearTimeout(lifting)
    if (dark) bridge.emit('veiled', true)
    else lifting = window.setTimeout(() => bridge.emit('veiled', false), FADE_MS)
  }
  fade(false)
  parent.append(veil)
  // A building takes what covers its view from the page's own report once he is inside, as the header drops the
  // farm's yard switch there; framed under the farm's covers it would keep a band of nothing below the header.
  const replay = (inside: boolean) => {
    if (kept.weather) bridge.emit('set-weather', kept.weather)
    if (kept.ground) bridge.emit('set-ground', kept.ground)
    if (kept.sightings) bridge.emit('set-sightings', kept.sightings)
    if (kept.sketched) bridge.emit('set-sketched', kept.sketched)
    if (kept.meadows) bridge.emit('set-meadows', kept.meadows)
    if (kept.sheetPot !== undefined) bridge.emit('sheet-pot', kept.sheetPot)
    if (kept.sheetToday !== undefined) bridge.emit('sheet-today', kept.sheetToday)
    if (kept.inset && !inside) bridge.emit('set-view-inset', kept.inset)
    if (kept.skyGap) bridge.emit('set-sky-gap', kept.skyGap)
  }
  const send = (event: SceneEvent) => {
    const before = state
    state = sceneStep(state, event)
    if (state === before) return
    console.info(`[world] ${before.kind} -> ${state.kind}`)
    if (state.kind === 'entering' || state.kind === 'leaving') {
      fade(true)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => send({ type: 'faded' }), FADE_MS)
      return
    }
    stop()
    if (state.kind === 'inside') stop = goIn(state.at)
    else if (before.kind === 'leaving') {
      const at = pointOf(kept.farm.layout[before.from]?.door ?? kept.farm.layout.spawn)
      stop = startFarm(theatre, kept.farm, where, { ...start, editing: kept.editing, placing: kept.placing, at })
      bridge.emit('place-changed', { kind: 'farm' })
    }
    parent.append(veil)
    replay(state.kind === 'inside')
    due = then
    then = null
    timer = window.setTimeout(() => {
      if (due === 'cottage') toCottage()
      else if (due === 'farm') toFarm()
      else fade(false)
    }, 30)
  }
  // Mid-fade or inside another building, the walk into the cottage waits for the next swap.
  const toCottage = () => {
    const elsewhere = state.kind === 'inside' && state.at !== 'cottage'
    const waits = elsewhere || state.kind === 'leaving' || (state.kind === 'entering' && state.to !== 'cottage')
    then = waits ? 'cottage' : null
    due = null
    send(elsewhere ? { type: 'leave' } : { type: 'enter', to: 'cottage' })
  }
  // While he is walking in, the walk back out waits for the swap.
  const toFarm = () => {
    then = state.kind === 'entering' ? 'farm' : null
    due = null
    send({ type: 'leave' })
  }
  // Only Arrange and a decoration to place can ask him out before he is inside. Once neither does, a walk out that
  // has not begun is called off.
  const stay = () => {
    if (kept.editing || kept.placing) return
    if (then === 'farm') then = null
    if (due === 'farm') due = null
  }

  const offs = [
    bridge.on('set-farm', (next) => (kept.farm = next)),
    bridge.on('set-edit-mode', (on) => {
      kept.editing = on
      if (on) toFarm()
      else stay()
    }),
    bridge.on('set-place-mode', (mode) => {
      kept.placing = mode
      if (mode) toFarm()
      else stay()
    }),
    bridge.on('set-furnish-mode', (mode) => {
      kept.furnishing = mode
      if (mode) toCottage()
    }),
    bridge.on('set-arranging', (on) => (kept.arranging = on)),
    bridge.on('set-weather', (now) => (kept.weather = now)),
    bridge.on('set-ground', (ground) => (kept.ground = ground)),
    bridge.on('set-sightings', (keys) => (kept.sightings = keys)),
    bridge.on('set-sketched', (keys) => (kept.sketched = keys)),
    bridge.on('set-meadows', (meadows) => (kept.meadows = meadows)),
    bridge.on('sheet-pot', (potId) => (kept.sheetPot = potId)),
    bridge.on('sheet-today', (open) => (kept.sheetToday = open)),
    bridge.on('set-view-inset', (inset) => (kept.inset = inset)),
    bridge.on('set-sky-gap', (gap) => (kept.skyGap = gap)),
    bridge.on('enter-building', (to) => send({ type: 'enter', to })),
    bridge.on('leave-building', toFarm),
  ]
  return () => {
    offs.forEach((off) => off())
    window.clearTimeout(timer)
    window.clearTimeout(lifting)
    window.clearTimeout(losing)
    stop()
    theatre.dispose()
    canvas.remove()
    veil.remove()
  }
}
