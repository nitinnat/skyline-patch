# Switching the running game to the built stack

For a game that was started before the built game became the default and was never recreated: its frontend is the Vite dev server over the mounted source tree, its backend runs `uvicorn --reload` over a mounted `backend/`, and nothing the static server adds (content security policy, framing and permissions headers, read-only root) is live. `bin/check-stack` says so. This runbook moves that game onto `docker-compose.yml` alone, on the same Compose project and the same volumes, and starts the separate development stack that tests and agents then use.

Run every command from the game's checkout, on `main` with this file in it, as the person who controls Docker on the laptop. Run the steps in order and stop at the first one whose output differs from what is expected. Nothing here removes a volume; no step uses `down`, `rm -v` or `prune`.

## What was rehearsed, and the downtime to expect

The whole sequence was rehearsed on a throwaway project with its own volumes and loopback ports, holding a restored copy of a real backup: the old shape, the switch, the stack check, a write-blocked page load, the rollback and the switch again.

| Step | Measured | Game reachable |
| --- | --- | --- |
| Build (step 4) | 73 s from a cold builder, 1 s when cached | yes |
| Stop, back up (steps 5 and 6) | a few seconds | no |
| Start (step 7) | 15 s until `/api/health` answered again | no |
| Rollback, if needed | 20 s | no |
| Development stack (step 11) | 32 s | yes |

Expect the game to be away for about 30 seconds, and allow two minutes. The build runs before anything is stopped. An open browser tab keeps showing the old page until it is reloaded.

## What changes for the owner

- **Addresses stay the same.** The laptop uses `http://localhost:5180`; phones use the same `https://` address on port 5181. Reload the tab once after the switch.
- **Phones stay paired.** The certificate authority, the server certificate and the list of paired devices are in volumes and tables the switch does not touch.
- **The game stops following the checkout.** Until now a merge or a branch switch in the checkout changed the running game at once. Afterwards the game changes only when someone runs `docker compose up -d --build`, which takes it away for about 15 seconds. Someone has to decide when that happens after merges (for example once a day, or after each batch).
- **Port 5181 is offered on the same networks as before.** It is published on every network the laptop joins unless `LAN_BIND` is set in `.env`; what answers there is now the hardened server rather than the dev server. Narrowing it to the home network is the separate choice the README describes.
- **Container names change.** The game's containers become `<project>-backend-1` and `<project>-frontend-1`; reach them with `docker compose exec backend ...` from the checkout. `docker exec backend ...` and `docker exec frontend ...` stop working, on purpose: see step 12.
- **A second, demo copy of the game** runs at `http://127.0.0.1:5190` from the development stack, on the laptop only, with its own empty garden. Open it by that address, or with `bin/open-game --dev`, and not as `localhost:5190`: a browser sends every `localhost` cookie to every `localhost` port, and the development stack should be sent none of the game's.

## Steps

### 1. See what is running

```
docker compose config --format json | jq -r .name
docker compose ps --format '{{.Name}} {{.Status}}'
docker ps -a --filter label=com.docker.compose.project="$(docker compose config --format json | jq -r .name)" --format '{{.Names}} {{.Status}}'
bin/check-stack
```

Expected: the project name the game has always had; three running containers (`frontend`, `backend` and `<project>-postgres-1`); `bin/check-stack` prints `Target: Compose project <project>, database garden, volumes <project>_postgres_data and <project>_media`, then about thirteen `DIFFERS:` lines (other configuration, source mounts, `--reload`, the dev server, writable root, capabilities, both ports answering without the two headers) and exits 1.

The third command also lists stopped containers that carry the project's label. Anything besides the three above is a leftover (a hand-made test container, for example); remove each one you know to be yours with `docker rm <name>` before going on, so nothing ambiguous is left under the game's name.

If `bin/check-stack` already ends with `is the built stack`, the game was switched earlier: skip to step 11.

Rollback: none needed; nothing was changed.

### 2. Make sure nobody is using the old containers

