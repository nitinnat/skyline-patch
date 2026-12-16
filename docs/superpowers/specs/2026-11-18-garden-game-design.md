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
- An open Water quest still pays when a Rest marker appears later the same day (a forecast of rain arrives after the morning's quest). It was asked for, and taking a reward back would feel like a penalty (owner decision, 2026-12-05). The rule above applies when no Water quest is open.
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
- **Running it**: everything runs in Docker through docker-compose, on any machine with Docker. The owner chooses which. In stage 1 it was reached over the home network with no sign-in; since 2026-12-05 other devices pair once with a code (see "Playing from other devices" below). The machine must be awake when the game is used.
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

---

# Revision 1 (2026-12-03): 3D look, plant catalogue, easier setup

Written after stage 1 was built and the owner had seen it. It changes how the game looks and how the garden is entered. It replaces the "Setup" paragraph, the "Care Profiles" and "Art" bullets under "How it is built", and the stage 1 art decisions. Everything about quests, rewards, weather and the farm's rules stands.

## Intent

Two things came out of the owner's first look:

- **Entering the garden felt like a chore.** Areas, pots and plants went in one at a time through forms, and each plant name had to be typed. The owner wants to pick plants from a large built-in list, and have a plant that is missing looked up online.
- **The owner wants the game in 3D.** A throwaway mock-up of a low-poly farm and balcony was shown and liked. Fun is still the test: the 3D world is the reward side, so it has to look like somewhere worth walking around.

## Decided by the owner

- No AI model at runtime, for now. This drops both the AI care profile writer and the idea of describing the garden to a model.
- Setup stays manual, with a better interface.
- Plants are chosen from a large internal database. A plant that is not in it is searched online and its details added.
- The 3D look of the mock-up, for both modes. Confirmed on 2026-12-04 ("just build the game").
- Each area is set up as the kind of real garden it is: a balcony of pots, or a ground bed in a yard. The 3D world draws each kind its own way.
- One character only: the player, who is the owner, a man in his thirties, Indian. No other characters. Stylised, not childish.
- Nothing is downloaded: no art packs, no models. Every model is built in code.

## Claude's calls, for the owner to check

- The care numbers in the catalogue are written by the build agents from general horticultural knowledge and spot-checked, because no open dataset has them.
- A plant found online gets estimated numbers, labelled as such.
- Removing a pot, a plant or an area never erases its history (see part 2). This settles a question stage 1 left open.
- Garden mode shows only real things: no invented furniture on the balcony.
- Lists, the shop and the shed keep their flat icons.
- The old flat screens and the AI writer stay in the repository, unused, until the owner agrees to their removal.
- "Smooth" means 30 frames a second on the owner's own phone.

## Goals

- Adding a plant is two taps and no typing for any common plant: tap a tile, tap the plant.
- A balcony of ten pots can be entered in a couple of minutes.
- The real garden and its real location can replace the demo garden without resetting the database.
- Garden mode and farm mode are 3D, recognisably the same world, and run smoothly on a recent phone.
- A plant in 3D looks like its kind: a tomato has red fruit when fruiting, lavender has purple spikes.
- Logging care outdoors is at least as fast as it is today.

## Non-goals

- Any AI model, local or hosted, at runtime.
- Photos of the garden as a way to enter it.
- Weather or seasons shown in the 3D world (still stage 3). Day and evening light are in scope.
- New quest kinds, levels, album (still stage 2).
- Downloaded 3D models or textures. Every model is built from code, so all of it is original.
- A 3D Setup screen beyond the area editor described below, and 3D thumbnails in lists.

## Anti-goals

- A wrong plant added silently. An online match is always chosen by the owner from a list, never taken automatically.
- Estimated care numbers presented as facts. Anything not from the catalogue is labelled as an estimate and is editable.
- A 3D scene that makes logging slower or needs a precise tap on a small pot. The flat quest list stays.
- Anything of the owner's deleted by the change: no care history, coins, decorations or photos are lost, and no code is removed without asking.

## Constraints

- The owner's standing rules: everything in Docker; nothing deleted, overwritten or reset without asking; no personal data or real location in the repository; secrets only in the environment.
- Requests to outside services carry a generic client name and nothing about the owner.
- The game must still load and take care answers when the laptop has no internet.
- All art, names and world stay original. Nothing is taken from any existing game.
- Stage 1's seams stay: the backend owns the farm layout and every rule; the frontend keeps decisions in pure, tested functions and the drawing layer thin.

## Approaches

Where plant data comes from:

- **A hand-written catalogue plus a keyless online lookup with estimates (chosen).** Research on 2026-12-03 found no open dataset with the four care numbers the rules need. So the catalogue is written once, at build time, from general horticultural knowledge and spot-checked against a university plant database. A missing plant is found by name on a keyless service and its numbers are estimated from its botany. No key, works offline for nearly every plant; the numbers are not from a citable source.
- **A plant-data service as the source.** Needs a free key the owner signs up for. The one with a watering figure allows 100 requests a day and forbids keeping a copy. Rejected for now; it could later improve the estimates.
- **Open data only.** Not workable: the numbers are not there.

How the 3D is built:

- **three.js directly, behind the existing seams (chosen).** The farm's Phaser scene is the only game-engine code, and it is already thin. A three.js scene takes its place and keeps using the same pure functions and the same bridge. The balcony view is a second small scene sharing one kit of models.
- **react-three-fiber.** Tidier for the pot views, but a second style next to the farm's frame loop, and a larger dependency surface.
- **Another engine.** A rewrite of the front end for no gain.

## Part 1: the plant catalogue

### What the owner sees

In Setup, tapping an empty tile opens a plant picker: a search box over a scrolling list. Each row shows the common name, the scientific name in small type and a kind icon. Typing filters as you go and matches common names, other names and scientific names. Recently added plants are listed first when the box is empty. Under the list is a row of stage chips (Growing is preselected) and pot size chips (Medium is preselected). Tapping a plant adds it.

When nothing fits, the last row reads `Not here? Search online for "<text>"`. That shows up to eight matches from the online service, each with its common and scientific name. The owner picks one. The plant is added with numbers marked `Estimated`, and the existing `Check these numbers` button on the plant leads to the existing care editor. If the search cannot be reached the picker says so and offers `Add "<text>" with standard numbers`, which is what stage 1 did when the AI writer failed.

### The catalogue

- About 1,000 plants a balcony, patio or windowsill gardener might own: herbs, vegetables, fruit, flowers, houseplants that go outside, succulents and cacti, shrubs, small trees, climbers, grasses, bulbs.
- One entry per plant the owner would think of as distinct. Cherry tomato and beefsteak tomato are two entries; cultivars beyond that are the plant's free-text `variety`.
- A data file in the backend, loaded into memory at start-up, with a test suite that fails on a bad entry. It is not a database table: it ships with the code.
- Each entry has:
  - `key`: stable, lower-case, for example `tomato-cherry`
  - `name`, `scientific_name`, `aliases` (other common names and spellings)
  - `category`: the existing six, used by the rules
  - `water_interval_days`, `min_temp_f`, `max_temp_f`, `max_wind_mph`: same meaning and ranges as the existing care profile
  - `light`: one of full sun, part sun or shade
  - `notes`: one optional short sentence worth knowing
  - Stage 1's six free-text detail keys are dropped; nothing ever displayed them. `light` and `notes` are shown under the plant's name on the pot sheet and on the farm's plant card, and `light` in the picker row.
  - `form`: which 3D model to use (see part 3)
  - `accent`: the colour of its flower or fruit, when it has one
- As built: the care profile table gained nullable `catalogue_key`, `model`, `form`, `light` and `notes` columns and a `look` JSON column (leaf, flower and fruit shapes, colours and sizes) in place of `accent`. A profile row is created from the entry the first time that plant is added, with `needs_review` false. The owner's later edits to the numbers live on that row.
- How a linked profile looks (`model`, `form`, `look`, `light`, `notes`) is read from its catalogue entry each time it is shown, so the catalogue's latest word wins; the stored columns speak only for an online estimate, which has no entry. If a profile for the same plant name already exists (the demo garden's Basil, for example), it is reused, its numbers are kept and it is linked to the entry. A one-off step in the migration links every existing profile whose name matches an entry. No number on an existing profile is changed.
- The numbers are written by the build agents from horticultural knowledge. Every entry is range-checked by tests, and a sample of at least one entry in ten is compared with the NC State Extension Plant Toolbox page for that plant (hardiness zone and light). Disagreements are fixed or recorded. The file's header says plainly where the numbers come from.
- A new plant in a pot the owner already answers quests for is tuned by those answers, as now. The catalogue is a starting point.

