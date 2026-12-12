# Scenes

Models where the game is: `sceneStep` in `frontend/src/interior/scenes.ts`, and `startWorld` in `frontend/src/farm/world.ts`, which runs one scene at a time and fades between them. Checked with three buildings (cottage, shed, shop): 46 states.

## What is modelled

- The reducer's four states: on the farm, entering a building, inside it, leaving it.
- The world around it:
  - `live`: the scenes that are running.
  - `dark`: the veil is down.
  - `fading`: the fade timer, which swaps the scenes when it fires.
  - `settle`: the short timer after a swap, which lifts the veil or takes the queued walk on.
  - `then`: the walk queued for after the swap, to the cottage or back out to the farm. Placing furniture from the shed or the shop walks him out and then on into the cottage. If he is still walking into the shed or the shop, he arrives first and then does the same. A walk out asked for while he is walking in waits until he has arrived.
- What the owner and the page can do at any moment, mid-fade included: walk in, walk out (also Arrange and placing a decoration, which send the same event), and ask to place furniture. The page repeats that last one whenever the piece turns. Of a walk out and furniture to place, the one asked for last wins: each calls off the other's queued walk.
- The page taking a walk out back before it has begun: Arrange switched off again, or the decoration put down, while he is still walking in. He then stays inside.

Two history variables serve the properties and are left out of the exported graph. `errand`: furniture is to be placed and he is not in the cottage yet. `called`: he was asked out to the farm and is not there yet.

## What is left out

- A lost WebGL context. The world tells the page when one is not restored in time, and the page starts a new world.
- The clock. A timer is pending or it is not. The world never has both timers pending, which the spec checks as `OneTimer`.
- The scenes themselves, the doorstep he comes out on, and what the world replays to a new scene (weather, ground, view inset).
- The `veiled` message to the page and its own timer.

## Safety

| Name | In plain words |
|---|---|
| `TypeOK` | Every field holds a value of its kind. |
| `OneScene`, `LiveMatches` | Exactly one scene runs, and it is the one the reducer says: the farm until a walk in has faded, the building until a walk out has. |
| `VeilCoversFade`, `SwapIsHidden` | The veil is down for the whole fade, and scenes only ever swap behind it. |
| `QuietIsClear` | Once no timer is pending, the veil is up. The game is never left dark. |
| `OneTimer` | A fade timer runs exactly while entering or leaving, and never alongside the short timer. |
| `QueueOnlyBehindFade` | A walk is only queued behind a fade. One to the cottage waits behind a walk out, or a walk into the shed or the shop. One out to the farm waits behind a walk in. |
| `QueuedWalkNotInCottage` | The queued walk to the cottage only goes on from the farm, the shed or the shop, never from the cottage. |
| `QueuedWalkOutIsInside` | The queued walk out only goes on from inside a building. |
| `CalledIsHeeded` | While he has been asked out and is not on the farm yet, a fade is running or the walk out is about to start. He is never left standing inside. |
| `EnteringGoesInside` | A walk in ends inside the building he walked into, nowhere else. |
| `LeavingGoesToFarm` | A walk out ends on the farm, never in another building. |

## Liveness

All six assume only that timers fire. Nothing is assumed of the owner.

| Name | In plain words |
|---|---|
| `FadeCompletes` | A fade always completes. |
| `EnterArrives` | Walking in always gets him inside. |
| `LeaveReturns` | Walking out always gets him back to the farm. With `EnteringGoesInside` and `LeavingGoesToFarm`, entering then leaving returns to the farm. |
| `QueueSurvivesArrival` | A walk to the cottage queued while he is walking into the shed or the shop is still queued when he arrives, unless he is asked out to the farm in that fade. |
| `ErrandArrives` | Once furniture is to be placed, he reaches the cottage, unless the owner walks him somewhere else first. |
| `CalledReturns` | Once he is asked out to the farm he gets there, unless furniture to place sends him to the cottage first. |

## Conformance

`frontend/src/interior/scenes.tla.test.ts` replays the exported graph, `frontend/src/interior/scenes.tla.json`, twice:

- against `sceneStep`, for the reducer's own steps;
- against `startWorld` with fake timers and stand-in scenes. The world keeps its state to itself, so each of the 28 states is read off a fresh replay: which scenes run and whether the veil is down, then what the timers go on to do.

Both also try every action in every state where the spec leaves it out, which the code must ignore.

## Found by TLC

- `VeilCoversFade` failed: walk in, then walk out in the instant after arriving. The short timer from the arrival was still pending and lifted the veil mid-fade, so the swap back to the farm showed. Starting a fade now cancels that timer.
- `ErrandArrives` failed: in the shed, pick furniture to place, then turn the piece while he is walking out. The repeated request cleared the queued walk, and he stopped on the farm with the piece in hand. A request during a walk out now keeps the walk to the cottage queued.

## Found by review

- A walk out asked for mid-fade was dropped. Arrange pressed while he was walking into a building left the page in Arrange with him inside, and pressed while he was on his way to the cottage with a piece in hand it left him in the cottage. The spec had left the request out of every state but `inside`, so the replay agreed with the code. The request is now modelled wherever it changes something, and `CalledIsHeeded` and `CalledReturns` say what it must do.

## Found by the conformance test

- Furniture picked while he was walking into the shed or the shop was dropped, and he arrived there with the piece in hand. The spec first left the request out of those states. Once it allowed the request, the replay failed on that step. The world now queues the walk, and after he arrives it takes him back out and on into the cottage.
