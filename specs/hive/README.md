# Hive

The beehive's honey, first written for PR #624 (Hive and Hens 1). `tended` in `backend/app/hive/service.py` adds the honey of each stored flying day before today since the hive was last read, up to what it holds, and moves `since` on; `collect_honey` takes out whole jars.

## What is modelled

- Days passing, and each day's weather stored then or later, flying or not.
- Reading the hive, and taking out its honey, which tends the hive first, as `collect_honey` does.

`Hive.cfg` checks four days and a hive that holds two days' honey: 225 distinct states.

Setting `KeepGaps = FALSE` gives #624 as written, where `since` moves to the day after the last stored day, past any day not yet stored. TLC then finds a flying day stored after a later one was read never counted, and `NoneSkipped` fails, though the code's docstring says such a day "is added once a later forecast brings it". That is a finding for #624: stop `since` at the first day not yet stored.

## What is abstracted away

- How much honey a day makes, which follows the blooms: a day makes one day's honey.
- Whether a hive is placed.

## Invariants

- **TypeOK**; **CountedOnce**: no day's honey is added twice; **Capped**: the hive never holds more than it can; **OnlyFlyingDays**: only a flying day adds honey; **NoneSkipped**: every flying day before `since` was counted; **JarsStay** (a property of steps): jars taken out stay taken.

## Liveness

- **EveryFlyingDayCounts**: once its weather is stored and the hive read, every flying day counts.

## Conformance

`backend/tests/test_tla_hive.py` replays the graph against `GET /api/farm/hive` and `POST /api/farm/hive/collect`, with each day's weather stored then or later, one blooming plant making a day's honey and the hive holding two. The hive is first read on day 1, as placing it and opening the farm does.