### The online lookup

- Names: iNaturalist's taxon autocomplete, restricted to plants. No key. Results are shown to the owner; the first hit is often wrong for everyday names, which is why the owner picks.
- Botany: a slimmed copy of Kew's World Checklist of Vascular Plants, bundled with the backend (species, family, life form, climate; about 3 MB compressed; licence CC BY 3.0, credited in the repository). The chosen scientific name is looked up in it. The full checklist downloaded without trouble on the build machine on 2026-12-03 (`https://sftp.kew.org/pub/data-repositories/WCVP/wcvp.zip`, 84 MB). If a download is refused during the build, the builder stops and reports; the refusal is not worked around.
- A short description: the first sentence or two of the Wikipedia summary for the species, at most 300 characters, stored as the profile's `notes`. No link to the article is kept. Skipped without fuss if it fails.
- Test fakes for both services are copied from one real answer each.
- Numbers, by fixed and tested rules:
  - `category` from life form and family, with a hand list of fruiting genera
  - `min_temp_f` from climate (tropical plants are tender, temperate ones hardy), biased towards sheltering too early over too late
  - `max_temp_f` from climate; `max_wind_mph` from life form; `water_interval_days` from life form and climate
  - `form` and `accent` from category and life form
- The profile is saved with `needs_review` true, which the interface words as `Estimated`.
- A species missing from the checklist gets the standard numbers and the same label.