Tell the owner the game will be away for a minute. Stop every agent and script that runs `docker exec frontend ...` or `docker exec backend ...`, and wait for running ones to finish: step 7 removes those two containers and everything in their `/tmp`.

```
docker top frontend -o pid,args | grep -cE 'vitest|vite (build|preview)|tsc' || true
docker top backend -o pid,args | grep -c pytest || true
```

Expected: `0` and `0`.

Rollback: none needed.

### 3. Note the volumes and the phone port

```
project=$(docker compose config --format json | jq -r .name)
docker volume ls -q --filter label=com.docker.compose.project="$project" | xargs docker volume inspect -f '{{.Name}} {{.CreatedAt}}' | tee /tmp/volumes-before.txt
docker compose exec -T frontend ls /secrets
```

Expected: five volumes (`_frontend_node_modules`, `_local_ca`, `_local_tls`, `_media`, `_postgres_data`) with their creation times, then `ingress-secret`, `server.crt` and `server.key`.

- All three files there: leave `.env` alone. Phones keep reaching port 5181 as before.
- No `server.crt`: no phone can be using the game. Add `LAN_BIND=127.0.0.1` to `.env` so port 5181 stays on the laptop.

Rollback: remove the `LAN_BIND` line if you added it.

### 4. Build, with the old game still running

```
docker compose build
```

Expected: ends with `backend  Built` and `frontend  Built`, in one to two minutes. The game keeps running: its containers hold their old images by id.

If it fails: nothing is running differently. Read the error, fix it, build again. Do not go on without a finished build.

Rollback: none needed.

### 5. Stop the old game, keeping every volume

```
docker compose stop frontend backend
```

Expected: `Container frontend  Stopped` and `Container backend  Stopped`. The database keeps running. The game is away from here on.

Rollback: `docker compose start backend frontend` brings the old game back as it was, in about ten seconds.

### 6. Back up the garden as it stands, and check the archive

```
bin/backup
archive=$(ls -t backups/"$project"-2*.tar | head -n 1)
check=$(mktemp -d) && tar -C "$check" -xf "$archive" && jq '{alembic_revision, counts}' "$check/manifest.json"
for part in garden.dump media.tar; do
  [[ $(shasum -a 256 "$check/$part" | cut -d' ' -f1) == "$(jq -r --arg part "$part" '.sha256[$part]' "$check/manifest.json")" ]] && echo "$part matches"
done
rm -rf "$check"
```

Expected: `Target: Compose project <project>, ...`, then the archive's path with its size and counts; the manifest's revision and counts; `garden.dump matches` and `media.tar matches`. Copy the archive to a folder outside the checkout as well.

If `bin/backup` fails or a part does not match: do not go on. Run the rollback of step 5, then look into the backup with the game running again.

Rollback: as step 5.

### 7. Start the built game

```
docker compose up -d
docker compose ps --format '{{.Name}} {{.Status}} {{.Ports}}'
```

Expected: the database container is left running (its settings did not change), `backend` and `frontend` are recreated, and within about 15 seconds:

```
<project>-backend-1 Up ... (healthy)
<project>-frontend-1 Up ... 127.0.0.1:5180->5173/tcp, 0.0.0.0:5181->5174/tcp, [::]:5181->5174/tcp
<project>-postgres-1 Up ... (healthy) 5432/tcp
```

With `LAN_BIND` set, port 5181 shows that address instead of `0.0.0.0`.

If the backend does not become healthy: `docker compose logs --tail 50 backend` says why. Go to "Rolling back".

### 8. Migrations

Nothing to run. The backend's start command applies every pending migration (`alembic upgrade head`) before it serves, and step 7 just started it.

```
docker compose exec -T backend poetry run alembic current
```

Expected: one line, `<revision> (head)`. At the rehearsal the database and the code were both at `0024`, so nothing was applied. If migrations have merged since, this is where they are applied, and the line names the newest of them.

If it shows a revision without `(head)`, or the backend exited during the upgrade: the migration failed, and Postgres rolled its transaction back, so the database is still at the revision before it. The rollback stack would run the same migration, so first put the checkout back on the commit before that migration, then go to "Rolling back".

