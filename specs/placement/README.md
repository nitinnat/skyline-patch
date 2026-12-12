# Placement

Models `placementStep` in `frontend/src/farm/placement.ts`, the reducer behind placing and arranging pieces on the farm and in the cottage. Checked with two pieces, two spots and four quarter turns: 300 states.

## What is modelled

Every state and event of the reducer: play (`idle`), arranging with a picked piece, and a placement session of `lift`, `aim` and `save`. The spec writes "no piece" as `0` and "no spot" as `"nowhere"`.

Two history variables exist only for the properties and are left out of the exported graph:

- `origin`: the mode the session began in, play or arranging.
- `held`: the pieces taken in hand and not yet put down.

## What is left out

- The save itself. The page calls the server while the state is `save`. The spec only has the two answers, `placed` and `refused`.
- Which spots are free and whether a piece fits. The scene decides that and reports it in `aim`, so the spec lets `aim` say anything.
- `placingOf` and `startSpot`, which are plain functions with their own tests.
- The scene's preview of the piece. A piece dragged in Arrange and dropped is saved through the same session (`start`, `aim`, `place`); a refused save is `refused` then `cancel`, back to arranging, and the page tells the room, whose preview glides back to the spot the farm still has. `furnishPlacer`'s tests cover that.

## Safety

| Name | In plain words |
|---|---|
| `TypeOK`, `ShapeOK` | Every field holds a value of its kind, and fields that mean nothing in a mode are blank. |
| `OneHeld` | Never two pieces in hand. Starting a new piece while aiming swaps it for the old one, and a start while lifting or saving is refused. |
| `SavesAFit` | A save always has a spot, and the piece fits it. |
| `BackRemembers` | A session begun while arranging knows it must go back to arranging. |
| `OnlyPlaceSaves` | The only step into `save` is Place. |
| `SessionReturns` | A session ends only by a saved placement or Cancel, and ends in the mode it began in: play or arranging. |

## Liveness

| Name | In plain words | Assumes |
|---|---|---|
| `LiftEnds` | A lifted piece gets to be aimed. | The lift animation ends. |
| `SaveEnds` | A save never hangs: it is placed or refused. | The server answers every save. |
| `SessionEnds` | Every placement session ends. | Both of the above, and the owner presses Cancel in the end if the piece keeps not landing. Without that last one a session can stay in `aim` for as long as the owner likes, by design. |

## Conformance

`frontend/src/farm/placement.tla.test.ts` replays the exported graph, `frontend/src/farm/placement.tla.json`, against `placementStep`: 140 states, every transition, and every event in every state where the spec leaves it out, which the reducer must ignore.

## Found by TLC

`BackRemembers` failed: Arrange, then a start with `lift`. A piece lifted while arranging forgot arranging, so Cancel or Place dropped the owner into play. The farm only ever lifts from play, so the reducer now refuses a lift from anywhere else.
