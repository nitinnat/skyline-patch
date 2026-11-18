# Implementation Log

## 2026-11-18

- Project started: a cozy farming-sim style app for managing a real garden. Original art and content, no assets or names from existing games.
- Status: discovery. No code written.
- Decided: the goal is fun, so it must be a real game and not a tracker with points. It plays in two modes: a tappable pixel-art map of the real garden for logging care quickly outdoors, and a walkable farm in the evening where earned rewards are spent.
- Assumed: owner's own garden first, other gardeners later.
- Decided: the tap map is a faithful copy of the real layout. The evening farm is the same garden at the centre of an invented world that opens up with levels. Care is logged only in the tap map.
- Assumed: the garden is two balconies with potted plants.
- Decided: build approach is one web app (React garden mode, Phaser farm, FastAPI backend with PostgreSQL), chosen over a full game engine such as Godot.
- Design written to `docs/superpowers/specs/2026-11-18-garden-game-design.md` and checked by a reviewer agent. Its six questions (Protect and sheltered state, Rest rule and pay, art sources and licences, growth stage in stage 1, Look in, hosting) were settled in the doc as Claude's calls.
- Design approved by the owner.
- Stage 1 plan written to `docs/superpowers/plans/2026-11-18-garden-game-stage-1.md`: 15 tasks, backend first (model, care profiles, setup API, weather, pure quest rules, quest sync, care actions, farm layout and shop), then sprites, then the three frontend parts, then a seeded end-to-end check.
- Plan-level decisions: one pot per one-foot cell so pots are tappable on a phone, the backend owns the farm layout, Phaser 4, Kenney Tiny Town (CC0) for world art with pots and plants drawn as text-grid sprites, coins only in stage 1 (no levels), rewards of 10/15/10/5 for water/protect/bring out/look in, decorations priced 30 to 120.
- Status: plan awaiting owner review and a choice of execution method. No code written. Not yet a git repository; Task 1 of the plan creates it.
- Task 1 done: project skeleton. Compose runs `postgres` (16, databases `garden` and `garden_test`, not published), `backend` (FastAPI with `GET /api/health`, host port 8020) and `frontend` (Vite on 0.0.0.0, host port 5180, proxies `/api` and `/media` to `backend:8000`); `app/deps.py` has `get_session`, `get_now`, `get_http`; `tests/conftest.py` has `session`, `client` (each request gets its own new session, as in production, so data fixtures must `commit()` and tests assert with `session.refresh` or a fresh query) and `set_now` (default 2026-01-15T18:00Z), rebuilding the `garden_test` schema once per run and truncating after each test; the frontend `App` is a router shell with a Garden, Farm, Setup bottom nav. Both suites pass (backend 3 tests, frontend 1).
