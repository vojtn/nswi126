# Tooling analysis: Selenium vs. Cypress vs. Playwright for the NSWI126 UI fuzzer

Task under analysis: [task.md](./task.md) — build a minimal viable prototype of a web UI fuzzer that
simulates user actions and detects annoying or broken UI behaviour.

**Recommendation: Playwright.** All three tools are capable enough to build this prototype, and both
Selenium and Playwright can drive the browser from a custom generator loop and run arbitrary in-page
JavaScript. We recommend Playwright because it needs the least scaffolding to do so — library mode
with plain `await`ed values, device emulation including touch, and in-page oracles in a single
`evaluate` call — which matters most given the two-hour budget. The other two remain workable
options, and the trade-offs are set out below so the choice can be revisited if the team's
constraints differ.

## 1. What the task actually demands

The requirements in the brief that should drive tool choice (rather than a general
"which E2E tool is best" debate):

| # | Requirement in the brief | Capability it implies |
|---|---|---|
| R1 | "The fuzzing tool should **generate tests** that simulate user actions" | Programmatic control: the tool decides the next action at runtime from the live DOM. A static, declarative test-file model is a poor fit. |
| R2 | Detect UI rendered **outside screen/viewport borders** | In-page JS (`getBoundingClientRect` vs. `innerWidth/innerHeight`), plus real scrolling and viewport resizing |
| R3 | Detect **broken functionality** (hidden menu items, dead buttons) | Bulk DOM scans: visibility, `pointer-events`, `disabled`, `aria-hidden`, occlusion via `elementFromPoint` |
| R4 | Form filling, link clicking, **wrong next page** | URL/history observation, navigation events, dialog and download handling, network interception |
| R5 | Desktop **or** mobile — the brief explicitly allows picking just one | *Optional* bonus: viewport + `userAgent` + touch emulation from the same runner, so both can be covered cheaply |
| R6 | Modern frameworks (React/Angular/Vue), HTML/JS/TS | Re-render-tolerant element references, async/hydration awareness |
| R7 | **2-hour MVP**, prototype only | Near-zero setup and driver management, built-in reporting artifacts |

## 2. Requirement fit

| Requirement | Playwright | Cypress | Selenium |
|---|---|---|---|
| R1 dynamic, generator-driven control | ✅ Library mode (`require('playwright')`) — plain `async/await`, loops over discovered elements | ⚠️ Command queue: `cy.get().click()` chains are queued, not awaited values. Dynamic loops need `cy.then()` / custom-command gymnastics; you fight the framework | ✅ Plain API calls, but verbose; no runner (bring pytest / JUnit / TestNG) |
| R2 viewport-overflow oracle | ✅ `page.evaluate` + `page.setViewportSize()`; CDP available for layout queries | ⚠️ Possible via `cy.window().then(...)`, but awkward inside the chain model | ✅ `execute_script` is straightforward |
| R3 bulk DOM scans | ✅ One `evaluate` returns a JSON report of all offenders | ⚠️ Same, but per-assertion chaining | ✅ Same |
| R4 navigation / dialogs / network | ✅ `waitForURL`, `framenavigated`, `route()`, dialogs auto-dismissed | ⚠️ `cy.location()` / `cy.origin()`; multi-origin and new-tab support is constrained | ⚠️ Explicit `switch_to.alert`, no first-class interception (BiDi/CDP workarounds) |
| R5 mobile emulation *(optional — one environment is enough)* | ✅ Device registry ships `viewport` + `userAgent` + `screenSize` + `hasTouch`/`isMobile`; `page.touchscreen.tap()` | ⚠️ `cy.viewport()` presets change size only — no touch, no UA swap | ⚠️ Chromium-only CDP emulation hacks; real devices mean Appium |
| R6 framework-heavy SPAs | ✅ Lazy `Locator` objects re-resolve on every action (re-render safe) + auto-waiting | ✅ Retrying queries are Cypress's strength | ❌ Manual `WebDriverWait` everywhere → flaky fuzz runs |
| R7 2-hour setup | ✅ `npm i -D @playwright/test` + `npx playwright install chromium`; browsers bundled, no driver matching | ⚠️ Binary download + Node-version coupling | ⚠️ Browser/driver pairing (Selenium Manager helps, but browsers must be installed) |
| TypeScript-first project | ✅ Native TS, first-class | ✅ Native TS | ⚠️ JS bindings exist but are the least ergonomic; Selenium's home turf is Java/Python/C# |
| Evidence for the report | ✅ HTML reporter, screenshots, video, **`trace.zip`** replay | ✅ Screenshots / videos, Timeline | ❌ DIY |
| Parallel fuzz sessions | ✅ Workers + projects in config, free | ⚠️ `--parallel` effectively needs Cypress Cloud | ⚠️ Needs Grid |

