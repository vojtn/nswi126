# UI fuzzer — local and Docker setup

Playwright harness and runner bootstrap for the NSWI126 fuzzer prototype.

Implemented here: Docker/Playwright environment, CLI validation, shared contracts,
seeded randomness, browser lifecycle, and the local fixture — i.e.
[#2](https://github.com/vojtn/nswi126/issues/2). The action loop and oracles
([#3](https://github.com/vojtn/nswi126/issues/3)) and reporting/replay
([#4](https://github.com/vojtn/nswi126/issues/4)) build on top of it.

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
│   └── index.ts    # entry point; #3 inserts the action loop here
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

`src/index.ts` currently performs no actions — it validates, launches, opens the target
and tears down. The seeded loop and oracles land in #3.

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
