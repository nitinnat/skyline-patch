# Roadmap

The goal is a genuinely fun, beautiful game that the owner wants to open every day: "I just want a good game with good graphics and features to play." Every item is judged by one question: does this make the game more fun or more beautiful to play? Visible improvements to graphics, animation and features come before infrastructure.

The factory's product manager keeps this list current: it ticks an item when a merged pull request delivers it (adding the PR number) and adds lines for directions the owner has accepted. Items are ordered roughly by how much a player would feel them.

## Built

- [x] Stage 1 loop: Setup, garden mode, Water, Protect, Bring back out and Look in quests, the Rest marker, coins, a farm with yards, a character, a shop and decorations (#1)
- [x] The 3D farm: baked hero, 1,006-entry plant catalogue with code-built plant models, live weather in the world, synthesised sound, day and night (#1)
- [x] Phone play: yard switch, snapping sheets, Arrange by long press, weather sheet (#1)

## Graphics and animation

- [ ] The hero walks over and acts out an answered quest (#2)
- [ ] The farm reads as a living place at every hour: richer light at dawn and dusk, soft shadows that move with the sun, lit windows and lamps at night.
- [ ] Plants that feel alive: growth between stages animates, leaves react when the character walks past or waters them, flowers open, fruit ripens visibly.
- [ ] Weather with weight: rain puddles that build and dry, snow that settles on roofs, fences and pots, wind that bends trees and grass, a visible storm front.
- [ ] Character animation that feels finished: smooth starts and stops, turning in place, a watering pose that matches the can, small idle moments.
- [ ] Camera moves that feel authored: eased glides to a pot, a gentle settle after a pan, a short establishing shot on opening.
- [ ] Particles and small effects: dust on the path, splashes, falling leaves in autumn, fireflies on summer nights, sparkles on a reward.
- [ ] Every sheet, card and button animates in and out with the same spring language; nothing pops.

## Interactions and sound

- [ ] Every action answers within a frame: press states, haptic-feeling springs, sounds that match the touch.
- [ ] Dragging pots and decorations feels physical: lift, shadow, snap, settle, refuse with a nudge.
- [ ] Quest answers feel rewarding: a short celebration scaled to the quest, coins flying to the counter.
- [ ] A music layer that follows the time of day and the weather, generated in code like the rest of the sound.
- [ ] Footsteps, doors, the shop bell, tools and weather all sound distinct and never repeat identically.

## Depth: reasons to come back

- [ ] Experience and levels from completed quests (#4, split into #6 and #7)
- [ ] Levels unlock new shop stock, decorations, farm areas, tools and looks.
- [ ] The remaining quest kinds: Feed, Check for pests, Harvest, Observe.
- [ ] Harvest log: record a harvest from a pot, with a running total per plant and per season.
- [ ] Plant album in the cottage: a page per plant with its story so far, photos, stages reached and milestones (first flower, first fruit, survived a frost); milestones move a plant's growth stage.
- [ ] A photo journal of the garden over time.
- [ ] Seasons and festivals: the farm follows the real season, and a few gentle seasonal events bring their own decorations and quests.
- [ ] Symptom helper: describe or pick what a plant shows (yellow leaves, spots, drooping) and get likely causes and what to try, from bundled knowledge.
- [ ] Weekly recap: a short, good-looking summary of the week's care, weather, harvests and milestones.
- [ ] Seed-to-pot planning: plan what to sow when, track seedlings, and move them into pots in the game.
- [ ] Morning notice: a short note of today's quests and weather when the owner first opens the game each day.
- [ ] More shop items and farm decorations, each built in code, with a reason to want them.
- [ ] Richer plants: more bespoke models, varieties that look different, and visible care states (thirsty, sheltered, freshly watered).

## The farm world

- [ ] A living meadow instead of flat grass tiles (#3)
- [ ] More life: birds, butterflies and bees by day, moths and fireflies at night, a cat or a dog that wanders.
- [ ] More places to visit: a pond, an orchard corner, a greenhouse, a lookout, unlocked over time.
- [ ] More variety on the ground: paths, flower borders, stones, grass that changes with the season.
- [ ] Small discoveries: things that change day to day so a walk around the farm is worth it.

## Playing on the phone

- [ ] Phone-first everywhere: every screen comfortable one-handed at 390 px, thumbs never reach for the top corners.
- [ ] Installable on the home screen (a web app manifest and icons), opening full screen like an app.
- [ ] Reachable from the phone on the home network with clear steps.
- [ ] Smooth on a mid-range phone: steady frame rate on the farm, fast first load, no layout jumps.
- [ ] Accessibility basics: readable contrast, labels for every control, reduced motion respected.

## Keeping the owner's garden safe

- [ ] Backup and restore of the garden (plants, care log, photos) to a file, in one tap.
- [ ] Safe upgrades: migrations checked on a copy before they touch the real database.
- [ ] No rough edges: every error has a calm message and a way forward.

## Not planned

- Public release work, unless the owner asks: sign-in, installers or a one-command install for strangers, onboarding for strangers, licensing, renaming the product, and privacy notes.
- Removing retired code (the AI writer, the Phaser farm, the flat editors, the balcony AreaScene) until the owner agrees.