## 3. Per-tool notes that matter for *fuzzing* specifically

### Playwright — why we recommend it

- **Two modes in one package.** The fuzzer core uses `playwright` as a library (random walk over the
  DOM, no test files at generation time); the *shrunk* failing sequence is emitted as a real
  `@playwright/test` spec. That satisfies R1 ("generates tests") literally, and the generated spec is
  independently runnable and debuggable.
- **Real, browser-level input.** Input goes through the DevTools protocol `Input` domain, so events
  are browser-generated (`isTrusted`) — important when the bug we are hunting is "the handler never
  fired".
- **CDP escape hatch** (`context.newCDPSession(page)`) for things the API does not expose
  (overlay/layout inspection, network and CPU throttling).
- **Concrete MVP oracles** implementable in one injected function:
  - bounding rect outside the viewport,
  - `document.elementFromPoint(center) !== element` (occluded / unreachable control),
  - `offsetParent === null` on a still-focusable node,
  - `pointer-events: none` on a click target,
  - `aria-hidden="true"` wrapping an interactive node,
  - horizontal overflow (`scrollWidth > clientWidth`) as the mobile-scroll smell.

### Cypress — why we'd not pick it

- The **queued-command architecture is our main objection**, not its end-to-end quality. A fuzzer needs
  `const targets = await scan(); await click(targets[i])` with real values; Cypress deliberately does
  not hand you elements as awaited values. Every dynamic decision becomes `.then()` nesting or a
  custom command, which burns the two hours on plumbing.
- Events are dispatched by Cypress's in-page trigger module (`cy.trigger()` uses the application's
  own event constructors) rather than generated by the browser, so handlers that depend on trusted or
  native input behave differently from a real user.
- The mobile story is size-only (`cy.viewport('iphone-x')`): no touch events, no `userAgent`/screen
  emulation, so the optional mobile coverage of R5 would need a different tool.
- Multi-tab and cross-origin navigation (a natural outcome of fuzzing links) is restricted.
- Where it *would* be right: a team already invested in Cypress, component testing, or a readable
  regression suite written and maintained by humans.

### Selenium — viable, but more of the work lands on us

- Pros: W3C-standard WebDriver, genuinely polyglot (Python would be attractive here), Grid for scale,
  Appium for real devices, Selenium Manager now handles driver lookup, no runner opinion imposed.
  It can equally drive a custom generator loop and execute in-page JavaScript (`execute_script`), so
  nothing in the brief is out of reach — the cost is that more of the supporting code is ours.
- Cons for us: no auto-waiting (fuzz runs get flaky fast on React/Vue re-renders), no bundled
  runner / reporter / trace, more boilerplate per action, mobile emulation is not first-class, and
  per-action JSON-wire round trips make a random walk noticeably slower.
- It is the natural choice if the team mandates Python or needs a real device farm, and a reasonable
  one otherwise if the team already knows WebDriver well.

## 4. Popularity / ecosystem signal

npm downloads for the month 2026-11-16 → 2026-12-15:

| Package | Downloads (last month) |
|---|---|
| `playwright` | ≈ 809 M |
| `@playwright/test` | ≈ 607 M |
| `cypress` | ≈ 33 M |
| `selenium-webdriver` | ≈ 9.4 M |

Treat this as a weak signal only: it measures the npm packages, so it over-weights JavaScript and
badly under-counts Selenium, whose main usage is via Java/Python/C# bindings. The practical takeaway
is that Playwright is now the default for new JS/TS browser-automation projects, which means
examples, docs, and agent-generated code will be current — a real advantage when AI agents are part
of the team.

