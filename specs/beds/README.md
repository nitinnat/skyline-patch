# Beds

One raised bed's squares, its place on the farm and its pot: `plant_squares`, `claim_squares`, `fit_bed` and `keep_bed_pot` in `backend/app/beds/service.py`, `require_empty_bed` in `backend/app/beds/store.py`, with `update_area`, `update_pot` and `delete_pot` in `backend/app/garden/router.py`, `store_decoration` in `backend/app/farm/service.py` and `pick` in `backend/app/journal/router.py`.

## What is modelled

- The bed's size, no larger than the size it was bought at.
- Its plantings, each the rectangle of squares it covers.
- Whether it stands on the farm or is put away in the shed.
- Its one pot: whole, cut to another footprint, or removed.
- Planting, resizing and storing as database transactions, each split into the steps that read, take a row lock and commit:
  - A planting reads the bed, locks the bed's pot, and checks its squares against the bed's size and its live plantings. A bed in the shed takes none.
  - A resize locks the bed's area, locks the bed's pot, checks that every planting lies inside the new size, and writes the size.
  - Storing locks the bed's pot, checks that the bed has no live planting, and puts it in the shed.
- Placing a stored bed back on the farm.
- Removing the bed's pot, and patching its position, footprint or size. Both are refused in every state.
- Clearing a planting, which is removing its plant. It queues on the pot like a planting.
- Harvesting the lot of a planting, which ends it. It reads the planting live, locks the bed's pot, and logs the harvest and removes the plant only if the planting is still live under the lock.

Two configs check it:

| Config | Checks | Distinct states |
|---|---|---|
| `Beds.cfg` | one request at a time, a 2 x 2 bed | 5,757 |
| `Beds.race.cfg` | two requests at once, a 2 x 1 bed | 29,794 |

## The race TLC found

The first version of this spec modelled the code as it was. A planting checked its squares against the size it had read before it took the pot lock. A resize read the plantings before it locked anything they share. TLC found a planting left outside its bed, in seven steps:

1. A planting takes the pot lock and writes a planting on the bed's last square. It has not committed.
2. A resize to a smaller bed reads the plantings. It does not see the uncommitted one, so nothing is in its way.
3. The planting commits.
4. The resize writes the smaller size and commits. The planting is now outside the bed.

The other order fails too: a planting that waited for a resize went on to check its squares against the old size.

The fix is two lines in `backend/app/beds/service.py`. `fit_bed` locks the pot before it reads the plantings, and `claim_squares` reads the bed's size again once it holds the pot. `ReadUnderLock = TRUE` models the fixed code. Setting it to `FALSE` in `Beds.race.cfg` brings back the old code, and `InsideBed` fails with the trace above.

## What a review found

A code review found two more ways to a bed that is lost, and the spec had no step for either. `Guarded = TRUE` models the code with both closed. Setting it to `FALSE` in `Beds.race.cfg` brings back the old code.

- **The pot could go.** `DELETE /api/pots/{id}` removed a bed's pot and `PATCH` could cut it down. The bed stayed bought and listed, and no planting could lock its pot again. `PotCoversBed` fails in two steps. Removing a bed's pot is now refused, and so is any patch that moves or reshapes it.
- **A stored bed could be planted.** A planting never asked whether the bed stood on the farm, and storing read the plantings without the pot lock. `StoredBedIsEmpty` fails in six steps:
  1. A planting takes the pot lock. It has not committed.
  2. Storing reads the plantings, sees none, and commits. The bed is in the shed.
  3. The planting commits, into a bed the farm no longer shows.

  Storing now takes the pot lock before it reads, and a planting reads the bed's place under that lock and refuses a bed in the shed.

## What is abstracted away

- The pot's shelter flag, which is the bed's frost cover. A patch that sets only that flag is accepted and changes nothing here.
- Crops, their spacing and how many plants a block of squares takes. A planting is its rectangle.
- Whether the resized bed still fits where it stands on the farm, and where a placed bed goes. Those checks queue on the garden row and have no part in what the plantings may do. Storing takes the pot before the garden row, the order a resize takes them in.
- A planting's plant. A planting is its rectangle, so a harvest that waited while its planting was cleared and the same squares planted again ends the new planting here. The code refuses it, because it removes the plant by its id.
- The harvest log and the tally. The log is written in the transaction that removes the plant, so a harvest that ends a planting is counted exactly when `HarvestFreesOnce` lets it commit.
- Harvests of some of a planting, which leave it standing. They queue on the pot and read the plant again under its lock, and change nothing here.
- Plantings that arrive from a greenhouse tray. They claim their squares through the same `claim_squares`.
- Rollbacks. A request that passes its check commits.

## Invariants

- **TypeOK**: every variable has a value of the right kind.
- **NoOverlap**: no two plantings share a square.
- **InsideBed**: every planting lies inside the bed. A resize never cuts a planting or leaves it outside.
- **StoredBedIsEmpty**: a bed in the shed has no plantings, so none is hidden from the farm.
- **PotCoversBed**: the bed keeps the one whole pot its plantings live in, so it can always be planted again.
- **LocksHeldByWriters**: a row lock is only held by a request that is between taking it and committing.
- **ResizeKeepsPlantings** (a property of steps): a resize changes the size and leaves every planting as it was.
- **HarvestFreesOnce** (a property of steps): a harvest that ends a planting commits only on a planting that is still live. Two such harvests of one planting at once free it once: the second finds it gone under the pot lock and is refused.

TLC also checks for deadlock: a resize takes the area and then the pot, a planting and storing take only the pot, so they never wait on each other.

## Liveness

Fairness is written into the property. The spec itself assumes none.

- **EveryRequestEnds**: a request that has started ends, done or refused. It assumes that a request holding what it needs goes on to commit, and that a request waiting for a row lock gets it in the end, however often others take it first. PostgreSQL queues lock waiters in order. A request has one kind, so its steps are never enabled together, and the property names two fairness conditions a request (its steps that go on, and its steps that wait for a lock) instead of one a step. TLC's liveness check doubles with each condition: with one a step, the two-request config took minutes; folded, it takes seconds.

## Conformance

`backend/tests/test_tla_beds.py` replays `beds.tla.json` against the real routes for planting, resizing, removing a plant, harvesting the lot, storing, placing, and removing and patching the pot, on a test database. The exported graph has one request, so the test folds its steps into one call (`whole_requests` in `backend/tests/tla_requests.py`). The two pot requests are refused everywhere, so the folded graph keeps each as a step from every state to itself, and the replay tries both in all of them. The shop's smallest bed is 4 x 4, so the test plays the model's 2 x 2 bed in its corner.

Four more tests play the races with two real requests: the two orders of a planting and a resize, and the two orders of a planting and storing. They are the regression tests for the fixes. `backend/tests/test_harvests.py` plays two harvests of the lot of one planting at once: one ends it, the other is refused, and one harvest is logged.
