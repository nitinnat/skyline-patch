# Pairing

The laptop's pairing challenge: `PairingCodes` in `backend/app/pairing/access.py`.

## What is modelled

- One challenge at a time, numbered. A new one replaces the last.
- Its two secrets: the typed code and the QR token. Either pairs one device and closes the challenge.
- Its lifetime: neither secret works once the time is up.
- Wrong typed codes: five of them burn the code. The token still works.
- Which devices each challenge has paired.

The server handles one pairing request at a time, with no `await` between checking a secret and closing the challenge, so every step is atomic. The config checks two devices, two challenges and a lifetime of two clock ticks. TLC finds 897 distinct states; the exported graph has 533 states and 1,135 transitions.

## What is abstracted away

- The secrets themselves. A device either gives the right one or a wrong one.
- The limit of ten typed attempts a minute. It only refuses more, and never lets a device in.
- A wrong token, which changes nothing.
- The paired device's life after pairing, modelled in [devices](../devices/README.md).
- Who the laptop is. Only a browser with the laptop's rights issues a challenge, and how it gets them is modelled in [laptop](../laptop/README.md).
- A restart of the server, which forgets the challenge.

## Invariants

- **TypeOK**: every variable has a value of the right kind.
- **SingleUse**: a challenge pairs at most one device. Two devices that both know the code cannot both get in.
- **UsedMeansClosed**: once the latest challenge has paired a device, neither of its secrets works.
- **CodeNeverOutlivesToken**: the typed code never works after the token has stopped working.
- **BurnedCodeIsDead**: after five wrong guesses the typed code is dead.
- **OnlyIssuedChallengesPair**: no device is paired by a challenge that has not been issued.
- **PairsOnlyWhileOpen** (a property of steps): a device is paired only by the latest challenge, and only before its time is up.
- **ReplacedChallengesStayShut** (a property of steps): a challenge that has been replaced never pairs another device.
- **ShutForGood** (a property of steps): a challenge that is used or expired never opens again.

## Liveness

Fairness is written into the property. The spec itself assumes none.

- **EveryChallengeCloses**: every open challenge stops being open. It assumes only that time passes. Nobody has to pair.

The model's clock stops at its last tick, so the config sets `CHECK_DEADLOCK FALSE`.

## Conformance

`backend/tests/test_tla_pairing.py` replays `pairing.tla.json` against the real `PairingCodes`, with a clock tick of half the real code lifetime. The route around it, which stores the paired device, is covered by `backend/tests/test_pairing.py`.
