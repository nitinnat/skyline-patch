# Hive

The beehive's honey, written at model level for PR #624 (Hive and Hens 1). There `tended` in `backend/app/hive/service.py` adds the honey of each stored flying day before today since the hive was last read, up to what it holds, and moves `since` on; `collect_honey` takes out whole jars.

## What is modelled

- Days passing, and each day's weather stored then or later, flying or not.
- Reading the hive, and taking out its honey.

`Hive.cfg` checks four days and a hive that holds two days' honey: 231 distinct states.

Setting `KeepGaps = FALSE` gives #624 as written, where `since` moves to the day after the last stored day, past any day not yet stored. TLC then finds a flying day stored after a later one was read never counted, and `NoneSkipped` fails, though the code's docstring says such a day "is added once a later forecast brings it". That is a finding for #624: stop `since` at the first day not yet stored.

## What is abstracted away

- How much honey a day makes, which follows the blooms: a day makes one day's honey.
- Whether a hive is placed.

## Invariants

- **TypeOK**; **CountedOnce**: no day's honey is added twice; **Capped**: the hive never holds more than it can; **OnlyFlyingDays**: only a flying day adds honey; **NoneSkipped**: every flying day before `since` was counted; **JarsStay** (a property of steps): jars taken out stay taken.

## Liveness

- **EveryFlyingDayCounts**: once its weather is stored and the hive read, every flying day counts.

## Conformance

Follow-up: once #624 merges, a conformance test replays this graph against `GET /api/farm/hive` and `POST /api/farm/hive/collect` with stored weather days.