## 5. Known Playwright caveats to design around

1. **Auto-waiting can hide the very bugs we want.** A click that waits 30 s for actionability *is*
   the finding. Set short `actionTimeout` / `navigationTimeout` (e.g. 2–5 s) and record timeouts as
   issues instead of letting them fail the run.
2. **BFCache is disabled by default and back/forward restoration is unsupported** — a `page.goBack()`
   restore bypasses the navigation lifecycle Playwright tracks and desynchronises the `Page`. For the
   "wrong next page" check, assert on `waitForURL` / `framenavigated` rather than on back-navigation
   state.
3. **Hydration races**: Playwright acts as a very fast user and may click an enabled-but-not-yet-wired
   button. Mitigation for a fuzzer: a settle step (network-idle or short stability wait) before each
   scan, and treat "click had no effect" as a signal, not an error.
4. **Firefox quirk**: a page-triggered navigation can abort `page.goto()` with `NS_BINDING_ABORTED` —
   retry or ignore that specific error.
5. **Install weight**: browsers are a few hundred MB; install only Chromium for the MVP and add
   WebKit/Firefox as extra projects later.
6. **Scope discipline**: fuzz only `localhost` / explicitly authorised targets, with a bounded action
   budget.

## 6. Recommended MVP shape (Playwright)

```mermaid
flowchart LR
  A[Target URL + seed] --> B[Crawler: scan interactive elements]
  B --> C["Fuzzer: pick action<br/>click / fill / hover / scroll / back"]
  C --> D["Playwright page<br/>real input events"]
  D --> E["Oracle pass after each step<br/>viewport / occlusion / visibility / URL"]
  E -->|clean| B
  E -->|issue| F["Report: seed, action trace,<br/>screenshot, trace.zip"]
  F --> G["Shrink trace and emit<br/>repro .spec.ts"]
```

Deliberately small: one seeded random walk, ~4 action types, ~5 oracles, JSON + HTML report, one
generated repro spec. Since the brief allows focusing on a single environment, we'd start with the
desktop project only; adding mobile later is one extra entry in the same config
(`devices['Desktop Chrome']`, `devices['iPhone 13']`).

## 7. Exposing the fuzzer to agents (MCP support)

We build this prototype *with* coding agents, on two machines, cooperating through this repository —
so it is worth asking whether the fuzzer should also be *operable by* agents, rather than only by a
human at a terminal. The Model Context Protocol (MCP) is the current standard for that: a tool
server publishes typed tools, and any MCP client (VS Code, Claude, Gemini CLI, …) can discover and
call them.

**Position: worth doing, but as a thin façade added last.** The Playwright recommendation above is
what makes this cheap — because the core is a library of `async` functions returning plain objects,
an MCP server is roughly a schema plus a dispatch table, not a second architecture.

```mermaid
flowchart TD
  A["core/ (pure TS library)<br/>scan, act, oracles, shrink"] --> B["cli/ (nswi126-fuzz)<br/>--json findings.json"]
  A --> C["mcp/ (thin server)<br/>@modelcontextprotocol/sdk"]
  B --> D["CI, humans, any agent with a shell"]
  C --> E["MCP clients / agents without a shell"]
```

### Proposed tools

| Tool | Shape | Rationale |
|---|---|---|
| `check_page` | **synchronous**: `(url, viewport, seed?)` → findings | The highest-value tool. A single-pass oracle scan (overflow, occlusion, hidden-but-focusable, horizontal scroll). Deterministic, seconds, no run lifecycle — an agent can use it as a verification step while working on something else. |
| `fuzz_start` | `(url, budget, profile, seed)` → `run_id` | Starts the random walk and returns immediately. |
| `fuzz_status` / `fuzz_results` | `(run_id)` → compact findings + artifact paths | Polling model, so a long run does not block the tool call. |
| `fuzz_stop` | `(run_id)` | Agents must be able to abort what they started. |
| `repro_spec` | `(finding_id)` → `.spec.ts` text | Closes the "generates tests" loop from the brief; the agent can run and shrink it itself. |

