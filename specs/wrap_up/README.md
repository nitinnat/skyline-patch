# Wrap-up

The evening wrap-up card: `wrap_up_due` and `mark_wrap_up_seen` in `backend/app/quests/wrap_up.py` say when the day is due a summing up and record that it was seen, and `useWrapUpCard` in `frontend/src/farm/WrapUp.tsx` hands the card to the reward queue once the farm is free, or when Today's "Sum up the day" asks for it.

## What is modelled

- Today's jobs opening and being answered, the evening, and midnight with the page still open.
- `Due`: not seen today, no job open, and a job answered or the evening come.
- The farm being busy (a reward moment, a sheet, arranging), and the page's memory of the day it last handed the card over.
- `AutoShow`, the card coming up by itself, and `SumUp`, asked for from the All done card, which marks the day seen only if it was due.

`WrapUp.cfg` and `WrapUp.page.cfg` check the same model, two days with two jobs a day (291 distinct states), and export its graph for the backend's and the page's conformance tests.

## What is abstracted away

- What the card says: the tallies, the coins and tomorrow's weather.
- Other devices, which share the server's seen day: a card seen on the phone is not due on the laptop.
- A season preview, which shows the card without using it up.

## Invariants

- **ShownOncePerDay**: the day's showing is used once.
- **SeenNeverAhead**: the seen day is never after today.
- **NeverWhileOpen** (a property of steps): the card never comes up by itself while a job is open, nor before the evening on a day with nothing answered.
- **SumUpKeepsTheShowing** (a property of steps): asking for the card again leaves the day's showing as it was.

## Liveness

- **DueIsShown**: a day that is due is summed up, even on a page open since yesterday, unless a new job opens first. It assumes the farm is free again in the end and the page acts when it can.

## Conformance

`backend/tests/test_tla_wrap_up.py` replays `wrap_up.tla.json` against `GET /api/wrap-up` and `POST /api/wrap-up/seen`, mirroring the page's hand-over as the spec has it. `frontend/src/farm/wrapUp.tla.test.ts` replays `wrapUp.tla.json` against the page's `handsItself` and `marksSeen`, with the server's `Due` as the spec has it.

TLC found that a page left open overnight never summed up the next day: the hook kept a flag that it had handed the card over, never cleared. It now keeps the day it handed over.
