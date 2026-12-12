# Rewards

The reward moment queue, `rewardsReducer` in `frontend/src/farm/rewards.ts`. Moments wait in rank order behind the one on screen. A quest visit plays in the world instead of on screen, and each moment leaves the queue by playing.

## What is modelled

- The queue, as a sequence of moments. A moment is its kind and the order it arrived in.
- The three actions: `add`, `next` (the moment on screen has played) and `visited` (the hero finished his visit).
- The rank of every kind, the rule that a second visit joins the one queued, and the rule that a new toast replaces the one queued.

Two configs are checked.

| Config | Kinds | Arrivals | Distinct states | Exported |
|---|---|---|---|---|
| `Rewards.cfg` | toast, visit, grow, milestone, level, wrap | 4 | 23,446 | 2,448 states, 5,418 transitions |
| `Rewards.all.cfg` | all eleven | 4 | 231,284 | no |

The six exported kinds are the ones that behave differently: the toast, the visit, two kinds of equal rank, and two ordinary ranks.

## What is abstracted away

- A moment's content. Only its kind and identity matter to the reducer.
- `busy`. While coins are in flight the app hides a level-up or a round's finish, and `cutShort` hurries a toast along. Both live in `showing` and the hook, not in the reducer, so they are outside the model.
- When a moment arrives. The model lets any kind arrive at any time. The app holds the season's turn back until the server has marked it seen and no sheet, round or arranging is open, and the wrap-up waits while that turn is pending, so on screen the season comes before the day's wrap-up. The turn is not handed over indoors either, so while it is pending the wrap-up also waits for the owner to step outside.
- The number of arrivals is bounded so the model is finite. A stream of moments that never ends could keep a low-ranked one waiting, and the model does not cover that.

## Invariants

- **TypeOK**: the queue holds only known kinds of moment that have arrived.
- **EachMomentOnce**: every moment that arrived is in exactly one place: waiting, played, or merged into another. So none plays twice and none is lost.
- **OnlyRepeatsMerge**: the only moments merged away are a toast that a newer toast replaced and a visit asked for while one was already queued. Every other moment plays.
- **OneToastOneVisit**: the queue never holds two toasts or two visits.
- **WaitInOrder**: behind the head, moments wait in rank order, and moments of equal rank wait in the order they arrived.
- **ShownStays** (a property of steps): nothing that arrives takes the screen from the moment on it. A newer toast only refreshes a toast.
- **PlaysTheHead** (a property of steps): what plays from the screen is always the head, so play order is queue order.

## Liveness

Fairness is written into each property, and the spec itself assumes none.

- **Drains**: once moments stop arriving, if each moment on screen is eventually dismissed and each visit eventually finishes, the queue empties and stays empty.
- **AllPlayed**: under the same assumptions, every moment that arrived has by then played or been merged.

Both assumptions are needed. Without `visited`, TLC finds the queue stuck behind a visit forever, because everything ranked after a visit waits for the hero. The app depends on the scene always reporting the end of a visit, which it also does when it is disposed. The first assumption, that each moment on screen is dismissed, rests on the season's turn ending without the scene: once its pan has run well past its length it counts as skipped, and a skip the scene leaves unanswered closes it.

## Conformance

`frontend/src/farm/rewards.tla.test.ts` replays `rewards.tla.json` against `rewardsReducer`. The replay stops adding after four arrivals, as the model does.
