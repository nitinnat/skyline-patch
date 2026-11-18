# Garden Game Stage 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A playable thin slice of the whole loop: set up a real garden, log care on a phone tap map, earn coins from rule-based daily quests, and spend them in a small walkable farm.

**Architecture:** One web app. A FastAPI backend owns all state and all rules, including the farm layout, so both modes read one source of truth. A React frontend renders garden mode and setup as ordinary pages and mounts a Phaser scene for the farm. Quest rules are pure functions with no I/O.

**Tech Stack:** Python 3.13, FastAPI, async SQLAlchemy 2 with asyncpg, Alembic, Pydantic 2, httpx, the `anthropic` SDK, pytest with pytest-asyncio, Poetry. PostgreSQL 16. Node 22, Vite 8, React 19, TypeScript, Tailwind 4, React Router 7, TanStack Query 5, Phaser 4, Vitest, MSW. Docker Compose.

**Spec:** `docs/superpowers/specs/2026-11-18-garden-game-design.md`

## Scope

In: setup, garden mode with the growth stage setter, Water, Protect, Bring back out and Look in quests, the Rest marker, coins, notes and photos on care, and a farm with yards, a character, one shop, a shed and eight decorations.

Out, deferred to later stages by the spec: Feed, pest, Harvest and Observe quests, experience and levels, locked areas, the album (the cottage is scenery), weather and season visuals in the farm, AI photo checks, sign-in and public access.

## Global Constraints

- All art, names and copy are original. Nothing from any existing game.
- Art licences: CC0 or attribution-only. Record each in `frontend/art/LICENSES.txt`. Buy nothing.
- Everything runs in Docker. Backend commands use `docker exec backend poetry run ...`, frontend commands use `docker exec frontend ...`. Services reach each other by service name (`postgres`, `backend`), never `localhost`.
- Secrets only in `.env`, which is gitignored. No location, name or email of the owner in code, tests, seeds or docs. Tests and seeds use latitude `40.0`, longitude `-100.0`, timezone `America/Chicago`.
- Units are imperial throughout: feet, Fahrenheit, inches, mph.
- One garden exists. Every route resolves it through the `current_garden` dependency. No route takes a garden id.
- "Today" is always the date in the garden's timezone, from `garden_today`. Never the server date.
- Rewards come only from completing a quest. No code path pays coins for a raw action.
- No guilt mechanics: no penalties, no streaks, no negative coin changes except buying.
- Git: work on branch `feature/stage-1-thin-slice`. Never commit to or push `main` after the root commit. No `Co-Authored-By` lines. No emojis in code, copy or commit messages.
- Every task's final step appends one line to `IMPLEMENTATION_LOG.md` before committing. Create no other Markdown files.
- Code style: no comments or docstrings that restate the code, no defensive checks beyond what a task names, no type casts to silence the checker.
- Log each quest sync and each care action once at INFO with a bracketed prefix, such as `[sync_quests] garden=1 day=2026-01-15 weather_days=6 drafts=3 inserted=3 expired=0`.

## Review Focus

Failure modes the spec implies. Each has a named test in the task that owns the code.

1. The weather service is down or slow when the app is opened. Garden mode still loads and Water and Look in quests still appear. Tests: Task 5 `test_fetch_failure_returns_cached_rows`, Task 7 `test_today_loads_without_weather`.
2. Care Profile generation fails or returns nonsense. The plant is still added with a default profile flagged for review. Tests: Task 3 `test_out_of_range_values_fall_back`, `test_client_error_falls_back`, Task 4 `test_add_plant_survives_profile_failure`.
3. A double tap, or two devices, complete the same quest. It pays once and logs once. Tests: Task 8 `test_completing_twice_pays_once`, `test_double_water_tap_logs_once`.
4. The app is opened around midnight, or the server runs in another timezone. The day follows the garden. Test: Task 7 `test_day_follows_garden_timezone`.
5. The garden is edited after play has started: an area shrinks under its pots, a pot with open quests is deleted, a yard grows over a placed decoration. Tests: Task 4 `test_shrinking_area_below_pots_rejected`, `test_delete_pot_removes_open_quests_keeps_log`, Task 9 `test_decoration_returns_to_shed_when_yard_grows_over_it`.

## File Structure

```
docker-compose.yml  .env.example  .gitignore  docker/postgres-init.sql
backend/
  Dockerfile  pyproject.toml  alembic.ini  alembic/
  app/
    main.py            app factory, routers, /media static mount
    config.py          Settings from env
    db.py              engine and session factory
    deps.py            get_session, get_now, get_http, get_profile_client, current_garden
    models.py          tables and enums
    clock.py           garden_today
    garden/            schemas.py, router.py        setup CRUD and geocode
    profiles/          generator.py, service.py, router.py
    weather/           client.py, service.py
    quests/            economy.py, rules.py, sync.py, actions.py, router.py
    farm/              catalogue.py, layout.py, service.py, router.py
    dev/seed.py        demo garden
  tests/               conftest.py and one test file per module
frontend/
  Dockerfile  package.json  vite.config.ts  index.html
  art/                 palette.json, manifest.json, sprites/*.txt, vendor/, LICENSES.txt
  scripts/build-sprites.mjs
  public/assets/sprites.png
  src/
    main.tsx  App.tsx
    api/               types.ts, client.ts
    sprites/           atlas.json, required.ts, Sprite.tsx
    setup/             SetupPage.tsx, GardenForm.tsx, AreaEditor.tsx, PotEditor.tsx, ProfileEditor.tsx
    garden/            GardenPage.tsx, WeatherBar.tsx, AreaMap.tsx, QuestList.tsx, PotSheet.tsx
    farm/              FarmPage.tsx, game.ts, FarmScene.ts, bridge.ts, grid.ts, ShopPanel.tsx, ShedPanel.tsx, PlantCard.tsx
    test/              setup.ts, handlers.ts
```

---

### Task 1: Project skeleton

**Files:** Create `docker-compose.yml`, `.env.example`, `.gitignore`, `docker/postgres-init.sql`, `backend/Dockerfile`, `backend/pyproject.toml`, `backend/alembic.ini`, `backend/alembic/env.py`, `backend/app/{main,config,db,deps}.py`, `backend/tests/conftest.py`, `backend/tests/test_health.py`, `frontend/Dockerfile`, `frontend/package.json`, `frontend/vite.config.ts`, `frontend/index.html`, `frontend/src/{main.tsx,App.tsx}`, `frontend/src/test/setup.ts`, `frontend/src/App.test.tsx`.

**Interfaces:**
- Produces: compose services `postgres`, `backend` (container name `backend`, port 8000), `frontend` (container name `frontend`, port 5173, Vite started with `--host 0.0.0.0`). Vite proxies `/api` and `/media` to `http://backend:8000`.
- Produces: `app.deps.get_session() -> AsyncSession`, `get_now() -> datetime` (UTC, aware), `get_http() -> httpx.AsyncClient`.
- Produces: env vars `DATABASE_URL`, `TEST_DATABASE_URL`, `ANTHROPIC_API_KEY`, `CARE_PROFILE_MODEL` (default `claude-opus-5-5`), `MEDIA_DIR` (default `/data/media`, a named volume), `WEATHER_BASE_URL` (default `https://api.open-meteo.com`).
- Produces: test fixtures in `conftest.py`: `session` (test database `garden_test`, schema from `Base.metadata.create_all`, tables truncated with `RESTART IDENTITY` after each test, so the first row of each table has id 1), `client` (httpx `AsyncClient` over the ASGI app with `get_session` overridden), `set_now(dt)` (overrides `get_now`), default now `2026-01-15T18:00:00Z`.

- [ ] **Step 1:** Run `git init -b main`, commit the existing `docs/` and `IMPLEMENTATION_LOG.md` as the root commit, then `git checkout -b feature/stage-1-thin-slice`.
- [ ] **Step 2:** Write `backend/tests/test_health.py`:

```python
async def test_health(client):
    r = await client.get("/api/health")
    assert r.status_code == 200 and r.json() == {"status": "ok"}
```

