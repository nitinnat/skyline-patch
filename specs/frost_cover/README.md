# Frost cover

Models the frost cloth on one raised bed: `FrostCovers` in `frontend/src/beds/frostCover.ts`. Checked with three positions of the cloth (rolled away, part way, fully on): 44 states.

## What is modelled

- The cover's mode: `off`, `covering`, `on`, `uncovering`, and `unseen` for a bed no build has drawn yet.
- `shown`: how far the cloth is unrolled.
- `reduced`: whether the owner asks for reduced motion. It can change at any moment.
- The steps:
  - `place`: a build draws the bed, sheltered or not.
  - `frame`: an animation frame before the roll is over.
  - `finish`: the frame that ends the roll.
  - `sweep`: the bed is gone and its cover is freed.

## What is left out

- The clock and the easing. Part way is one value, and a frame part way along is not a step: it either moves nothing the spec can see, or it is `finish`.
- The geometry, the material and the moonlight.
- Other beds. Each cover runs on its own, so one bed stands in for all.
- A rebuild of the cloth when the crops outgrow it. It keeps the mode and the position.

## Safety

| Name | In plain words |
|---|---|
| `TypeOK` | Every field holds a value of its kind. |
| `SettledShape` | A cover that is off is rolled away, and one that is on is fully unrolled. |
| `InOrder` | The cloth goes on through `covering` and comes off through `uncovering`. It jumps straight between off and on only under reduced motion. A roll can turn round part way. |
| `ReducedSkips` | Under reduced motion no roll ever starts: a change of shelter lands settled, even one that interrupts a roll already going. |

A roll that began before the owner switched reduced motion on plays out. The code reads the setting only when shelter changes.

## Liveness

| Name | In plain words | Assumes |
|---|---|---|
| `NeverStuck` | A cover that is rolling always settles, on or off. | Frames keep coming while it rolls. A roll lasts at most 0.55 s, so this fails only if the owner flips the shelter faster than that for ever. |

## Conformance

`frontend/src/beds/frostCover.tla.test.ts` replays the exported graph, `frontend/src/beds/frostCover.tla.json`, against a real `FrostCovers` with the animation clock stubbed. The class keeps its mode to itself, so each of the 18 states is read off a fresh replay: what is on the bed, then what the cover does next. It also tries every step in every state where the spec leaves it out, which the class must ignore.

## Found by TLC

Nothing. The machine holds as written.
