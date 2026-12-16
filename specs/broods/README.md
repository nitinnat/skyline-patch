# Broods

A butterfly's brood on one host plant, written at model level for PR #611 (Living Garden: eggs, caterpillars and chrysalises). There `list_broods` in `backend/app/farm/broods.py` brings each brood up to date when the broods are listed: one with enough warm days emerges, and one still growing on a plant that has gone dormant or been taken out ends.

## What is modelled

- Laying on a plant in leaf, warm and cold days, the plant going dormant, waking and being taken out.
- Listing, which may come days after what happened to the plant. It counts warm days up to the plant's removal, which has a date, and, where `DormancyDated`, up to its dormancy.

`Broods.cfg` checks three warm days to emerge over five days: 579 distinct states.

Setting `DormancyDated = FALSE` gives #611 as written, where a dormancy is only seen if a listing happens during it. TLC then finds a brood raised on a plant that went dormant before it had its warm days and woke before the next listing, and `RaisedOnlyWhenFed` fails. That is a finding for #611: record when a plant goes dormant (its stage log does), and count to it as `until` counts to the removal.

## What is abstracted away

- Which butterfly, its stages, and how warm a day must be: a day is warm or not.
- Several broods; each plant and kind has one growing brood, by a unique index.

## Invariants

- **TypeOK**; **RaisedOnlyWhenFed**: only a brood whose plant stayed in leaf until it had its warm days emerges; **EmergedStays** (a property of steps): an emerged brood is kept, whatever its plant does after.

## Liveness

- **RemovedResolves**: a brood on a plant taken out emerges or ends at the next listing.

## Conformance

Follow-up: once #611 merges, a conformance test replays this graph against `POST /api/farm/broods` and `GET /api/farm/broods` with stored weather days.