### What happens to the AI writer

Removed on 2026-12-05 with the owner's yes: the writer, its config, the `anthropic` dependency and their tests are gone. The profile numbers and defaults it shared with the catalogue live in `app/profiles/data.py`.

## Part 2: easier setup

- **Garden details can be edited.** Name and place, with the same place search as first-run. Changing the place replaces the stored forecast with one for the new place on the next load and re-runs today's quests. Completed quests and the care log are never touched.
- **The demo garden is replaced by editing, not by a reset.** The owner changes the place, removes the demo areas and adds their own. Coins and bought decorations carry over.
- **Areas** are made with a name, steppers for width and depth, a compass for the facing and a rain toggle. The area is drawn in 3D as the numbers change.
- **Pots and plants are placed on the 3D area**, the same view garden mode uses, with the tile grid visible:
  - tap an empty tile: the plant picker; choosing a plant puts a pot there with that plant in it
  - tap a pot: its sheet, with `Add another plant`, stage, pot size, `Move` (then tap a tile) and `Remove`
- **Removing never erases.** Removing a plant works as it does now: it is marked removed with a reason and kept. Removing a pot marks the pot removed, marks its plants removed, frees its tile and closes its open quests; its care log, photos and finished quests stay attached. Removing an area does the same for every pot in it and hides the area. Removed things appear nowhere in the game and take no part in the rules or the farm layout. Stage 1's hard deletes of pots and areas go away. Nothing offers to bring a removed thing back yet; that belongs with stage 2's album.
  - `Add several`: choose plants in the picker with a count each; they are placed on free tiles from the back row, left to right, in one request, and can then be moved
- **First run** is three steps on one page: where the garden is, the first area, its plants.
- The flat grid editor of stage 1 is replaced by this (see "The old screens during the trial").

## Part 3: the 3D look

### Shared kit

