import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { MAX_ACTION_BUDGET } from './cli.ts';
import type { RunSession } from './browser.ts';
import type { ActionKind, ActionTraceEntry, Finding, RunResult } from './types.ts';

const REPORT_SCHEMA_VERSION = 1;
const MAX_REPORT_BYTES = 5 * 1024 * 1024;
const ACTION_KINDS = new Set<ActionKind>(['click', 'fill', 'hover', 'scroll']);
const OUTCOMES = new Set(['succeeded', 'failed', 'timed-out']);
const FINDING_KINDS = new Set([
  'element-outside-viewport',
  'hidden-interactive-control',
  'occluded-control',
  'page-error',
  'action-failed',
  'unexpected-navigation',
]);

interface SerializedReport {
  schemaVersion: number;
  result: RunResult;
}

export class ReportError extends Error {}

export interface ReportFiles {
  reportPath: string;
  tracePath: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isViewport(value: unknown): value is { width: number; height: number } {
  return (
    isRecord(value) &&
    isFiniteNumber(value.width) &&
    isFiniteNumber(value.height) &&
    value.width > 0 &&
    value.height > 0
  );
}

function isElementDescription(value: unknown): boolean {
  if (!isRecord(value) || !isString(value.tag) || !isRecord(value.rect)) return false;
  if (value.role !== undefined && !isString(value.role)) return false;
  if (value.name !== undefined && !isString(value.name)) return false;
  const rect = value.rect;
  return ['x', 'y', 'width', 'height'].every((key) => isFiniteNumber(rect[key]));
}

function isTraceEntry(value: unknown, index: number): value is ActionTraceEntry {
  return (
    isRecord(value) &&
    value.index === index &&
    typeof value.kind === 'string' &&
    ACTION_KINDS.has(value.kind as ActionKind) &&
    isString(value.selector) &&
    value.selector.length > 0 &&
    value.selector.length <= 10_000 &&
    isElementDescription(value.element) &&
    (value.value === undefined || isString(value.value)) &&
    isString(value.urlBefore) &&
    isString(value.urlAfter) &&
    typeof value.outcome === 'string' &&
    OUTCOMES.has(value.outcome) &&
    (value.error === undefined || isString(value.error))
  );
}

function isFinding(value: unknown): value is Finding {
  return (
    isRecord(value) &&
    isString(value.id) &&
    typeof value.kind === 'string' &&
    FINDING_KINDS.has(value.kind) &&
    ['info', 'warning', 'error'].includes(String(value.severity)) &&
    Number.isInteger(value.actionIndex) &&
    isString(value.urlBefore) &&
    isString(value.urlAfter) &&
    (value.element === undefined || isElementDescription(value.element)) &&
    isViewport(value.viewport) &&
    isString(value.detail) &&
    isString(value.detectedAt) &&
    (value.artifacts === undefined || isRecord(value.artifacts))
  );
}

function isRunResult(value: unknown): value is RunResult {
  if (!isRecord(value) || !isRecord(value.metadata)) return false;
  const metadata = value.metadata;
  let urlIsValid = false;
  let requestedUrlIsValid = false;
  try {
    const url = new URL(String(metadata.url));
    const requestedUrl = new URL(String(metadata.requestedUrl));
    urlIsValid = url.protocol === 'http:' || url.protocol === 'https:';
    requestedUrlIsValid = requestedUrl.protocol === 'http:' || requestedUrl.protocol === 'https:';
  } catch {
    return false;
  }
  if (
    !isString(metadata.runId) ||
    !isString(metadata.startedAt) ||
    !Number.isInteger(metadata.seed) ||
    (metadata.seed as number) < 0 ||
    (metadata.seed as number) > 0xffffffff ||
    !Number.isInteger(metadata.actionBudget) ||
    (metadata.actionBudget as number) < 1 ||
    (metadata.actionBudget as number) > MAX_ACTION_BUDGET ||
    !isString(metadata.url) ||
    !urlIsValid ||
    !isString(metadata.requestedUrl) ||
    !requestedUrlIsValid ||
    !['local', 'authorized'].includes(String(metadata.scope)) ||
    !Number.isInteger(metadata.actionTimeoutMs) ||
    !Number.isInteger(metadata.navigationTimeoutMs) ||
    !isViewport(metadata.viewport) ||
    !Array.isArray(value.trace) ||
    value.trace.length > (metadata.actionBudget as number) ||
    !value.trace.every((entry, index) => isTraceEntry(entry, index)) ||
    !Array.isArray(value.findings) ||
    !value.findings.every(isFinding) ||
    !isString(value.finishedAt) ||
    value.actionsPerformed !== value.trace.length
  ) {
    return false;
  }
  return true;
}

/** Stores one Playwright trace and a JSON report, with finding-time screenshots. */
export class RunReportWriter {
  readonly #outputDirectory: string;
  #tracing = false;

  constructor(outputDirectory: string) {
    this.#outputDirectory = resolve(outputDirectory);
  }

  async start(session: RunSession): Promise<void> {
    await session.context.tracing.start({ screenshots: true, snapshots: true, sources: false });
    this.#tracing = true;
  }

  async captureFinding(
    runId: string,
    finding: Finding,
    page: Page,
  ): Promise<{ screenshot: string }> {
    const screenshot = `screenshots/${finding.id}.png`;
    const screenshotPath = join(this.#outputDirectory, runId, screenshot);
    await mkdir(join(this.#outputDirectory, runId, 'screenshots'), { recursive: true });
    await page.screenshot({ path: screenshotPath, animations: 'disabled' });
    return { screenshot };
  }

  async finish(session: RunSession, result: RunResult): Promise<ReportFiles> {
    const runDirectory = join(this.#outputDirectory, result.metadata.runId);
    const tracePath = join(runDirectory, 'trace.zip');
    const reportPath = join(runDirectory, 'report.json');
    await mkdir(runDirectory, { recursive: true });

    if (!this.#tracing) throw new ReportError('Playwright tracing was not started for this run.');
    await session.context.tracing.stop({ path: tracePath });
    this.#tracing = false;

    for (const finding of result.findings) {
      finding.artifacts = { ...finding.artifacts, trace: 'trace.zip' };
    }

    const serialized: SerializedReport = { schemaVersion: REPORT_SCHEMA_VERSION, result };
    await writeFile(reportPath, `${JSON.stringify(serialized, null, 2)}\n`, 'utf8');
    return { reportPath, tracePath };
  }

  async abort(session: RunSession): Promise<void> {
    if (!this.#tracing) return;
    this.#tracing = false;
    await session.context.tracing.stop().catch(() => {});
  }
}

/** Loads and validates a report before using its trace for replay. */
export async function readRunReport(reportPath: string): Promise<RunResult> {
  let fileSize: number;
  let contents: string;
  try {
    const info = await stat(reportPath);
    fileSize = info.size;
    if (fileSize > MAX_REPORT_BYTES) {
      throw new ReportError(`Report exceeds the ${MAX_REPORT_BYTES}-byte size limit.`);
    }
    contents = await readFile(reportPath, 'utf8');
  } catch (error) {
    if (error instanceof ReportError) throw error;
    throw new ReportError(`Could not read report '${reportPath}': ${error instanceof Error ? error.message : error}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch {
    throw new ReportError(`Report '${reportPath}' is not valid JSON.`);
  }

  if (
    !isRecord(parsed) ||
    parsed.schemaVersion !== REPORT_SCHEMA_VERSION ||
    !isRunResult(parsed.result)
  ) {
    throw new ReportError(`Report '${reportPath}' has an unsupported version or invalid run data.`);
  }
  return parsed.result;
}