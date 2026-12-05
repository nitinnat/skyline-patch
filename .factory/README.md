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
- **Review and merge (outside the factory):** when the tester passes a PR whose head is still the one it tested, the publish step moves the item to Ready to merge and labels the PR `needs-sol-review` (the orchestrator retries the label if that step failed). The controller session then:
  - runs the GPT-6.2 Sol review and posts it as a PR comment headed "GPT-6.2 Sol review";
  - fixes small problems itself, or moves the issue back to Building so the implementer handles Sol's Critical and Important findings;
  - once the PR is clean, removes the label, merges through the PR (the merge closes the issue) and sets the issue to Done.
- **The owner is told** with a macOS notification, carrying the issue link, only when an item enters Needs owner. Every notification is also kept in `~/.skyline-factory/logs/notifications.log`.

Agents never write to GitHub themselves: the publish step posts everything, and it starts every comment with `<!-- factory -->` (questions also carry `<!-- factory:question -->`), because the token is the owner's account. An answer from the owner is a comment by the configured owner (`OWNER_ID`, his immutable GitHub user id) without the marker, after the recorded question comment. Anyone else's comment is ignored.

## Operating it

```
bin/factory status            what runs (and in which phase), the board by status, today's work units and cost, the caps
bin/factory pause | resume    stop or restart the 5-minute ticks; running jobs finish; resume also clears a tripwire stop
bin/factory run-once [stage]  one tick now, even while paused (not while tripped); with answers, test, implement, review or
                              pm, only that stage, then wait for its job without holding the scheduler lock
bin/factory logs [job]        recent jobs with cost, or one job's phase logs (by job id, role or issue); --raw for JSON
bin/factory build             rebuild the images from one commit of the base branch (also done by itself when main's
                              lockfiles change; the rebuild stays pending until it succeeds)
bin/factory protect-main      once the repository is public: protect main (PRs required, no force-push or deletion,
                              admins included), using the owner's own gh login
bin/factory labels            create the board's labels that are missing
bin/factory install           copy the factory and its secrets to ~/.skyline-factory and (re)load the launchd agent
                              com.skyline-patch.factory, every 5 minutes; FACTORY_SECRETS_FROM=<dir> when this checkout
                              has no .factory/secrets
bin/factory uninstall         remove it
```

The factory's home is `~/.skyline-factory` (`FACTORY_HOME`). It holds:
- `secrets/` (copied from `.factory/secrets/` by `install`), `logs/` and `state/`;
- `app/`, the copy of `bin/` and `.factory/` that launchd runs.

The home sits outside `~/Documents` because macOS refuses to let a launchd agent read the Documents folder ("Operation not permitted"). Run `bin/factory install` again after changing the factory's code or secrets, so launchd picks them up; it stages and checks the new copy before swapping it in, under the scheduler lock. Settings live in `config.env`; a host-only override goes in `~/.skyline-factory/local.env`.

## Each tick

1. Takes a lock, so ticks never overlap.
2. Rebuilds the image first if a job found it stale; nothing starts until that succeeds.
3. Checks its networks and proxies (internal, owned by the factory, proxies attached) and refuses to run otherwise.
4. Collects finished jobs: one `state/costs.tsv` line per job id, the question comments the job made, and its summary. Each phase's log is in `~/.skyline-factory/logs/factory-<job>-<phase>.log`, with tokens redacted and capped at 20 MB.
5. Cleans up a job whose runner is gone (a reboot), and stops one past 45 minutes from dispatch, counting setup and sleep. The next tick picks its item up again.
6. Checks main: if it moved to a commit no merged PR contains, the factory stops until `resume`, even for `run-once`.
7. Stops here when paused.
8. Notifies Needs owner, polls owner answers (and repairs a missing question or label), then dispatches in priority order: testing, implementing (continuing items in Building first, escalating after 4 starts), reviewing, then the PM.

