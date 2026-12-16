# Picks

Picks and feeds, their undo, and whose journal each one is in: `pick` in `backend/app/journal/router.py`, `feed_pot` and `undo_answers` in `backend/app/quests/actions.py`, `pot_up` in `backend/app/greenhouse/service.py`, plant removal, and `owned_logs` in `backend/app/journal/service.py`, which every journal, harvest count and last-fed date reads.

## What is modelled

- Plants sown in a tray, potted up into a pot, and removed from it, so another can take its place.
- Picks, which name the plant picked, and feeds, given to the pot once a day: a pot with one plant names it, and a pot with more names none.
- Undo, on the entry's own day and once: the entry's row goes.
- `owns`, the entries each plant's journal counts. An entry that names a plant is its own wherever it goes. One that names none is each plant's that was in that pot when it was written: from its arrival there until it was removed. A plant that moves leaves its old pot's entries with that pot.

| Config | Checks | Distinct states |
|---|---|---|
| `Picks.cfg` | three plants, one entry, one day | 1,033 |
| `Picks.days.cfg` | one plant, one entry, two days | 30 |
| `Picks.big.cfg` | three plants, three entries, one day | 143,204 |

## What is abstracted away

- What a pick took, and the harvests that end a plant, which cannot be undone; the larder's counts are `specs/larder`.
- Feeds logged for an earlier day, feeds in the tray and seedlings removed from it, which follow the same rules. The tray's own entries stay with it.
- Planting out into a bed's squares, which moves the plant as potting up does.
- Every other kind of entry. Waterings, notes and photos are owned by the same `owned_logs`.

## Invariants

- **TypeOK**: every variable has a value of the right kind.
- **OwnedExactly**: whose each entry is, said once and for all, holds after every step.
- **HarvestsNeverNegative**: a plant's harvests and feeds are never below nothing.
- **PickedPlantOnly**: a harvest counts for the plant picked and no other.
- **FedOncePerDay**: no plant owns two feeds of one day.
- **RemovedKeepsItsJournal**, **UndoneOnceOnItsDay**, **CountsFallOnlyByUndo** (properties of steps): a removed plant's journal only loses an entry to an undo; an entry is undone once, on its own day; a count falls only by an undo or by a move away from the pot's entries.

## Liveness

- **EntriesSettle**: with the days going on, every entry ends up past undoing.

## Conformance

`backend/tests/test_tla_picks.py` replays both graphs against the real routes and `owned_logs`, each step a minute after the last.

The replay found two ways `owned_logs` gave a plant entries it was never there for: a seedling potted up into a pot took the pot's earlier feeds (it went by when the plant was sown, not when it arrived), and a removed plant took every later feed of its pot. Ownership now runs from the plant's last move into its pot, or its adding, until its removal.
