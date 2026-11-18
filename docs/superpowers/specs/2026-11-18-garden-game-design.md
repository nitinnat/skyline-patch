# Garden Game Design

Date: 2026-11-18
Status: awaiting owner approval

## Intent

A cozy farming game whose save file is a real garden. The owner looks after real plants, logs that care in the game, and is rewarded with coins and progress that they spend in a walkable pixel-art farm.

The why, in the owner's words: it should be a game "because it's more fun that way." Fun is the test for every decision. A feature that makes this feel like a chore tracker with points added does not belong.

It is inspired by the feel of cozy farming sims. The name, art, characters, music and world must all be original. Nothing is taken from Stardew Valley or any other existing game. The project folder name is a working label only, and the product name is the owner's to choose.

## Who it is for

The owner's own garden first: two balconies with potted plants. Other gardeners may use it later, so nothing about one specific garden is hardcoded, but no multi-user features are built now.

## Goals

1. Logging real care outdoors takes a few seconds on a phone.
2. The evening farm is fun in its own right: walk around, spend, decorate, unlock.
3. The game rewards the right care at the right time, never simply more care.
4. There is something worth doing every day, including in the slow season. The project starts in late autumn, so the first weeks of play will be frost protection and dormancy.
5. The care history is a truthful record of the real garden.

## Non-goals

- Sensors, irrigation hardware or any automation.
- Accounts for multiple people, sharing or social features.
- App store apps. It runs in the browser.
- Characters to befriend, dialogue or a story.
- Working without a network connection.

## Anti-goals

- A tracker with points bolted on.
- Rewards that encourage overwatering or any other harmful care.
- Guilt mechanics: no punishment for missed days, no streaks to lose, no in-game plants dying because the owner was away.
- Having to steer a character while standing in the garden.
- Any name, art, character, music or map copied from an existing game.

## Approaches considered

How it plays:

| Option | Trade-off | Outcome |
|---|---|---|
| Walkable world only | Most game-like, clumsy outdoors | Picked first, then changed |
| Tappable living map only | Fast outdoors, little world | Rejected |
| Both modes | Most fun, most work | Picked by the owner |

How the world relates to the real garden:

| Option | Trade-off | Outcome |
|---|---|---|
| Faithful copy only | Recognisable, tiny world | Rejected |
| Invented farm holding the real plants | Lots of game, loses the link to the real garden | Rejected |
| Real layout at the centre of an invented world | Keeps the link and leaves room to grow | Proposed by Claude, accepted by the owner |

How it is built:

| Option | Trade-off | Outcome |
|---|---|---|
| One web app with an embedded 2D game engine | Opens from a link on any device, plainer game tooling | Picked by the owner |
| A dedicated game engine (Godot) for everything | Most polished farm, awkward for forms, camera, uploads and weather | Rejected |
| Separate phone app and desktop game | Double the work for no visible gain | Dropped |

## The two modes

### Garden mode (phone, outdoors)

A top-down pixel-art picture of one balcony at a time, laid out as it really is, pot for pot. This is the only place care is logged.

```
+--------------------------------+
| 68F  frost tonight    coins 140|
| [ East balcony ] [ West ]      |
| +----------------------------+ |
| | ========= railing ======== | |
| |  (T)!w   (B)!f   (P)  (M)z | |
| |                            | |
| +----------------------------+ |
| Today                          |
|  w  Water the tomato           |
|  f  Bring the basil inside     |
|  z  Let the mint rest          |
+--------------------------------+
```

Tapping a pot opens a sheet from the bottom:

```
Cherry tomato - fruiting - watered 2 days ago
[ Watered ]   [ Soil still wet ]
+ photo   + note   Log harvest   Log milestone
```

- Each pot shows its plant at its current growth stage, with a small marker when a quest is open.
- A quest is completed with one tap. A photo or note is optional.
- The quest list under the map is a second way to reach the same quests.

### Farm mode (evening, any screen)

A walkable farm. The owner steers a character with a keyboard, or by tapping where to go on a touch screen.

```
+----------------------------------------------------+
|  trees       [locked: pond]      path to village ->|
|     +---------+        +----------------+   [shop] |
|     | cottage |        |  west yard     |          |
|     +---------+        |  o  o  o       |          |
|  +-------------------+ |  o     o       |          |
|  | east yard o o o o | +----------------+          |
|  +-------------------+       @ you        [shed]   |
+----------------------------------------------------+
```

- Each real balcony appears as a yard, with the same layout and the same plants at the same growth stages. Walking up to a plant shows its name, stage and last care. Nothing can be logged here.
- Around the yards is an invented world: a cottage that holds the collection album, a shed that holds owned decorations, and a path to a village shop.
- Coins buy decorations such as fences, benches, lanterns and paths, which the owner places on free ground.
- Levels unlock new areas to decorate and new shop stock.

## How the game works

### Terms

- **Area**: one real space, such as a balcony. It has dimensions, a sun direction, and a setting for whether rain reaches it.
- **Pot**: a container at a position in an Area, with a size. It holds one or more Plants. A Pot can be marked sheltered, meaning it has been moved indoors or covered.
- **Plant**: one real plant, with a species, an optional variety, a growth stage and a Care Profile.
- **Care Profile**: what a species needs, written relative to climate and season. It covers watering, light, feeding, temperature limits, growth stages, harvest and common pests.
- **Quest**: one task for today, with a reason and a reward.
- **Care Log**: the record of everything the owner logged, whether or not a quest asked for it.

### Setup

The owner creates each Area, places Pots on a grid and adds Plants by name. For each new species, an AI model writes the Care Profile once, and the owner can edit it. The owner sets each Plant's growth stage when adding it and can change it at any time from the pot sheet. The garden's location is entered at setup and stored as data, never in code.

