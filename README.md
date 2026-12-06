# Garden Game

A small cozy game that turns looking after real potted plants into daily quests. It runs on a laptop in Docker and is played in the laptop's browser or on phones on the same Wi-Fi.

## Run it

1. Copy `.env.example` to `.env`. Add `LAN_HOSTS` with this laptop's name on the home network, then any private addresses phones use, for example `LAN_HOSTS=my-laptop.local,192.168.1.20`. On a Mac the name is in System Settings, General, Sharing, under Local hostname. Only `.local` names and private IPv4 addresses (10.x, 172.16-31.x, 192.168.x) are used; the first usable one is the phone address.
2. `docker compose up -d`. The backend migrates the database on start.
3. Open `http://localhost:5180` on the laptop. No sign-in is needed there.

After changing `LAN_HOSTS`, recreate both services so the backend reads the new value and remakes the certificate before the frontend starts: `docker compose up -d --force-recreate backend frontend`. (`docker compose restart` keeps the old environment.)

## Phones

Phones use `https://<first LAN_HOSTS name>:5181`, HTTPS only. The certificate comes from a local certificate authority (CA) the backend makes on its first start. The CA's key stays in the backend's own `local_ca` volume. Only the server certificate, its key and the laptop secret are shared with the frontend, in `local_tls`. None of it is committed. The CA is limited to `.local` names and private addresses on phones that honour certificate name constraints, as current iPhones and Android phones do.

A phone must get the CA from the laptop, never over the network: before it trusts anything, it could not tell the real CA from a swapped one. In Setup on the laptop, open Phones and tap "Set up a new phone". A sheet walks through three steps:

1. **Certificate.** Download the iPhone or iPad profile or the Android certificate on the laptop. Send it to the phone by AirDrop, Nearby Share or a cable, then install it.
   - iPhone: Settings, Profile Downloaded, Install.
   - Android: Settings, search "CA certificate", Install a certificate, CA certificate.
2. **Check.** Before trusting it, compare the SHA-256 fingerprint the phone shows for Garden Game local CA with the sixteen groups in the sheet (iPhone: General, VPN and Device Management, the profile, More Details). If they differ, remove it and stop. If they match, on iPhone turn on Garden Game local CA in General, About, Certificate Trust Settings.
3. **Pair.** Scan the QR code: it opens the secure address and pairs the phone in one step. Typing the 6-digit code also works. A phone that already trusts the CA can go straight to this step.

On a paired phone, Setup's Phones panel only says the phone is paired and lists the paired devices. Removing a device is done on the laptop.

A phone stays paired for 400 days, or until it is removed in the Phones panel.

To play full screen, add the secure address to the home screen (iPhone: Share, Add to Home Screen; Android: Install app). An iPhone keeps a home screen app's cookies apart from Safari's, so the app opens on the pairing screen once: make a new code on the laptop and type it there.

The laptop boundary relies on port 5180 being published on the laptop's loopback only. Use Docker Desktop, or Docker Engine 28 or later.

### Replacing the CA

The CA lasts ten years, and the backend logs a warning six months before it ends.

1. Stop the stack.
2. Remove the `local_ca` volume with `docker volume rm` (Compose prefixes its name with the project name).
3. Start the stack again with `docker compose up -d`. The backend makes a new CA and a new server certificate, and the frontend picks the certificate up.
4. On each phone, remove the old Garden Game profile or certificate, then trust the new one as above.

## If the upgrade says two gardens exist

A save from before one garden was enforced may hold two (a double tap at first run). The upgrade keeps both, and the game uses the one with the lower id. To keep one:

1. Back up: `docker exec stardew-garden-postgres-1 pg_dump -U garden garden > garden-backup.sql`.
2. Look at both: `docker exec -it stardew-garden-postgres-1 psql -U garden garden -c "SELECT id, name, coins FROM gardens"`, then count each one's areas and care log rows by `garden_id`.
3. Choose which to keep. Move anything worth keeping from the other by updating its `garden_id`, then delete the other garden's rows: quests, care logs, owned decorations, its areas' pots and plants, its areas, then the garden.
4. Enforce one garden: `CREATE UNIQUE INDEX uq_gardens_one ON gardens ((true));`
5. Check: `docker exec backend poetry run alembic check` reports no differences.

## Tests

- Backend: `docker exec backend flock /tmp/pytest.lock poetry run pytest -q`
- Frontend: `docker exec frontend npx vitest run` and `docker exec frontend npx tsc`
- PR checks: `.github/workflows/checks.yml` runs on every pull request and on pushes to main. The frontend job runs `tsc -b`, vitest (including the render budget and filename case-collision tests) and `vite build`. The backend job runs `alembic upgrade head` on an empty Postgres 16 database, then pytest. Both jobs run in parallel with npm and poetry caches, and need no secrets.

More: `docs/superpowers/specs/2026-11-18-garden-game-design.md` (design) and `IMPLEMENTATION_LOG.md` (what was built, in order).