The `start`/`status` split is not cosmetic: MCP is request/response, so a single blocking `fuzz` tool
would hit client timeouts on any run longer than a few seconds.

### Constraints that belong in code, not in the prompt

1. **Target allow-list enforced by the server.** Default to `localhost` and private ranges; refuse
   anything else unless explicitly configured. An agent-callable fuzzer pointed at an arbitrary URL is
   a denial-of-service tool, and a guardrail written only in documentation is not a guardrail.
2. **Bounded budgets by default** — max actions, max seconds, max depth — so a confused agent cannot
   launch an unbounded crawl.
3. **Compact findings, never DOM dumps.** Return
   `{ id, kind, url, viewport, element: { selector, role, name }, rect, viewportRect, severity, artifact }`
   and put screenshots and `trace.zip` on disk as paths. Otherwise one finding floods the agent's
   context window and the tool stops being usable.

### Honest counter-argument

An agent that already has a terminal does not strictly need MCP: `nswi126-fuzz --url … --json`
delivers most of the value, works in CI, works for humans, and costs nothing extra. MCP adds typed
schemas, discoverability, no shell-quoting pain, and access from clients without shell access. That is
real, but it is the last 20% — and the brief says to avoid spending time on anything that is not the
minimal viable product. A half-finished MCP server with no working fuzzer behind it is worse than a
working fuzzer with a README.

### Build order

1. `core/` library + `cli/` with `--json`. **This is the deliverable**; stop here if time runs out.
2. Freeze and document the findings schema — it is the shared contract for both front ends.
3. `mcp/` exposing `check_page` first (synchronous, so the run-lifecycle problem is avoided entirely).
4. Add `fuzz_start` / `fuzz_status` / `repro_spec` only if time remains.

This ordering also splits cleanly between two agents on two machines: one owns `core/` + `cli/`, the
other owns `mcp/` against the frozen findings schema — an interface boundary that keeps parallel work
from colliding.

## 8. Bottom line

All three can produce a working prototype; the difference is how much scaffolding each needs and how
much of it we would have to write ourselves.

| Tool | Verdict |
|---|---|
| **Playwright** | **Recommended.** Library mode matches a generator loop, `evaluate` keeps the oracles cheap, device emulation is available if we want mobile too, and it can emit runnable specs as output. |
| **Selenium** | A genuine alternative — it can also run a generator loop and execute in-page JS, and is the better fit if Python is mandated or a real device farm is needed. Expect to hand-roll waiting, reporting, and mobile emulation. |
| **Cypress** | Not our choice for this brief. Its queued-command model and size-only viewport emulation work against a dynamically generated fuzz loop, though it remains a good tool for hand-written suites. |

On delivery shape: build the library and CLI first, and add the MCP façade (section 7) only once the
fuzzer works — it is a cheap, high-visibility extra, not a prerequisite.

## 9. Sources

- Playwright: [Emulation](https://playwright.dev/docs/emulation),
  [Locators](https://playwright.dev/docs/locators),
  [Navigations](https://playwright.dev/docs/navigations),
  [Test options](https://playwright.dev/docs/api/class-testoptions),
  [CDPSession](https://playwright.dev/docs/api/class-cdpsession)
- Cypress: [How Cypress works](https://docs.cypress.io/app/core-concepts/introduction-to-cypress),
  [`cy.viewport()`](https://docs.cypress.io/api/commands/viewport),
  [`.trigger()`](https://docs.cypress.io/api/commands/trigger)
- Selenium: [Documentation overview](https://www.selenium.dev/documentation/),
  [Selenium Manager](https://www.selenium.dev/documentation/selenium_manager/)
- Model Context Protocol: [specification and TypeScript SDK](https://modelcontextprotocol.io)
  (used for the framing in section 7)
- npm download counts from `api.npmjs.org/downloads/point/last-month/<pkg>`

> Sourcing caveat: several Cypress conceptual pages (why-Cypress, limitations, multiple-drivers,
> compatibility) returned 404 at the time of research, so the Cypress assessment rests on the pages
> listed above plus its documented command architecture.