- [ ] **Step 3:** Write `frontend/src/App.test.tsx`: renders `<App />` and asserts the three nav links `Garden`, `Farm`, `Setup` exist.
- [ ] **Step 4:** Create the compose file, Dockerfiles, Poetry project, Alembic config reading `DATABASE_URL`, the FastAPI app with `GET /api/health`, and a Vite React Tailwind app whose `App` is a router shell with a bottom nav and three empty routes (`/`, `/farm`, `/setup`). `docker/postgres-init.sql` creates database `garden_test`.
- [ ] **Step 5:** Run `docker compose up -d --build`, then `docker exec backend poetry run pytest tests/test_health.py -v` and `docker exec frontend npx vitest run src/App.test.tsx`. Expected: both PASS.
- [ ] **Step 6:** Run `curl -s localhost:8000/api/health` and `curl -s localhost:5173/api/health`. Expected: `{"status":"ok"}` from both, proving the proxy.
- [ ] **Step 7:** Commit: `git add -A && git commit -m "chore: project skeleton with docker, fastapi and vite"`.

### Task 2: Data model

**Files:** Create `backend/app/models.py`, `backend/alembic/versions/0001_initial.py`, `backend/tests/test_models.py`.

**Interfaces:**
- Produces string enums: `Sun` (N, NE, E, SE, S, SW, W, NW), `PotSize` (S, M, L), `Category` (leafy_herb, fruiting, flowering, succulent, shrub, generic), `Stage` (seedling, growing, blooming, dormant), `QuestKind` (water, protect, bring_out, look_in), `QuestStatus` (open, done, expired), `LogAction` (watered, soil_wet, sheltered, unsheltered, looked_ok, looked_off, stage_changed).
- Produces tables:
  - `Garden`: id, name, latitude, longitude, timezone, coins (default 0)
  - `Area`: id, garden_id, name, width_ft, depth_ft, sun, rain_reaches, sort_order
  - `Pot`: id, area_id, x, y, size, sheltered (default false), interval_factor (default 1.0), created_at. Unique (area_id, x, y)
  - `CareProfile`: id, species_key (unique), display_name, category, water_interval_days, min_temp_f, max_temp_f, max_wind_mph, details (JSONB), needs_review
  - `Plant`: id, pot_id, care_profile_id, name, variety (nullable), stage, last_looked_on (nullable), removed_at (nullable), removed_reason (nullable: `died` or `removed`)
  - `Quest`: id, garden_id, day, kind, pot_id, plant_id, reason, reward_coins, status (default open), answer (nullable), completed_at (nullable). Partial unique index on (garden_id, day, kind, pot_id) where kind is not look_in, and on (garden_id, day) where kind is look_in
  - `CareLog`: id, garden_id, pot_id (nullable, SET NULL on delete), plant_id (nullable, SET NULL), quest_id (nullable, SET NULL), action, note, photo_path, created_at
  - `WeatherDay`: primary key (garden_id, day), temp_min_f, temp_max_f, precip_in, wind_gust_mph, fetched_at
  - `OwnedDecoration`: id, garden_id, item_key, x (nullable), y (nullable)
- Deleting a `Pot` cascades to its `Plant` and `Quest` rows. Deleting an `Area` cascades to its pots.

- [ ] **Step 1:** Write `tests/test_models.py`:

```python
async def test_pot_cell_unique_per_area(session, area):
    session.add_all([Pot(area_id=area.id, x=1, y=1, size=PotSize.M), Pot(area_id=area.id, x=1, y=1, size=PotSize.S)])
    with pytest.raises(IntegrityError):
        await session.flush()

async def test_species_key_unique(session): ...            # two CareProfile rows, same species_key -> IntegrityError
async def test_one_quest_per_kind_and_pot_per_day(session, pot): ...   # two water quests, same day and pot -> IntegrityError
async def test_one_look_in_per_day(session, pot, other_pot): ...       # look_in on two pots, same day -> IntegrityError

async def test_deleting_pot_keeps_care_log(session, pot):
    log = CareLog(garden_id=1, pot_id=pot.id, action=LogAction.watered)
    session.add(log); await session.flush()
    await session.delete(pot); await session.flush(); await session.refresh(log)
    assert log.pot_id is None
```

Add `garden`, `area`, `pot`, `other_pot` and `plant` fixtures to `conftest.py` (area 10 by 3, SE, rain reaches; pots at (0,0) and (1,0), size M; plant "basil", growing, on a profile with interval 3, limits 40, 95, 30).

- [ ] **Step 2:** Run `docker exec backend poetry run pytest tests/test_models.py -v`. Expected: FAIL, models not defined.
- [ ] **Step 3:** Implement `models.py`, import it in `alembic/env.py`, then `docker exec backend poetry run alembic revision --autogenerate -m "initial"` and `alembic upgrade head`. Add the two partial indexes by hand if autogenerate omits them.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: data model and initial migration`.

### Task 3: Care Profile generation

**Files:** Create `backend/app/profiles/generator.py`, `backend/app/profiles/service.py`, `backend/tests/test_profiles.py`. Modify `backend/app/deps.py`.

**Interfaces:**
- Produces:

```python
class ProfileData(BaseModel):
    display_name: str
    category: Category
    water_interval_days: float   # 1 to 30
    min_temp_f: int              # -20 to 60
    max_temp_f: int              # 70 to 120
    max_wind_mph: int            # 10 to 60
    details: dict                # light, feeding, stages, harvest, pests, notes

class ProfileClient(Protocol):
    async def complete(self, name: str) -> dict: ...

def species_key(name: str) -> str
def default_profile(name: str) -> ProfileData   # generic, 3.0, 40, 95, 30, details {}
async def generate_profile(name: str, client: ProfileClient) -> tuple[ProfileData, bool]   # (data, needs_review)
async def get_or_create_profile(session: AsyncSession, name: str, client: ProfileClient) -> CareProfile
```

- Produces: `ClaudeProfileClient` implementing `ProfileClient`, and `deps.get_profile_client()` returning it.

- [ ] **Step 1:** Write `tests/test_profiles.py` with a `FakeClient(result=None, error=None)` that counts calls:

```python
VALID = {"display_name": "Basil", "category": "leafy_herb", "water_interval_days": 2,
         "min_temp_f": 50, "max_temp_f": 95, "max_wind_mph": 25, "details": {"light": "full sun"}}

def test_species_key():
    assert species_key("  Cherry   Tomato ") == "cherry tomato"

async def test_valid_profile_is_used():
    data, review = await generate_profile("basil", FakeClient(result=VALID))
    assert review is False and data.water_interval_days == 2 and data.category is Category.leafy_herb

async def test_out_of_range_values_fall_back():
    data, review = await generate_profile("basil", FakeClient(result={**VALID, "water_interval_days": -1}))
    assert review is True and data == default_profile("basil")

async def test_client_error_falls_back():
    data, review = await generate_profile("basil", FakeClient(error=RuntimeError("no key")))
    assert review is True and data == default_profile("basil")

async def test_profile_reused_by_species_key(session):
    c = FakeClient(result=VALID)
    a = await get_or_create_profile(session, " Basil ", c)
    b = await get_or_create_profile(session, "basil", c)
    assert a.id == b.id and c.calls == 1
```

- [ ] **Step 2:** Run `pytest tests/test_profiles.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement `generator.py` and `service.py`. Range checks live on `ProfileData` as Pydantic field bounds. A `ValidationError` or any client exception yields the default with `needs_review=True` and one WARNING log line prefixed `[generate_profile]`.
- [ ] **Step 4:** Implement `ClaudeProfileClient`. Load the `claude-api` skill before writing it and follow it for the client, model id and structured output. Model from `CARE_PROFILE_MODEL`. The prompt asks for values for a potted plant kept outdoors: the base watering interval for a medium pot in 70 to 84F weather during active growth, and the temperatures and gust speed beyond which a container plant should be moved to shelter, in Fahrenheit and mph. No test calls the real API.
- [ ] **Step 5:** Run the tests. Expected: PASS.
- [ ] **Step 6:** Commit: `feat: care profile generation with safe fallback`.

### Task 4: Setup API

**Files:** Create `backend/app/garden/schemas.py`, `backend/app/garden/router.py`, `backend/app/profiles/router.py`, `backend/app/weather/client.py` (the `search_places` half), `backend/tests/test_setup_api.py`. Modify `backend/app/deps.py`, `backend/app/main.py`.

