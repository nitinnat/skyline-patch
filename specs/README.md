# Specs

TLA+ models of the app's state machines, checked by TLC, and tied to the code by conformance tests that replay each model's state graph against the real reducer or service.

| Spec | Models | Conformance test |
|---|---|---|
| [round](round/README.md) | the morning round, `frontend/src/farm/round.ts` | `frontend/src/farm/round.tla.test.ts` |
| [rewards](rewards/README.md) | the reward moment queue, `frontend/src/farm/rewards.ts` | `frontend/src/farm/rewards.tla.test.ts` |
| [placement](placement/README.md) | placing and arranging pieces, `frontend/src/farm/placement.ts` | `frontend/src/farm/placement.tla.test.ts` |
| [scenes](scenes/README.md) | which scene the game is in, `frontend/src/interior/scenes.ts` and `frontend/src/farm/world.ts` | `frontend/src/interior/scenes.tla.test.ts` |
| [sheet](sheet/README.md) | a phone sheet's snap points, `frontend/src/components/Sheet.tsx` | `frontend/src/components/sheet.tla.test.ts` |
| [frost_cover](frost_cover/README.md) | the frost cloth on a raised bed, `frontend/src/beds/frostCover.ts` | `frontend/src/beds/frostCover.tla.test.ts` |
| [quests](quests/README.md) | the quest lifecycle and the coins, `backend/app/quests` and `buy_item` in `backend/app/farm/service.py` | `backend/tests/test_tla_quests.py` |
| [purchases](purchases/README.md) | a buy delivered more than once, `backend/app/farm/purchases.py` | `backend/tests/test_tla_purchases.py` |
| [sowings](sowings/README.md) | a greenhouse tray's sowings, `backend/app/greenhouse/service.py` | `backend/tests/test_tla_sowings.py` |
| [beds](beds/README.md) | a raised bed's squares, `backend/app/beds/service.py` | `backend/tests/test_tla_beds.py` |
| [pairing](pairing/README.md) | the device pairing challenge, `backend/app/pairing/access.py` | `backend/tests/test_tla_pairing.py` |
| [devices](devices/README.md) | a paired device's expiry and removal, `backend/app/pairing/access.py` and `backend/app/gate.py` | `backend/tests/test_tla_devices.py` |
| [laptop](laptop/README.md) | the laptop's rights: the one-time link and the browsers it opens, `backend/app/pairing/access.py` and `backend/app/gate.py` | `backend/tests/test_tla_laptop.py` |

## Running

```sh
specs/check.sh          # every spec
specs/check.sh round    # one
```

Docker is the only requirement. The script builds an image from `tools/Dockerfile` (Python and a JRE, each pinned by digest, and `tla2tools.jar` v1.7.4 pinned by SHA-256), runs TLC in it with no network and only `specs/` mounted, and fails on any violated invariant or property, and on any deadlock unless the config says `CHECK_DEADLOCK FALSE`. It then rewrites the state graphs the conformance tests read. Those JSON files are checked in, so the code's own tests need no Java. CI runs the script and fails if a checked-in graph is stale.

## How to add a spec

1. Make `specs/<machine>/<Machine>.tla` and `<Machine>.cfg`. Bound the constants so TLC finishes in seconds. Every extra `*.cfg` in the folder is checked too, against the module named by the part before its first dot (`Round.big.cfg` checks `Round.tla`).
2. Record each step in a variable named `act`: a record with a `type` and the step's arguments, such as `act' = [type |-> "arrived", pot |-> p]`. Its starting value is never read. If one step can end in more than one state, put the choice in `act`, so that a state and an action name one next state.
3. Model every action the code accepts, in every state where it changes something. Leave out the states where the code ignores it. The conformance test tries every action the graph has anywhere against every state, and where the spec has no such step the code must leave the state unchanged. If a constant bounds the model (say, at most four arrivals), the test's `step` must stop at the same bound, or the code will take a step the bounded spec lacks.
4. Ask for the graph with comment lines in the config:
   ```
   \* GRAPH frontend/src/farm/round.tla.json
   \* HIDE seen went
   ```
   `GRAPH` is the path from the repo root where the JSON goes: next to the test that reads it, inside `frontend/` or `backend/`, because the test containers see only those folders. `HIDE` lists history variables that exist only for the spec's properties. They and `act` are left out of the exported states.
5. State at least one safety invariant and one liveness property. Write fairness into the property itself, as `Fairness => (P ~> Q)`, with `Spec == Init /\ [][Next]_vars` left unfair, so each property says what it assumes.
6. Write `specs/<machine>/README.md`: what is modelled, what is abstracted away, and each invariant and property in plain words.
7. Write the conformance test (below), run `specs/check.sh <machine>`, commit the JSON with the spec, and add a row to the table above.
8. Break the code on purpose once and watch the conformance test fail.

## The exported graph

```json
{ "spec": "Round", "init": [153], "states": [{ "phase": "off", "...": "..." }], "transitions": [[153, { "type": "start", "quests": [1] }, 180]] }
```

A transition is `[from, action, to]`, with `from` and `to` indexes into `states`. TLC values become JSON like this:

| TLA+ | JSON |
|---|---|
| number, string, `TRUE` | number, string, `true` |
| set `{2, 1}` | sorted array `[1, 2]` |
| sequence `<<a, b>>` | array |
| record, or function over strings | object |
| function over other keys `(1 :> "a")` | object keyed by the key's JSON, `{"1": "a"}` |
| model value | its name as a string |

TLC prints a function over `1..n` as a sequence and a function with an empty domain as `<<>>`, so both export as arrays. Key functions by strings when that matters.

## Conformance tests

Frontend, with `frontend/src/test/tla.ts`:

```ts
const replayed = conform(loadGraph<State, Action>('src/farm/round.tla.json'), {
  start: (state) => ({ phase: 'off' }),              // the code's state for an initial spec state
  step: (round, action) => roundReducer(round, toCode(action)),
  view: (round) => toSpecState(round),               // sets as sorted arrays
})
expect(replayed.states).toBeGreaterThan(200)
```

`conform` walks the graph from the initial states, throws on the first step where the code lands outside what the spec allows, and returns `{ states, transitions, ignored }`. Assert on those counts, so a graph that shrank to nothing fails too.

Backend, with `backend/tests/tla.py`: `conform(load(path), start, step, view)` is the same for code whose state is a value. For code whose state lives in the database, loop over `replays(graph)` instead. Each `Replay` has the initial spec state, the `path` of actions that reaches the step's source, the `action` to try, and the `allowed` states to land on (the source itself when `ignored`): reset, play the path, play the action, compare.
