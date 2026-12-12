# Purchases

A buy of a decoration or a piece of furniture that may be delivered more than once: `buy_item` in `backend/app/farm/service.py` and `buy_piece` in `backend/app/interior/service.py`, over `own_once` and `spend` in `backend/app/farm/purchases.py`.

## What is modelled

- The phone names each wish to buy with a request id (`oncePerWish` in `frontend/src/api/buyRequests.ts`) and may deliver it any number of times: a double tap, or a tap again after the answer was lost.
- Each delivery as a database transaction, split into the statements that wait and the commit:
  - `Buy` is `INSERT ... ON CONFLICT DO NOTHING` on the unique index over the garden and the request id. A request that has committed its row inserts nothing, and the delivery answers with that row. While another delivery of the same request holds an uncommitted row, the insert waits.
  - `Spend` is the guarded `UPDATE` of the balance. A balance that is too low is refused, and the rollback takes the row back out of the index. Otherwise the statement waits for the garden row.
  - `Commit` writes the balance and the row together.
- The coins, and how many rows each request owns.

Three configs check it:

| Config | Checks | Distinct states |
|---|---|---|
| `Purchases.cfg` | one delivery at a time, three requests, coins for two | 49 |
| `Purchases.race.cfg` | three deliveries at once of two requests, coins for both | 784 |
| `Purchases.short.cfg` | three deliveries at once of two requests, coins for one | 523 |

Setting `Once = FALSE` in `Purchases.race.cfg` takes the unique index away. TLC then finds one request bought twice, in six steps, and `BoughtOnce` fails. That is what the index prevents.

## What is abstracted away

- What is bought. A request is for one piece at one price, and coins are counted in prices.
- The level and the season, which refuse a buy before it is paid for, as a short balance does.
- The vegetable bed a bed's buy makes. It is written by the transaction that owns the row, so it is made once with it.
- Everything else coins buy, and the rewards that add them. Land, the home, the greenhouse and landscaping converge on what is owned instead of a request id; the balance itself is `specs/quests`.
- A request id sent with another piece's key. The first delivery decides what the request bought.
- The answer's balance. A repeat is answered with the balance as it is now.

## Invariants

- **TypeOK**: every variable has a value of the right kind.
- **BoughtOnce**: no request ever owns two rows, whether its deliveries follow each other or race.
- **PaidOnce**: the balance is always the starting coins minus one price for each request that owns a row.
- **CoinsNeverNegative**: the balance never goes below zero.
- **RepeatedMeansOwned**: a delivery is only told its request was bought before when it was.
- **OwnedForGood** (a property of steps): a bought row is never taken back.

TLC also checks for deadlock: no two deliveries wait on each other.

## Liveness

Fairness is written into each property. The spec itself assumes none.

- **EveryDeliveryEnds**: a delivery that has started ends, bought, repeated or refused. It assumes that a delivery holding its locks goes on to commit, and that one waiting for the garden row gets it in the end. PostgreSQL queues lock waiters in order.
- **NoClaimIsKept**: a request's uncommitted row is committed or rolled back, so a later delivery of that request never waits for good. Same assumptions.

## Conformance

`backend/tests/test_tla_purchases.py` replays `purchases.tla.json` against the two real routes, `POST /api/farm/buy` and `POST /api/farm/furniture/buy`, on a test database. The exported graph has one delivery at a time, so the test folds its steps into one request (`whole_requests` in `backend/tests/tla_requests.py`), and divides the balance by the piece's price.

Two more tests play interleavings from the race configs with real transactions, in both shops: a second delivery of a request while the first is uncommitted, which waits on the index and then pays nothing, and a second delivery while the first is being refused, which is refused too.