- three.js, loaded on demand as Phaser is today. Low-poly, flat-shaded, soft shadows from one sun, a warm palette. The mock-up at `docs/superpowers/specs/mockups/` is the look to match, not code to keep.
- Models are functions that return geometry: pots in three sizes and three glazes; plants by `form` and stage; buildings; fence; trees; the eight decorations; the hero.
- The hero is the sculpted character in `docs/mockups/mockup-characters.html` (approved by the owner on 2026-12-04): each part is a signed-distance sculpture meshed with three.js's marching cubes, with hair and beard as shells over the head. Three outfits (everyday, weekend, gardening) and a beard switch, chosen in Setup and stored with the garden. The sculpture is built once on load and cached; meshing must stay under about a second on a phone, or be done once and the geometry stored.
- Plant forms, about twelve: bushy herb, upright shrub, staked fruiting vine, low fruiting bush, flower clump, flower spike, rosette succulent, column cactus, fern, grass tuft, trailing vine, small tree, broadleaf tropical. Each has the four stages: seedling is a sprout, growing is foliage, flowering or fruiting adds blooms or fruit in the entry's `accent`, dormant is smaller and faded. Stage 1's six categories map to default forms for plants that have no catalogue entry.
- Every plant must look like itself (owner, 2026-12-04: "if it's a tomato plant then it needs to be a tomato plant"). Two tiers:
  - About 40 everyday plants get a bespoke model recipe, each in all four stages, so they read unmistakably. At least: tomato (cherry and regular), chilli, capsicum, brinjal, okra, beans, cucumber, strawberry, lemon, curry leaf, tulsi, basil, mint, coriander, spinach, fenugreek, rosemary, thyme, oregano, lemongrass, aloe vera, jade plant, snake plant, money plant (pothos), monstera, spider plant, peace lily, ZZ plant, areca palm, hibiscus, jasmine, rose, marigold, petunia, geranium, bougainvillea, lavender, chrysanthemum, periwinkle, adenium. A tomato is a staked vine with jagged compound leaves, yellow star flowers and trusses of round fruit that go from green to red.
  - The rest use the shared growth forms, tuned per catalogue entry by parameters: leaf shape, leaf size and colour, height and spread, density, and flower or fruit shape, size and colour. The catalogue entry carries these.
  - A plant gallery page in the app (behind a URL, for checking) shows every bespoke model and every form in all four stages, at phone and laptop size. The owner reviews it before the 3D garden is called done.
- A sheltered pot wears a glass cloche. A quest shows as a marker floating over the pot: a drop for Water, a gem for Look in, a shield for Protect, a sun for Bring back out. The rest marker is a small leaf.
- Light follows the real day at the garden's place: sunrise and sunset are computed in the browser from latitude, longitude and date by a pure, tested function. Evening brings lit windows, lanterns and fireflies.
- Phones: device pixel ratio capped at 2, one shadow map, instanced tiles, fences and trees, and no rendering while the page is hidden or a sheet covers the scene. A device without WebGL gets a plain message in place of the scene, and garden mode's quest list still works.

### Garden mode

- One area at a time, drawn as its kind. A balcony: one floor tile per foot, a railing on three sides, the house wall behind. A ground bed: soil in a raised wooden border, one foot per cell, set in grass with a low fence behind. Pots on a balcony stand on the tiles; plants in a bed grow straight from the soil, with no pot. Only what is real is shown: no invented furniture.
- The camera is fitted to the area and tilted. Dragging sideways turns it within a limit; buttons zoom. Vertical drags scroll the page.
- Tapping a pot opens the existing pot sheet. Each pot's tap target is at least 48 pixels on screen whatever the zoom.
- The quest list under the scene stays as flat buttons and is unchanged, so every answer can be given without touching the 3D view. Answering sends coins flying from the pot to the counter.
- Several areas: the existing area tabs.

### Farm mode

- The scene is built from the backend's layout exactly as the Phaser scene was: every tile kind, the three buildings on their footprints, the yards with their rings and gates, pots on their cells, decorations on their tiles. The layout recipe and the farm's rules do not change. The farm and today responses gain what the 3D needs: each plant's `form`, `accent`, `light` and `notes`, and each yard's area name.
- `grid.ts` keeps every decision (routes, what a tap means, what the hero is standing next to, where a decoration may go) and its tests. The bridge and its events stay. The React panels (shop, shed, plant card, place banner) stay.
- The hero walks by tap or arrow keys, and the camera follows from above and behind. Dragging turns the view; buttons zoom.
- Place mode tints the tiles that can take the decoration.
- Each yard's gate carries the area's name on a sign.

### What stays flat

Shop and shed panels, lists and sheets keep the 2D sprites as icons, so the sprite pipeline stays.

### The old screens during the trial

The 3D screens take over the Garden, Farm and Setup routes. There is no switch back to the flat versions. The Phaser scene, the flat garden map and the flat grid editor stay in the repository with their tests, no longer routed, until the owner has played the 3D version and agreed to their removal. Git holds them in any case.

