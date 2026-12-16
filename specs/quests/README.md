# Quests

The life of a quest row and the coins it pays: `sync_quests` in `backend/app/quests/sync.py`, `complete_quest`, `close_and_pay` and `undo_answers` in `backend/app/quests/actions.py`, and `buy_item` in `backend/app/farm/service.py`.

## What is modelled

- A quest row for each slot (a kind and a pot) and day: not asked yet, open, done or expired.
- `sync`, with the rules reduced to the set of slots they ask for. It expires the open rows of earlier days, withdraws and reopens today's Protect and Bring back out quests as the forecast changes, and opens a row for a slot asked for the first time today.
- Answering, undoing and buying as database transactions, each split into the statements that take a row lock and the commit that releases it:
  - `Answer` locks the quest row and reads it. A closed quest is refused.
  - `Pay` adds the reward, which locks the garden row. A quest that has paid earns nothing: the statement adds no coins.
  - `Undo` locks the quest row and reads it. Only a done quest of today is reopened; any other is refused. Its commit opens the quest again and leaves the coins and what the row has paid.
  - `Buy` is one `UPDATE` that lowers the balance only where it covers the price. A balance that is too low is refused without waiting. Otherwise the statement waits for the garden row and checks the balance it finds there.
- The coins: the committed balance, how often each row has paid (`quests.paid` in the database, which an undo leaves set), and how many purchases have committed.

Five configs check it:

| Config | Checks | Distinct states |
|---|---|---|
| `Quests.cfg` | one request at a time, a Protect quest | 1,010 |
| `Quests.steady.cfg` | one request at a time, a Look in quest, which is never withdrawn | 724 |
| `Quests.race.cfg` | two requests at once, both kinds, without undo | 90,535 |
| `Quests.undo.cfg` | two requests at once on a Protect quest, with undo | 18,786 |
| `Quests.race.undo.cfg` | two requests at once, both kinds, with undo, over one day | 32,080 |

`Undos = FALSE` leaves undo out of `Quests.race.cfg`. With it, two slots and two requests reach 1,696,964 states, which pass, in thirteen minutes rather than one. `Quests.race.undo.cfg` checks the same with undo over a single day (`MaxDay = 1`), so an undo of one quest beside an answer or undo of the other is still checked, in seconds.

Setting `RowLocks = FALSE` in `Quests.race.cfg` takes the locks away. TLC then finds two buys that both pass the balance check, in five steps, and `NoOverspend` fails. That is the race the locks prevent.

## What is abstracted away

- The rules. `sync` may ask for any set of slots at any time.
- Water quests. They are answered from the pot by `water_pot`, which looks for today's open quest under the same quest lock and pays through the same `close_and_pay`.
- What an undo puts back besides the quest: the care log row, the pot's watering interval and shelter, and the day the plant was last looked at. `answer_undos` keeps what each answer replaced, and `backend/tests/test_undo.py` checks that each kind of answer comes back to the state before it.
- An undo of an answer that had no quest: an unasked watering, or a pick of fruit. No quest row is read or written.
- Undoing a group, `undo_answers` with several rows (Watered them all, Sheltered them all): several undos in one transaction, all of them or none. It locks the pots in id order, then the plant a look-in gives its last look back to, then the quests through `lock_quests`, and writes exactly the rows it locked.
- Answering them all, `answer_all` (Shelter them all and Watered them all): several answers in one transaction. It locks the pots in id order, then each open quest, and answers each through `answer_quest` and `close_and_pay`, so each row takes the spec's `Answer` and `Pay` steps, and they all commit together. A second call finds the rows done and answers nothing.
- A quest retargeted to another plant after its plant is removed. It keeps its row, so what the row has paid stays, and a paid row keeps its reward: to the spec a retarget changes nothing. The conformance replay below checks it.
- The pot lock that `complete_quest` and `undo_answers` take before the quest lock. It orders answers and undos against each other and against removing the pot. The spec's quest lock stands for both.
- `sync` as a transaction. It is one atomic step here. In the app it reads first, then syncs write one at a time behind an advisory lock, and a request answering a quest may hold its row while a sync waits for it. The model's single quest lock leaves out the order in which one transaction takes several rows, so the app keeps the lock order below instead.
- Rollbacks. A request that takes a lock commits.
- Experience, which is paid with the coins by the same statement, and the other things coins buy. They lower the balance with the same guarded `UPDATE`, `spend` in `backend/app/farm/purchases.py`.
- One buy delivered twice. Here every buy is wanted; `specs/purchases` models the repeats.

## Lock order

Every transaction takes its locks in this order, skipping the ones it does not need, so no two transactions wait on each other.

