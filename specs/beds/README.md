# Beds

One raised bed's squares: `plant_squares`, `claim_squares` and `fit_bed` in `backend/app/beds/service.py`, with `update_area` in `backend/app/garden/router.py`.

## What is modelled

- The bed's size, no larger than the size it was bought at.
- Its plantings, each the rectangle of squares it covers.
- Planting and resizing as database transactions, each split into the steps that read, take a row lock and commit:
  - A planting reads the bed, locks the bed's pot, and checks its squares against the bed's size and its live plantings.
  - A resize locks the bed's area, locks the bed's pot, checks that every planting lies inside the new size, and writes the size.
- Clearing a planting, which is removing its plant. It queues on the pot like a planting.

Two configs check it:

| Config | Checks | Distinct states |
|---|---|---|
| `Beds.cfg` | one request at a time, a 2 x 2 bed | 3,899 |
| `Beds.race.cfg` | two requests at once, a 2 x 1 bed | 8,308 |

## The race TLC found

The first version of this spec modelled the code as it was. A planting checked its squares against the size it had read before it took the pot lock. A resize read the plantings before it locked anything they share. TLC found a planting left outside its bed, in seven steps:

1. A planting takes the pot lock and writes a planting on the bed's last square. It has not committed.
2. A resize to a smaller bed reads the plantings. It does not see the uncommitted one, so nothing is in its way.
3. The planting commits.
4. The resize writes the smaller size and commits. The planting is now outside the bed.

The other order fails too: a planting that waited for a resize went on to check its squares against the old size.

The fix is two lines in `backend/app/beds/service.py`. `fit_bed` locks the pot before it reads the plantings, and `claim_squares` reads the bed's size again once it holds the pot. `ReadUnderLock = TRUE` models the fixed code. Setting it to `FALSE` in `Beds.race.cfg` brings back the old code, and `InsideBed` fails with the trace above.

## What is abstracted away

- Crops, their spacing and how many plants a block of squares takes. A planting is its rectangle.
- Whether the resized bed still fits where it stands on the farm. That check queues on the garden row and has no part in what the plantings may do.
- Plantings that arrive from a greenhouse tray. They claim their squares through the same `claim_squares`.
- Rollbacks. A request that passes its check commits.

## Invariants

- **TypeOK**: every variable has a value of the right kind.
- **NoOverlap**: no two plantings share a square.
- **InsideBed**: every planting lies inside the bed. A resize never cuts a planting or leaves it outside.
- **LocksHeldByWriters**: a row lock is only held by a request that is between taking it and committing.
- **ResizeKeepsPlantings** (a property of steps): a resize changes the size and leaves every planting as it was.

TLC also checks for deadlock: a resize takes the area and then the pot, a planting takes only the pot, so they never wait on each other.

## Liveness

Fairness is written into the property. The spec itself assumes none.

- **EveryRequestEnds**: a planting or a resize that has started ends, done or refused. It assumes that a request holding what it needs goes on to commit, and that a request waiting for a row lock gets it in the end, however often others take it first. PostgreSQL queues lock waiters in order.

## Conformance

`backend/tests/test_tla_beds.py` replays `beds.tla.json` against the real routes for planting, resizing and removing a plant, on a test database. The exported graph has one request, so the test folds its steps into one call (`whole_requests` in `backend/tests/tla_requests.py`). The shop's smallest bed is 4 x 4, so the test plays the model's 2 x 2 bed in its corner.

Two more tests play the two orders of the race above with two real requests. They are the regression tests for the fix.
