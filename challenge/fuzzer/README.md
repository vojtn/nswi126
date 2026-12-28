# UI fuzzer — local and Docker setup

Playwright harness and runner bootstrap for the NSWI126 fuzzer prototype.

Implemented here: Docker/Playwright environment, CLI validation, shared contracts,
seeded randomness, browser lifecycle, local fixtures, the action loop, UI oracles,
and reproducible reports/replay ([#2](https://github.com/vojtn/nswi126/issues/2),
[#3](https://github.com/vojtn/nswi126/issues/3), and
[#4](https://github.com/vojtn/nswi126/issues/4)).

## Layout

```
challenge/fuzzer/
├── Dockerfile                  # mcr.microsoft.com/playwright, version-pinned
├── docker-compose.yml          # one-shot `fuzzer` service
├── playwright.config.ts        # desktop Chromium, short timeouts, auto fixture server
├── scripts/fixture-server.mjs  # dependency-free static server for fixtures/
├── src/
│   ├── types.ts    # shared contracts owned by #2; #3 and #4 consume, never redefine
│   ├── cli.ts      # flag parsing, validation, loopback guard, hard limits
│   ├── random.ts   # seeded mulberry32 + deriveSeed
│   ├── browser.ts  # launch/context/page lifecycle (openRun)
│   ├── actions.ts  # live DOM discovery and click/fill/hover/scroll actions
│   ├── oracles.ts  # per-step viewport, visibility, occlusion, and link checks
│   ├── fuzzer.ts   # bounded seeded loop and shared RunResult producer
│   ├── report.ts   # JSON reports, finding screenshots, trace storage, and validation
│   └── index.ts    # CLI entry point
├── fixtures/       # clean.html (no defects) and faulty.html (known-bad states)
└── tests/          # unit tests (*.test.ts) and browser tests (*.spec.ts)
```

## Running the fuzzer

```bash
cd challenge/fuzzer
npm run fixture &                                  # serve fixtures on :8080
npm run fuzz -- --url http://localhost:8080/clean.html --seed 42 --budget 25
```

`--seed` and `--budget` are required; the same seed and budget must select the same
actions. `--dry-run` validates input and exits without launching a browser.

The CLI refuses any non-loopback target unless you pass `--allow-remote`, which exists
only for targets you are explicitly authorized to test. Budget is capped at 200 actions
and timeouts at 30 s so a run cannot escape its caller.

## How the fuzzing loop works

The runner performs a seeded, bounded walk through the page rather than generating
arbitrary input. On each iteration it:

1. Scans the current DOM for links, buttons, and form controls, including controls
   revealed by earlier actions.
2. Checks the page for interactive controls outside the viewport, hidden or occluded
   controls, and links that point outside the authorized target origin.
3. Builds candidate click, fill, and hover actions for visible, enabled controls, plus
   a page scroll action, then uses the seed to choose one. Click candidates are limited
   to same-origin links, buttons, and button-like inputs; fill values are generated
   deterministically.
4. Executes the action with the configured timeout and records its kind, target,
   outcome, and URL before and after the action. An attempted cross-origin navigation
   is blocked and reported instead of followed.
5. Scans the updated page and checks it again. Page errors, console errors, failed or
   timed-out actions, and UI-oracle findings are recorded in the run result.

A normal run repeats until it reaches the action budget; findings do not stop it early.
Because discovery runs again after each action, later iterations can act on controls
exposed by a click, hover, or scroll. Replay uses the saved action sequence instead of
choosing new actions, and runs no more steps than the saved trace contains or the
configured budget allows. It performs the same checks and produces a new report.

Each run prints findings to stdout and writes `report.json`, a Playwright `trace.zip`,
and a viewport screenshot for every finding under `reports/<run-id>/` by default.
The JSON report includes the original target, seed, budget, viewport, timeouts, action
trace, findings, and artifact paths. Use `--report-dir <path>` to change the artifact
directory. Screenshots and traces can include page content; treat them as sensitive
test artifacts and do not commit them.

Replay a report's exact action prefix with the original run settings:

```bash
npm run fuzz -- \
  --url http://localhost:8080/faulty.html --seed 42 --budget 25 \
  --replay reports/<run-id>/report.json
```

Replay requires the same target URL, seed, budget, timeouts, authorization scope,
and viewport as the recorded run. It executes the stored selectors/actions directly
instead of choosing new random actions. The new replay itself receives a fresh report
and trace.

## Run with Docker (no local browser install needed)

```bash
cd challenge/fuzzer
docker compose build      # once, and again when package.json changes
docker compose run --rm fuzzer
```

Sources are bind-mounted and `node_modules` lives in a named volume, so you edit on
the host and rerun `docker compose run --rm fuzzer` without rebuilding. Rebuild only
when `package.json` changes.

## Run on the host

```bash
cd challenge/fuzzer
npm install
npx playwright install chromium
npm test
```

## Other commands

| Command | Purpose |
|---|---|
| `npm run check` | Typecheck then test. Use this as the package validation command. |
| `npm test` | Run the suite (starts the fixture server automatically). |
| `npm run test:headed` | Same, with a visible browser. Host only. |
| `npm run typecheck` | `tsc --noEmit`. |
| `npm run fuzz -- …` | Run the fuzzer CLI (see above). |
| `npm run fixture` | Serve `fixtures/` on <http://localhost:8080> on its own. |
| `npm run docker:build` / `docker:test` | Wrappers for the compose commands. |

After a failed run, open `playwright-report/index.html` for the trace and screenshot.

## Decisions worth knowing

- **Version pinning.** `Dockerfile` and `package.json` must declare the same Playwright
  version. The image ships matching browsers; a mismatch fails at launch.
- **`shm_size: 1gb`.** Chromium crashes mid-navigation on Docker's default 64 MB `/dev/shm`.
- **Fixture served by the test run.** `webServer` in `playwright.config.ts` starts the
  server, so `localhost` is correct both on the host and inside the container — no
  service discovery or host networking needed.
- **Short timeouts by default.** `actionTimeout` 3 s / `navigationTimeout` 5 s, because a
  control that never becomes actionable is a finding, not something to wait 30 s for.
- **Desktop Chromium only**, per the brief allowing a single environment. Add a project
  in `playwright.config.ts` for mobile later.
- **Localhost only.** Point the fuzzer at local or explicitly authorized targets.

## Adding tests

Drop a `*.spec.ts` in `tests/`, navigate with a path relative to the fixture root
(`await page.goto('/')`), and add fixture pages under `fixtures/`.
