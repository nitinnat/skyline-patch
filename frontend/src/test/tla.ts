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

// Replays every transition of the spec against the implementation, which must land on a state the spec allows, and
// every action the spec has anywhere against each state where the spec leaves it out, which the implementation must
// then ignore. `view` gives the spec's state for an implementation state, with sets as sorted arrays.
export function conform<S, A, I>(
  graph: Graph<S, A>,
  impl: { start: (state: S) => I; step: (at: I, action: A) => I; view: (at: I) => S },
) {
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
  const reached = new Set(graph.init)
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
      if (!reached.has(to)) {
        reached.add(to)
        queue.push([to, next])
      }
    }
  if (reached.size !== states.length) throw new Error(`${graph.spec}: the replay reached ${reached.size} of ${states.length} states`)
  return { states: states.length, transitions: graph.transitions.length, ignored }
}