| # | Lock | Taken by |
|---|---|---|
| 1 | Weather advisory lock `(1, garden)` | a forecast refresh, and moving the garden |
| 2 | Area row | removing an area, placing a pot in it |
| 3 | Pot rows, by id | every action on a pot, answering them all, undoing answers, removing pots |
| 4 | Plant rows | planting, removing plants, removing pots, undoing a look-in |
| 5 | Quest write advisory lock `(2, garden)` | `sync`, and removing pots |
| 6 | Quest rows, by pot, kind and id (`lock_quests`) | `sync`, answering quests, undoing answers, removing pots |
| 7 | Garden row | paying, spending, moving the garden |

- **Several quest rows are locked in one statement, then written.** `sync` locks every row it may write (open, or today's) and answering them all locks one kind's open quests by pot. A statement that then writes by a predicate can find a row that a sync opened or added after the lock, and lock it out of order. So whoever does that holds the quest write lock (5) from before its lock until its commit: `sync`, and `remove_pots`, which expires its pots' open quests. Answering them all and undoing write exactly the rows they locked, so they need no such lock.
- **An undo takes no garden row.** It keeps the coins, so it stops at the quest rows. A sync that drafted its quests before an undo committed can withdraw the Protect quest the undo reopened, as it would any Protect the forecast stopped asking for; the next sync, which every read of Today runs, reopens it from the pot as it is now.
- **The quest write lock comes after the pots.** `sync` takes no pot, plant or area lock: its inserts take only KEY SHARE on the pots, plants and garden they reference, which no writer of those rows conflicts with. So a sync holding (5) waits only on quest rows, and their holders wait only on the garden row.
- **Paths that never touch quest rows.** Pot moves, bed resizes and plantings, putting a bed away, sowing trays, potting up and the store lock an area, pots, plants or the garden row, in the order above, and no quest row.
- **Checks.** `test_undo.py` plays an undo of a group against syncs of Today and against a second undo in the opposite order. `test_races.py` plays a sync against Watered them all with a bed as the lowest pot, which deadlocked while the sync locked rows in the order the rules listed them, and a pot removal against two syncs that reopen its Protect, which deadlocked while `remove_pots` expired its quests without the quest write lock.

## Invariants

- **TypeOK**: every variable has a value of the right kind.
- **PaidAtMostOnce**: no quest row ever pays twice, whether the same answer arrives twice or two requests race.
- **DoneHasPaid**: a done row has paid, once.
- **CoinsNeverNegative**: the balance never goes below zero.
- **NoOverspend**: the balance is always the starting coins, plus the rewards paid, minus the purchases committed. Nothing is spent that was not earned, and no write is lost.
- **NoQuestAhead**: no row exists for a day that has not come.
- **DoneReopensOnlyByUndo** (a property of steps): a done quest stays done unless an undo that holds its row reopens it.
- **PaidOnlyByAnswering** (a property of steps): a row pays only in the step that closes it.
- **PaidIsKept** (a property of steps): nothing takes back what a row has paid.
- **CoinsFallOnlyByBuying** (a property of steps): the balance goes down only when a purchase commits. An undo never lowers it.
- **PastDaysStayClosed** (a property of steps): a quest that expired on an earlier day never reopens. An undo is refused for a quest of an earlier day.

TLC also checks for deadlock: two requests never wait on each other's locks.

## Liveness

Fairness is written into each property. The spec itself assumes none.

- **EveryQuestCloses**: every open quest ends as done or expired, and stays closed. It assumes that days pass and that the app syncs again after each one. The app syncs on every request that reads Today, so this is the assumption that the game is opened again. A quest left open on a day after which the game is never opened stays open in the database, and no screen shows it. It also assumes requests run, as below. The model's last day never ends, so its quests are left out of the property.
- **EveryRequestEnds**: a request that has started ends, paid, bought or refused. It assumes that a request holding its locks goes on to commit, and that a request waiting for the garden row gets it in the end, however often others take it first. PostgreSQL queues lock waiters in order.

## Conformance

`backend/tests/test_tla_quests.py` replays `quests.tla.json` and `quests_steady.tla.json` against the real `sync_quests`, `complete_quest`, `undo_answers` and `buy_item` on a test database. The spec undoes a quest's answer; the test undoes the care log row that answer added. The exported graphs have one request, so the test folds its steps into one call (`whole_requests` in `backend/tests/tla_requests.py`). The rules are replaced by a stub that asks for the slots the spec's `sync` names. Each graph is replayed twice, the second time with the plant removed and another planted before every `sync` that asks for the graph's slot, so its row is retargeted, and the view must still match the spec's state. The rewards, the price and the starting coins in the configs are the real ones.

Five more tests play interleavings from `Quests.race.cfg` and `Quests.undo.cfg` with two real transactions: two buys at once, a buy while a reward is being paid, two answers to one quest at once, two undos of one answer at once, and an answer that waits for an undo and then earns nothing. They assert that the second request waits on a row lock exactly where the spec does not enable its step.
