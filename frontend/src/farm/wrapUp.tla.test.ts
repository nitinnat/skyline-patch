import { expect, test } from 'vitest'
import { demoWrapUp } from '../test/handlers'
import { conform, loadGraph } from '../test/tla'
import { handsItself, marksSeen } from './WrapUp'

// specs/wrap_up/WrapUp.tla, replayed against the page's side of the wrap-up: when the card hands itself over and when
// it is marked seen. The server's side is the spec's `Due`, which backend/tests/test_tla_wrap_up.py replays against
// the real routes.
type State = {
  day: number
  evening: boolean
  open: number
  answered: number
  seenOn: number
  handedOn: number
  busy: boolean
}
type Action = { type: 'job' | 'answer' | 'evening' | 'day' | 'auto' | 'sumUp' } | { type: 'busy'; busy: boolean }
type Page = Omit<State, 'handedOn'> & { handedOn: string | null }

const MAX_DAY = 2
const MAX_JOBS = 2
const dayOf = (n: number) => `2026-01-${14 + n}`
const due = (page: Page) =>
  page.seenOn !== page.day && page.open === 0 && (page.answered > 0 || page.evening)
const served = (page: Page) => ({ ...demoWrapUp, day: dayOf(page.day), show: due(page) })

function hand(page: Page): Page {
  const wrap = served(page)
  return { ...page, handedOn: wrap.day, seenOn: marksSeen(wrap) ? page.day : page.seenOn }
}

function step(page: Page, action: Action): Page {
  switch (action.type) {
    case 'job':
      return page.open + page.answered < MAX_JOBS ? { ...page, open: page.open + 1 } : page
    case 'answer':
      return page.open > 0 ? { ...page, open: page.open - 1, answered: page.answered + 1 } : page
    case 'evening':
      return { ...page, evening: true }
    case 'day':
      return page.day < MAX_DAY ? { ...page, day: page.day + 1, evening: false, open: 0, answered: 0 } : page
    case 'busy':
      return { ...page, busy: action.busy }
    case 'auto':
      return handsItself(served(page), page.busy, page.handedOn) ? hand(page) : page
    case 'sumUp':
      return page.open === 0 && page.answered > 0 ? hand(page) : page
  }
}

test('the wrap-up card follows the spec', () => {
  const replayed = conform(loadGraph<State, Action>('src/farm/wrapUp.tla.json'), {
    start: (state): Page => ({ ...state, handedOn: null }),
    step,
    view: (page) => ({ ...page, handedOn: page.handedOn ? Number(page.handedOn.slice(-2)) - 14 : 0 }),
  })
  expect(replayed.states).toBeGreaterThan(100)
})