Each job is a runner process on the Mac running three containers in turn, all from the `skyline-factory` image, sharing two volumes for that job:
1. **prepare** (GitHub token, the GitHub proxy): fetches the checkout and writes the agent's read-only inputs (the issues, the PR with its diff, comments and attached media, the board, the job's context). It runs no repository code.
2. **agent** (Claude token, its own internal network and the Anthropic-only proxy): Claude Code runs as `agent`. Every command it issues (tests, builds, the game, browsers) runs as `sandbox` through `CLAUDE_CODE_SHELL_PREFIX`. `sandbox` has a clean environment, cannot read other users' processes, and an iptables owner rule leaves it only loopback. The agent's only output is its outbox (`actions.json` and files) plus a patch made from the checkout.
3. **publish** (GitHub token, the GitHub proxy): checks the outbox against what the role may do and applies it. It applies the patch to a fresh clone, refusing `.github/`, `.factory/` and `bin/factory`, and pushes one commit to the job's own branch (never main, never forced, aborting if the branch moved). It posts comments with attachments of checked type and size, files issues, and moves items through the board's workflow. A pass reaches Ready to merge only if the PR head is still the tested one. It runs no repository code.

Caps (`config.env`):
- 2 jobs at once and 2 items in Building;
- 10 work units an hour and 40 a day: one per PM, implement or test job, and one per Ideas item a review job may take;
- 40 minutes per job;
- $15 per job, enforced by Claude Code's `--max-budget-usd`;
- an advisory $200 a day over logged cost plus $5 per running job;
- the PM at most once an hour, and only while Ideas holds fewer than 8 items and Ideas plus Ready fewer than 15;
- 4 implementer starts per item, after which the item goes to the owner.

launchd does not fire while the laptop sleeps, and a tick that finds Docker asleep does nothing.

## Isolation

- Nothing mounts the host's repository, its `.env`, the development database, the Docker socket or another job's volumes.
- Secrets come only from `secrets/claude.env` (`CLAUDE_CODE_OAUTH_TOKEN`, agent phase only) and `secrets/github.env` (`GH_TOKEN`, prepare and publish only), with the folder at 700 and the files at 600.
- **Networks:**
  - `factory-github` is internal; its only exit is `factory-proxy-github`, which allows github.com, api.github.com, uploads.github.com and private-user-images.githubusercontent.com.
  - Each agent phase gets its own internal network (no sibling can reach it); its only exit is `factory-proxy-agent`, which allows api.anthropic.com.
  - Both proxies are Squid and allow only CONNECT to port 443 of an allowlisted host. Plain HTTP is refused.
  - Internal networks use Docker's isolated gateway mode, so the host's bridge address is not reachable.
  - Package registries are blocked, so dependencies are baked into the image from the base branch's lockfiles.
- `.factory/tests/isolation` checks all of this on the real Docker host with dummy credentials:
  - `sandbox` reaches only loopback, has no token and cannot read PID 1's environment;
  - `agent` reaches only the Anthropic API;
  - neither reaches the Mac, the dev backend port, the gateway, a sibling job or the internet;
  - the GitHub side reaches only GitHub.
- `.factory/tests/scheduler` checks the orchestrator and the board with GitHub and Docker stubbed.
- A git pre-push hook in the image refuses pushes to main, branch deletes and rewrites.
- Every change reaches main through a merged pull request. Once the repository is public, `bin/factory protect-main` makes GitHub enforce it. Until then the tripwire stands in.
- The board script is the only writer of status labels. It enforces one status per issue and the workflow below, and fails when it cannot read an issue.

## The board

The board is the repository's issues and their labels: `status: <Status>` (Ideas, Needs owner, Ready, Building, Testing, Ready to merge, Done, Rejected), `priority: P0` to `P3` and `size: S`, `M` or `L`. Filter the issue list by a status label to see a column. An issue closed by a merged PR counts as Done. The orchestrator and the publish step move items with `.factory/runner/bin/board`. The workflow:
- a new issue goes to Ideas, or to Ready when it is a split;
- Ideas goes to Ready, Rejected or Needs owner;
- Needs owner goes back to Ideas;
- Ready goes to Building;
- Building goes to Testing or Needs owner;
- Testing goes to Ready to merge, Building or Needs owner;
- Ready to merge goes to Building or Done.
