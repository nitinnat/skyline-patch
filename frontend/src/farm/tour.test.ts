import { describe, expect, it } from 'vitest'
import { type Tour, tourAt, tourEnd } from './tour'

const tour: Tour = {
  seconds: 9,
  stops: [
    { focus: { x: 0, z: 0 }, distance: 40 },
    { focus: { x: 10, z: 5 }, distance: 20 },
    { focus: { x: 20, z: 5 }, distance: 22 },
    { focus: { x: 15, z: 10 }, distance: 30 },
  ],
}

describe('tourAt', () => {
  it('starts on the first stop, passes through each one, and ends on the last', () => {
    expect(tourAt(tour, 0)).toEqual(tour.stops[0])
    expect(tourAt(tour, 9)).toEqual(tourEnd(tour))
    expect(tourAt(tour, 20)).toEqual(tourEnd(tour))
    const middle = tourAt(tour, 4.5)
    expect(middle.focus.x).toBeGreaterThan(10)
    expect(middle.focus.x).toBeLessThan(20)
    expect(middle.distance).toBeGreaterThan(18)
    expect(middle.distance).toBeLessThan(23)  })

  it('moves smoothly, with no jump between frames, and eases in and out', () => {
    const frames = Array.from({ length: 541 }, (_, i) => tourAt(tour, i / 60))
    const steps = frames.slice(1).map((frame, i) => Math.hypot(frame.focus.x - frames[i].focus.x, frame.focus.z - frames[i].focus.z))
    expect(Math.max(...steps)).toBeLessThan(0.15)
    expect(steps[0]).toBeLessThan(0.001)
    expect(steps.at(-1)).toBeLessThan(0.001)
  })

  it('holds still on a tour of one stop', () => {
    const still = { seconds: 9, stops: [tour.stops[1]] }
    expect(tourAt(still, 3)).toEqual(tour.stops[1])
  })
})
