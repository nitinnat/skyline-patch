# Laptop

The laptop's rights: `new_link` and `redeem_link` in `backend/app/pairing/access.py`, the exchange route in `backend/app/pairing/router.py`, and `device_access` in `backend/app/gate.py`.

## What is modelled

- One link at a time, numbered. `bin/open-game` makes it, and a new one replaces the last. No request can make one.
- Its lifetime: it opens nothing once the time is up.
- The exchange, by either of two browsers on either listener. On the laptop's listener an open link is used up and the browser holds a cookie from then on. On the network's listener nothing changes; the spec keeps that as a step that changes nothing, so the conformance test tries it in every state.
- A browser that already holds a cookie exchanging a link: the link is used up and the browser keeps what it has.
- The laptop removing a browser.
- What the gate answers each browser on each listener (`Rights`): laptop rights on the laptop's listener for a browser that holds a cookie, and nothing otherwise.

The second browser stands for anything else that reaches the laptop's listener, another container on the laptop included: it gets the same steps as the owner's and no others. The exchange uses the link up in one database transaction, so every step is atomic. The config checks two browsers, two links and a lifetime of one clock tick. TLC finds 331 distinct states; the exported graph has 44 states and 171 transitions.

## What is abstracted away

- The tokens themselves. A browser either gives the link's token or a wrong one, and a wrong one changes nothing.
- The limit of ten exchanges a minute. It only refuses more, and never lets a browser in.
- A browser's cookie lapsing with time, which works as a paired device's does in [devices](../devices/README.md).
- A phone's pairing and its cookie, modelled in [pairing](../pairing/README.md) and [devices](../devices/README.md). A phone's cookie never gives laptop rights; `backend/tests/test_laptop.py` covers that.

## Invariants

- **TypeOK**: every variable has a value of the right kind.
- **SingleUse**: a link opens at most one browser. Two browsers that both know the link cannot both get in.
- **UsedMeansClosed**: once the latest link has opened a browser, it opens no other.
- **OnlyMintedLinksOpen**: no browser is opened by a link that has not been made.
- **NoRightsWithoutALink**: on either listener, a browser has laptop rights only if a link opened it. Reaching the laptop's listener is never enough.
- **NeverOnTheNetwork**: no browser has laptop rights on the network's listener, whatever cookie it holds.
- **OpensOnlyOnTheLaptopWhileOpen** (a property of steps): a browser comes to hold a cookie only by an exchange on the laptop's listener, with the latest link, before its time is up.
- **ReplacedLinksStayShut** (a property of steps): a link that has been replaced never opens another browser.
- **ShutForGood** (a property of steps): a link that is used or expired never opens again.

## Liveness

Fairness is written into the property. The spec itself assumes none.

- **EveryLinkCloses**: every open link stops being open. It assumes only that time passes. Nobody has to use it.

The model's clock stops at its last tick, so the config sets `CHECK_DEADLOCK FALSE`.

## Conformance

`backend/tests/test_tla_laptop.py` replays `laptop.tla.json` against the real gate through the HTTP routes, with a clock tick of the real link lifetime. `opened` is a history variable and is left out of the graph. After every step the test asks the gate about each browser on each listener, with the cookie the browser kept, and the answers must be what `Rights` gives for the state: the access the game reports, a private route (401 without rights) and a laptop-only route (403 without rights). A removed browser goes on sending its old cookie.
