import * as THREE from 'three'
import type { FarmOut, Native, PlotFuture, Shrub, Tiles } from '../api/types'
import type { WorldLook } from '../world/palette'
import { hash, rng } from '../world/plants/kit'
import { buildMeadow, type Detail, type MeadowKind, meadowPlan, openGround, valueNoise } from './meadow'
import { buildTrails } from './trail'
import { buildWoodland } from './woodland'

// The farm's sown native meadows, dug pond and woodland edges: the plots he chose a future for, the region's natives
// for a meadow, for a pond's edge and for a woodland edge, the region's key and the garden's day.
export interface Meadows {
  plots: PlotFuture[]
  region: string | null
  natives: Native[]
  pondEdge: Native[]
  shrubs: Shrub[]
  today: string
}

export type MeadowPhase = 'sown' | 'first-year' | 'established'
export type FlowerLook = 'leaf' | 'bloom' | 'seed'

const DAY = 86400000
// Seed sprouts two to three weeks after conditions are right, and seed sown late in the year waits for spring; most
// perennials spend their first season on leaves and roots and flower from the second. Lady Bird Johnson Wildflower
// Center, https://www.wildflower.org/learn/how-to/plant-wildflower-meadow; UNH Extension,
// https://extension.unh.edu/resource/planting-pollinators-establishing-wildflower-meadow-seed-fact-sheet.
const SPROUT_DAYS = 21
const REST = [11, 12, 1, 2]
const SPRING = 3

const dayOf = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / DAY
}
const dateOf = (day: number) => new Date(day * DAY).toISOString().slice(0, 10)
const monthOf = (date: string) => Number(date.slice(5, 7))

const yearOf = (date: string) => Number(date.slice(0, 4))
const spring = (year: number) => `${year}-0${SPRING}-01`

// The day the sown seed comes up: three weeks on, or the first of March if those weeks end in the winter rest.
export function sproutedOn(sownOn: string) {
  const ready = dateOf(dayOf(sownOn) + SPROUT_DAYS)
  const month = monthOf(ready)
  if (!REST.includes(month)) return ready
  return spring(yearOf(ready) + (month >= SPRING ? 1 : 0))
}

// Bare seeded ground until it sprouts, a first season of leaves until the spring after, then an established meadow.
// Only time moves it on: a dry spell or a missed visit changes nothing, and nothing in it is ever lost.
export function meadowPhase(sownOn: string, today: string): MeadowPhase {
  const sprout = sproutedOn(sownOn)
  if (today < sprout) return 'sown'
  return today < spring(yearOf(sprout) + 1) ? 'first-year' : 'established'
}

// An established native in `month`: in flower through its bloom months, then standing as seed heads, through the
// winter rest too, and in leaf again as its bloom months come round.
export function flowerLook(bloom: number[], month: number): FlowerLook {
  if (bloom.includes(month)) return 'bloom'
  const ahead = Math.min(...bloom.map((b) => (b - month + 12) % 12))
  const behind = Math.min(...bloom.map((b) => (month - b + 12) % 12))
  return REST.includes(month) || behind < ahead ? 'seed' : 'leaf'
}

// The share of first-season plants that flower anyway, as the quick annuals and biennials of a mix do.
const QUICK = 0.25
const PER_TILE = 4

// A sown plot's detail, seeded by the tile like the rest of the meadow: native grasses filling in as it grows, and
// from its first season the region's wildflowers in drifts of one species, each in the look of the season.
export function sownPlan(farm: FarmOut, rect: Tiles, sownOn: string, natives: Native[], today: string): Detail[] {
  const phase = meadowPhase(sownOn, today)
  const month = monthOf(today)
  const details: Detail[] = []
  for (let y = rect.y; y < rect.y + rect.h; y++)
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      if (!openGround(farm, { x, y })) continue
      const random = rng(hash(`sown:${x},${y}`))
      const add = (kind: MeadowKind, scale: number, latin?: string) =>
        details.push({ kind, x: x + 0.1 + random() * 0.8, z: y + 0.1 + random() * 0.8, turn: random() * Math.PI * 2, scale, latin })
      const grass = { sown: 1, 'first-year': 2, established: 2 }[phase]
      for (let i = 0; i < grass; i++)
        if (phase === 'established') add('tall', 0.55 + random() * 0.3)
        else add('tuft', (phase === 'sown' ? 0.4 : 0.8) + random() * 0.3)
      if (phase === 'sown' || !natives.length) continue
      for (let i = 0; i < PER_TILE; i++) {
        const drift = valueNoise(x / 5 + 41 + random() * 0.5, y / 5 + 7 + random() * 0.5)
        const native = natives[Math.min(natives.length - 1, Math.floor(drift * natives.length))]
        const look = flowerLook(native.bloom, month)
        const latin = look === 'seed' ? undefined : native.latin
        if (phase === 'first-year' && random() >= QUICK) add('rosette', 0.7 + random() * 0.3, latin)
        else add(look === 'bloom' ? native.form : look === 'leaf' ? 'rosette' : 'seedhead', 0.85 + random() * 0.35, latin)
      }
    }
  return details
}

const AROUND = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => [dx, dy])).filter(([dx, dy]) => dx || dy)
const PER_BANK = 5

