import type { Rand } from './plants/kit'

// One thing a creature does now and then: how often it is chosen against the others, how long after it ends before it
// may be chosen again, and how long it lasts, in seconds.
export interface Act<N extends string> {
  name: N
  weight: number
  cooldown: number
  seconds: readonly [number, number]
}

// A creature's habits: what it is doing, for how much longer, and how long until each act may come round again. The
// first act is what it falls back to when nothing else is ready or allowed.
export function createHabit<N extends string>(acts: readonly Act<N>[], rand: Rand) {
  const rest = new Float32Array(acts.length)
  const index = (name: N) => acts.findIndex((act) => act.name === name)
  const rested = () => {
    const i = index(habit.act)
    rest[i] = Math.max(rest[i], acts[i].cooldown)
  }
  const habit = {
    act: acts[0].name,
    time: 0,
    left: 0,
    step(dt: number) {
      habit.time += dt
      habit.left -= dt
      for (let i = 0; i < rest.length; i++) rest[i] -= dt
      return habit.left <= 0
    },
    start(name: N) {
      rested()
      const [low, high] = acts[index(name)].seconds
      habit.act = name
      habit.time = 0
      habit.left = low + rand() * (high - low)
      return name
    },
    pick(allowed: (name: N) => boolean = () => true) {
      rested()
      let total = 0
      for (let i = 1; i < acts.length; i++) if (rest[i] <= 0 && allowed(acts[i].name)) total += acts[i].weight
      let left = rand() * (total + acts[0].weight)
      for (let i = 1; i < acts.length && total > 0; i++) {
        if (rest[i] > 0 || !allowed(acts[i].name)) continue
        left -= acts[i].weight
        if (left < 0) return habit.start(acts[i].name)
      }
      return habit.start(acts[0].name)
    },
  }
  return habit
}

export type Habit<N extends string> = ReturnType<typeof createHabit<N>>

export type MeetingKind = 'chase' | 'swat' | 'bath'
// A chase or a swat is `stalk` while the hunter creeps up and `spring` once it springs, when the other is off; a turn
// at the bath is `stalk` while the bird has it. It ends `over`, or `gone` when either side leaves it early.
export type Phase = 'stalk' | 'spring' | 'over' | 'gone'

export interface Place {
  x: number
  z: number
}

export interface Meeting {
  kind: MeetingKind
  a: Place
  b: Place
  phase: Phase
}

// The meetings between creatures, shared by both sides so they agree on what is happening. A creature is in at most
// one open meeting; each side keeps the meeting it is in and reads its phase, so an ended one still says how it ended.
export function createMeetings() {
  const open: Meeting[] = []
  const of = (who: Place) => {
    for (const meeting of open) if (meeting.a === who || meeting.b === who) return meeting
    return null
  }
  return {
    open,
    of,
    start(kind: MeetingKind, a: Place, b: Place) {
      if (of(a) || of(b)) return null
      const meeting: Meeting = { kind, a, b, phase: 'stalk' }
      open.push(meeting)
      return meeting
    },
    end(meeting: Meeting, phase: 'over' | 'gone' = 'over') {
      const i = open.indexOf(meeting)
      if (i < 0) return
      meeting.phase = phase
      open.splice(i, 1)
    },
  }
}

export type Meetings = ReturnType<typeof createMeetings>
