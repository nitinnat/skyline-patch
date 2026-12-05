# The factory

A continuously running set of four headless Claude Code agents that plan, triage, build and test Skyline Patch, aimed at the goal in `docs/factory/ROADMAP.md`: a fun, beautiful game for the owner to play daily. Factory agents never merge. The controller session (the owner's own Claude Code session) reviews and merges pull requests through GitHub, on the owner's behalf.

## How work flows

| Status | Who moves it on | To |
|---|---|---|
| Ideas | the feasibility reviewer | Ready, Rejected or Needs owner |
| Needs owner | the owner, by commenting on the issue | Ideas (the orchestrator sees the comment) |
| Ready | the orchestrator, highest priority first | Building |
| Building | the implementer, with a PR and a gameplay clip | Testing |
| Testing | the tester | Ready to merge, or back to Building with findings |
| Ready to merge | the controller session: GPT-6.2 Sol review, then a fix, a bounce or a merge through the PR | Done |

- **Product manager:** plays the game at phone and laptop size, reads the roadmap, issues and recent merges, and files 1 to 3 issues when Ideas runs low. It keeps the roadmap's ticks current through its own PR.
- **Feasibility reviewer:** checks each idea against the code, the design doc and the constraints. It refines the acceptance criteria and suggests an approach, or rejects the idea with a reason, or asks the owner one question with options and a recommendation.
- **Implementer:** works on `factory/<issue>-<slug>` from the latest base branch, test-first where it fits. It writes to `.factory/agents/review-standard.md` and opens a PR with a 5 to 20 second gameplay clip (MP4, filmed with stepped time so it plays smoothly), uploaded with gh's `--attach`.
- **Tester:** runs both suites, the type check and the build, and plays the change at both sizes. It watches the clip and reviews the diff against the review standard. A PR passes only with no open Critical or Important finding. After three failing reviews the item goes to the owner.
- **Review and merge (outside the factory):** when an item reaches Ready to merge, the orchestrator adds the label `needs-sol-review` to its PR. The controller session then:
  - runs the GPT-6.2 Sol review and posts it as a PR comment headed "GPT-6.2 Sol review";
  - fixes small problems itself, or moves the issue back to Building so the implementer handles Sol's Critical and Important findings;
  - once the PR is clean, removes the label, merges through the PR (the merge closes the issue) and sets the issue to Done.
- **The owner is told** with a macOS notification, carrying the issue link, only when an item enters Needs owner. Every notification is also kept in `~/.skyline-factory/logs/notifications.log`.

Every comment an agent writes starts with `<!-- factory -->`, because the agents post as the owner's account. A question starts with `<!-- factory:question -->`. An answer from the owner is any later comment without that marker.

## Operating it

```
bin/factory status            what runs, the board by status, today's jobs and cost, the caps
bin/factory pause | resume    stop or restart the 5-minute ticks; running jobs finish
bin/factory run-once [stage]  one tick now, even while paused; with answers, test, implement, review or pm, only that
                              stage, waiting for its job
bin/factory logs [job]        recent jobs with cost, or one job's log (by container name, role or issue); --raw for JSON
bin/factory build             rebuild the images (also done by itself when main's lockfiles change)
bin/factory board-setup       create the labels, and the GitHub Project once the token may
bin/factory install           copy the factory and its secrets to ~/.skyline-factory and (re)load the launchd agent
                              com.skyline-patch.factory, every 5 minutes; FACTORY_SECRETS_FROM=<dir> when this checkout
                              has no .factory/secrets
bin/factory uninstall         remove it
```

The factory's home is `~/.skyline-factory` (`FACTORY_HOME`). It holds:
- `secrets/` (copied from `.factory/secrets/` by `install`), `logs/` and `state/`;
- `app/`, the copy of `bin/` and `.factory/` that launchd runs.

The home sits outside `~/Documents` because macOS refuses to let a launchd agent read the Documents folder ("Operation not permitted"). Run `bin/factory install` again after changing the factory's code or secrets, so launchd picks them up. Settings live in `config.env`; a host-only override goes in `~/.skyline-factory/local.env`.

## Each tick

1. Takes a lock, so ticks never overlap.
2. Collects finished jobs: it writes each log to `~/.skyline-factory/logs/<job>.log` and appends the cost to `state/costs.tsv`.
3. Stops any job running past 45 minutes, including one frozen by sleep. The next tick picks its item up again.
4. Checks main: if it moved without a merged PR, the factory pauses itself and notifies the owner.
5. Stops here when paused.
6. Polls for owner answers, then dispatches in priority order: testing, implementing (continuing items in Building first), reviewing, then the PM.

Caps (`config.env`):
- 2 containers at once and 2 items in Building;
- 10 jobs an hour, 40 a day, and $200 of logged cost a day;
- 40 minutes per job;
- the PM at most once an hour, and only while Ideas holds fewer than 8 items and Ideas plus Ready fewer than 15;
- 4 implementer starts per item, after which the item goes to the owner.

launchd does not fire while the laptop sleeps, and a tick that finds Docker asleep does nothing.

## Isolation

- Each job runs in a fresh container from the `skyline-factory` image (`runner/Dockerfile`) and fetches the repository from GitHub. Nothing mounts the host's repository, its `.env`, the development database, the Docker socket or any other container.
- Secrets reach jobs only as environment variables from `secrets/claude.env` (`CLAUDE_CODE_OAUTH_TOKEN`) and `secrets/github.env` (`GH_TOKEN`), with the folder at 700 and the files at 600.
- Containers sit on the internal Docker network `factory-sealed`, which has no route out. Their only exit is `factory-proxy`, a tinyproxy that allows only the hosts in `runner/proxy/filter`: GitHub, the Anthropic API, Open-Meteo, iNaturalist and Wikipedia. Package registries are blocked, so dependencies are baked into the image from the base branch's lockfiles.
- A git pre-push hook in the image refuses three things: pushes to main, branch deletes and rewrites.
- Every change reaches main through a merged pull request. GitHub's branch protection would enforce that, but it needs GitHub Pro on a private repository. Until the owner turns it on, a tripwire stands in: each tick, if main has moved to a commit that no merged PR contains, the factory pauses itself and notifies the owner.

## The board

- Status, Priority and Size live on the GitHub Project "Skyline Patch factory" once the token may manage Projects.
- Until then they live on labels: `status: ...`, `priority: ...` and `size: ...`.
- Within an hour of the token gaining "Projects: read and write", the next tick creates the Project with its fields and links it to the repository. It then moves every labelled item onto the Project and removes the old labels. `bin/factory board-setup` does the same at once.
