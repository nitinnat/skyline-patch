import * as THREE from 'three'
import { expect, test } from 'vitest'
import { demoFarm } from '../test/handlers'
import { ARRIVE, FALL, ghostStep, landPose, PlaceGhost, SQUASH } from './placeGhost'

const SPOT = { x: 4, y: 6 }
const POND = { ...demoFarm.catalogue[0], key: 'pond', w: 2, h: 2 }

const ghost = (calm = false) => new PlaceGhost(3, POND, new THREE.Group(), SPOT, calm)

function run(subject: PlaceGhost, seconds: number) {
  const beats: string[] = []
  for (let t = 0; t < seconds; t += 1 / 60) {
    const beat = subject.tick(1 / 60)
    if (beat) beats.push(beat)
    if (beat === 'done') break
  }
  return beats
}

test('a ghost lands only from a held spot, and once landing or leaving it ignores the rest', () => {
  const hover = { kind: 'hover', held: null } as const
  const landing = { kind: 'land', t: 0.1 } as const

  expect(ghostStep(hover, { type: 'land' })).toBe(hover)
  expect(ghostStep(hover, { type: 'hold', at: SPOT })).toEqual({ kind: 'hover', held: SPOT })
  expect(ghostStep({ kind: 'hover', held: SPOT }, { type: 'release' })).toEqual(hover)
  expect(ghostStep({ kind: 'hover', held: SPOT }, { type: 'land' })).toEqual({ kind: 'land', t: 0 })
  expect(ghostStep(hover, { type: 'leave' })).toEqual({ kind: 'leave', t: 0 })
  expect(ghostStep(landing, { type: 'leave' })).toBe(landing)
  expect(ghostStep({ kind: 'leave', t: 0 }, { type: 'hold', at: SPOT }).kind).toBe('leave')
})

test('a landing falls to the ground, then squashes and springs back to its full height', () => {
  expect(landPose(0, 0.4)).toEqual({ y: 0.4, squash: 1 })
  expect(landPose(FALL / 2, 0.4).y).toBeCloseTo(0.3)
  expect(landPose(FALL, 0.4)).toEqual({ y: 0, squash: 0.8 })
  expect(landPose(FALL + SQUASH, 0.4).squash).toBeCloseTo(1, 1)
})

test('a summoned ghost drops in to stand on the ground in the middle of its footprint, and glides to a new aim', () => {
  const subject = ghost()

  expect(subject.model.position.y).toBe(ARRIVE)
  run(subject, 1.5)
  expect(subject.model.position.x).toBeCloseTo(5)
  expect(subject.model.position.z).toBeCloseTo(7)
  expect(subject.model.position.y).toBeLessThan(0.01)

  subject.aim({ x: 10, y: 2 })
  run(subject, 1.5)
  expect(subject.model.position.x).toBeCloseTo(11)
  expect(subject.model.position.z).toBeCloseTo(3)
})

test('a held ghost keeps its spot whatever it is aimed at, then lands with one impact and finishes', () => {
  const subject = ghost()
  run(subject, 1)
  subject.send({ type: 'hold', at: { x: 7, y: 7 } })
  subject.aim(SPOT)
  run(subject, 1)
  expect(subject.target).toEqual({ x: 7, y: 7 })
  expect(subject.aiming).toBe(false)

  subject.send({ type: 'land' })
  const beats = run(subject, 1)

  expect(beats).toEqual(['impact', 'done'])
  expect(subject.model.position.y).toBe(0)
  expect(subject.model.position.x).toBe(8)
  expect(subject.model.scale.y).toBeCloseTo(1, 1)
})

test('a ghost stands on the ground while it is aimed and while its spot saves, so it sits inside its outline', () => {
  const subject = ghost()
  for (let t = 0; t < 3; t += 1 / 60) {
    subject.tick(1 / 60)
    expect(subject.model.position.y).toBeGreaterThanOrEqual(0)
  }
  expect(subject.model.position.y).toBeLessThan(0.001)
  subject.send({ type: 'hold', at: { x: 7, y: 7 } })
  run(subject, 1)
  expect(subject.model.position.y).toBeLessThan(0.001)
  expect(subject.model.position.x).toBeCloseTo(8)
})

test('with reduced motion the ghost stands still on the ground, and lands and leaves at once', () => {
  const calm = ghost(true)
  expect(calm.model.position.y).toBe(0)
  calm.tick(0.5)
  expect(calm.model.position.y).toBe(0)
  calm.send({ type: 'hold', at: SPOT })
  calm.send({ type: 'land' })
  expect([calm.tick(1 / 60), calm.tick(1 / 60)]).toEqual(['impact', 'done'])

  const leaving = ghost(true)
  leaving.send({ type: 'leave' })
  expect(leaving.tick(1 / 60)).toBe('done')
})

test('a ghost sent away rises and shrinks out within a moment', () => {
  const subject = ghost()
  run(subject, 1)
  subject.send({ type: 'leave' })

  expect(run(subject, 0.3)).toEqual(['done'])
  expect(subject.model.scale.x).toBe(0)
})

const HAMMOCK = { ...POND, key: 'hammock', w: 2, h: 1 }

test('a turned ghost stands in the middle of its turned footprint', () => {
  const subject = new PlaceGhost(3, HAMMOCK, new THREE.Group(), SPOT, true, { turns: 1 })

  expect(subject.size).toEqual({ w: 1, h: 2 })
  expect(subject.model.position.x).toBeCloseTo(4.5)
  expect(subject.model.position.z).toBeCloseTo(7)

  subject.turn(2)
  subject.tick(1 / 60)
  expect(subject.size).toEqual({ w: 2, h: 1 })
  expect(subject.model.position.x).toBeCloseTo(5)
})

test('a ghost picked up off the ground rises from it, and says once it is back over a spot it is held at', () => {
  const subject = new PlaceGhost(3, POND, new THREE.Group(), SPOT, false, { from: 0 })

  expect(subject.model.position.y).toBe(0)
  subject.aim({ x: 9, y: 6 })
  run(subject, 0.05)
  subject.send({ type: 'hold', at: SPOT })
  expect(subject.over).toBe(false)

  run(subject, 1.5)
  expect(subject.over).toBe(true)
})