### Daily quests

Quests are generated the first time the app is opened each real day. A set of fixed rules produces them from the Care Profile, the Care Log, the season and the local forecast. The AI model is not involved day to day, so quests are predictable and testable. On a day the app is never opened, no quests are created and nothing is lost. Estimates carry on from the Care Log.

Quest kinds:

- **Water**: the pot is estimated to be due.
- **Rest**: a marker, not a paid quest. It appears on a pot that is clearly not due, because rain reached it or the owner answered "Soil still wet" within the last day. It tells the owner to leave the pot alone and pays nothing.
- **Protect**: the forecast crosses a temperature or wind limit in the Care Profile. The quest text comes from the rules and names the reason, such as "Shelter the basil, low of 30F tonight". Completing it marks the Pot as sheltered. A sheltered Pot stays in its place on both maps with a cover drawn over it, ignores rain, and gets no further Protect quests.
- **Bring back out**: appears for a sheltered Pot once the forecast stays inside the plant's limits for the next three days. Completing it clears the sheltered mark. The owner can also set or clear the mark by hand.
- **Feed**, **Check for pests**, **Harvest**: at the cadence the Care Profile gives.
- **Observe**: the game asks whether a milestone has happened, such as "Has the basil flowered yet?"
- **Look in**: one per day for the whole garden. The game picks one plant, favouring those not looked at recently, and asks how it looks today. The owner answers "Looks good" or "Something's off", and the second answer asks for a note or photo. It always exists, so there is something to do on days when no plant needs anything.

Watering is the rule that matters most. When a pot is due is an estimate from the profile, adjusted for the plant's growth stage, the temperature, pot size and sun. A dormant plant or a cold spell stretches the interval. Rain resets it only in an Area that rain reaches. The owner answers a Water quest with either "Watered" or "Soil still wet". Both pay the full reward, because the reward is for checking, not for pouring. The answers also tune that pot's estimate, so it improves over time: "Soil still wet" lengthens the interval, "Watered" confirms it, and watering before the game asked shortens it.

### Rewards

- Coins and experience come from completing quests, logging milestones and logging harvests.
- Care logged without a quest is recorded and earns nothing. Watering a pot that has a Rest marker shows a gentle note and earns nothing.
- Coin amounts are tuned so that a typical winter week earns enough for one or two decorations.
- Missed quests expire quietly at the end of the day.
- A plant's sprite changes stage only when the owner logs a real milestone. It never advances by itself.
- A plant that dies or is removed moves to the album as a memory, with no penalty.

## How it is built

Decided by the owner: one web app, with the Phaser game engine for the farm and a FastAPI backend.

Claude's calls, following the owner's standing preferences:

- **Frontend**: React, TypeScript and Tailwind. Garden mode, setup and the album are ordinary pages. Farm mode is a Phaser game mounted inside one page.
- **Backend**: FastAPI with async SQLAlchemy, PostgreSQL and Alembic, with dependencies managed by Poetry. It owns the garden, Care Profiles, quest rules, Care Log, rewards, farm items and photos.
- **One source of truth**: both modes read and write through the same API, so they always agree.
- **Running it**: everything runs in Docker through docker-compose, on any machine with Docker. The owner chooses which. In stage 1 it is reached over the home network with no sign-in, so that machine must be awake when the game is used.
- **Weather**: Open-Meteo, which needs no account or key.
- **Care Profiles**: written by a Claude model as structured data when a species is first added.
- **Art**: free pixel-art packs for the world, in one consistent tile size and style. Only public-domain (CC0) or attribution-only licences are acceptable, because the game may be opened to other people later. Pack art may be edited and combined. Potted plants seen from above are unlikely to exist in any pack, so the plan includes making them: a pot sprite plus a plant sprite set per category (leafy herb, fruiting, flowering, succulent, shrub and a generic set), each with seedling, growing, flowering or fruiting, and dormant stages. These may be drawn or AI-generated, and must be original. Nothing is bought without asking the owner. Every licence is recorded in the repository.
- **Secrets** live in environment variables.

## Stages

Each stage ends with something playable.

1. **A thin slice of the whole loop.** Setup, garden mode with the growth stage setter, Water, Protect, Bring back out and Look in quests, the Rest marker, coins, and a small farm with the yards, a character, one shop and a handful of decorations. The owner plays this for a week before stage 2 is planned, because fun cannot be proven on paper.
2. **Depth.** The remaining quest kinds, milestones and the album, levels and unlockable areas, more shop stock.
3. **Polish.** Farm weather and seasons that follow the real ones, a photo journal, AI checks on photos for plant identity and pests, and public access behind a sign-in.

## Testing

- The quest rules are the heart of the game and are unit tested against fixed weather and care histories. Tests must cover the overwatering cases.
- API endpoints are tested against a real database in Docker.
- Both modes are checked by running them in a browser at phone and laptop sizes.

## Left to the builder

- Phaser version, tile size and the choice of art packs.
- How the farm map is assembled so that yards of any size fit into it.
- Exact coin, experience and level numbers.
- Grid resolution for placing pots. Half-foot cells are suggested.
- Which Claude model writes Care Profiles, and the prompt.
- Frontend state management and the bridge between React and Phaser.

## Risks

- **Art coverage.** No free pack will have a sprite for every plant, so category sprites must look acceptable.
- **Fun.** Stage 1 has few plant quests in winter, so the farm side has to carry it.
- **Watering accuracy.** Without sensors, "due" is an estimate. The "Soil still wet" answer is what keeps it honest.
