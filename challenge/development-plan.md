# UI fuzzer development plan

## Goal and MVP scope

Build a minimal Playwright-based web UI fuzzer that performs bounded, realistic user actions and reports reproducible usability or interaction failures. Start with desktop Chromium and an explicitly authorized local target; accept a target URL, deterministic seed, and action budget.

See [tool-analysis.md](./tool-analysis.md) for the Playwright choice; this document is the source of truth for implementation architecture and workstreams.

The runner will discover links, buttons, and form controls from the live page, then use a seeded random walk to click, fill, hover, or scroll. It will rescan after each action so controls revealed by menus or other interactions can be reached. Keep action and navigation timeouts short, record failures as findings, and stop at the configured budget.

The MVP satisfies the brief's generated-test requirement by saving the selected actions as a serialized trace that `src/replay.ts` can execute. This replayable trace is the MVP's generated test artifact; generating standalone Playwright specs is deferred.

Check for concrete signals: interactive elements outside the viewport, hidden or occluded controls that remain interactive, page/browser errors, failed or timed-out actions, and observed link destinations. Do not treat every click without navigation as a bug; many controls update the page in place.

## Architecture

Use one integrated loop rather than separate discovery and replay services. The loop discovers the current UI, selects and executes an action, checks the resulting page, and either continues or records a finding:

```mermaid
flowchart LR
  A["URL, seed, action budget"] --> B[Scan live DOM]
  B --> C[Choose seeded action]
  C --> D[Execute in Playwright]
  D --> E[Check UI oracles]
  E -->|clean and budget remains| B
  E -->|finding or budget ends| F[Report and artifacts]
```

Use TypeScript and Playwright, starting with desktop Chromium. Keep the package self-contained under `challenge/fuzzer/`, with responsibilities separated into small modules:

- `src/cli.ts` parses and validates the target URL, seed, and action budget.
- `src/fuzzer.ts` owns run initialization, browser lifecycle, seeded action selection, and the bounded loop.
- `src/actions.ts` discovers eligible controls and executes supported actions.
- `src/oracles.ts` evaluates post-action page state and produces findings.
- `src/types.ts` defines shared run options, action-trace entries, and finding contracts.
- `src/report.ts` writes structured findings and artifacts.
- `src/replay.ts` replays a recorded trace prefix.
- A local fixture and package tests provide known-good and intentionally faulty UI states.

Each finding should capture the seed, action trace, URL before and after, affected element description, oracle result, and run metadata. Save a screenshot and Playwright trace for failing runs, and support replaying the recorded action prefix. Automated shrinking and generated standalone specs are outside the MVP.

## Workstreams

The implementation is divided into three GitHub issues so contributors can work on bounded areas:

1. [#2 Bootstrap the TypeScript/Playwright fuzzer runner](https://github.com/vojtn/nswi126/issues/2): package and Chromium setup, CLI validation, shared contracts, seeded randomness, browser lifecycle, and local fixture.
2. [#3 Implement the seeded action loop and UI oracles](https://github.com/vojtn/nswi126/issues/3): live DOM rescanning, bounded actions, post-action checks, and focused tests. Depends on the shared contracts from #2.
3. [#4 Add reproducible findings, artifacts, and replay](https://github.com/vojtn/nswi126/issues/4): structured reports, screenshots/traces, trace-prefix replay, and tests. Consumes the contracts from #2 and findings/traces from #3.

## Validation

Use only a local fixture for automated and manual fuzz runs. Add focused tests for seeded action selection and oracle results, plus Playwright integration coverage. Verify that:

- A faulty fixture produces the expected viewport or visibility finding, while a clean fixture does not.
- Repeating a run with the same seed and budget yields the same action choices, and a recorded trace prefix can be replayed.
- Page errors, action timeouts, and URL changes are reported without making the run unbounded.
- The run never exceeds its action budget and discovers controls exposed by earlier actions.
- A failing run saves the structured report and expected screenshot/trace artifacts.

Define and document the package-level validation command when the package is bootstrapped; the repository currently has no existing test setup.

## Safety and deferred scope

Default to `localhost` targets. Require explicit opt-in for any other authorized target, and use conservative action/time limits. Do not run against public sites without authorization.

The MVP excludes security payloads, broad multi-browser/mobile coverage, automated shrinking, and generated standalone test specs. The separate MCP follow-up in [issue #6](https://github.com/vojtn/nswi126/issues/6) tracks a later `repro_spec` tool; that standalone-spec output is distinct from the MVP's serialized trace and replay support.
