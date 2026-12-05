# Production-grade review standard

Every pull request is reviewed against this list before the owner merges it. Report findings only. Each finding gives:
- **severity:** Critical (must fix before merge), Important (should fix before merge), or Minor (can follow);
- **location:** file and line;
- **what is wrong**, and a concrete failure scenario or cost;
- **the fix**, in a sentence.

Confirm every finding against the code; do not guess. If an area is clean, say so in one line.

## 1. Security

- **Injection:** SQL, command, path traversal (uploads and media paths), and HTML or script in anything rendered from user, catalogue or online data.
- **Outside data:** iNaturalist, Wikipedia, Open-Meteo and Kew responses are untrusted. Look for validation, size limits, timeouts and safe failure.
- **Uploads:** type sniffing versus extension, size caps, stored filenames, served content types, and path escapes.
- **Secrets and personal data:** none in code, logs, tests, fixtures or the git history. The `.env` and `.factory/secrets` handling. Nothing personal in User-Agent strings or requests.
- **The API surface:** there is no auth by design (a single-user local app). Check what is exposed when it runs on a home network: CORS, CSRF on state-changing routes, and destructive endpoints. Say what a hostile device on the same Wi-Fi could do.
- **Dependencies:** known-vulnerable or unpinned versions, and anything loaded from a CDN at runtime.
- **Frontend:** `dangerouslySetInnerHTML`, `eval`, unsafe URL handling, and what is stored in localStorage.

## 2. Complexity

- Functions or components that are too long or nested too deeply. Cyclomatic hotspots. God modules mixing several concerns.
- **Shallow modules:** interfaces nearly as big as their implementations, and pass-through layers. **Deep modules done well** are fine.
- Duplicated logic that should live in one place (DRY), and premature abstractions with one caller (YAGNI).
- Name the 5 to 10 worst hotspots, with measured line counts, and a refactor for each that keeps behaviour.

## 3. Comments

- **Remove:** comments that restate the code, stale comments that contradict it, commented-out code, TODO or FIXME without an owner, and docstrings for obvious things.
- **Add only where the why is not obvious:** an invariant, a browser quirk, a race.
- The owner's rule (`~/.claude/CLAUDE.md`) is no "AI slop": no extra comments a senior engineer would not write.

## 4. Implicit state machines

- Behaviour driven by combinations of booleans or flags that really form a state machine: camera modes, edit and place modes, drag phases, sheet snap states, hero animation, quest status, weather transitions, audio engine states, loading and error states. Each is error-prone when states can combine illegally.
- For each, list the states and transitions, the illegal combinations the current code allows, and whether an explicit discriminated union or reducer would make it safer. Point at real bugs this causes or could cause.

## 5. Dead code and leftovers

- **Unused:** exports, components, files, routes, CSS, dependencies and feature flags.
- **Retired but still present:** the Phaser farm, the flat garden and setup editors, the balcony AreaScene, the AI care-profile writer and the anthropic SDK. The owner was told these stay until he agrees to remove them. List them as one decision for him, with what removing each would delete, not as defects.
- **Debug leftovers:** test-only shims in production code, console logs.

## 6. Correctness and robustness

- Races (async SQLAlchemy sessions, concurrent requests, React effects and stale closures), error handling that hides failures, swallowed exceptions, and missing transaction boundaries.
- Migrations: reversible or guarded, safe on existing data.
- Resource leaks: three.js geometries, materials, textures and render targets not disposed; event listeners, timers and audio nodes not cleaned up; WebGL context loss.
- Performance traps: per-frame allocations, unbounded caches, N+1 queries.

## 7. Tests

- Behaviour without tests, tests that would pass if the code were broken, tests coupled to implementation details, flaky timing, and over-mocking.
- Missing coverage for the risky paths found above.

## 8. Consistency and conventions

- Style that differs from the surrounding code, type casts used to silence the checker, defensive checks that are abnormal for the area, and single-use variables (the owner's rules).
- Naming, file layout, and the API contract shared between backend schemas and frontend types: drift or duplication.

## 9. Operability

- Logging at the critical points with consistent prefixes (the owner's rule); no noisy or sensitive logs.
- Docker, compose, start-up and migrate-on-start; config through environment variables; reproducible builds (lock files).
- IMPLEMENTATION_LOG.md and the design doc accurate for what was built.

## Output

A ranked list: Critical, then Important, then Minor. Then a short section "Decisions for the owner": anything that is a product or deletion choice rather than a defect.