Removed on 2026-12-04 at the owner's decision: the Phaser farm and its launcher, the `phaser` dependency, the sprite pipeline (atlas, `Sprite`, `sprites.png`, its build script and `frontend/art/`), the flat garden screen with the balcony AreaScene and its helpers, the flat setup editors and the orphan PlantCard, with their tests. Panels and sheets use the SVG icons and 3D thumbnails instead of sprites. Git holds the removed code.

## One world: the farm (owner decision, 2026-12-04)

The owner: "I just like the farm... the farm aesthetic is just way better done. We should just remove the balcony option." This supersedes the separate 3D garden-mode scene and the balcony drawing:
- The farm is the whole game and the home screen. The Garden tab and its balcony scene are removed from the app; their files stay in the repository, unused, until the owner agrees to delete them.
- Each real area is a farm yard, as before; its pots sit in the yard in their real arrangement. Bed areas show soil, others show yard floor. There is no balcony drawing anywhere.
- Care is logged on the farm. Tapping a pot walks the hero beside it and opens the plant sheet with today's quests. Today's quest list is a drawer in the farm HUD and every quest can be answered from it without walking.
- The layout is edited on the farm: "Edit layout" lets the owner drag across a yard's free cells to add a plant there, drag pots within their yard to move them, and tap a pot to change it. Taps open a pot only when they land on that pot.
- Setup keeps garden details, the character, and the areas list (name, size, facing, rain, kind). Planting and arranging happen on the farm.
- The section below still applies, with "the 3D area" read as "the pot's yard on the farm".

## Retired code removed (owner decision, 2026-12-05)

The owner agreed to delete everything retired. On the backend side that is the AI care-profile writer and the `anthropic` dependency (above), `GET /api/care-profiles/{id}` and `POST /api/care-log/{id}/photo` (no live caller; pot photos go through `POST /api/pots/{id}/photo`), the duplicate `needs_review` flag in responses (`estimated` carries it), and helpers only the tests used. The frontend removals (the Phaser farm and sprite pipeline, the flat garden and balcony scene, the flat setup editors) are recorded with the frontend clean-up. `/gallery` and `/sound` stay in the build, unlinked.

## Playing from other devices: pair once over HTTPS (owner decisions, 2026-12-05)

- **Laptop:** its own browser opens the game at `http://localhost:5180` once it has been opened there with `bin/open-game`. Reaching the port is not enough, since other containers on the laptop reach it too: the laptop's rights take a cookie and a key the page keeps for that origin, both given for a one-time link that only the command makes (2026-12-15, issue 402).
- **Phones:** they open `https://<laptop>.local:5181`, the first usable name in `LAN_HOSTS` in `.env`. The backend uses only `.local` names and private IPv4 addresses, normalised, in one list for the certificate and the QR code. Port 5181 is HTTPS only.
- **The certificates:**
  - On its first start the backend makes a local certificate authority (CA) in its own `local_ca` volume. The frontend never mounts that volume.
  - It publishes a server certificate for `LAN_HOSTS`, its key and the laptop secret into `local_tls`. Each file is written beside its place and renamed over it, the key before the certificate.
  - The server certificate lasts 397 days, inside Apple's limit. It is remade when the names or the CA change, a month before it ends, or if it no longer matches its key. The backend checks this at start-up and twice a day.
  - The frontend follows the certificate file and swaps in the new pair without a restart.
  - The CA carries critical name constraints (`localhost`, `.local`, the private ranges). Phones that honour them, as current iOS and Android do, trust it only for those names. A client may ignore constraints on a trust anchor it installed itself, which is why the key stays backend-only.
  - The backend warns six months before the CA's ten years end. The README has the replacement steps: remove `local_ca`, start again, retrust on each phone.
- **Trusting it on a phone, authenticated:**
  - Only the laptop hands out the CA (`/api/pairing/ca.mobileconfig`, `/api/pairing/ca.crt`). A phone fetching it over the network, before it trusts anything, could not tell it from one swapped in on the way.
  - The owner downloads it on the laptop and sends it by AirDrop, Nearby Share or a cable. These are device-to-device channels that a Wi-Fi intermediary cannot rewrite.
  - Before turning on trust, the owner compares the SHA-256 fingerprint the phone shows with the one in Setup's Phones panel.
  - The phone's pairing screen offers no download, and says to stop if the browser warns the connection is not private.
