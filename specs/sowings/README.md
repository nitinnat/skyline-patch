# Sowings

Seeds in one greenhouse tray, from sowing to leaving it: `sow`, `mark_sprouted`, `pot_up` and `plant_out` in `backend/app/greenhouse/service.py`.

## What is modelled

- Each plant: not sown yet, in the tray, in a pot, or in a bed.
- Each sowing: its first tray cell, how many seedlings it holds (one to a cell), and whether it has been seen to sprout.
- Each bed planting: how many plants it holds.
- `sow`: the seeds take the first run of empty cells.
- `sprout`: the gardener marks the seeds as up.
- `pot_up` and `plant_out` as requests in two steps. The first reads the sowing with no lock: it must be in the tray and up. The second is the move, one `UPDATE` of the plant's pot that only applies while the plant is still in the tray, with the rest of the request committed alongside it.
- A partial plant-out: squares that take fewer plants than were sown leave the rest in the tray, as a sowing of their own on the last cells of the old one.

Two configs check it:

| Config | Checks | Distinct states |
|---|---|---|
| `Sowings.cfg` | one move at a time, two cells, three seeds | 3,002 |
| `Sowings.race.cfg` | two moves at once, two cells, two seeds | 12,422 |

Setting `GuardedMove = FALSE` in `Sowings.race.cfg` drops the move's check that the plant is still in the tray. TLC then finds a sowing potted up by one request and planted out by another, in six steps.

## What is abstracted away

- Seedlings that count as up because the catalogue's germination time has passed. In the spec only the gardener's word makes them up.
- The bed's squares. Any plant-out finds free squares, and `squares` is how many plants they take. Overlap and size are the beds spec's part.
- Species, varieties, dates, the care log, and several trays.
- Removing a plant, which frees its cells.
- The row locks on the tray and on the bed's pot. They order `sow` against `sow` and planting against planting. Nothing in this model waits on them.

## Invariants

- **TypeOK**: every variable has a value of the right kind.
- **NoCellDoubleBooked**: the sowings in the tray lie inside it, and no two share a cell.
- **SeedlingsConserved**: every seed sown is one seedling somewhere, in the tray, a pot or a bed, and a bed planting holds as many plants as its sowing gave it. A partial plant-out neither loses nor copies a seedling.
- **NeverInPotAndBed**: a plant has a bed planting exactly when it is in the bed. A sowing never lands in both a pot and a bed.
- **OnlySproutedMove**: whatever left the tray had sprouted.
- **OneWay** (a property of steps): a plant goes from sown to the tray to a pot or a bed, never back, and never from a pot to a bed or the other way. Seedlings that are up stay up.

## Liveness

Fairness is written into each property. The spec itself assumes none.

- **EveryMoveEnds**: a move that has started ends, moved or refused. It assumes only that a started request runs on. Nothing in it waits on a lock.
- **EverySowingLeavesTheTray**: every sowing in the tray is potted up or planted out in the end. This one leans on the gardener, which no code can promise: it assumes that seeds which can be marked as up are marked, and that seedlings which are up are moved on, sooner or later. Without that assumption TLC finds a tray left alone forever.

## Conformance

`backend/tests/test_tla_sowings.py` replays `sowings.tla.json` against the real routes for sowing, sprouting, potting up and planting out, on a test database. The exported graph has one request, so the test folds a move's two steps into one call (`whole_requests` in `backend/tests/tla_requests.py`). The test shrinks the tray to the model's two cells and stops sowing at the model's three seeds.

One more test plays the race of `Sowings.race.cfg` with two real requests: a pot-up reads the sowing, a plant-out moves it, and the pot-up must then be refused.
