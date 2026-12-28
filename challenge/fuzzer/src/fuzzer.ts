import { randomUUID } from 'node:crypto';
import type { Page, Request, Route } from '@playwright/test';
import { MAX_ACTION_BUDGET } from './cli.ts';
import { chooseAction, executeAction, scanInteractiveElements, type DiscoveredElement } from './actions.ts';
import { createRandom } from './random.ts';
import {
  createActionFailureFinding,
  createPageErrorFinding,
  evaluatePageOracles,
  type OracleContext,
} from './oracles.ts';
import type { RunOptions, RunResult, ActionTraceEntry, Finding } from './types.ts';
import type { RunSession } from './browser.ts';
import type { RandomSource } from './random.ts';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isTimeout(error: unknown): boolean {
  return /timed?\s*out|timeout/i.test(errorMessage(error));
}

function findingKey(finding: Finding): string {
  const rect = finding.element?.rect;
  return [
    finding.kind,
    finding.element?.tag,
    finding.element?.name,
    rect?.x,
    rect?.y,
    rect?.width,
    rect?.height,
    finding.detail,
  ].join('|');
}

function isTopLevelNavigation(request: Request): boolean {
  if (!request.isNavigationRequest()) return false;
  try {
    return request.frame().parentFrame() === null;
  } catch {
    return false;
  }
}

/** Run one bounded seeded walk against the already-authorized target. */
export async function runFuzzer(
  session: RunSession,
  options: RunOptions,
  random: RandomSource = createRandom(options.seed),
  hooks: {
    captureFinding?: (
      runId: string,
      finding: Finding,
      page: Page,
    ) => Promise<{ screenshot?: string } | undefined>;
    replayTrace?: readonly ActionTraceEntry[];
  } = {},
): Promise<RunResult> {
  const page: Page = session.page;
  const startedAt = new Date().toISOString();
  const pendingErrors: string[] = [];
  const pendingNavigations: string[] = [];
  const trace: ActionTraceEntry[] = [];
  const findings: Finding[] = [];
  const seenFindings = new Set<string>();
  const targetOrigin = options.url.origin;
  const actionBudget = Math.max(0, Math.min(MAX_ACTION_BUDGET, Math.floor(options.actionBudget)));
  const stepLimit = hooks.replayTrace ? Math.min(actionBudget, hooks.replayTrace.length) : actionBudget;

  const onPageError = (error: Error) => pendingErrors.push(error.message);
  const onConsole = (message: { type(): string; text(): string }) => {
    if (message.type() === 'error') pendingErrors.push(`console.error: ${message.text()}`);
  };
  const guardNavigation = async (route: Route) => {
    const request = route.request();
    if (isTopLevelNavigation(request)) {
      let destination: URL | undefined;
      try {
        destination = new URL(request.url());
      } catch {
        // Let Playwright handle non-HTTP navigation schemes normally.
      }
      if (destination && destination.origin !== targetOrigin) {
        pendingNavigations.push(destination.toString());
        await route.abort('blockedbyclient').catch(() => {});
        return;
      }
    }
    await route.continue().catch(() => {});
  };

  page.on('pageerror', onPageError);
  page.on('console', onConsole);
  try {
    await session.context.route('**/*', guardNavigation);
    const targetUrl = await session.start();
    const metadata = {
      runId: randomUUID(),
      startedAt,
      seed: options.seed,
      actionBudget,
      requestedUrl: options.url.toString(),
      url: targetUrl,
      scope: options.scope,
      actionTimeoutMs: options.actionTimeoutMs,
      navigationTimeoutMs: options.navigationTimeoutMs,
      viewport: options.viewport,
    };

    const record = async (finding: Finding) => {
      const key = findingKey(finding);
      if (seenFindings.has(key)) return;
      seenFindings.add(key);
      const recorded = { ...finding, id: `finding-${findings.length + 1}` };
      if (hooks.captureFinding) {
        try {
          recorded.artifacts = await hooks.captureFinding(metadata.runId, recorded, page);
        } catch (error) {
          recorded.detail += ` Screenshot capture failed: ${errorMessage(error)}`;
        }
      }
      findings.push(recorded);
    };

    for (let index = 0; index < stepLimit; index++) {
      const urlBefore = page.url();
      const before = await scanInteractiveElements(page);
      const context: OracleContext = {
        actionIndex: index,
        urlBefore,
        urlAfter: urlBefore,
        targetOrigin,
      };
      for (const finding of evaluatePageOracles(before, context)) await record(finding);

      const replayed = hooks.replayTrace?.[index];
      const plan = replayed
        ? {
            kind: replayed.kind,
            selector: replayed.selector,
            element: replayed.element,
            value: replayed.value,
          }
        : chooseAction(before, random, options.seed, index, targetOrigin);
      if (!plan) break;

      let outcome: ActionTraceEntry['outcome'] = 'succeeded';
      let actionError: string | undefined;
      try {
        await executeAction(page, plan, options.actionTimeoutMs);
      } catch (error) {
        actionError = errorMessage(error);
        outcome = isTimeout(error) ? 'timed-out' : 'failed';
      }

      const urlAfter = page.url();
      const entry: ActionTraceEntry = {
        index,
        kind: plan.kind,
        selector: plan.selector,
        element: plan.element,
        value: plan.value,
        urlBefore,
        urlAfter,
        outcome,
        error: actionError,
      };
      trace.push(entry);

      const after = await scanInteractiveElements(page);
      const afterContext = { ...context, urlAfter };
      for (const finding of evaluatePageOracles(after, afterContext)) await record(finding);

      if (actionError) {
        const failedElement: DiscoveredElement =
          before.elements.find((element) => element.selector === plan.selector) ?? {
            selector: plan.selector,
            description: plan.element,
            tag: plan.element.tag,
            visible: true,
            enabled: true,
            clickable: false,
            hoverable: false,
            fillable: false,
            hiddenInteractive: false,
            outsideViewport: false,
            occluded: false,
            fillValues: [],
          };
        await record(
          createActionFailureFinding(`${plan.kind} action ${outcome}: ${actionError}`, failedElement, after, afterContext),
        );
      }

      for (const error of pendingErrors.splice(0)) {
        await record(createPageErrorFinding(error, after, afterContext, findings.length));
      }
      for (const destination of pendingNavigations.splice(0)) {
        await record({
          id: '',
          kind: 'unexpected-navigation',
          severity: 'warning',
          actionIndex: index,
          urlBefore,
          urlAfter,
          element: plan.element,
          viewport: after.viewport,
          detail: `Blocked top-level navigation to ${destination}, outside the authorized target origin.`,
          detectedAt: new Date().toISOString(),
        });
      }
    }

    return {
      metadata,
      trace,
      findings,
      finishedAt: new Date().toISOString(),
      actionsPerformed: trace.length,
    };
  } finally {
    page.off('pageerror', onPageError);
    page.off('console', onConsole);
    await session.context.unroute('**/*', guardNavigation).catch(() => {});
  }
}