- **Pairing:**
  - "Pair a phone" opens a five-minute challenge with two secrets:
    - a 6-digit code to type;
    - a 256-bit token in the Phones panel's QR code (`https://<laptop>.local:5181/#pair=<token>`). The fragment never leaves the phone's browser; the pairing screen posts it and wipes it from the address bar.
  - Typed codes are limited to ten tries a minute across all devices, which share one proxy and have no address the backend can see, and a code dies after five wrong guesses. A hostile device can therefore force that.
  - The token cannot be guessed, so it has no limit, and noise against the typed code cannot stop the owner pairing by QR. Issuing a challenge starts a fresh attempt window.
  - The panel follows each challenge by its id, so a late answer about a replaced one never hides the new code, and says when a typed code has been burned.
- **The pairing cookie:**
  - It is a 400-day httpOnly, SameSite=Strict, Secure cookie. The backend keeps a hash of it, with a name from the browser, when it paired and when it was last seen, and refuses it after 400 days even if a browser still sends it.
  - Removing a device makes its next request fail, and losing access by either signal clears everything the browser had loaded. Private answers carry `Cache-Control: private, no-store`.
- **How the backend knows the laptop:**
  - Docker Desktop hides client addresses, so the frontend server listens twice: on 5173, published on the laptop's loopback only as 5180, and on 5174, published to the network as 5181.
  - Before anything is proxied, it replaces `x-garden-ingress` on every request. The loopback listener's value carries a secret the backend wrote at start-up, and every other request is `lan`.
  - The backend accepts only an exact match. With no secret yet, nothing is the laptop.
  - The backend port is not published. This relies on a loopback publish that other machines cannot reach: Docker Desktop, or Docker Engine 28 or later.
- **The frontend server (2026-12-11):**
  - `docker compose up -d` runs built images. The frontend image holds the `vite build` output and one small Node server (`frontend/server/static.ts`), with no source tree, no `node_modules` and no dev server. Its container is read-only and has no capabilities.
  - The server lists the build's files once at start-up and answers only from that list, so no request can name a file outside the build, such as the key or the laptop secret in `/secrets`. Dotfiles and links are left out. It passes `/api/` and `/media/` to the backend with the browser's Host header.
  - The Vite dev server is for development only: `docker-compose.dev.yml` is a separate Compose project with its own data, published on the laptop's loopback at 5190 and opened as `http://127.0.0.1:5190`, so the browser keeps its cookies and storage apart from the game's at `localhost`.
  - 5181 is published on every interface unless `LAN_BIND` in `.env` names the laptop's home address. The README says why this is opt-in.
- **Admission:**
  - Before any route runs and before any request body is read, the backend decides whether a request is from the laptop, a paired device, or nobody. Every route except pairing and health, and every photo under `/media`, needs the laptop or a paired device.
  - Every `/api` request must carry `X-Garden-Request: 1`, which the game's own fetches send. Another site cannot add it without a CORS preflight, which nothing answers, and a link or form cannot add it at all, so no navigation can trigger a write or a quest sync. The only exceptions are the image and download links above and health.
- **Also refused:**
  - Host names other than `localhost`, private addresses and `.local` names (against DNS rebinding).
  - Any request whose `Origin` is not this listener's scheme and host, or whose `Sec-Fetch-Site` shows another site. Each is checked whenever it is sent.
  - Pairing bodies over 1 KB and other bodies over about 10 MB, before they are read.
  - A body that does not arrive within 10 seconds.
  - An upload slower than 60 seconds, or more than two at once. An upload is the photo route, or any multipart body as the form parser itself recognises one.
- **Photos:** capped at 2 GB in all, checked and written one at a time.
- **PWA:** phones get a secure context, which installing as an app needs. Adding to the iPhone home screen works through the existing Apple meta tags. Android's install prompt also needs a web app manifest with icons, which the game does not have yet.

## Live weather in the world (owner request, 2026-12-04)

