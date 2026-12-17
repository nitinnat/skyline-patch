<p align="center">
  <img src="frontend/public/icons/icon-192.png" width="112" alt="Skyline Patch icon"/>
</p>

<h1 align="center">Skyline Patch</h1>

<p align="center"><b>A cozy 3D garden game where the quests are your real plants.</b></p>

<p align="center">
  <a href="https://github.com/nitinnat/skyline-patch/actions/workflows/checks.yml"><img src="https://github.com/nitinnat/skyline-patch/actions/workflows/checks.yml/badge.svg" alt="checks"/></a>
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white" alt="React 19"/>
  <img src="https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white" alt="TypeScript"/>
  <img src="https://img.shields.io/badge/three.js-0.187-000000?logo=threedotjs&logoColor=white" alt="three.js"/>
  <img src="https://img.shields.io/badge/FastAPI-0.165-009688?logo=fastapi&logoColor=white" alt="FastAPI"/>
  <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL 16"/>
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white" alt="Docker Compose"/>
  <img src="https://img.shields.io/badge/self--hosted-single%20player-5B8C51" alt="Self-hosted, single player"/>
</p>

<p align="center">
  <a href="docs/launch.mp4"><img src="docs/screenshots/launch.gif" width="720" alt="Skyline Patch launch video: a real frost forecast becomes the morning's quest, the farm turns through the seasons, right-click to plant, an almanac from your own weather"/></a>
  <br/><sub><a href="docs/launch.mp4">▶ Watch the launch video with sound</a></sub>
</p>

<p align="center">
  <a href="#what-it-is">What it is</a> ·
  <a href="#features">Features</a> ·
  <a href="#built-with">Built with</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#owners-guide">Owner's guide</a>
</p>

## What it is

Skyline Patch turns looking after real potted plants into a daily game. You lay out your balconies and pots once; from then on the game reads the real forecast for your garden and hands you the day's jobs: water what is due, bring pots in before a frost, move them out of a gale. You do the job outside, tap it done, and earn coins to grow a small world around your garden.

It is self-hosted. It runs on a laptop in Docker and is played in the laptop's browser or on phones on the same Wi-Fi. Nothing about your garden leaves the house.

## Features

<table>
<tr>
<td width="33%" valign="top"><img src="docs/screenshots/features/round.jpg" alt="Today's jobs beside the farm"/><br/><b>The daily round.</b> Real care quests from each plant's profile, pot, sun, watering history and the forecast. "Start my round" walks you through them.</td>
<td width="33%" valign="top"><img src="docs/screenshots/features/weather.jpg" alt="Weather and moon panel"/><br/><b>Real weather and seasons.</b> Frost and gale warnings become shelter quests for exactly the plants that cannot take them. The real moon and seasons light the farm.</td>
<td width="33%" valign="top"><img src="docs/screenshots/features/wildlife.jpg" alt="Field guide of visitors"/><br/><b>Wildlife.</b> Butterflies come to their real host plants, broods grow on real degree-days, and birds, fireflies, bats and small visitors keep their sourced months.</td>
</tr>
<tr>
<td valign="top"><img src="docs/screenshots/features/projects.jpg" alt="Garden projects"/><br/><b>Projects and landmarks.</b> Seasonal goals completed by what really happens in the garden, each leaving an authored landmark on the farm. Nothing fails; it waits for next season.</td>
<td valign="top"><img src="docs/screenshots/features/larder.jpg" alt="Cottage larder and recipe book"/><br/><b>Larder and kitchen.</b> Every real pick lands counted in the cottage larder, and sourced preserving methods fill the pantry shelves with jars and drying bunches.</td>
<td valign="top"><img src="docs/screenshots/features/almanac.jpg" alt="Sky calendar"/><br/><b>Almanac and Year book.</b> Measured frost dates and climate, a sky calendar of solstices, moons and meteor showers, "On this day" memories and pot time-lapses.</td>
</tr>
<tr>
<td valign="top"><img src="docs/screenshots/features/meadow.jpg" alt="A bought plot waiting to be sown as meadow"/><br/><b>Restored land.</b> Each bought plot can stay grass or become a native meadow or woodland edge, sown in its real window and growing through the real seasons.</td>
<td valign="top"><img src="docs/screenshots/features/workshop.jpg" alt="The shed's potting workshop"/><br/><b>Workshop.</b> The shed is a potting workshop whose shelves keep every stored decoration, ready to move or put back out.</td>
<td valign="top"><img src="docs/screenshots/features/propagation.jpg" alt="Greenhouse seed tray"/><br/><b>Propagation.</b> Seed trays in the greenhouse, cuttings, divisions and a seed tin of saved seed, with sourced facts per species and a family tree for each pot.</td>
</tr>
<tr>
<td valign="top"><img src="docs/screenshots/features/trial.jpg" alt="Trial bed"/><br/><b>Trial bed.</b> Grow any plant from the catalogue on your real weather first, to see how it would do before you buy it.</td>
<td valign="top"><img src="docs/screenshots/features/shop.jpg" alt="Inside the shop"/><br/><b>Grow the world.</b> Coins from real care buy seasonal decorations, beds, a greenhouse, hens, a hive and new land to explore.</td>
<td valign="top"><img src="docs/screenshots/features/phone.jpg" alt="The game on a phone"/><br/><b>Phone play and notifications.</b> Installable on a phone's home screen over the home Wi-Fi, with opt-in frost and gale alerts.</td>
</tr>
</table>

