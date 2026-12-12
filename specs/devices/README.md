# Devices

A paired device's life after pairing: `paired_device` and `expired` in `backend/app/pairing/access.py`, and `device_access` and `forgetting` in `backend/app/gate.py`.

## What is modelled

- One phone, which pairs, is admitted while live, lapses, is removed by the laptop, and pairs again.
- Its age since pairing and the time since it was last seen, each counted in clock ticks and capped where it stops mattering: a device lapses after `Life` ticks however often it is seen, or after `Idle` ticks unseen.
- A request in two steps of the gate: the read, which admits a live device, and the write, which records that it was seen if it was last seen a tick or more ago. The laptop can remove the device between the two.
- The gate's answer to the last request, kept in the graph so the conformance test checks each status.
- The refusal deleting the phone's cookie, after which the phone names no device until it pairs again.

The config checks `Idle = 2` and `Life = 3`. TLC finds 28 distinct states; the exported graph has 22 states and 70 transitions.

## What is abstracted away

- The real lifetimes, 60 and 400 days. A tick is `SEEN_EVERY`, one hour, and the conformance test shrinks the lifetimes to two and three hours. Only their order matters to the model.
- The clock moving during a request. The gate reads it once a request, so the read and the write happen at the same moment.
- The cookie's value and its hash. A pairing that replaces the phone's cookie, or a refusal that deletes it, leaves the old device row behind, which the phone no longer names.
- The pairing challenge, modelled in [pairing](../pairing/README.md). Here a pairing just succeeds.

## Invariants

- **TypeOK**: every variable has a value of the right kind.
- **ForgottenWhenRemoved**: a removed device has no age and no last-seen time.
- **SeenSincePairing**: a device is never last seen before it paired.
- **WritesOnlyForTheLive**: a request waiting to record that its device was seen is for a live device, unless the laptop removed it after the read.
- **NeverAdmitsTheGone** (a property of steps): a removed or expired device is never admitted, at the read or at the write.
- **StaysGone** (a property of steps): only a new pairing brings back a device that lapsed or was removed.

## Liveness

Fairness is written into each property. The spec itself assumes none.

- **EveryRequestEnds**: a request that has read its device always finishes, assuming only that the write runs.
- **PairsAgain**: a removed or expired phone is live again once it pairs, assuming the write runs and the phone does pair.

## Conformance

`backend/tests/test_tla_devices.py` replays `devices.tla.json`, with each request whole, against the real gate through the HTTP routes: pairing with a laptop code, removal from the laptop, and a request to a private path, whose status must be the answer the spec gives (200 admitted, 401 refused) and whose refusal must leave the phone without its cookie. The removal between the read and the write is played in `backend/tests/test_pairing.py`, which deletes the row from a second session after the gate's read and expects 401, not 500.
