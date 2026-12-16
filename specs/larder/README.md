# Larder

The larder's count of one crop: what was picked, less what the kitchen took. Written at model level for PR #608 (Kitchen), which adds `make_batch` and `refuse_overdrawn`; the larder itself (`backend/app/kitchen/larder.py`) is on main.

## What is modelled

- Picks with a count, each corrected down (`set_amount`) or undone, and batches that take from the larder.
- Each as a transaction. A batch locks the garden row, then reads the larder. A correction or an undo changes the pick's row, which waits for that row's lock, then locks the garden row and checks that the larder still covers what the kitchen took.

`Larder.cfg` checks two picks of up to two with two transactions at once: 5,207 distinct states.

Setting `Checked = FALSE` leaves the check out. TLC then finds a pick undone after a batch took it, in seven steps, and `LarderNeverNegative` fails.

## What is abstracted away

- Crops other than one, and the plant key that groups picks into a larder line.
- Picks that add to the larder, which cannot take it below nothing.

## Invariants

- **TypeOK**; **LarderNeverNegative**: what was picked always covers what the kitchen took; **UsedStays** (a property of steps): what the kitchen took stays taken.

## Liveness

- **EveryChangeEnds**: every batch, correction and undo commits or is refused, assuming lock waiters are served in turn.

## Conformance

Follow-up: once #608 merges, a conformance test replays this graph against `POST /api/kitchen/batches`, `PATCH /api/picked/{id}` and `POST /api/answers/undo`, and the race of two transactions.