Brought forward from stage 3.
- Setup's place picker gains "Use my location". It asks the browser for permission and is used only after the owner allows it. The coordinates and the timezone found for them are saved on the garden (database only, never in code), and the existing place search stays as the alternative.
- The backend serves current conditions for the garden's place: weather code, temperature, cloud cover, precipitation, wind speed and direction, and day or night. They come from the same free service as the forecast, cached for about 10 minutes, and fail quietly to "unknown".
- The world shows them, updated every 10 to 15 minutes while the game is open:
  - rain with a wet sheen and puddles, drizzle lighter;
  - snow;
  - clouds that dim the sun;
  - fog;
  - storms with distant flashes;
  - wind driving the plant sway;
  - clear skies.
  The sky and light follow the real time of day there.
- Sound follows: rain, wind and storm ambience. A small HUD chip shows the condition and temperature.
- Unknown weather shows a calm clear day. Reduced motion lightens the particles.

## Arranging the garden (owner feedback, 2026-12-04)

- A pot or planting spot covers a rectangle of cells: `x`, `y`, `w`, `h`, at least 1 by 1. A big pot or a wide plant can take 2 by 2 or more. Footprints may not overlap or leave the area.
- The layout is edited on the 3D area itself, from Setup and from the Garden tab through an "Edit layout" button:
  - Click a free cell, or press and drag across free cells to select a rectangle. The selection shows on the floor. Then "Add plant here" opens the plant picker with stage and pot-size choices, and the pot is made with that footprint.
  - Drag a pot to move it. It snaps to cells, shows red where it cannot go, and saves on release.
  - Tap a pot for its sheet; its footprint can be changed there.
- The camera is easy to move: drag to orbit (left button or one finger outside edit mode), scroll or pinch to zoom, right-drag or two fingers to pan, and a reset button. In edit mode a one-finger or left-button drag selects or moves, and the camera uses two fingers, right-drag, scroll and the buttons.
- The farm draws each pot over its whole footprint, and those tiles are blocked for walking and decorations.

## Area kinds

- Areas gain `kind`: `balcony` (default, all existing areas) or `bed`. Set when the area is made, changeable later.
- In a bed, a "pot" is a planting spot: the same row in the database, the same quests and rules, drawn as a patch of soil with no pot. Its size means the spot's spread.
- The farm draws a bed area's yard with soil instead of yard floor. The layout recipe does not change.

## How it is built, and in what order

1. Catalogue file, its tests, search endpoint, adding a plant by catalogue key. (Backend, independent of the rest.)
2. Online lookup: name search, checklist table, estimate rules, endpoint.
3. Garden details edit, removal that keeps history, and the batch placement endpoint.
4. The 3D kit: pots, plant forms and stages, markers, light, and the hero from the approved mock-up.
5. Garden mode in 3D.
6. Setup on the 3D area, with the picker.
7. Farm mode in 3D.
8. The owner plays it. Then, with their yes, the removals named above.

Steps 1 to 3 and step 4 can run side by side.

## Testing

- Catalogue: every entry valid, in range, unique by key, name and alias; search ranking for a fixed list of everyday names (the twenty names the research used, at least).
- Estimate rules: a table of known species with the category and the temperature band each must land in.
- Outside services are faked in tests. No test calls the network.
- 3D: the scene is described by pure functions that turn game data into plain descriptions of what to draw and where; those are unit-tested. The drawing itself is checked by loading the running app in a headless browser at phone and laptop sizes, by day and by evening, and looking at the screenshots.
- Frame rate: a readout switched on by a URL flag. Both scenes must hold 30 frames a second on the owner's own phone before step 8 is called done. If they do not, shadows and model detail are cut until they do.

## Left to the builder

- The catalogue's file format, the exact list of plants and the search ranking.
- The exact estimate rules and their numbers, within "shelter too early over too late".
- The list of plant forms (about twelve) and every model's geometry and palette.
- Camera angles, limits and zoom steps; the sunrise formula; how light blends at dusk.
- Whether the two scenes share one renderer.
- The batch endpoint's shape.

## Risks

- **The catalogue's numbers are judgement, not data.** A wrong cold limit means a missed frost warning. Mitigations: the sample check, the bias towards sheltering early, and the owner's edits.
- **3D on a phone outdoors.** Glare and small targets. Mitigation: the flat quest list, and large tap targets.
- **Model count.** Twelve forms in four stages, eight decorations, three buildings and the hero is a lot of hand-built geometry. Forms can ship in two batches if needed, with categories as the fallback.
- **Two looks at once.** Flat icons inside a 3D game may jar. To be judged at step 8.
