# Garden Game

A small cozy game that turns looking after real potted plants into daily quests. It runs on a laptop in Docker and is played in the laptop's browser or on phones on the same Wi-Fi.

## Run it

1. Copy `.env.example` to `.env`. Set `LAN_HOSTS` to this laptop's name on the home network, then any private addresses phones use, for example `LAN_HOSTS=my-laptop.local,192.168.1.20`. On a Mac the name is in System Settings, General, Sharing, under Local hostname.
2. `docker compose up -d`. The backend migrates the database on start.
3. Open `http://localhost:5180` on the laptop. No sign-in is needed there.

## Phones

Phones use `https://<first LAN_HOSTS name>:5181`. Port 5181 is HTTPS only, with a certificate from a local certificate authority the backend makes on its first start. The authority, the certificate and their keys live in the `local_tls` Docker volume and are never committed. The authority can only vouch for `.local` names and private addresses.

On the laptop, open Setup. The Phones panel shows a QR code for the phone address and the certificate install steps:

- **iPhone or iPad:** download the profile (or AirDrop it from the laptop). In Settings, tap Profile Downloaded, then Install. Then go to General, About, Certificate Trust Settings and turn on Garden Game local CA.
- **Android:** download the certificate. In Settings, search for "CA certificate", choose Install a certificate, then CA certificate, and pick the file.

Compare the fingerprint the phone shows with the one in the Phones panel. Then open the address again: it now shows as secure. Tap "Pair a phone" on the laptop and enter the 6-digit code on the phone. The phone stays paired for 400 days, or until it is removed in the Phones panel.

After changing `LAN_HOSTS`, restart both services (`docker compose restart backend frontend`) so the certificate is remade and served.

The laptop boundary relies on port 5180 being published on the laptop's loopback only. Use Docker Desktop, or Docker Engine 28 or later.

## Tests

- Backend: `docker exec backend flock /tmp/pytest.lock poetry run pytest -q`
- Frontend: `docker exec frontend npx vitest run` and `docker exec frontend npx tsc`

More: `docs/superpowers/specs/2026-11-18-garden-game-design.md` (design) and `IMPLEMENTATION_LOG.md` (what was built, in order).
