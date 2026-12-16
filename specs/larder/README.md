# Larder

The larder's count of one crop: what was picked, less what the kitchen took. `read_larder` and `refuse_overdrawn` in `backend/app/kitchen/larder.py`, `make_batch` in `backend/app/kitchen/book.py`, `set_amount` in `backend/app/journal/router.py` and `undo_answers` in `backend/app/quests/actions.py`.

## What is modelled

- Picks with a count, each corrected (`set_amount`) or undone, and batches that take a fixed amount from the larder.
- Each as a transaction. A batch locks the garden row, then reads the larder. A correction or an undo changes the pick's row, which waits for that row's lock, then locks the garden row and checks that the larder still covers what the kitchen took.

| Config | Checks | Distinct states |
|---|---|---|
| `Larder.cfg` | two picks of one or two batches' worth, one transaction at a time | 437 |
| `Larder.race.cfg` | the same with two transactions at once | 3,791 |

Setting `Checked = FALSE` in `Larder.race.cfg` leaves the check out. TLC then finds a pick undone after a batch took it, and `LarderNeverNegative` fails.

## What is abstracted away

- Crops other than one, the plant key that groups picks into a larder line, and the methods: a batch takes one amount.
- Picks that add to the larder, which cannot take it below nothing.

## Invariants

- **TypeOK**; **LarderNeverNegative**: what was picked always covers what the kitchen took; **UsedStays** (a property of steps): what the kitchen took stays taken.

## Liveness

- **EveryChangeEnds**: every batch, correction and undo commits or is refused, assuming lock waiters are served in turn.

## Conformance

`backend/tests/test_tla_larder.py` replays `larder.tla.json` against `POST /api/plants/{id}/picked`, `PATCH /api/picked/{id}`, `POST /api/answers/undo` and `POST /api/kitchen/batches`, for tomatoes made into tomato sauce, counting in batches. The interleavings of `Larder.race.cfg` are checked by TLC only.
