# Round

The morning round, `roundReducer` in `frontend/src/farm/round.ts`. He walks pot to pot through the quests that were open when the round began, is asked each pot's quests at its side, and ends on a tally.

## What is modelled

- The four phases: `off`, `walking`, `asking`, `finished`.
- Every action the reducer takes: `start`, `heading`, `arrived`, `sync`, `skip`, `leave`, `closed`.
- The course: the round's quests, and which are done or skipped. A quest done in the round that the day brings back open (its answer undone) goes back ahead, and while he walks its pot joins the pots offered.
- While walking, the pots offered to the scene (`toward`) and the one it picked (`next`). While asking, the pot.
- The tally: pots looked after, pots in the round, coins.

The config checks a garden of three quests, two at pot 1 and one at pot 2, paying 5, 10 and 20 coins. A round may start with any of them open. TLC finds 7,774 distinct states; the exported graph has 235 states and 5,625 transitions.

## What is abstracted away

- A quest is its id, pot and reward. Titles, kinds and plants play no part in the reducer.
- `sync` carries the day's quests as two sets, the ones done and the ones gone. The conformance test turns a gone quest into an expired one or leaves it out of the day, and the reducer treats both alike.
- `done`, `skipped` and `toward` are sets. The reducer keeps them as arrays, and their order is not checked.
- The scene, the walker and the answer cards are outside the model. `heading` and `arrived` may name any pot at any time, as the reducer allows.
- The model does not say who sends `closed`. In the app the hook sends it as soon as the tally is handed to the rewards queue.

## Invariants

- **TypeOK**, **Settled**: the course is well formed, and no quest is both done and skipped.
- **AsksOnlyWhereNeeded**: he is only ever asked at a pot that still has a quest ahead.
- **WalksOnlyWithWorkAhead**: he only walks while a quest is ahead, and every pot that still needs him is among the pots offered to the scene. The offered pots can include one that no longer needs him: a sync mid-walk leaves them alone until he arrives.
- **NoQuestSkippedUnseen**: a quest counts as skipped only after he was asked it at its pot, or after the day took it away. Skip never passes over a quest he has not been shown.
- **OnlyLeavingLeavesQuests**: the tally is reached with quests still ahead only by End round. Every other way there has settled all of them.
- **TallyWithinRound**: the tally never counts more pots looked after than the round had.
- **ExitsThroughTally** (a property of steps): every way out of a round goes through the tally, and the tally only closes.

## Liveness

Fairness is written into each property, and the spec itself assumes none. The round is driven by a person, so nothing happens unless he acts.

- **EndRoundTerminates**: if End round is not ignored forever, an active round reaches the tally. End round is enabled in every active state and reaches the tally in one step.
- **WalkingRoundTerminates**: without End round, if he keeps arriving at a pot he was offered, at worst skips what he is asked, and in the end stops undoing answers, the round reaches the tally. Each assumption is needed: without the last, answering and undoing the same quest forever keeps the round going.
- **TallyCloses**: if `closed` is eventually sent, the tally gives way to `off` and a new round can start.

## Conformance

`frontend/src/farm/round.tla.test.ts` replays `round.tla.json` against `roundReducer`.