// The region's pond-edge natives on the open grass round a dug pond, in clumps of one species leaning to the water,
// each in its look of the month: in flower through its bloom months, standing as seed heads after them and through the
// winter rest, and as reeds in leaf before them.
export function pondEdgePlan(farm: FarmOut, natives: Native[], today: string): Detail[] {
  const water = new Set(farm.land.flatMap(({ features }) => features.flatMap(([x, y, kind]) => (kind === 'd' ? [`${x},${y}`] : []))))
  if (!water.size || !natives.length) return []
  const month = monthOf(today)
  const banks = new Map<string, { x: number; y: number; dx: number; dy: number }>()
  for (const at of water) {
    const [x, y] = at.split(',').map(Number)
    for (const [dx, dy] of AROUND) {
      const bank = { x: x + dx, y: y + dy }
      if (water.has(`${bank.x},${bank.y}`) || !openGround(farm, bank)) continue
      const seen = banks.get(`${bank.x},${bank.y}`) ?? { ...bank, dx: 0, dy: 0 }
      banks.set(`${bank.x},${bank.y}`, { ...seen, dx: seen.dx - dx, dy: seen.dy - dy })
    }
  }
  return [...banks.values()].flatMap(({ x, y, dx, dy }) => {
    const random = rng(hash(`pond:${x},${y}`))
    const native = natives[Math.min(natives.length - 1, Math.floor(valueNoise(x / 3 + 17, y / 3 + 5) * natives.length))]
    const look = flowerLook(native.bloom, month)
    const kind = look === 'bloom' ? native.form : look === 'leaf' ? 'reeds' : 'seedhead'
    const lean = Math.hypot(dx, dy) || 1
    return Array.from({ length: PER_BANK }, () => ({
      kind,
      x: x + 0.5 + (dx / lean) * 0.2 + (random() - 0.5) * 0.5,
      z: y + 0.5 + (dy / lean) * 0.2 + (random() - 0.5) * 0.5,
      turn: random() * Math.PI * 2,
      scale: 1.35 + random() * 0.5,
    }))
  })
}

const SOIL = new THREE.Color(0x7a5a3c)
const BARE: Record<MeadowPhase, number> = { sown: 0.85, 'first-year': 0.35, established: 0 }

// Raked soil under a sown plot's open tiles, as bare as the meadow is young.
function soil(farm: FarmOut, rects: { rect: Tiles; phase: MeadowPhase }[]) {
  const positions: number[] = []
  const colors: number[] = []
  for (const { rect, phase } of rects) {
    if (!BARE[phase]) continue
    for (let y = rect.y; y < rect.y + rect.h; y++)
      for (let x = rect.x; x < rect.x + rect.w; x++) {
        if (!openGround(farm, { x, y })) continue
        for (const [dx, dz] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) {
          const shade = 0.88 + 0.24 * valueNoise((x + dx) / 2.5, (y + dz) / 2.5)
          positions.push(x + dx, 0, y + dz)
          colors.push(SOIL.r * shade, SOIL.g * shade, SOIL.b * shade, BARE[phase])
        }
      }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    roughness: 1,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'sown-soil'
  mesh.position.y = 0.006
  mesh.receiveShadow = true
  mesh.visible = positions.length > 0
  return mesh
}

export const NO_MEADOWS: Meadows = { plots: [], region: null, natives: [], pondEdge: [], shrubs: [], today: '' }

const sownPlots = (farm: FarmOut, plots: PlotFuture[], today: string) =>
  plots.flatMap(({ plot_key, future, sown_on }) => {
    const plot = farm.land.find(({ key, owned }) => key === plot_key && owned)
    return plot && future === 'meadow' && sown_on
      ? [{ key: plot_key, name: plot.name, rect: plot.rect, sownOn: sown_on, phase: meadowPhase(sown_on, today) }]
      : []
  })

// Each sown native in leaf or flower where it grows, named for its plot: "Meadow (North field)".
export const meadowHosts = (farm: FarmOut, { plots, natives, today }: Meadows) =>
  sownPlots(farm, plots, today).flatMap(({ name, rect, sownOn }) =>
    sownPlan(farm, rect, sownOn, natives, today).flatMap(({ latin, x, z, scale }) =>
      latin ? [{ latin, plant: `Meadow (${name})`, at: { x, y: 0.38 * scale, z } }] : [],
    ),
  )

// The meadow on every free grass tile, with each sown plot growing its native meadow in place of the lawn, natives
// round a dug pond and native shrubs along a woodland edge.
export function buildFarmMeadow(farm: FarmOut, { plots, natives, pondEdge, shrubs, today }: Meadows, look: WorldLook, parts: Tiles[]) {
  const sown = sownPlots(farm, plots, today)
  const details = [
    ...meadowPlan(
      farm,
      sown.map(({ rect }) => rect),
    ),
    ...sown.flatMap(({ rect, sownOn }) => sownPlan(farm, rect, sownOn, natives, today)),
    ...pondEdgePlan(farm, pondEdge, today),
  ]
  const meadow = buildMeadow(details, look, undefined, parts)
  const ground = soil(farm, sown)
  const trails = buildTrails(farm, look, new Set(sown.flatMap(({ key, phase }) => (phase === 'sown' ? [] : [key]))))
  const woodland = buildWoodland(farm, plots, shrubs, today, look.mix)
  meadow.group.add(ground, trails.group, woodland.group)
  return {
    ...meadow,
    details,
    dispose: () => {
      meadow.dispose()
      trails.dispose()
      woodland.dispose()
      ground.geometry.dispose()
      ground.material.dispose()
    },
  }
}
