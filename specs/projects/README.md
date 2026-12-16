# Projects

Claiming a Garden Project: `claim_project` in `backend/app/projects/service.py`, which pays the purse through a quest of the project's own (`close_and_pay` in `backend/app/quests/actions.py`) and grants the project's landmark (`grant_landmark` in `backend/app/farm/landmarks.py`).

## What is modelled

- One project's step as a count that rises and falls: a first harvest, a frost night sheltered, and the undo of either, before or after the claim.
- The season-years it runs through. A seasonal project such as Winter Keeper counts its season's latest run and is claimed once for each year that run starts in; when the season comes round again the count starts from nothing. A project without a season has one year.
- Each claim as a database transaction: `Lock` takes the garden row and reads the facts and the claims under it, deciding to write or refuse; `Commit` writes the claim row, the purse and the landmark together; a refusal rolls back.
- The coins, counted in purses, and how many of the landmark the garden owns.

| Config | Checks | Distinct states |
|---|---|---|
| `Projects.cfg` | one claim at a time, two winters, a step of two | 232 |
| `Projects.race.cfg` | three claims at once, two winters, a step of two | 1,370 |

## What is abstracted away

- Which facts count. They are a count; `backend/app/projects/progress.py` and its own tests say what each step counts.
- The purse's size and the experience, which rise with the coins on the one path every quest takes (`specs/quests`).
- The landmark's row. `own_once` gives it a fixed request id, so its idempotence is `specs/purchases`.

## Invariants

- **TypeOK**: every variable has a value of the right kind.
- **ClaimedOnce**: no season-year is claimed twice, however many claims race.
- **PaidOnce**: the coins are one purse for each season-year claimed.
- **LandmarkOnce**: the garden owns the landmark once it has claimed, and only one, however many winters Winter Keeper is claimed.
- **ClaimsEarned**: only a run that reached its target is ever claimed. An undo after the claim leaves the claim, and counting back up never claims again.
- **NoClaimAhead**: a claim is for the season-year it read.
- **ClaimsStay**, **LandmarkStays** (properties of steps): a claim and the landmark are never taken back.

## Liveness

- **EveryClaimEnds**: a claim that started commits or is refused, assuming a claim holding the garden row goes on and one waiting for it gets it in the end (PostgreSQL queues lock waiters).
- **NoLockIsKept**: the garden row is let go.

## Conformance

`backend/tests/test_tla_projects.py` replays `projects.tla.json` against `POST /api/projects/winter_keeper/claim`, with the step's target set to two, frost nights as Protect quests, and the clock moved to the next winter for the season's turn. A second test plays the race of `Projects.race.cfg` with two real transactions: the second claim waits on the garden row and is refused.

The replay found that a claim never granted the landmark: `grant_landmark` had no caller. `claim_project` now grants it.
