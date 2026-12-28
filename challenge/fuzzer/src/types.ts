/**
 * Shared contracts for the fuzzer.
 *
 * Issue #2 owns this file. Issues #3 (action loop and oracles) and #4 (report and
 * replay) consume these types and must not redefine them. Coordinate any change
 * here before depending on it, because both workstreams build against it.
 */

/** Action kinds the MVP supports. #3 executes them; #4 replays them. */
export type ActionKind = 'click' | 'fill' | 'hover' | 'scroll';

/**
 * How far a run may reach. `local` allows loopback hosts only; `authorized` is
 * set solely by the explicit CLI opt-in for a non-local target.
 */
export type TargetScope = 'local' | 'authorized';

/** Validated CLI input for one run. */
export interface RunOptions {
  /** Already validated and absolute. */
  url: URL;
  /** Deterministic seed; the same seed and budget must select the same actions. */
  seed: number;
  /** Maximum number of actions to attempt. Always within MAX_ACTION_BUDGET. */
  actionBudget: number;
  /** Per-action ceiling in ms; short on purpose so a hung control becomes a finding. */
  actionTimeoutMs: number;
  /** Per-navigation ceiling in ms. */
  navigationTimeoutMs: number;
  scope: TargetScope;
  /** Viewport used for the run; the MVP is desktop-only. */
  viewport: { width: number; height: number };
  /** Directory for per-run reports and browser artifacts. */
  reportDirectory: string;
  /** Existing report whose action trace should be replayed. */
  replayReport?: string;
}

/** Stable identifier for one run, used to name artifacts. */
export interface RunMetadata {
  runId: string;
  startedAt: string;
  seed: number;
  actionBudget: number;
  /** URL supplied by the caller, before any redirects. */
  requestedUrl: string;
  url: string;
  scope: TargetScope;
  actionTimeoutMs: number;
  navigationTimeoutMs: number;
  viewport: { width: number; height: number };
}

/**
 * One executed step. The trace is the MVP's generated test artifact: replaying the
 * recorded prefix must reproduce the run without rediscovering the random choices.
 */
export interface ActionTraceEntry {
  index: number;
  kind: ActionKind;
  /** Selector that re-locates the element, stable enough to replay. */
  selector: string;
  /** Human-readable element description for reports. */
  element: ElementDescription;
  /** Value written for `fill`, omitted otherwise. */
  value?: string;
  urlBefore: string;
  urlAfter: string;
  outcome: 'succeeded' | 'failed' | 'timed-out';
  /** Populated when outcome is not `succeeded`. */
  error?: string;
}

/** Element metadata safe to store in a report: never raw HTML. */
export interface ElementDescription {
  role?: string;
  name?: string;
  tag: string;
  /** Axis-aligned box in CSS pixels relative to the document origin. */
  rect: { x: number; y: number; width: number; height: number };
}

export type FindingKind =
  /** An interactive control is rendered outside the viewport. */
  | 'element-outside-viewport'
  /** A control is hidden or covered but still interactive. */
  | 'hidden-interactive-control'
  | 'occluded-control'
  /** The page threw or the browser reported an error. */
  | 'page-error'
  /** An action could not be performed. */
  | 'action-failed'
  /** Navigation landed somewhere unexpected. */
  | 'unexpected-navigation';

export type FindingSeverity = 'info' | 'warning' | 'error';

/** A single detected problem, produced by #3 and serialised by #4. */
export interface Finding {
  id: string;
  kind: FindingKind;
  severity: FindingSeverity;
  /** Index into the run's action trace that triggered this finding. */
  actionIndex: number;
  urlBefore: string;
  urlAfter: string;
  element?: ElementDescription;
  /** Viewport size the check ran against, needed to judge `rect`. */
  viewport: { width: number; height: number };
  detail: string;
  detectedAt: string;
  /** Artifact paths as recorded by #4; absent until reporting writes them. */
  artifacts?: { screenshot?: string; trace?: string };
}

/**
 * Result handed from the loop (#3) to the reporter (#4).
 * An empty `findings` means a clean bounded run.
 */
export interface RunResult {
  metadata: RunMetadata;
  trace: ActionTraceEntry[];
  findings: Finding[];
  finishedAt: string;
  /** Actions actually attempted; never greater than actionBudget. */
  actionsPerformed: number;
}