### 9. Run the stack check

```
bin/check-stack
```

Expected: the `Target:` line, then `The running game (<project>) is the built stack, at schema revision <revision>.` and exit status 0.

If it prints any `DIFFERS:` line: each line names what to fix. A line about a container made from other settings, or about an older image, clears with `docker compose up -d --build`. If a line remains that you cannot explain, go to "Rolling back".

### 10. Check the game itself

Headers on both ports, and the same volumes as before:

```
curl -sI http://localhost:5180/ | grep -iE '^(content-security-policy|x-frame-options)'
curl -skI https://localhost:5181/ | grep -iE '^(content-security-policy|x-frame-options)'
curl -s http://localhost:5180/api/health
docker volume ls -q --filter label=com.docker.compose.project="$project" | xargs docker volume inspect -f '{{.Name}} {{.CreatedAt}}' | diff - /tmp/volumes-before.txt && echo "same volumes"
docker compose exec -T postgres psql -U garden -d garden -Atc 'SELECT count(*) FROM plants'
```

Expected: two header lines from each port (`--insecure` only because the certificate names the laptop's network name, not `localhost`; with `LAN_BIND` set, use that address in place of `localhost`), `{"status":"ok"}`, `same volumes`, and the plant count the manifest in step 6 showed.

Then load the page in a headless, muted browser that can read but not write. With Playwright available to Node, save this as a file outside the checkout and run it with `node`:

```js
import { chromium } from 'playwright'

const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] })
const context = await browser.newContext()
await context.route('**/*', (route) => (route.request().method() === 'GET' ? route.continue() : route.abort()))
await context.addInitScript(() => {
  const realFetch = window.fetch
  window.fetch = (input, init = {}) => {
    const method = (init.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    return method === 'GET' ? realFetch(input, init) : Promise.reject(new TypeError('write blocked'))
  }
  navigator.sendBeacon = () => false
})
const page = await context.newPage()
const violations = []
const refused = []
page.on('console', (message) => /content security policy/i.test(message.text()) && violations.push(message.text()))
page.on('response', (response) => response.status() >= 400 && refused.push(`${response.status()} ${new URL(response.url()).pathname}`))
const response = await page.goto('http://localhost:5180/', { waitUntil: 'load' })
await page.waitForTimeout(12000)
console.log({ status: response.status(), canvases: await page.locator('canvas').count(), violations, refused })
await browser.close()
```

Expected: `{ status: 200, canvases: 1, violations: [], refused: [] }`. It takes no screenshot, since the page shows the real garden.

Last, ask the owner to reload `http://localhost:5180` and to open the game on a paired phone: both show the garden, and the phone is not asked to pair again.

If the page does not load, shows a content security policy violation or a refused request, or the phone has lost its pairing: go to "Rolling back".

### 11. Start the development stack

```
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
docker ps --filter label=com.docker.compose.project=garden-dev --format '{{.Names}} {{.Status}} {{.Ports}}'
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5190/
docker exec garden-dev-backend poetry run python -m app.dev.seed
```

Expected, after about half a minute:

```
garden-dev-frontend Up ... 127.0.0.1:5190->5173/tcp
garden-dev-backend Up ... (healthy)
garden-dev-postgres Up ... (healthy) 5432/tcp
200
```

and `Seeded the demo garden: 2 areas, 6 pots, 7 plants.` It is the Compose project `garden-dev` with volumes named `garden-dev_...`, its own database, no `.env` and nothing published beyond 127.0.0.1. It restarts with Docker, like the game.

If it fails: the game is not affected. `docker compose -f docker-compose.yml -f docker-compose.dev.yml logs --tail 50` says why. A name clash on `garden-dev-...` means a container of that name already exists; look at it with `docker ps -a` before removing anything.

Rollback: `docker compose -f docker-compose.yml -f docker-compose.dev.yml stop`.

### 12. Point tests and agents at the development stack

From here on, nothing but the game runs in the game's containers. They have no source tree, no `npx`, no test tools and a read-only frontend, so the old commands fail there rather than do harm.

| Before | After |
| --- | --- |
| `docker exec frontend ...` | `docker exec garden-dev-frontend ...` |
| `docker exec backend ...` | `docker exec garden-dev-backend ...` |
| `docker exec <project>-postgres-1 psql ... "create database garden_test_<n>"` | `docker exec garden-dev-postgres psql ... "create database garden_test_<n>"` |
| a throwaway Vite server proxied to the real backend | the same, proxied to `garden-dev`'s backend and its demo garden |

Everything else in the test commands stays as it is: `/app` is still the checkout's folder with the packages in `/app/node_modules`, so a throwaway copy still gets its own `node_modules` folder of links to each entry there; `flock /tmp/vitest.lock` and `flock /tmp/pytest.lock` still queue full runs; `TEST_DATABASE_URL` in `garden-dev-backend` points at `garden-dev-postgres`. After a merge that adds a dependency, install it in the development stack (`docker exec garden-dev-frontend npm ci`, `docker exec garden-dev-backend poetry install`); the game gets it from its next build.

The real database is no longer reachable from any container tests run in. Until the laptop credential lands (see below), the game's laptop port still is.

### 13. Afterwards

- Tick the cut-over boxes of the issue that asked for this.
- Keep the volume `<project>_frontend_node_modules` for now: the built game does not use it, but the rollback does. Once the built game has run for a week, it can be removed with the owner's agreement.
- After every later `docker compose up`, run `bin/check-stack`.

## Rolling back

There is no `docker-compose.override.yml` to go back to: it was removed from the repository, it is no longer in the checkout either, and the old backend image would not start today's code, because packages were later installed inside its running container and went away with it. `docs/switch-over-rollback.yml` is the same set-up, built from the checkout:

```
docker compose -f docker-compose.yml -f docs/switch-over-rollback.yml up -d --build
bin/check-stack
```

Expected: containers `backend` and `frontend` again, on the same volumes, in about 20 seconds; the game answers at `http://localhost:5180`; `bin/check-stack` exits 1 with the `DIFFERS:` lines of step 1. The development stack's containers have other names and can stay up.

By how far the switch got:

| Reached | To go back |
| --- | --- |
| Steps 1 to 4 | Nothing to undo. |
| Steps 5 or 6 | `docker compose start backend frontend` |
| Steps 7 to 10 | The two commands above. |
| Steps 11 or 12 | The game needs nothing. Stop the development stack if it is in the way. |

No step writes to the garden except a migration in step 8, and none removes a volume, so going back never needs the archive. If the garden itself is ever found damaged, `bin/restore --replace backups/<archive>.tar` puts step 6's archive back on whichever stack is running; the README's "Back up and restore" covers it.

To go forward again after a rollback: `docker compose up -d --build`, then step 9.

## Other work this touches

- **A laptop credential** (laptop rights no longer rest on reaching port 5180). The switch does not close that gap: any container on the laptop, the development stack's included, can still open the game's laptop port. Once that work is in the game, the laptop's browser needs its one-time pairing step before it shows the garden, so step 10's page load then shows the first-run screen (`canvases: 0`) until that is done; the header checks and `bin/check-stack` are unaffected. If it merges before the switch, do its pairing step right after step 9. Its tests and its host-side command are tried against `garden-dev`, never the game.
- **The backend upgrading its database when it starts or reloads.** On the built stack code only changes when a container starts, and the start command already upgrades first, so the outage that work is about (a merged migration reaching a reloading backend) cannot happen to the game after the switch. It still matters for `garden-dev`, which reloads. `bin/check-stack` reports a database that is not at the code's revision either way. One thing to keep in mind after that work: a backend whose code is older than its database refuses to start, so rolling the checkout back past a migration needs the database put back from the archive too.
- **Open pull requests with migrations.** Whatever is merged when step 7 runs is applied in step 8. Merging one later means `docker compose up -d --build` again.
