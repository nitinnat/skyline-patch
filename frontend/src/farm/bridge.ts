import type { Animals, Brood, CareAction, Celebrated, DueFirst, FarmOut, LogAction, PantryJar, PressedFrame, PropagationLog, QuestKind, Stage, WeatherNow } from '../api/types'
import type { Place } from '../interior/scenes'
import type { Ground } from '../world/frost'
import type { Spot as FurnishSpot } from '../interior/furniture'
import type { InteriorKey } from '../interior/plan'
import type { Spot } from './beat'
import type { Interaction, Point } from './grid'
import type { SketchAct } from '../world/sketches'
import type { Meadows } from './meadowPlot'
import type { Stroke, Tool } from './landscape'
import type { GatherSpot } from '../workshop/gather'

// An answer's care at its pots, which an undo takes back.
export type Answered = { potIds: number[]; care: LogAction }

export interface ViewInset {
  left: number
  right: number
  top: number
  bottom: number
}

// A box on screen, in client pixels.
export interface ScreenBox {
  left: number
  right: number
  top: number
  bottom: number
}

// The gap the HUD leaves open at the top of the screen, from its top edge down to `bottom`, in client pixels.
export interface SkyGap {
  left: number
  right: number
  bottom: number
}

// The decoration being placed, and the spot it is held over while that saves.
export interface PlaceMode {
  id: number
  at: Point | null
  turns: number
}

// The indoor piece being placed, turned `turns`, and the spot it is held over while that saves.
export interface FurnishMode {
  id: number
  turns: number
  at: FurnishSpot | null
}

export interface CellRect {
  x: number
  y: number
  w: number
  h: number
}

type Events = {
  interact: Interaction | null
  'open-pot': number
  'select-cells': { areaId: number } & CellRect
  'quick-add': { tile: Point; x: number; y: number; fits: boolean }
  'switch-lamp': { id: number; lit: boolean }
  'gather-offer': GatherSpot & { x: number; y: number }
  'gather-at': number
  'move-pot': { potId: number; x: number; y: number }
  'move-pot-result': { potId: number; ok: boolean }
  'move-pot-refused': { potId: number; reason: 'occupied' | 'outside' | 'changed' }
  'open-decoration': number
  'move-decoration': { id: number; x: number; y: number }
  'move-decoration-result': { id: number; ok: boolean }
  'move-decoration-refused': number
  'clear-selection': null
  yards: { areaId: number; name: string }[]
  'focus-yard': number
  'yard-focused': number
  'set-farm': FarmOut
  'set-place-mode': PlaceMode | null
  'place-aim': { at: Point; fits: boolean } | null
  'set-edit-mode': boolean
  'set-weather': WeatherNow
  'set-ground': Ground
  'quest-answered': { potId: number; kind: QuestKind; care: CareAction }
  'quests-answered': { potIds: number[]; kind: QuestKind; care: CareAction }
  'visit-landed': { potId: number; at: Spot | null }
  'visits-pending': boolean
  'resolve-visits': null
  'answers-undone': Answered
  'round-to': number[]
  'round-next': number
  'round-at': number
  'round-end': null
  'level-up': { level: number; unlocked: string[] }
  celebrate: null
  'season-tour': null
  'skip-tour': null
  'tour-ended': HTMLCanvasElement | null
  'snap-postcard': (shot: HTMLCanvasElement | null) => void
  'snap-moment': { potId: number; take: (shot: HTMLCanvasElement | null) => void }
  'clear-land': string
  'land-cleared': string
  'plant-grew': { potId: number; plantId: number; name: string; stage: Stage }
  'show-growth': { potId: number; plantId: number }
  'offer-plant': { potId: number; plantId: number }
  'show-milestone': { potId: number; plantId: number; milestone: Celebrated }
  'show-first': DueFirst['kind']
  'growth-at': { x: number; y: number }
  'home-at': { x: number; y: number }
  'set-sightings': string[]
  'set-meadows': Meadows
  'visitor-met': { key: string; name: string; slot: number }
  'visitors-about': string[]
  'visitor-near': string
  'count-began': null
  'visitor-laid': { key: string; plant: string; plantId: number }
  'set-broods': Brood[]
  'set-mice': Animals['mice']
  'brood-emerged': { key: string; plant: string }
  'show-visitor': number
  'hold-home': null
  'show-upgrade': number
  'visitor-at': { x: number; y: number }
  'visitor-menu': { slot: number; key: string; x: number; y: number }
  'watch-visitor': number
  'watch-at': { x: number; y: number; ring: number }
  'watch-ended': 'left' | 'walked' | 'unreachable'
  sketched: { key: string; act: SketchAct }
  'set-sketched': string[]
  'land-at': { key: string; at: { x: number; y: number } | null }
  'set-view-inset': ViewInset
  'set-sky-gap': SkyGap
  veiled: boolean
  'scene-context': 'lost' | 'gone' | 'back'
  'pot-long-press': number
  'sheet-pot': number | null
  'sheet-today': boolean
  'sheet-decoration': number | null
  'zoom-by': number
  'find-hero': null
  overview: null
  'zoom-limits': { nearest: boolean; farthest: boolean }
  'hero-failed': null
  'retry-hero': null
  'set-landscape-tool': Tool | null
  'landscape-stroke': Stroke
  'stroke-preview': { count: number; cost: number } | null
  'clear-stroke': null
  'enter-building': InteriorKey
  'leave-building': null
  'door-at': { x: number; y: number; angle: number | null; clear: ScreenBox } | null
  'doors-at': Point[]
  'yards-at': Point[][]
  'walk-out': null
  'place-changed': Place
  'set-furnish-mode': FurnishMode | null
  'furnish-aim': { at: FurnishSpot; fits: boolean } | null
  'furnish-drop': { id: number; at: FurnishSpot }
  'furnish-refused': number
  'furnish-piece': { id: number; turns: number }
  'set-arranging': boolean
  'piece-picked': number | null
  'piece-shown': number | null
  'set-pantry': PantryJar[]
  'set-frames': PressedFrame[]
  'jar-picked': PantryJar
  'cutting-picked': PropagationLog
  'jar-at': { x: number; y: number }
  'reach-at': { label: string; x: number; y: number } | null
  act: null
}
type Listeners = { [K in keyof Events]: Set<(payload: Events[K]) => void> }

