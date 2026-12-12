import { readFileSync } from 'node:fs'

// A spec's reachable state graph, as `specs/check.sh` exports it from TLC.
export type Graph<S, A> = { spec: string; init: number[]; states: S[]; transitions: [from: number, action: A, to: number][] }

export const loadGraph = <S, A>(path: string): Graph<S, A> => JSON.parse(readFileSync(path, 'utf8'))

const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, inner) =>
    inner && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner,
  )

// The part of a graph that is left when only the actions `kept` are ever taken, as the same spec gives for fewer
// constants.
export function restrict<S, A>(graph: Graph<S, A>, kept: (action: A) => boolean): Graph<S, A> {
  const steps = graph.transitions.filter(([, action]) => kept(action))
  const order = [...graph.init]
  for (const from of order) for (const [source, , to] of steps) if (source === from && !order.includes(to)) order.push(to)
  const moved = new Map(order.map((old, index) => [old, index]))
  const at = (old: number) => moved.get(old) ?? -1
  return {
    spec: graph.spec,
    init: graph.init.map(at),
    states: order.map((old) => graph.states[old]),
    transitions: steps.filter(([from]) => moved.has(from)).map(([from, action, to]) => [at(from), action, at(to)]),
  }
}

// Replays every transition of the spec against the implementation, which must land on a state the spec allows, and
// every action the spec has anywhere against each state where the spec leaves it out, which the implementation must
// then ignore. `view` gives the spec's state for an implementation state, with sets as sorted arrays.
// Each spec state is replayed from the first `routes` ways the replay arrives at it from another state. One is enough
// when `view` shows all the implementation's state; an implementation that keeps state to itself can differ by the way
// it came, and needs more.
export function conform<S, A, I>(
  graph: Graph<S, A>,
  impl: { start: (state: S) => I; step: (at: I, action: A) => I; view: (at: I) => S; routes?: number },
) {
  const routes = impl.routes ?? 1
  const states = graph.states.map(canonical)
  const actions = new Map(graph.transitions.map(([, action]) => [canonical(action), action]))
  const allowed = graph.states.map(() => new Map<string, number[]>())
  for (const [from, action, to] of graph.transitions) {
    const key = canonical(action)
    allowed[from].set(key, [...(allowed[from].get(key) ?? []), to])
  }
  const fail = (from: number, key: string, got: string, want: number[]): never => {
    throw new Error(
      `${graph.spec}: from ${states[from]} on ${key} the implementation reached ${got}, and the spec ` +
        (want.length ? `allows ${want.map((to) => states[to]).join(' or ')}` : 'ignores that action there'),
    )
  }
  const reached = new Map(graph.init.map((index) => [index, 1]))
  const queue = graph.init.map((index): [number, I] => [index, impl.start(graph.states[index])])
  for (const [index, at] of queue)
    if (canonical(impl.view(at)) !== states[index]) fail(index, 'start', canonical(impl.view(at)), [index])
  let ignored = 0
  for (const [from, at] of queue)
    for (const [key, action] of actions) {
      const next = impl.step(at, action)
      const got = canonical(impl.view(next))
      const targets = allowed[from].get(key)
      const to = (targets ?? [from]).find((index) => states[index] === got)
      if (to === undefined) return fail(from, key, got, targets ?? [])
      if (!targets) ignored += 1
      const arrivals = reached.get(to) ?? 0
      if (arrivals < routes && (to !== from || !arrivals)) {
        reached.set(to, arrivals + 1)
        queue.push([to, next])
      }
    }
  if (reached.size !== states.length) throw new Error(`${graph.spec}: the replay reached ${reached.size} of ${states.length} states`)
  return { states: states.length, transitions: graph.transitions.length, ignored, replayed: queue.length }
}