## Built with

| | |
|---|---|
| Frontend | React 19, TypeScript, three.js, Vite, installable PWA |
| Art | Authored Blender models built by scripted, byte-identical pipelines under `assets/` |
| Backend | FastAPI, async SQLAlchemy, Alembic, PostgreSQL 16 |
| Weather | Open-Meteo forecast and history; the moon and sky computed locally |
| Security | Local certificate authority for phone HTTPS, one-time laptop links, QR pairing, hardened containers verified by `bin/check-stack` |
| Operations | Built-image Docker Compose stack, verified backups, CI with lint, type checks, dependency audits, tests and bundle budgets |

## Quick start

```sh
cp .env.example .env          # then set LAN_HOSTS, see Run it below
docker compose up -d --build
bin/check-stack
bin/open-game                 # opens http://localhost:5180 with the laptop's rights
```

The full steps, phone pairing, backups and development are in the [owner's guide](#owners-guide) below, starting at [Run it](#run-it).

---

## Owner's guide

<details>
<summary>Contents</summary>

- [Run it](#run-it)
- [The laptop's browser](#the-laptops-browser)
- [Phones](#phones)
- [Back up and restore](#back-up-and-restore)
- [Photo locations](#photo-locations)
- [If the upgrade says two gardens exist](#if-the-upgrade-says-two-gardens-exist)
- [Development](#development)
- [Tests](#tests)

</details>

## Run it

1. Copy `.env.example` to `.env`. Add `LAN_HOSTS` with this laptop's name on the home network, then any private addresses phones use, for example `LAN_HOSTS=my-laptop.local,192.168.1.20`. On a Mac the name is in System Settings, General, Sharing, under Local hostname. Only `.local` names and private IPv4 addresses (10.x, 172.16-31.x, 192.168.x) are used; the first usable one is the phone address.
2. `docker compose up -d --build`. This builds the game and runs the built images: the frontend container holds only the built files and a small server for them, with no source tree and no dev server. The backend migrates the database forward on every start, and on every code reload in development, so pulling a merge with a new migration needs no manual step. A database newer than the code is never changed: the backend then answers every request, `/api/health` included, with a 503 naming both revisions. Run the same command again after pulling a newer version.
3. Run `bin/open-game` on the laptop. It opens the game in the default browser at `http://localhost:5180`. Do this once for each browser; after that the address opens the game by itself (see The laptop's browser).

After changing `LAN_HOSTS`, recreate both services so the backend reads the new value and remakes the certificate before the frontend starts: `docker compose up -d --force-recreate backend frontend`. (`docker compose restart` keeps the old environment.)

Nothing in the running game follows the working tree. Changing a file or checking out another branch has no effect until the next `docker compose up -d --build`. For hot reload, see Development below.

After any `docker compose up`, run `bin/check-stack`. It changes nothing and prints one `DIFFERS:` line, with exit status 1, for each way the running game is not the built stack this file describes:

- a container that was made from other settings than `docker-compose.yml` and `.env` give now, or that does not run the image of the last build;
- a frontend that is not the built game's server, has a writable root filesystem, or keeps capabilities;
- a backend that reloads its code, or any mount of the source tree;
- a port published on another interface than intended (5180 on anything but 127.0.0.1, or 5181 beyond the laptop with no certificate to serve it);
- an answer on either port without the `content-security-policy` and `x-frame-options` headers;
- a database whose schema revision is not the one the backend's code is at.

It ends with `The running game (<project>) is the built stack` when there is none. It needs `jq` and `curl` on the laptop. `docs/switch-over.md` is the runbook for moving a game that still runs the old development set-up onto the built stack.

## The laptop's browser

`bin/open-game` is how a browser on the laptop gets in. The address alone is not enough: port 5180 is published on the laptop only, but other software on the laptop, other Docker containers included, can reach it as well, so reaching it proves nothing. The command asks the game's own backend container for a one-time link and opens it. Only someone who can run Docker on the laptop can do that.

- The link works once and for two minutes. The browser swaps it for two secrets and removes it from the address bar: a cookie, and a key the game's page keeps in the browser's storage for `http://localhost:5180` alone. Only hashes of the link, the cookie and the key are stored.
- The laptop's rights take the cookie and the key together. A browser sends a `localhost` cookie to every port on `localhost`, so any other local server that browser visits is handed the cookie. It is never handed the key, which only the game's own address can read, and the cookie without the key opens nothing. The cookie is named after the game's port (`garden_laptop_5180`), so a second stack on the laptop neither reads it nor deletes it.
- Photos and downloads cannot send the key, so their addresses carry a pass the page is given for twelve hours at a time. It works only with the cookie, and only for reading photos, the pairing QR code and the certificate.
- Clearing the browser's site data for the game removes the key. The address then shows the screen that names the command: run it again.
- The browser then stays signed in for 400 days, or 60 days without a visit. Run the command again when it lapses, or for another browser.
- `bin/open-game --print` prints the link instead of opening the default browser, to paste into another one on the laptop. On a system without `osascript` it always prints.
- Setup lists the laptop's browsers under Phones, This laptop, and removes one with Remove. A removed browser is refused on its next request.
- A browser that has not been opened this way sees a screen that names the command, and nothing of the garden. It cannot make pairing codes, show the pairing QR code or hand out the certificate.

The command needs `jq` on the laptop, like `bin/backup`.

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

Port 5180 is published on the laptop's loopback only, which keeps other machines away from it: use Docker Desktop, or Docker Engine 28 or later. The laptop's rights, pairing a phone among them, also need a browser opened with `bin/open-game`.

### Notifications on frost and gale nights

Off until asked for, one device at a time: in Setup, Notifications, turn on "Tell me on frost and gale nights". The browser asks for permission on that tap and never before, and the server sends that device one note straight away ("Notifications are on"); if the browser maker's service does not take it, the switch stays off and says so. After that the server sends one short note the first time the forecast shows pots left out in cold a plant cannot take ("Frost tonight", "3 pots may want shelter.") or in strong gusts, at most once for each night and cause, and nothing on ordinary days. Tapping a note opens Today.

- **iPhone or iPad (iOS 16.4 or later):** set the phone up as above, open the address Setup, Phones shows in Safari (the `.local` name where there is one: the installed app, its pairing and its subscription all belong to that exact address, and a numeric address can change), add it to the Home Screen (Share, Add to Home Screen) and open the game from that icon. If it shows the pairing screen, make a code on the laptop and type it in; the QR code would open Safari, not the app. Then turn the switch on in that app. Safari itself does not offer notifications to a website on an iPhone, and the switch says so.
- **Android (Chrome):** the switch works at the secure address in the browser or in the installed app.
- **Laptop:** the switch works at `http://localhost:5180`, which browsers treat as secure. Chrome and Firefox show a note only while the browser is running.

Browsers allow notifications only on a secure address. The phone address already is one (HTTPS on 5181 with the local CA), provided the phone fully trusts the CA as the set-up steps say; no plain-HTTP address can use the switch. A note reaches the phone anywhere, but the server only sends while the laptop is awake and online, between 8 am and 9 pm in the garden's timezone; a need found at night is told in the morning. Opening the game from a note needs the home Wi-Fi as before.

What leaves the house: the note goes to the browser maker's notification service (Apple, Google, Mozilla or Microsoft), encrypted so that only the browser can read it, and holds only the cause, the night and a count of pots: no place, no coordinates, no garden or plant names. The service does learn that this server sent that browser something, and when, and it sees the public internet address the laptop sends from, which places the house roughly, as it does for any site the laptop visits. Every note is padded to the same size, so the size does not say which note it is. The backend posts only to those services' known hosts. With the switch on somewhere, the server also checks the forecast in the background every few hours, as it otherwise does only while the game is open.

The signing key is made on first use in the backend's `local_ca` volume (`push-vapid.key`, readable only by its owner) and is never in the repository or the logs. Each note also carries a contact address for the push service, `mailto:garden@example.com` by default, which names nobody; set `PUSH_CONTACT` in `.env` to a `mailto:` or `https:` address to change it (the backend refuses to start with anything else). If a push service later refuses a note, the panel on that device says the last note could not be delivered; turning the switch off and on again sets it up afresh. Turning the switch off, removing the device in Phones, a device lapsing, or the push service saying the browser unsubscribed each delete the subscription.

### Which networks can reach port 5181

By default Docker publishes 5181 on every network interface, so the game is offered to whatever network the laptop joins, a café's or an office's included. A device there still has to pair before it can read or change anything, and it gets only the built game's public files, but it can reach the pairing screen and try codes while a pairing challenge is open.

With no phones at all, set `LAN_BIND=127.0.0.1` in `.env`: the port then stays on the laptop. `bin/check-stack` reports a 5181 that is published beyond the laptop while the backend has made no certificate for it (no usable `LAN_HOSTS`).

To offer it at home only, set `LAN_BIND` in `.env` to the laptop's own private address on the home network, one of the addresses in `LAN_HOSTS`, for example `LAN_BIND=192.168.1.20`, then `docker compose up -d`. Phones keep using the same address or `.local` name.

This is opt-in, not derived from `LAN_HOSTS`, for three reasons:

- Docker binds addresses, not names. A `.local` name in `LAN_HOSTS` cannot be bound, and Compose cannot split the list.
- The server runs inside Docker's network and never sees the laptop's addresses, so it cannot do the binding itself.
- Docker refuses to start the frontend container when the address is not on the laptop at that moment. That takes `http://localhost:5180` down too, until the next `docker compose up -d` on the home network. So set `LAN_BIND` only if the router always gives the laptop the same address (a DHCP reservation), and expect the game to stay down if Docker starts while the laptop is elsewhere.

### Replacing the CA

The CA lasts ten years, and the backend logs a warning six months before it ends.

1. Stop the stack.
2. Remove the `local_ca` volume with `docker volume rm` (Compose prefixes its name with the project name).
3. Start the stack again with `docker compose up -d`. The backend makes a new CA and a new server certificate, and the frontend picks the certificate up.
4. On each phone, remove the old Garden Game profile or certificate, then trust the new one as above.

## Back up and restore

The garden lives in two Docker volumes on this laptop: the database and the photos. `bin/backup` copies both into one file and `bin/restore` puts one back. `bin/backup` needs the game's database running and `bin/restore` the whole game; both need `jq` and `perl` on the laptop. Nothing is uploaded anywhere. Only one of them runs at a time on a project: a second one refuses with "another bin/backup or bin/restore is running", and the lock goes away with the first however it ends. The lock is named after the Compose project, always in `~/.local/state/skyline-patch/` whatever `XDG_STATE_HOME` says, so runs from two checkouts of the game, from a shell or from launchd, or that write to different folders, still take turns.

Both act on the game's own Compose project, the one `docker compose up` starts from this folder, and say so first: `Target: Compose project ..., database garden, volumes ...`. They stop before doing anything if that project's containers do not hold the volumes of that name.

`bin/backup` writes `backups/<project>-<UTC time>.tar` and prints its path and size. The archive holds a `pg_dump` of the database, the photos, and a manifest with the schema revision, the counts of plants, care log rows and photos, and a checksum of each part. `backups/` is ignored by git. `bin/backup` makes it readable only by you, and every archive is readable only by you whatever the folder's mode. Set `GARDEN_BACKUP_DIR` to write somewhere else; give it a folder of its own, since `--keep` deletes from it, and note that the mode of a folder you made yourself is left as it is.

`bin/backup --keep 14` also deletes this project's own archives beyond the newest 14, with their verification records. Without `--keep` nothing is deleted.

`bin/verify-backup backups/<archive>.tar` checks that an archive restores without touching the garden: its parts and checksums as `bin/restore` checks them, its dump loaded by `pg_restore --exit-on-error` into a throwaway database `garden_verify_<UTC time>_<pid>` on the same stack's Postgres, whose revision and plant and care log counts must equal the manifest's, and its photos counted against the manifest. The throwaway database is always dropped, also when a step fails. A pass writes `<archive>.verified` beside it (the time and the counts, readable only by you); a failure prints `NOT VERIFIED` with the reason and removes any earlier record. It takes the same lock as `bin/backup` and `bin/restore`. Add `--dev` to verify against the development stack.

For a daily backup, first run `bin/backup` once by hand and check that it succeeds, then run `bin/schedule-backup --install` from this folder. It installs a launchd agent for your user, `~/Library/LaunchAgents/com.skyline-patch.backup.<project>.plist` (readable only by you), that runs `bin/backup --keep 14` and then `bin/verify-backup` on the new archive at 21:00 every day. Running it again replaces the job rather than adding a second. If the laptop sleeps through 21:00, launchd runs the backup when it wakes, once however many days were missed; a backup missed while the laptop was off is not made up. A scheduled run takes the same lock as any other, so it waits its turn with a backup or restore you started yourself.

macOS does not let a job that launchd starts read Desktop, Documents, Downloads or iCloud Drive, so the job never reads this folder. `--install` copies `bin/backup`, `bin/garden-stack.sh`, `bin/schedule-backup` and `bin/verify-backup` to `~/Library/Application Support/skyline-patch/<project>/`, with the game's Compose settings as `docker compose config` resolves them here (they include what `.env` sets, so the folder and file are readable only by you), and the job runs from there. After a `git pull` that changes `bin/` or the Compose settings, or after moving `docker`, `jq` or `perl` (the job's `PATH` is fixed at install), run `bin/schedule-backup --install` again; `--status` says when the copies differ.

Where the archives go depends on what the job can reach, which `--install` tests with a one-off probe job and then prints. If it can read this folder, they stay in `backups/`. If it cannot, as for a checkout under `~/Documents`, they go to `~/Library/Application Support/skyline-patch/<project>/backups/` and `backups/` here becomes a link to it, so `bin/backup`, `bin/restore backups/<archive>.tar` and `--status` by hand all use that one folder. `--install` refuses to replace a `backups/` that holds anything, and prints the command that moves it across. A `GARDEN_BACKUP_DIR` set when you install is used as it is, and refused if the job cannot read it; set it the same way when you run `bin/backup` by hand. Each run adds to `backup.log` in that folder, readable only by you, and keeps it to its last 1000 lines.

- `bin/schedule-backup --status` says whether the job is loaded, whether its copies match this folder, where the archives are, how old the newest is and whether it passed `bin/verify-backup`. It reads that folder from the plist, and exits non-zero when the job is not loaded, the copies differ, there is no archive younger than 36 hours (`--max-age HOURS` to change that), or the newest has no passing verification; it then points to `backup.log`, which holds the reason, and to the command that verifies it again. It changes nothing.
- `bin/schedule-backup --remove` unloads the job and deletes its plist and the copies under Application Support. Archives and the log stay.

The archives sit on the same disk as the garden, so a failed disk loses both: copy the newest one somewhere else now and then.

`bin/restore backups/<archive>.tar` puts an archive back:

- It first checks the archive: its parts, their checksums, the format, that the photos are plain files, and that the code knows its schema revision. An archive made by a newer version of the game is refused; update the game first. It prints which project the archive came from, when it was made and what it holds.
- It refuses a garden that holds any plant, care log row or photo, and one whose contents it cannot count. `--replace` is the only way past that, and it first backs that garden up to `backups/<project>-pre-restore-<UTC time>.tar`, which `--keep` never deletes.
- "Empty" means only that: no plants, no care log rows, no photos. A garden with coins, pots, decorations or paired phones but none of those is overwritten without `--replace` and without a backup, so run `bin/backup` first if it matters.
- Stay out of the game while it runs. Anything done in the game after the restore starts is lost.
- The archive is loaded beside the live garden. The backend is then stopped for a few seconds, the live database and photos are moved aside, and the loaded ones take their place. When the backend starts again it migrates an older archive to the current schema. Only once it is healthy is the garden from before deleted.
- The certificates are left alone, so phones stay paired to the same certificate. The lists of paired phones and of the laptop's browsers come from the archive, so one removed since the backup can get in again: remove it once more after a restore.

To rehearse, add `--dev` to any of the three: it then acts on the development stack below (always the project `garden-dev`, whatever `COMPOSE_PROJECT_NAME` says) instead of the game. `bin/restore --dev backups/<archive>.tar` restores an archive into the development garden, under the same rules, without touching the real one.

`tests/backup/schedule.sh` checks `bin/schedule-backup` on a temporary checkout and `HOME` with `launchctl` and `docker` stubbed, so it loads no job. `tests/backup/run.sh` runs it first, then rehearses all of this on a throwaway Compose project of its own (`skyline-backup-test`): a full round trip compared row by row and byte by byte, verification of a good archive and of damaged ones, each refusal, a restore that fails halfway, and real signals sent to a running restore and roll-back.

### If a restore fails

Before the swap, a failure changes nothing. If the restore cannot even clear away the copy it was loading, it says so; that copy is not part of the garden, and the next `bin/restore` clears it. After the swap, for example when the backend cannot start on the restored garden, `bin/restore` puts the garden from before back by itself. Ctrl-C, closing the terminal or `kill` does not stop that step: it runs the step that was cut short again and carries on. Let it finish; it ends with "The garden is as it was before the restore". It moves nothing while another `docker compose run` container of the game is running, such as a shell left open, and names the ones it waits for. If any is still running after three minutes, it gives up with "Gave up waiting for the one-off containers ...", which names them, and moves nothing. Its own photo steps, including one a signal cut short, are not waited for in that way: every photo step takes a lock on the photo volume, so they take turns however long one runs, and a swap step that Docker starts only after the garden was put back moves nothing.

If it could not finish (the laptop went down mid-restore, or it printed "PUTTING THE GARDEN BACK DID NOT FINISH"), nothing from before has been deleted. Start Docker, run `docker compose up -d postgres`, then run the same `bin/restore` command again. Before it reads the archive, and whether the game is running or not, it refuses with one of the first three of these. If none of them applies, nothing was left behind: it checks the archive, then either refuses with the fourth or simply restores again, backing up first as before.

- **"An earlier restore did not finish".** The database `garden_outgoing` exists: the garden from before is still set aside, whole. Run `bin/restore --roll-back`. It waits for other one-off containers as above; if it gives up, it refuses before writing anything, so retrying never piles up archives. It then backs up the garden in place, as it finds it, to `backups/<project>-roll-back-<UTC time>.tar`, in case the game was played on it, then moves the photos back, then the database, then starts the backend. It can be run as often as needed until it succeeds. A `roll-back` archive is never the garden from before, and after a cut-short restore its photos can be a mix of both gardens; `--keep` never deletes it. If it cannot back up the garden in place, it refuses, changes nothing and says why; the usual cause is a full disk.
- **"An earlier restore went through".** `garden_outgoing` exists, but the photos were swapped whole and the backend is running on the restored garden. That happens when the laptop went down while the restore waited for the backend, or when its very last clean-up step failed. The restore worked: keep it as below, or run `bin/restore --roll-back` to go back, which backs up the restored garden first. A roll-back cut short while it deleted photos leaves the folder `.outgoing.discarding`, and then reads as "did not finish" even with the backend running.
- **"The photos it replaced were not cleared away".** There is no `garden_outgoing`, only leftover `.outgoing` folders (`.outgoing`, and `.outgoing.moving` or `.outgoing.discarding` if `garden_outgoing` was dropped by hand mid-way): the garden in place is the live one. The folders hold only photos of a garden whose database is gone, which are also in that restore's `pre-restore` archive if it took one. `bin/restore` prints the one command that deletes them all; nothing else is needed.
- **"If the game is stopped, ... start backend starts it".** None of the above, the archive passed its checks, and the backend is stopped. The garden in place is whole. `docker compose start backend` starts it, and `docker compose logs backend` says why it stopped.

#### Keeping a restored garden

When `bin/restore` says an earlier restore went through, or that the archive is restored but the garden from before could not be cleared away, the restored garden is live and the garden from before is still set aside. Clearing it away deletes the garden from before for good, so first check that the game works and that a `pre-restore` archive of the old garden is in `backups/`; a `roll-back` archive does not count. Then:

```
docker compose exec postgres dropdb -U garden garden_outgoing
docker compose exec backend rm -rf /data/media/.outgoing
```

If none of this works, the `pre-restore` archive is the last copy: fix what is wrong, then `bin/restore --replace` it.

## Photo locations

Phones write where a photo was taken, the camera and its serial number into the file. The game strips all of that from every photo before storing it, keeping only which way up it goes; a photo it cannot read is refused. Photos stored before that, and photos put back by restoring an older archive, may still carry it. To clean them, once the game runs this version:

1. Back up: `bin/backup`.
2. See what would change: `bin/clean-photos`. It changes nothing and prints counts only: photos checked, already clean, would clean, could not be read, deleted while it ran, and temporary files an earlier run left behind.
3. Clean them: `bin/clean-photos --write`. Each photo is written beside itself, read back and checked, then renamed over the original, so a photo is never lost or half written. Running it again changes nothing. A photo deleted while it runs is skipped, and it removes temporary files a stopped run left.

Photos that could not be read are left as they are. Add `--dev` to act on the development stack instead. The archives in `backups/` still hold the old photos; once a fresh `bin/backup` has the cleaned ones, delete or move the older archives if they are kept somewhere that matters.

## If the upgrade says two gardens exist

A save from before one garden was enforced may hold two (a double tap at first run). The upgrade keeps both, and the game uses the one with the lower id. To keep one:

1. Back up: `bin/backup` (see Back up and restore).
2. Look at both: `docker exec -it stardew-garden-postgres-1 psql -U garden garden -c "SELECT id, name, coins FROM gardens"`, then count each one's areas and care log rows by `garden_id`.
3. Choose which to keep. Move anything worth keeping from the other by updating its `garden_id`, then delete the other garden's rows: quests, care logs, owned decorations, its areas' pots and plants, its areas, then the garden.
4. Enforce one garden: `CREATE UNIQUE INDEX uq_gardens_one ON gardens ((true));`
5. Check: `docker compose exec backend poetry run alembic check` reports no differences.

## Development

`docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build` starts a second, separate stack for working on the code:

- The source is mounted. The backend runs `uvicorn --reload` and the frontend is the Vite dev server with hot reload.
- It is at `http://127.0.0.1:5190`, on the laptop only. Phones cannot reach it. Open it with `bin/open-game --dev`. Use that address and never `http://localhost:5190`: the development stack runs code that is still being written, and a browser hands every `localhost` cookie, the game's among them, to whatever answers on any `localhost` port. At `127.0.0.1` the browser keeps a separate set of cookies and separate storage, so the development stack is sent nothing of the game's. The game's cookie is useless without its key even so, and each stack names its cookie after its own port, so neither deletes the other's.
- A test browser or a script gets in the same way as the owner's browser, with `bin/open-game --dev --print`, which prints a one-time link instead of opening it. A headless browser opens the link once and is then signed in for as long as it keeps its profile. A script without a browser posts the token (the part after `#laptop=`) as `{"token": "..."}` to `/api/pairing/laptop` with the header `X-Garden-Request: 1`, keeps the cookie from the answer, and sends the answer's `key` as the header `X-Garden-Laptop` on every later request; `tests/laptop/run.sh` does exactly this with `curl`, passing each secret in a file and never as an argument. Each run of the command replaces the link before it, so two agents that need one at the same moment take turns. Browsers opened this way are listed in Setup under Phones, This laptop.
- It is its own Compose project, `garden-dev`, with its own database, media and certificates. It runs beside the game and never reads or writes the real garden. It does not read `.env` either, so none of the game's settings or keys are in its containers. `docker exec garden-dev-backend poetry run python -m app.dev.seed` fills it with a demo garden.
- The seed refuses when a garden exists. `--reset` empties the database (every table but `alembic_version`) and the photos folder first. It checks, before it deletes any row or photo, that it is on the development stack: `GARDEN_DEV_SEED_ALLOWED=1` must be set, which only `docker-compose.dev.yml` does; the database must be named `garden` on the server `garden-dev-postgres`, a name that resolves only on the `garden-dev` network; and the database must hold no garden or carry the comment `skyline-patch development seed`, which only the seed writes. Names and settings can be borrowed by running the dev file under another project name, but a garden the seed did not make is always refused. Otherwise it refuses and changes nothing. Photos are deleted only after the new garden is committed. A development database seeded before the comment existed is refused once; mark it with `docker exec garden-dev-postgres psql -U garden -d garden -c "COMMENT ON DATABASE garden IS 'skyline-patch development seed'"`. A reset also forgets the development stack's opened browsers and paired phones: run `bin/open-game --dev` again after it.
- `--profile established` seeds a garden kept for six weeks instead of one made today: level 20 with 1,800 coins left, the greenhouse built with a sprouted tray, every cottage upgrade, the East Meadow, a bench, lantern, bird bath and table, a vegetable bed with three plantings, a hedge, edging, a path, mulch and two shrubs, cottage furniture, and the balcony plants added six weeks ago with their waterings, weekly looks, a stage change, picks, notes, three photos drawn in code and two pots sheltered. Back-dated watering, the greenhouse, harvests and Arrange can all be played. For example `docker exec garden-dev-backend poetry run python -m app.dev.seed --reset --profile established`.
- The dev server keeps Vite's dependency cache in `/var/cache/vite`, named by `FRONTEND_CACHE_DIR` on its command only. Test runs and builds in the container keep Vite's default `node_modules/.vite` under their own folder, so they cannot rewrite it.
- Its containers are named `garden-dev-backend`, `garden-dev-frontend` and `garden-dev-postgres`. The game's own containers carry the game project's name instead, and hold no source tree and no test tools: reach those with `docker compose exec <service>`, and run every test, script and throwaway copy in the `garden-dev` ones.

Stop it with `docker compose -f docker-compose.yml -f docker-compose.dev.yml stop`.

## Tests

These run in the development stack, which has the source and the test tools.

- Backend: `docker exec garden-dev-backend flock /tmp/pytest.lock poetry run pytest -q`
- Frontend: `docker exec garden-dev-frontend npx vitest run` and `docker exec garden-dev-frontend npx tsc`
- PR checks: `.github/workflows/checks.yml` runs on every pull request and on pushes to main. The frontend job runs Biome (`npm run lint`), `npm audit`, `tsc -b`, vitest (including the render budget and filename case-collision tests, and the static server's tests), `vite build`, the bundle budget and the server bundle. The backend job runs Ruff (`poetry run ruff check`), `pip-audit`, `alembic upgrade head` on an empty Postgres 16 database, then pytest. The backup job runs `shellcheck` and `tests/backup/run.sh`.
- When `npm audit` or `pip-audit` turns a PR red: bump the flagged package to a fixed version in the lockfile first (`npm update <package>` or a version bump in `package.json`, then `npm install`; `poetry update <package>`, or a version bump in `pyproject.toml` then `poetry lock`), and rerun the tests. If no fixed version exists yet, leave the check red and tell the owner: only the owner adds an audit ignore.
- Stack check: `tests/stack/run.sh` runs `bin/check-stack` against canned Docker answers, a built stack and then one difference at a time. It needs only `jq` and starts no container. The jobs run in parallel and need no secrets.
- Bundle budget: `npm run budget` fails when the built JavaScript, gzipped, passes a limit in `frontend/bundle-budget.json`. To raise the limits on purpose, run `npm run budget -- --update` after `npx vite build` and commit the file.

More: `docs/superpowers/specs/2026-11-18-garden-game-design.md` (design) and `IMPLEMENTATION_LOG.md` (what was built, in order).