**Interfaces:**
- Consumes: `get_or_create_profile`, `get_profile_client` (Task 3).
- Produces: `deps.current_garden(session) -> Garden`, raising 404 `{"detail": "No garden yet."}`.
- Produces: `async def search_places(q: str, http: httpx.AsyncClient) -> list[Place]`, calling `GET https://geocoding-api.open-meteo.com/v1/search` with `name=q`, `count=5`. `Place` has name, region, country, latitude, longitude, timezone.
- Produces routes:
  - `GET /api/garden`, `POST /api/garden {name, latitude, longitude, timezone}` (201, coordinates rounded to 2 decimals, 409 if one exists)
  - `GET /api/geocode?q=`
  - `POST /api/areas {name, width_ft, depth_ft, sun, rain_reaches}`, `PATCH /api/areas/{id}`, `DELETE /api/areas/{id}`. `width_ft` and `depth_ft` are integers 1 to 60
  - `POST /api/areas/{id}/pots {x, y, size}`, `PATCH /api/pots/{id} {x?, y?, size?}`, `DELETE /api/pots/{id}`
  - `POST /api/pots/{id}/plants {name, variety?, stage}` returning the plant with its `profile`, `PATCH /api/plants/{id} {name?, variety?}`, `DELETE /api/plants/{id}?reason=died|removed` (204, soft)
  - `GET /api/care-profiles/{id}`, `PATCH /api/care-profiles/{id} {category?, water_interval_days?, min_temp_f?, max_temp_f?, max_wind_mph?}` with the Task 3 bounds, clearing `needs_review`
- One pot per one-foot cell: `0 <= x < width_ft`, `0 <= y < depth_ft`.

- [ ] **Step 1:** Write `tests/test_setup_api.py`. `conftest.py` overrides `get_profile_client` with `FakeClient(result=VALID)` and `get_http` with a mock transport.

```python
async def test_no_garden_is_404(client):
    assert (await client.get("/api/garden")).status_code == 404

async def test_create_garden_rounds_coordinates(client):
    r = await client.post("/api/garden", json={"name": "Home", "latitude": 40.12345, "longitude": -100.98765, "timezone": "America/Chicago"})
    assert r.status_code == 201 and r.json()["latitude"] == 40.12 and r.json()["longitude"] == -100.99

async def test_second_garden_rejected(client, garden): ...          # 409
async def test_pot_must_fit_area(client, area): ...                 # x=10,y=0 -> 422; x=9,y=2 -> 201
async def test_pot_cell_must_be_free(client, pot): ...              # 409
async def test_shrinking_area_below_pots_rejected(client, area):
    await client.post(f"/api/areas/{area.id}/pots", json={"x": 9, "y": 2, "size": "M"})
    r = await client.patch(f"/api/areas/{area.id}", json={"width_ft": 5})
    assert r.status_code == 409 and r.json()["detail"] == "Move or remove the pots outside the new size first."

async def test_add_plant_creates_profile(client, pot): ...          # 201, profile.category == "leafy_herb", needs_review False
async def test_add_plant_survives_profile_failure(client, pot, failing_profile_client): ...   # 201, profile.needs_review True
async def test_remove_plant_is_soft(client, session, plant): ...    # 204, row keeps removed_at and removed_reason == "died"
async def test_delete_pot_removes_open_quests_keeps_log(client, session, pot): ...   # quest rows gone, CareLog row remains with pot_id None
async def test_editing_profile_clears_review_flag(client, session): ...
async def test_geocode_returns_places(client): ...                  # mock transport, first item has latitude, longitude, timezone
```

- [ ] **Step 2:** Run `pytest tests/test_setup_api.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement the schemas and routers.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: garden setup api`.

### Task 5: Weather

**Files:** Modify `backend/app/weather/client.py`. Create `backend/app/weather/service.py`, `backend/tests/test_weather.py`, `backend/tests/fixtures/open_meteo.json`.

**Interfaces:**
- Produces:

```python
@dataclass(frozen=True)
class DayWeather:
    day: date; temp_min_f: float; temp_max_f: float; precip_in: float; wind_gust_mph: float

async def fetch_daily(lat: float, lon: float, tz: str, http: httpx.AsyncClient) -> list[DayWeather]
async def get_weather(session: AsyncSession, garden: Garden, now: datetime, http: httpx.AsyncClient) -> dict[date, DayWeather]
```

- `fetch_daily` calls `GET {WEATHER_BASE_URL}/v1/forecast` with `latitude`, `longitude`, `timezone=tz`, `daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max`, `past_days=2`, `forecast_days=4`, `temperature_unit=fahrenheit`, `wind_speed_unit=mph`, `precipitation_unit=inch`, timeout 5 seconds.
- `get_weather` returns cached `WeatherDay` rows from two days before today through three days after. It refetches when the newest `fetched_at` is more than 3 hours old or missing. A failed fetch is logged with prefix `[get_weather]` and the cached rows, possibly none, are returned.

- [ ] **Step 1:** Write `tests/test_weather.py` using `httpx.MockTransport` with a call counter:

```python
async def test_fetch_daily_parses_open_meteo(): ...     # 6 days; first.day == date(2026, 1, 13); asserts every query param above
async def test_null_values_skip_the_day(): ...          # a null in any daily array drops that day
async def test_get_weather_caches_for_three_hours(session, garden): ...   # calls at +0h and +1h -> 1 request; +4h -> 2
async def test_fetch_failure_returns_cached_rows(session, garden): ...    # ok at +0h, transport raises at +4h -> same 6 days, no exception
async def test_fetch_failure_with_no_cache_returns_empty(session, garden): ...   # == {}
```

- [ ] **Step 2:** Run `pytest tests/test_weather.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement both functions. Upsert rows with `ON CONFLICT (garden_id, day) DO UPDATE`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: weather client with cache and fallback`.

### Task 6: Quest rules

The heart of the game. Pure functions, no database, no network.

**Files:** Create `backend/app/quests/economy.py`, `backend/app/quests/rules.py`, `backend/tests/test_rules.py`.

**Interfaces:**
- Consumes: `DayWeather` (Task 5), enums (Task 2).
- Produces in `economy.py`:

```python
REWARD = {QuestKind.water: 10, QuestKind.protect: 15, QuestKind.bring_out: 10, QuestKind.look_in: 5}
STAGE_FACTOR = {Stage.seedling: 0.7, Stage.growing: 1.0, Stage.blooming: 0.8, Stage.dormant: 3.0}
SIZE_FACTOR = {PotSize.S: 0.7, PotSize.M: 1.0, PotSize.L: 1.4}
SUN_FACTOR = {Sun.S: 0.85, Sun.SW: 0.85, Sun.W: 0.85, Sun.SE: 1.0, Sun.E: 1.0, Sun.N: 1.2, Sun.NE: 1.2, Sun.NW: 1.2}
SHELTERED_SUN_FACTOR = 1.2
RAIN_RESET_IN = 0.25
SOIL_WET_NUDGE, MAX_FACTOR = 1.15, 2.0
EARLY_WATER_NUDGE, MIN_FACTOR = 0.9, 0.5
BRING_OUT_CLEAR_DAYS = 3
def temp_factor(max_f: float | None) -> float   # None 1.0; <50 2.0; <70 1.4; <85 1.0; <95 0.7; else 0.5
```

- Produces in `rules.py`:

```python
@dataclass(frozen=True)
class PlantFacts:
    id: int; name: str; stage: Stage; water_interval_days: float
    min_temp_f: int; max_temp_f: int; max_wind_mph: int; last_looked_on: date | None

@dataclass(frozen=True)
class PotFacts:
    id: int; size: PotSize; sheltered: bool; interval_factor: float; sun: Sun; rain_reaches: bool
    plants: tuple[PlantFacts, ...]; last_watered_on: date | None; last_soil_wet_on: date | None

@dataclass(frozen=True)
class QuestDraft:
    kind: QuestKind; pot_id: int; plant_id: int; reason: str; reward_coins: int

Weather = Mapping[date, DayWeather]

def watering_interval_days(pot: PotFacts, weather: Weather, today: date) -> int
def last_wet_on(pot: PotFacts, weather: Weather, today: date) -> date | None
def rest_reason(pot: PotFacts, weather: Weather, today: date) -> str | None
def water_due(pot: PotFacts, weather: Weather, today: date) -> bool
def protect_reason(pot: PotFacts, weather: Weather, today: date) -> tuple[int, str] | None
def bring_out_ready(pot: PotFacts, weather: Weather, today: date) -> bool
def pick_look_in(pots: Sequence[PotFacts]) -> tuple[int, int] | None    # (pot_id, plant_id)
def generate_quests(pots: Sequence[PotFacts], weather: Weather, today: date) -> list[QuestDraft]
```

**The rules:**

