# Sheet

Models `snapReducer` in `frontend/src/components/Sheet.tsx`, which decides the snap point a phone sheet stands at. Checked with three snap points: 96 states.

## What is modelled

The three modes of the reducer and all six of its actions:

- `resting` at the point the owner snapped it to.
- `dipped` to the lowest point while a coin flight plays (`flight`) or quest visits wait (`visits`).
- `raised` to full height by a step that needs the whole sheet.

A dip over a raised sheet is `lifted`: it goes back up to the step, not down to rest.

Two history variables exist only for the properties and are left out of the exported graph:

- `up`: a step raised the sheet and has not ended.
- `owed`: the point that step must give back, or none once the owner has snapped.

## What is left out

- The drawer, its drag gestures and its animation. A drag arrives as `snap`.
- The clock. The flight timer is the `rise` step, with no duration.
- Compact sheets, which have two snap points. The reducer treats points as opaque values, so three stand in for any.
- Whether the sheet is open, wide or snapping at all. The component guards those before it dispatches.

## Safety

| Name | In plain words |
|---|---|
| `TypeOK` | Every field holds a value of its kind. |
| `DipHasCause` | The sheet is dipped exactly while a flight or a visit holds it down, so it is never left low with nothing playing. |
| `RaisedIsHeld`, `LiftedIsDipped` | The sheet stands raised, or dipped over a raise, only while a step holds it up. |
| `RaiseRemembers` | While a step holds the sheet and the owner has not snapped, the sheet still knows the point it rested at before the step, whatever dips came in between. |
| `LowerReturns` | When that step ends, the sheet goes back to that point, at once or after the dip in progress. |
| `DipReturns` | A dip that ends on its own puts the sheet back where it was: at its rest point, or raised if a step still holds it. Only a snap or a raise ends a dip any other way. |

`RaiseRemembers` and `LowerReturns` together are "raise then lower returns to the earlier snap point, unless the owner snapped in between".

## Liveness

| Name | In plain words | Assumes |
|---|---|---|
| `FlightEnds` | A dip for a coin flight ends. | The flight timer fires. |
| `VisitsEnd` | A dip for quest visits ends. | The quest queue drains. `specs/round` proves that of the round that fills it. |
| `RaiseEnds` | A raise ends. | The step that raised the sheet goes away. |

Nothing says the sheet comes to rest for good: the owner may keep earning rewards, and each one dips it again.

## Conformance

`frontend/src/components/sheet.tla.test.ts` replays the exported graph, `frontend/src/components/sheet.tla.json`, against `snapReducer`: 24 states, every transition, and every action in every state where the spec leaves it out, which the reducer must ignore.

## Found by TLC

`RaiseRemembers` failed in three steps: rest low, raise, dip. The dip took "full height" as the point to go back to, so once it ended the sheet stayed at full height after the step was gone, and the owner's snap point was lost. A second raise lost it the same way. The reducer now carries the rest point through a raise and any dip over it.