const listeners: Listeners = {
  interact: new Set(),
  'set-farm': new Set(),
  'set-place-mode': new Set(),
  'place-aim': new Set(),
  'open-pot': new Set(),
  'select-cells': new Set(),
  'quick-add': new Set(),
  'switch-lamp': new Set(),
  'gather-offer': new Set(),
  'gather-at': new Set(),
  'move-pot': new Set(),
  'move-pot-result': new Set(),
  'move-pot-refused': new Set(),
  'open-decoration': new Set(),
  'move-decoration': new Set(),
  'move-decoration-result': new Set(),
  'move-decoration-refused': new Set(),
  'clear-selection': new Set(),
  yards: new Set(),
  'focus-yard': new Set(),
  'yard-focused': new Set(),
  'set-edit-mode': new Set(),
  'set-weather': new Set(),
  'set-ground': new Set(),
  'quest-answered': new Set(),
  'quests-answered': new Set(),
  'visit-landed': new Set(),
  'visits-pending': new Set(),
  'resolve-visits': new Set(),
  'answers-undone': new Set(),
  'round-to': new Set(),
  'round-next': new Set(),
  'round-at': new Set(),
  'round-end': new Set(),
  'level-up': new Set(),
  celebrate: new Set(),
  'season-tour': new Set(),
  'skip-tour': new Set(),
  'tour-ended': new Set(),
  'snap-postcard': new Set(),
  'snap-moment': new Set(),
  'clear-land': new Set(),
  'land-cleared': new Set(),
  'plant-grew': new Set(),
  'show-growth': new Set(),
  'offer-plant': new Set(),
  'show-milestone': new Set(),
  'show-first': new Set(),
  'growth-at': new Set(),
  'home-at': new Set(),
  'set-sightings': new Set(),
  'set-meadows': new Set(),
  'visitor-met': new Set(),
  'visitors-about': new Set(),
  'visitor-near': new Set(),
  'count-began': new Set(),
  'visitor-laid': new Set(),
  'set-broods': new Set(),
  'set-mice': new Set(),
  'brood-emerged': new Set(),
  'show-visitor': new Set(),
  'hold-home': new Set(),
  'show-upgrade': new Set(),
  'visitor-at': new Set(),
  'visitor-menu': new Set(),
  'watch-visitor': new Set(),
  'watch-at': new Set(),
  'watch-ended': new Set(),
  sketched: new Set(),
  'set-sketched': new Set(),
  'land-at': new Set(),
  'set-view-inset': new Set(),
  'set-sky-gap': new Set(),
  veiled: new Set(),
  'scene-context': new Set(),
  'pot-long-press': new Set(),
  'sheet-pot': new Set(),
  'sheet-decoration': new Set(),
  'sheet-today': new Set(),
  'zoom-by': new Set(),
  'find-hero': new Set(),
  overview: new Set(),
  'zoom-limits': new Set(),
  'hero-failed': new Set(),
  'retry-hero': new Set(),
  'set-landscape-tool': new Set(),
  'landscape-stroke': new Set(),
  'stroke-preview': new Set(),
  'clear-stroke': new Set(),
  'enter-building': new Set(),
  'leave-building': new Set(),
  'door-at': new Set(),
  'doors-at': new Set(),
  'yards-at': new Set(),
  'walk-out': new Set(),
  'place-changed': new Set(),
  'set-furnish-mode': new Set(),
  'furnish-aim': new Set(),
  'furnish-drop': new Set(),
  'furnish-refused': new Set(),
  'furnish-piece': new Set(),
  'set-arranging': new Set(),
  'piece-picked': new Set(),
  'piece-shown': new Set(),
  'set-pantry': new Set(),
  'set-frames': new Set(),
  'jar-picked': new Set(),
  'cutting-picked': new Set(),
  'jar-at': new Set(),
  'reach-at': new Set(),
  act: new Set(),
}

export const bridge = {
  on<K extends keyof Events>(event: K, listener: (payload: Events[K]) => void) {
    listeners[event].add(listener)
    return () => {
      listeners[event].delete(listener)
    }
  },
  emit<K extends keyof Events>(event: K, payload: Events[K]) {
    listeners[event].forEach((listener) => listener(payload))
  },
}