- A pot with no plants gets nothing, from any function.
- Interval: `min over plants of (water_interval_days * STAGE_FACTOR)`, times `SIZE_FACTOR`, times `temp_factor(today's max)`, times `SUN_FACTOR`, times `interval_factor`, clamped to 1 through 30, then rounded. A sheltered pot uses `temp_factor(None)` and `SHELTERED_SUN_FACTOR`.
- Rain counts for a pot only when the area's `rain_reaches` is true and the pot is not sheltered. A rain day is one with `precip_in >= RAIN_RESET_IN`.
- `last_wet_on`: the later of `last_watered_on` and the latest rain day among yesterday and the day before.
- `rest_reason`, first match wins:
  1. `last_soil_wet_on` is today or yesterday: `You found the soil still wet.`
  2. yesterday was a rain day: `Rain reached this pot yesterday.`
  3. today is a rain day: `Rain is expected today.`
- `water_due`: no rest reason, and `last_wet_on` is None or at least the interval in days ago.
- `protect_reason`: None for a sheltered pot. Otherwise, per plant, first match wins. The plant with the largest breach names the quest, lowest id on a tie.
  1. Cold: `low = min(today's min, tomorrow's min)` is below `min_temp_f`: `Shelter the {name}: low of {low}F coming, it suffers below {limit}F.`
  2. Heat: today's max is above `max_temp_f`: `Shelter the {name}: high of {high}F today, it suffers above {limit}F.`
  3. Wind: today's gust is above `max_wind_mph`: `Shelter the {name}: gusts of {gust} mph today, it suffers above {limit} mph.`
  Numbers are rounded to integers. A missing day is skipped. No weather means no Protect.
