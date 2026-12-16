# Backup

The nightly archives and their verification: `bin/backup` writes an archive and, with `--keep`, deletes the oldest with their records; `bin/verify-backup` restores one into a throwaway database and records a pass beside it as `<archive>.verified`; `bin/schedule-backup --status` passes when the newest archive has one.

## What is modelled

- Archives in the order written, each one that restores or one that does not (a dump `pg_restore` refuses, or counts that differ from its manifest), and pruning down to `Keep`.
- A verification, split into the steps its EXIT trap can end it after: it takes the archive's record away, creates the throwaway database, restores, writes the record, and in the trap drops the database.
- Postgres refusing a drop, say because it is going down. A drop that fails fails the run.
- The stack lock: one script at a time.

| Config | Checks | Distinct states |
|---|---|---|
| `Backup.cfg` | two archives, keeping one, one failed drop | 403 |
| `Backup.big.cfg` | three archives, keeping two, one failed drop | 1,783 |

Setting `ClearOnFailure = FALSE` gives the trap as it was: a drop that failed after the record was written left the record. TLC then finds `--status` passing on a run that failed, in seven steps, and `StatusMeansRestored` fails. The trap now removes the record whenever the run fails.

## What is abstracted away

- What is in an archive, its checksums and its photos: `unpack_archive` refuses a damaged one before any database is made, which is a run that fails as one that does not restore does.
- Signals, and a run killed outright, which skips its trap.
- An archive changed on disk after it was verified. Archives are the owner's alone (mode 600).
- `bin/restore` and the schedule itself; `tests/backup/run.sh` rehearses them on a real stack.

## Invariants

- **TypeOK**: every variable has a value of the right kind.
- **StatusMeansRestored**: when no run is under way, a record on the newest archive means it restored and the last run on it passed.
- **NoRecordAfterFailure**: a finished run that failed leaves no record.
- **NoThrowawayLeft**: a throwaway database is left only where its drop failed.

## Liveness

- **EveryRunEnds**: every run ends, passed or failed, with its trap run.

## Conformance

`tests/backup/conformance.py` replays `backup.tla.json` against `bin/verify-backup --dev`, with Docker a stub on the PATH that plays the stack's Postgres, and archives written in `bin/backup`'s format. It needs python3, jq, perl and shasum but no Docker, and runs in CI's backup job from `tests/backup/run.sh`.