- `bring_out_ready`: the pot is sheltered, weather is known for today and the next two days, and on all three every plant's three limits hold.
- `pick_look_in`: across all plants, the earliest `last_looked_on` with None first, then lowest plant id.
- `generate_quests` emits, per pot: a Water draft when due (`The {name} is due for water. Check the soil first.`, named after the pot's lowest-id plant), a Protect draft, or a Bring back out draft (`The forecast is clear for the next three days.`). Plus one Look in draft for the garden (`How does the {name} look today?`). Rewards from `REWARD`.

- [ ] **Step 1:** Write `tests/test_rules.py`:

```python
D = date(2026, 1, 15)
def ago(n): return D - timedelta(days=n)
def wx(offset=0, lo=50, hi=75, rain=0.0, gust=5): return DayWeather(D + timedelta(days=offset), lo, hi, rain, gust)
MILD = {wx(i).day: wx(i) for i in range(-2, 4)}
def plant(id=1, name="basil", stage=Stage.growing, interval=3, lo=40, hi=95, wind=30, looked=None):
    return PlantFacts(id, name, stage, interval, lo, hi, wind, looked)
def pot(id=1, size=PotSize.M, sheltered=False, factor=1.0, sun=Sun.SE, rain=True, plants=None, watered=None, soil_wet=None):
    return PotFacts(id, size, sheltered, factor, sun, rain, (plant(),) if plants is None else plants, watered, soil_wet)

def test_new_pot_is_due(): assert water_due(pot(), MILD, D)
def test_not_due_before_interval(): assert not water_due(pot(watered=ago(2)), MILD, D)
def test_due_at_interval(): assert water_due(pot(watered=ago(3)), MILD, D)
def test_empty_pot_gets_nothing(): assert generate_quests([pot(plants=())], MILD, D) == []

def test_interval_factors():
    cold = {d: replace(w, temp_min_f=35, temp_max_f=45) for d, w in MILD.items()}
    hot = {d: replace(w, temp_max_f=90) for d, w in MILD.items()}
    assert watering_interval_days(pot(), MILD, D) == 3
    assert watering_interval_days(pot(size=PotSize.L), MILD, D) == 4
    assert watering_interval_days(pot(plants=(plant(stage=Stage.dormant),)), MILD, D) == 9
    assert watering_interval_days(pot(), cold, D) == 6
    assert watering_interval_days(pot(), hot, D) == 2
    assert watering_interval_days(pot(sheltered=True), cold, D) == 4
    assert watering_interval_days(pot(factor=2.0), MILD, D) == 6
    assert watering_interval_days(pot(plants=(plant(interval=40),)), MILD, D) == 30

def test_thirstiest_plant_sets_interval():
    assert watering_interval_days(pot(plants=(plant(1, interval=7), plant(2, interval=2))), MILD, D) == 2

def test_rain_resets_exposed_pot():
    w = {**MILD, ago(1): wx(-1, rain=0.4)}
    assert not water_due(pot(watered=ago(5)), w, D)
    assert rest_reason(pot(watered=ago(5)), w, D) == "Rain reached this pot yesterday."

def test_rain_ignored_under_cover():
    w = {**MILD, ago(1): wx(-1, rain=0.4)}
    assert water_due(pot(rain=False, watered=ago(5)), w, D) and rest_reason(pot(rain=False), w, D) is None

def test_rain_ignored_when_sheltered():
    w = {**MILD, ago(1): wx(-1, rain=0.4)}
    assert rest_reason(pot(sheltered=True), w, D) is None

def test_light_rain_does_not_reset():
    assert water_due(pot(watered=ago(5)), {**MILD, ago(1): wx(-1, rain=0.1)}, D)

def test_rain_expected_today_rests():
    w = {**MILD, D: wx(0, rain=0.5)}
    assert not water_due(pot(), w, D) and rest_reason(pot(), w, D) == "Rain is expected today."

def test_soil_wet_rests_today_and_tomorrow():
    assert rest_reason(pot(watered=ago(10), soil_wet=ago(1)), MILD, D) == "You found the soil still wet."
    assert not water_due(pot(watered=ago(10), soil_wet=ago(1)), MILD, D)
    assert water_due(pot(watered=ago(10), soil_wet=ago(2)), MILD, D)

def test_frost_tonight_protects():
    w = {**MILD, D + timedelta(days=1): wx(1, lo=30)}
    assert protect_reason(pot(), w, D) == (1, "Shelter the basil: low of 30F coming, it suffers below 40F.")

def test_heat_and_wind_reasons():
    assert protect_reason(pot(), {**MILD, D: wx(0, hi=99)}, D)[1] == "Shelter the basil: high of 99F today, it suffers above 95F."
    assert protect_reason(pot(), {**MILD, D: wx(0, gust=40)}, D)[1] == "Shelter the basil: gusts of 40 mph today, it suffers above 30 mph."

def test_cold_outranks_wind():
    assert "low of 30F" in protect_reason(pot(), {**MILD, D: wx(0, lo=30, gust=40)}, D)[1]

def test_sheltered_pot_gets_no_protect():
    assert protect_reason(pot(sheltered=True), {**MILD, D: wx(0, lo=20)}, D) is None

def test_bring_out_needs_three_clear_days():
    assert bring_out_ready(pot(sheltered=True), MILD, D)
    assert not bring_out_ready(pot(sheltered=True), {**MILD, D + timedelta(days=2): wx(2, lo=30)}, D)
    assert not bring_out_ready(pot(sheltered=True), {D: wx(0)}, D)
    assert not bring_out_ready(pot(), MILD, D)

def test_no_weather_still_waters_and_looks_in():
    assert {q.kind for q in generate_quests([pot()], {}, D)} == {QuestKind.water, QuestKind.look_in}

def test_look_in_picks_least_recently_seen():
    pots = [pot(1, plants=(plant(1, looked=ago(1)),)), pot(2, plants=(plant(2), plant(3)))]
    assert pick_look_in(pots) == (2, 2)

def test_generate_quests_copy_and_rewards():
    q = generate_quests([pot()], MILD, D)
    assert QuestDraft(QuestKind.water, 1, 1, "The basil is due for water. Check the soil first.", 10) in q
    assert QuestDraft(QuestKind.look_in, 1, 1, "How does the basil look today?", 5) in q
    assert len(q) == 2

def test_sheltered_pot_gets_bring_out():
    q = generate_quests([pot(sheltered=True, watered=D)], MILD, D)
    assert QuestDraft(QuestKind.bring_out, 1, 1, "The forecast is clear for the next three days.", 10) in q

def test_winter_week_income_buys_one_or_two_decorations():
    winter = lambda day: {day + timedelta(days=i): DayWeather(day + timedelta(days=i), 38, 55, 0.0, 5) for i in range(-2, 4)}
    watered, looked, income = {}, {}, 0
    for n in range(7):
        day = D + timedelta(days=n)
        pots = [pot(i, plants=(plant(i, lo=35, looked=looked.get(i)),), watered=watered.get(i)) for i in range(1, 9)]
        for q in generate_quests(pots, winter(day), day):
            income += q.reward_coins
            if q.kind is QuestKind.water: watered[q.pot_id] = day
            if q.kind is QuestKind.look_in: looked[q.plant_id] = day
    assert 80 <= income <= 250
```

- [ ] **Step 2:** Run `pytest tests/test_rules.py -v`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `economy.py` and `rules.py` exactly as specified above.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: pure quest rules and economy constants`.

### Task 7: Quest sync and the today endpoint

**Files:** Create `backend/app/clock.py`, `backend/app/quests/sync.py`, `backend/app/quests/router.py`, `backend/tests/test_today.py`. Modify `backend/app/main.py`.

**Interfaces:**
- Consumes: `generate_quests`, `rest_reason`, `PotFacts` (Task 6), `get_weather` (Task 5), `current_garden` (Task 4).
- Produces:

```python
def garden_today(tz: str, now: datetime) -> date
async def load_pot_facts(session: AsyncSession, garden: Garden) -> list[PotFacts]   # removed plants excluded
async def sync_quests(session: AsyncSession, garden: Garden, now: datetime, http: httpx.AsyncClient) -> dict[date, DayWeather]
def quest_title(kind: QuestKind, plant_name: str) -> str
def headline(weather: Mapping[date, DayWeather], today: date) -> str | None
```

- `last_watered_on` and `last_soil_wet_on` come from the latest `CareLog` rows of those actions for the pot, converted to the garden's date.
- `sync_quests`: marks open quests from earlier days as expired, loads weather, generates drafts, and inserts them with `ON CONFLICT DO NOTHING`. It runs on every `GET /api/today`, so a pot added this afternoon gets its first quest immediately. It never creates quests for past days.
- `quest_title`: `Water the {name}`, `Shelter the {name}`, `Bring the {name} back out`, `Look in on the {name}`.
- `headline`, first match: min of today and tomorrow at or below 32 gives `Frost tonight`; today's rain at or above 0.25 gives `Rain today`; today's max at or above 95 gives `Heat today`; today's gust at or above 30 gives `Windy today`; otherwise None.
- Produces `GET /api/today` returning `TodayOut`:

```
{ garden: {name, coins}, day, headline,
  weather: {temp_min_f, temp_max_f, precip_in, wind_gust_mph} | null,
  areas: [{id, name, width_ft, depth_ft, sun, rain_reaches,
           pots: [{id, x, y, size, sheltered, rest_reason,
                   plants: [{id, name, variety, stage, category, profile_id, needs_review}]}]}],
  quests: [{id, kind, pot_id, plant_id, title, reason, reward_coins, status}] }   // today's only, open and done
```

- [ ] **Step 1:** Write `tests/test_today.py`. The default mock transport serves six mild days around the current `set_now` date.

```python
async def test_today_creates_quests_once(client, plant):
    a = (await client.get("/api/today")).json(); b = (await client.get("/api/today")).json()
    assert {q["kind"] for q in a["quests"]} == {"water", "look_in"}
    assert [q["id"] for q in a["quests"]] == [q["id"] for q in b["quests"]]
    assert a["quests"][0]["title"] in {"Water the basil", "Look in on the basil"}

async def test_new_pot_gets_quest_same_day(client, plant, area): ...      # GET, add pot and plant, GET -> a water quest for the new pot
async def test_yesterdays_open_quests_expire(client, session, plant, set_now): ...   # next day: old rows expired, payload holds only the new day
async def test_day_follows_garden_timezone(client, plant, set_now):
    set_now(datetime(2026, 1, 16, 5, 30, tzinfo=UTC)); assert (await client.get("/api/today")).json()["day"] == "2026-01-15"
    set_now(datetime(2026, 1, 16, 6, 30, tzinfo=UTC)); assert (await client.get("/api/today")).json()["day"] == "2026-01-16"

async def test_long_absence_only_makes_todays_quests(client, session, plant, set_now): ...   # day 1 then day 22: quest rows exist for exactly those two days
async def test_today_loads_without_weather(client, plant, failing_http): ...   # 200, weather None, headline None, kinds == {"water", "look_in"}
async def test_rest_reason_in_payload(client, session, pot, plant): ...        # soil_wet log today -> pots[0].rest_reason == "You found the soil still wet."
async def test_headline_frost(client, plant, frosty_http): ...                 # "Frost tonight" and a protect quest
async def test_removed_plants_hidden(client, session, plant): ...
```

- [ ] **Step 2:** Run `pytest tests/test_today.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement `clock.py`, `sync.py` and the router.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: quest sync and today endpoint`.

### Task 8: Care actions and rewards

**Files:** Create `backend/app/quests/actions.py`, `backend/tests/test_actions.py`. Modify `backend/app/quests/router.py`, `backend/app/garden/router.py`, `backend/app/main.py`.

**Interfaces:**
- Consumes: `rest_reason`, economy constants (Task 6), `load_pot_facts`, `garden_today` (Task 7).
- Produces `ActionOut {log_id: int, coins_earned: int, coins: int, message: str}` and routes:
  - `POST /api/pots/{id}/water {answer: "watered" | "soil_wet", note?}` returning `ActionOut`
  - `POST /api/quests/{id}/complete {answer: "done" | "looks_good" | "something_off", note?}` returning `ActionOut`
  - `PATCH /api/pots/{id}` gains `sheltered?`, which logs `sheltered` or `unsheltered`
  - `PATCH /api/plants/{id}` gains `stage?`, which logs `stage_changed` with the new stage in `note`
  - `POST /api/care-log/{id}/photo` (multipart `file`) returning `{photo_url}`. JPEG, PNG or WebP only, else 415. Over 10 MB gives 413. Stored under `MEDIA_DIR` with a random name and served at `/media/...`
  - `GET /api/pots/{id}/history?limit=20` returning `[{id, action, note, photo_url, plant_name, created_at}]`, newest first

**Water logic**, in one transaction with the pot's open water quest for today selected `FOR UPDATE`:

1. If a `watered` or `soil_wet` log exists for this pot in the last 10 seconds, return that log's id with `coins_earned` 0 and message `Logged.` and stop.
2. Quest open: mark it done with the answer and add its reward to `garden.coins`. For `soil_wet`, set `interval_factor = min(MAX_FACTOR, factor * SOIL_WET_NUDGE)`.
3. No quest and answer `watered`: no coins. If the pot has no rest reason and was not watered today or yesterday, set `interval_factor = max(MIN_FACTOR, factor * EARLY_WATER_NUDGE)`.
4. Insert the `CareLog` row.

**Complete logic**, with the quest selected `FOR UPDATE`: a quest that is not open gives 409 `This quest is already closed.` A water quest gives 409 `Answer water quests from the pot.` Valid answers are `done` for protect and bring_out, `looks_good` or `something_off` for look_in, else 422. Protect sets `sheltered` true and logs `sheltered`. Bring back out sets it false and logs `unsheltered`. Look in sets the plant's `last_looked_on` to today and logs `looked_ok` or `looked_off`. All add the reward.

**Messages**, exact:

| Case | Message |
|---|---|
| Quest paid, any kind except below | `Nice work. +{n} coins.` |
| `soil_wet` on a water quest | `Good check. +{n} coins. I'll wait longer next time.` |
| `something_off` | `Thanks for looking. +{n} coins. Add a note or photo so you remember what you saw.` |
| Unprompted watering, pot has a rest reason | `Logged. The soil was probably still moist, so no coins this time.` |
| Unprompted watering, no rest reason | `Logged. No quest asked for this, so no coins this time.` |
| `soil_wet` with no open quest | `Logged.` |

- [ ] **Step 1:** Write `tests/test_actions.py`:

```python
async def test_watered_on_quest_pays_once(client, plant):
    await client.get("/api/today")
    r = (await client.post("/api/pots/1/water", json={"answer": "watered"})).json()
    assert r["coins_earned"] == 10 and r["coins"] == 10 and r["message"] == "Nice work. +10 coins."

async def test_soil_wet_pays_and_lengthens(client, session, pot, plant):
    await client.get("/api/today")
    r = (await client.post("/api/pots/1/water", json={"answer": "soil_wet"})).json()
    assert r["coins_earned"] == 10 and r["message"] == "Good check. +10 coins. I'll wait longer next time."
    await session.refresh(pot); assert pot.interval_factor == pytest.approx(1.15)
    assert (await client.get("/api/today")).json()["areas"][0]["pots"][0]["rest_reason"] == "You found the soil still wet."

async def test_unprompted_watering_pays_nothing(client, plant, watered_yesterday): ...   # message "Logged. No quest asked for this, so no coins this time."; coins 0
async def test_watering_resting_pot_shows_note(client, session, pot, plant, soil_wet_today): ...   # moist message; interval_factor unchanged
async def test_early_watering_shortens_interval(client, session, pot, plant, watered_two_days_ago): ...   # approx 0.9
async def test_second_watering_same_day_does_not_nudge(client, session, pot, plant, set_now): ...   # quest answered, +1 minute, water again: factor 1.0, coins 10
async def test_double_water_tap_logs_once(client, session, plant): ...   # two posts 2 seconds apart: one CareLog row, coins 10
async def test_completing_twice_pays_once(client, plant):
    q = next(q for q in (await client.get("/api/today")).json()["quests"] if q["kind"] == "look_in")
    await client.post(f"/api/quests/{q['id']}/complete", json={"answer": "looks_good"})
    r = await client.post(f"/api/quests/{q['id']}/complete", json={"answer": "looks_good"})
    assert r.status_code == 409 and r.json()["detail"] == "This quest is already closed."
    assert (await client.get("/api/today")).json()["garden"]["coins"] == 5

async def test_protect_sets_sheltered(client, session, pot, plant, frosty_http): ...     # +15, pot.sheltered True, log "sheltered"
async def test_bring_out_clears_sheltered(client, session, sheltered_pot, plant): ...    # +10, sheltered False
async def test_look_in_something_off(client, session, plant): ...   # exact message, log looked_off, last_looked_on == date(2026, 1, 15)
async def test_water_quest_rejected_on_complete_endpoint(client, plant): ...   # 409 "Answer water quests from the pot."
async def test_wrong_answer_for_kind(client, plant): ...                       # look_in with "done" -> 422
async def test_expired_quest_cannot_be_completed(client, plant, set_now): ...  # 409
async def test_manual_shelter_is_logged_without_coins(client, session, pot, plant): ...
async def test_stage_change_logged(client, session, plant): ...                # log stage_changed, note "dormant"
async def test_photo_attaches_to_log(client, plant): ...   # png -> photo_url starts with "/media/"; text file -> 415; 11 MB png -> 413
async def test_history_newest_first(client, plant): ...
```

- [ ] **Step 2:** Run `pytest tests/test_actions.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement `actions.py` and the routes.
- [ ] **Step 4:** Run the tests, then the whole backend suite with `docker exec backend poetry run pytest -q`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: care actions, rewards and care history`.

### Task 9: Farm backend

**Files:** Create `backend/app/farm/catalogue.py`, `backend/app/farm/layout.py`, `backend/app/farm/service.py`, `backend/app/farm/router.py`, `backend/tests/test_farm_layout.py`, `backend/tests/test_farm_api.py`. Modify `backend/app/garden/router.py`, `backend/app/main.py`.

**Interfaces:**
- Produces:

```python
@dataclass(frozen=True)
class Item: key: str; name: str; price: int; sprite: str; walkable: bool

CATALOGUE = (
    Item("fence", "Fence", 30, "deco_fence", False), Item("stepping_stone", "Stepping stone", 30, "deco_stepping_stone", True),
    Item("flower_bed", "Flower bed", 40, "deco_flower_bed", False), Item("signpost", "Signpost", 40, "deco_signpost", False),
    Item("barrel", "Barrel", 50, "deco_barrel", False), Item("lantern", "Lantern", 60, "deco_lantern", False),
    Item("bench", "Bench", 80, "deco_bench", False), Item("well", "Well", 120, "deco_well", False),
)

@dataclass(frozen=True)
class Rect: x: int; y: int; w: int; h: int
@dataclass(frozen=True)
class Building: rect: Rect; door: tuple[int, int]
@dataclass(frozen=True)
class FarmLayout:
    width: int; height: int; rows: tuple[str, ...]
    yards: dict[int, Rect]; cottage: Building; shop: Building; shed: Building; spawn: tuple[int, int]

def build_layout(areas: Sequence[tuple[int, int, int]]) -> FarmLayout        # (area_id, width_ft, depth_ft) in sort order
def can_place(layout: FarmLayout, x: int, y: int, taken: set[tuple[int, int]]) -> bool
async def reconcile_decorations(session: AsyncSession, garden: Garden) -> None
```

- Tile characters in `rows`: `g` grass, `p` path, `t` tree, `f` fence, `y` yard floor, `C` cottage, `S` shop, `H` shed. Walkable: `g`, `p`, `y`.
- Layout recipe: a two-tile tree border. The cottage and shed sit in a band at the top left. A path runs left to right below them and ends at the shop, which sits beyond the right edge of the last yard. Yards sit in a row below the path, left to right in sort order with a fixed left origin, each `width_ft` by `depth_ft` tiles inside a one-tile fence ring that has one gap facing the path. At least six rows of open grass lie below the yards. Minimum size 40 by 30, growing as needed. A door is the walkable tile directly below a building's bottom centre.
- `can_place`: the tile is `g`, outside the tree border, not a door, not the spawn, and not in `taken`.
- `reconcile_decorations` clears `x` and `y` on any placed decoration that `can_place` now rejects. Area create, update and delete call it.
- Produces routes:
  - `GET /api/farm` returning `{coins, layout: {width, height, rows, yards: [{area_id, x, y, w, h}], cottage, shop, shed, spawn}, pots: [{id, tile_x, tile_y, size, sheltered, plants: [{id, name, stage, category}], last_care: {action, created_at} | null, open_quests: [title]}], catalogue: [{key, name, price, sprite, walkable}], decorations: [{id, item_key, x, y}]}`. Buildings serialise as `{x, y, w, h, door: [x, y]}`. A pot's tile is its yard origin plus its cell.
  - `POST /api/farm/buy {item_key}` returning `{coins, decoration}`. 404 for an unknown key. 409 `Not enough coins.` The garden row is selected `FOR UPDATE`.
  - `POST /api/farm/decorations/{id}/place {x, y}`: 409 `That spot is taken.`
  - `POST /api/farm/decorations/{id}/store`

- [ ] **Step 1:** Write `tests/test_farm_layout.py` with a `reachable(layout, start) -> set` BFS helper over walkable tiles:

```python
TWO = [(1, 10, 3), (2, 9, 9)]
def test_minimum_size_and_tree_border(): ...     # build_layout([]) is 40 by 30; every tile in the outer two rings is "t"
def test_yards_match_area_sizes(): ...           # yards[1] is 10 by 3, yards[2] is 9 by 9, all "y", fence ring has exactly one gap
def test_nothing_overlaps(): ...                 # yard rects with their fence, and the three building rects, are pairwise disjoint
def test_everything_reachable(): ...             # from spawn: the shop door, the shed door and one tile inside every yard
def test_first_yard_stays_put_when_second_added():
    assert build_layout(TWO[:1]).yards[1] == build_layout(TWO).yards[1]
def test_large_area_grows_map(): ...             # build_layout([(1, 30, 20)]) holds the yard inside the border, and stays reachable
def test_deterministic(): assert build_layout(TWO) == build_layout(TWO)
def test_can_place_rules(): ...                  # open grass True; tree, fence, yard, path, door, spawn, border and taken tile False
```

- [ ] **Step 2:** Write `tests/test_farm_api.py`:

```python
async def test_farm_payload_mirrors_pots(client, pot, plant): ...     # tile_x == yard.x + pot.x, plants[0].name == "basil"
async def test_buy_deducts_coins(client, session, garden): ...        # coins 100, buy lantern -> coins 40, one unplaced decoration
async def test_buy_without_coins(client, garden): ...                 # 409 "Not enough coins.", coins unchanged
async def test_place_on_free_grass(client, owned_lantern): ...
async def test_place_on_taken_tile(client, owned_lantern, placed_bench): ...   # 409 "That spot is taken."
async def test_store_returns_to_shed(client, placed_bench): ...
async def test_decoration_returns_to_shed_when_yard_grows_over_it(client, session, area, placed_bench_below_yard):
    await client.patch(f"/api/areas/{area.id}", json={"depth_ft": 12})
    await session.refresh(placed_bench_below_yard)
    assert placed_bench_below_yard.x is None and placed_bench_below_yard.y is None
```

- [ ] **Step 3:** Run `pytest tests/test_farm_layout.py tests/test_farm_api.py -v`. Expected: FAIL.
- [ ] **Step 4:** Implement the four farm modules and add the `reconcile_decorations` calls.
- [ ] **Step 5:** Run the tests. Expected: PASS.
- [ ] **Step 6:** Commit: `feat: farm layout, shop and decorations api`.

### Task 10: Sprites

**Files:** Create `frontend/scripts/build-sprites.mjs`, `frontend/scripts/build-sprites.test.mjs`, `frontend/art/palette.json`, `frontend/art/manifest.json`, `frontend/art/sprites/*.txt`, `frontend/art/LICENSES.txt`, `frontend/src/sprites/required.ts`, `frontend/src/sprites/atlas.json`, `frontend/public/assets/sprites.png`. Modify `frontend/package.json` (script `sprites`, dev dependency `pngjs`).

**Interfaces:**
- Produces `REQUIRED_FRAMES: string[]` in `required.ts`:
  - `pot_s`, `pot_m`, `pot_l`, `cover`
  - `plant_{category}_{stage}` for all six categories and four stages
  - `mark_water`, `mark_protect`, `mark_bring_out`, `mark_look_in`, `mark_rest`
  - `tile_grass`, `tile_path`, `tile_tree`, `tile_fence`, `tile_yard`, `tile_balcony`, `tile_railing`
  - `cottage` (80 by 64), `shop` (64 by 64), `shed` (48 by 48)
  - `hero_{down,up,left,right}_{0,1}`
  - `deco_{key}` for the eight catalogue keys
- Produces `atlas.json` in Phaser JSON Hash form: `{"frames": {"<name>": {"frame": {"x", "y", "w", "h"}}}}`. Every frame not listed with a size above is 16 by 16.
- Produces `npm run sprites`, which rebuilds `sprites.png` and `atlas.json` from `manifest.json`.
- A text grid is rows of characters, each a key in `palette.json`, with `.` transparent.
- `manifest.json` maps each frame to one source: `{"grid": "sprites/pot_m.txt"}`, `{"vendor": "<file>"}`, or `{"compose": [["<file>", ...], ...]}` for a building assembled from vendor tiles.

**Art sources:** World tiles, buildings, decorations and the hero come from Kenney's Tiny Town pack (16 by 16, CC0, `https://kenney.nl/assets/tiny-town`), unzipped into `frontend/art/vendor/tiny-town/`. If the download cannot be automated, stop and ask the owner to download it. Use no other source. Pots, the cover, plants and markers are always drawn as text grids, viewed from above. `palette.json` holds at most 16 colours sampled from the pack so both sources match. A frame the pack cannot supply is drawn as a text grid.

- [ ] **Step 1:** Write `scripts/build-sprites.test.mjs`:

```js
test("parseGrid maps palette keys to pixels", () => {
  const g = parseGrid("a.\n.a", { a: "#ff0000" });
  expect([g.w, g.h]).toEqual([2, 2]);
  expect([...g.rgba.slice(0, 8)]).toEqual([255, 0, 0, 255, 0, 0, 0, 0]);
});
test("parseGrid rejects ragged rows and unknown keys", () => { ... });   // both throw
test("atlas holds every required frame at the right size", () => {
  for (const name of REQUIRED_FRAMES) expect(atlas.frames[name]).toBeDefined();
  expect(atlas.frames.cottage.frame).toMatchObject({ w: 80, h: 64 });
  expect(atlas.frames.pot_m.frame).toMatchObject({ w: 16, h: 16 });
});
test("no two frames overlap", () => { ... });
```

- [ ] **Step 2:** Run `docker exec frontend npx vitest run scripts/build-sprites.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Fetch the pack, write `LICENSES.txt`, and implement `parseGrid`, `loadFrame` and `packFrames` in `build-sprites.mjs`.
- [ ] **Step 4:** Draw the text grids and fill `manifest.json`. The four stages of each plant category must be tellable apart at a glance, and `dormant` must read as bare or brown.
- [ ] **Step 5:** Run `docker exec frontend npm run sprites`, then the tests. Expected: PASS.
- [ ] **Step 6:** Open `frontend/public/assets/sprites.png` and look at it. Fix any frame that is unreadable at 3x scale.
- [ ] **Step 7:** Commit: `feat: sprite pipeline and stage 1 art`.

### Task 11: Frontend foundation

**Files:** Create `frontend/src/api/types.ts`, `frontend/src/api/client.ts`, `frontend/src/sprites/Sprite.tsx`, `frontend/src/sprites/Sprite.test.tsx`, `frontend/src/test/handlers.ts`. Modify `frontend/src/App.tsx`, `frontend/src/App.test.tsx`, `frontend/src/main.tsx`, `frontend/src/test/setup.ts`.

**Interfaces:**
- Consumes: every route from Tasks 4, 7, 8 and 9, and `atlas.json`.
- Produces in `types.ts`: `Garden`, `Area`, `Pot`, `Plant`, `CareProfile`, `Quest`, `TodayOut`, `ActionOut`, `HistoryEntry`, `FarmOut`, `CatalogueItem`, `Decoration`, `Place`, mirroring the backend JSON field for field, in snake_case.
- Produces in `client.ts`: `api.getGarden`, `createGarden`, `geocode`, `createArea`, `updateArea`, `deleteArea`, `createPot`, `updatePot`, `deletePot`, `addPlant`, `updatePlant`, `removePlant`, `getProfile`, `updateProfile`, `getToday`, `waterPot`, `completeQuest`, `uploadPhoto`, `getHistory`, `getFarm`, `buyItem`, `placeDecoration`, `storeDecoration`. Each returns the parsed body or throws `ApiError {status, detail}`.
- Produces `<Sprite name: string, scale?: number />`: a `div` sized to the frame times `scale`, with `sprites.png` as its background and `image-rendering: pixelated`.
- Produces query keys `['garden']`, `['today']`, `['farm']`, `['history', potId]`, `['profile', id]`. Any mutation that can change coins or quests invalidates `['today']` and `['farm']`.
- Produces the app shell: header with the garden name and coin count, bottom nav `Garden` (`/`), `Farm` (`/farm`), `Setup` (`/setup`). When `GET /api/garden` is 404, every route redirects to `/setup`.
- Produces `handlers.ts`: MSW handlers returning a fixed demo garden for every route, reused by later tests.

- [ ] **Step 1:** Write tests: `Sprite.test.tsx` (the `pot_m` sprite at scale 3 is 48 by 48 and its background position matches the atlas frame) and, in `App.test.tsx`, `redirects to setup when there is no garden` and `shows the coin count from today`.
- [ ] **Step 2:** Run `docker exec frontend npx vitest run src/sprites src/App.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement the types, client, `Sprite`, MSW setup and shell.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: frontend api client, sprites and app shell`.

### Task 12: Setup screens

**Files:** Create `frontend/src/setup/{SetupPage,GardenForm,AreaEditor,PotEditor,ProfileEditor}.tsx` and `frontend/src/setup/SetupPage.test.tsx`. Modify `frontend/src/App.tsx`.

**Interfaces:**
- Consumes: `api`, `Sprite`, types (Task 11).
- Produces `/setup` with three parts on one page:
  - **Garden.** Shown alone until a garden exists. A name field and a place search box. Typing searches `geocode`, and picking a result sets latitude, longitude and timezone. Button: `Create garden`.
  - **Areas.** A list with name, width, depth, sun direction and a `Rain reaches it` checkbox. Button: `Add area`.
  - **Area grid.** One cell per foot. Tapping an empty cell adds a pot after a size choice. Tapping a pot opens `PotEditor`: size, `Move` (then tap a free cell), `Delete pot`, the plant list, and `Add plant` with name, optional variety and stage. Each plant has a stage select and `Remove`, which asks `Died` or `Removed`.
- After a plant is added, its profile summary shows the watering interval and three limits. A profile with `needs_review` shows the badge `Check these numbers` and opens `ProfileEditor`.
- Stage labels: `Seedling`, `Growing`, `Flowering or fruiting`, `Dormant`.
- API errors show their `detail` text inline next to the control that caused them.

- [ ] **Step 1:** Write `SetupPage.test.tsx` with MSW: `creating a garden from a place search posts its coordinates`, `tapping an empty cell adds a pot there`, `adding a plant shows its profile summary`, `a profile that needs review shows the badge`, `a rejected area resize shows the server message`.
- [ ] **Step 2:** Run `docker exec frontend npx vitest run src/setup`. Expected: FAIL.
- [ ] **Step 3:** Implement the five components.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: garden setup screens`.

### Task 13: Garden mode

**Files:** Create `frontend/src/garden/{GardenPage,WeatherBar,AreaMap,QuestList,PotSheet}.tsx` and `frontend/src/garden/GardenPage.test.tsx`. Modify `frontend/src/App.tsx`.

**Interfaces:**
- Consumes: `api`, `Sprite`, `TodayOut`, `ActionOut` (Task 11).
- Produces `/`, matching the spec's garden mode sketch:
  - **WeatherBar:** today's high and low, the headline if any, the coin count. With no weather: `Weather unavailable`.
  - **Area tabs**, one per area.
  - **AreaMap:** a grid of `tile_balcony` cells with a `tile_railing` row on top. Cell size is `clamp(floor(containerWidth / width_ft), 40, 64)` pixels, and the map scrolls sideways when wider than the screen. Each pot is a button showing its pot sprite, the first plant's `plant_{category}_{stage}` sprite, the `cover` sprite when sheltered, and one marker: the open quest's marker, else `mark_rest` when `rest_reason` is set.
  - **QuestList:** today's quests under the map, open first. Tapping one selects its area tab and opens that pot's sheet.
  - **PotSheet**, a bottom sheet: plant names and stages, the rest reason if any, `Watered` and `Soil still wet`, a button per open non-water quest (`Sheltered it`, `Brought it out`, `Looks good`, `Something's off`), a note field sent with the next action, `Add photo` (`<input type="file" accept="image/*" capture="environment">`, uploaded to the log the last action returned), a stage select per plant, a `Sheltered` toggle, and the last 10 history entries.
- Every action button is disabled while its request is pending. The returned `message` appears as a toast for 4 seconds.

- [ ] **Step 1:** Write `GardenPage.test.tsx` with MSW: `shows a water marker on a pot with an open water quest`, `shows the rest marker and reason`, `Watered posts the answer and toasts the server message`, `the button is disabled while the request is pending`, `tapping a quest opens its pot sheet`, `Something's off sends the typed note`, `shows Weather unavailable when weather is null`.
- [ ] **Step 2:** Run `docker exec frontend npx vitest run src/garden`. Expected: FAIL.
- [ ] **Step 3:** Implement the five components.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: garden mode tap map and pot sheet`.

### Task 14: Farm mode

**Files:** Create `frontend/src/farm/{FarmPage,ShopPanel,ShedPanel,PlantCard}.tsx`, `frontend/src/farm/{game,FarmScene,bridge,grid}.ts`, `frontend/src/farm/grid.test.ts`, `frontend/src/farm/FarmPage.test.tsx`. Modify `frontend/src/App.tsx`, `frontend/package.json` (add `phaser`).

**Interfaces:**
- Consumes: `api`, `FarmOut`, `atlas.json` (Tasks 10 and 11).
- Produces in `grid.ts`, all pure:

```ts
type Point = { x: number; y: number }
type Interaction = { kind: "plant"; potId: number } | { kind: "shop" } | { kind: "shed" }
function blockedTiles(farm: FarmOut): Set<string>          // keys "x,y": non-walkable tiles, pot tiles, non-walkable decorations
function findPath(farm: FarmOut, blocked: Set<string>, from: Point, to: Point): Point[] | null   // BFS, 4 neighbours, excludes `from`
function interactionAt(farm: FarmOut, at: Point): Interaction | null   // on a shop or shed door, or next to a pot
function freeForDecoration(farm: FarmOut, at: Point): boolean
```

- Produces `bridge.ts`: a typed emitter. Scene to React: `interact` (`Interaction | null`) and `tile-tap` (`Point`). React to scene: `set-farm` (`FarmOut`) and `set-place-mode` (`boolean`).
- Produces `/farm`: a full-height Phaser canvas with React overlays.

**Scene behaviour:** Use only images, sprites from the atlas, tweens, the camera, and keyboard and pointer input. No physics and no tilemap class, to keep clear of API differences between Phaser 3 examples and Phaser 4. Check the Phaser 4 documentation for every call.

- Draw `layout.rows` as tile images. Draw buildings as single frames at their rects. Draw pots, plants and covers at their tiles, and placed decorations at theirs.
- The hero starts at `spawn` and moves one tile per 120 ms tween. Arrow keys and WASD step while held. A tap on a walkable tile walks `findPath`. A tap on a blocked tile walks to the nearest walkable neighbour.
- The hero uses the two frames of its facing direction, alternating per step.
- The camera follows the hero with integer zoom `max(2, floor(min(viewWidth, viewHeight) / 192))`. The game uses Phaser's resize scale mode.
- After each step the scene emits `interact` with `interactionAt`.
- In place mode, a tap emits `tile-tap` and does not move the hero. Tiles where `freeForDecoration` is true are tinted.

**Overlays:** `PlantCard` for a plant interaction shows name, stage, last care and any open quest titles, with no buttons. `ShopPanel` lists the catalogue with price and a `Buy` button, disabled below the price. `ShedPanel` lists owned decorations with `Place` (enters place mode, and the next `tile-tap` calls `placeDecoration`) or `Put away`. A server 409 shows its `detail`.

- [ ] **Step 1:** Write `grid.test.ts` against a small hand-written `FarmOut`: `walks around a fence`, `returns null when the target is walled in`, `pot tiles block`, `a stepping stone does not block`, `standing on the shop door gives a shop interaction`, `standing next to a pot gives that pot`, `freeForDecoration rejects path, yard, door and occupied tiles`.
- [ ] **Step 2:** Write `FarmPage.test.tsx` with Phaser mocked out and the bridge driven by hand: `a shop interaction opens the shop`, `Buy is disabled when coins are short`, `placing sends the tapped tile`, `a rejected placement shows That spot is taken.`
- [ ] **Step 3:** Run `docker exec frontend npx vitest run src/farm`. Expected: FAIL.
- [ ] **Step 4:** Run `docker exec frontend npm install phaser`, then implement `grid.ts`, `bridge.ts`, the scene and the overlays.
- [ ] **Step 5:** Run the tests. Expected: PASS.
- [ ] **Step 6:** Open `http://localhost:5173/farm` in a browser. Walk with the keyboard to the shop and shed, tap to walk, and confirm the hero cannot cross fences, trees, buildings or pots.
- [ ] **Step 7:** Commit: `feat: walkable farm with shop and decorations`.

### Task 15: Seed data and end-to-end check

**Files:** Create `backend/app/dev/seed.py`. Modify `IMPLEMENTATION_LOG.md`.

**Interfaces:**
- Produces `docker exec backend poetry run python -m app.dev.seed`: creates a garden named `Demo garden` at 40.0, -100.0 in `America/Chicago`, two areas (`East balcony` 10 by 3, SE, rain does not reach; `West balcony` 9 by 9, SW, rain reaches), six pots and seven plants across all six categories and all four stages, with profiles inserted directly and no API call. It refuses to run when a garden already exists.

- [ ] **Step 1:** Run the seed against an empty database. Run both full suites: `docker exec backend poetry run pytest -q` and `docker exec frontend npx vitest run`. Expected: PASS.
- [ ] **Step 2:** In a browser at 390 by 844, open `http://localhost:5173`. Confirm quests appear, complete a Water quest with each answer on different pots, complete the Look in quest with `Something's off` plus a note and a photo, and confirm the coin count rises by the stated rewards.
- [ ] **Step 3:** Water a pot that shows the rest marker. Confirm the moist message and no coins.
- [ ] **Step 4:** At 1440 by 900, open `/farm`. Buy a decoration, place it, put it away, and confirm the plants and their stages match garden mode. Repeat the walk at 390 by 844 using taps only.
- [ ] **Step 5:** Set `WEATHER_BASE_URL=http://127.0.0.1:9` in `.env`, run `docker compose up -d backend`, delete the `weather_day` rows, and reload garden mode. Confirm it loads with `Weather unavailable` and still shows Water and Look in quests. Restore the setting afterwards.
- [ ] **Step 6:** Reset the database, then run setup by hand with a real `ANTHROPIC_API_KEY` in `.env`, adding one plant. Confirm a sensible profile comes back. Remove the key, add another plant, and confirm the `Check these numbers` badge.
- [ ] **Step 7:** Record in `IMPLEMENTATION_LOG.md` what was verified, anything that failed, and how to start the stack. Commit: `chore: demo seed and stage 1 verification`.
