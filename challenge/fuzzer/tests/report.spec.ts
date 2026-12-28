import { expect, test } from '@playwright/test';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ActionPlan } from '../src/actions.ts';
import { openRun } from '../src/browser.ts';
import { parseRunOptions } from '../src/cli.ts';
import { runFuzzer } from '../src/fuzzer.ts';
import { readRunReport, RunReportWriter } from '../src/report.ts';
import type { RandomSource } from '../src/random.ts';

const fixtureOrigin = process.env.FIXTURE_ORIGIN ?? 'http://localhost:8080';

function faultyOptions() {
  return parseRunOptions([
    '--url',
    `${fixtureOrigin}/faulty.html`,
    '--seed',
    '37',
    '--budget',
    '1',
  ]);
}

function clickBrokenHandler(seed: number): RandomSource {
  return {
    seed,
    next: () => 0,
    int: (min) => min,
    pick: <T>(plans: readonly T[]) =>
      (plans as readonly ActionPlan[]).find((plan) => plan.kind === 'click' && plan.selector === '#broken-handler') as
        | T
        | undefined,
  };
}

test('writes finding screenshots and a trace, then replays the saved action prefix', async () => {
  const options = faultyOptions();
  const outputDirectory = await mkdtemp(join(tmpdir(), 'nswi126-fuzzer-report-'));
  const writer = new RunReportWriter(outputDirectory);
  const firstSession = await openRun(options);
  let reportPath = '';
  let firstRunId = '';

  try {
    await firstSession.context.tracing.stop().catch(() => {});
    await writer.start(firstSession);
    const result = await runFuzzer(firstSession, options, clickBrokenHandler(options.seed), {
      captureFinding: (runId, finding, page) => writer.captureFinding(runId, finding, page),
    });
    const files = await writer.finish(firstSession, result);
    reportPath = files.reportPath;
    firstRunId = result.metadata.runId;

    expect(result.trace).toHaveLength(1);
    expect(result.trace[0]?.selector).toBe('#broken-handler');
    expect(result.findings.length).toBeGreaterThan(0);
    expect((await stat(files.tracePath)).size).toBeGreaterThan(0);
    const findingWithScreenshot = result.findings.find((finding) => finding.artifacts?.screenshot);
    expect(findingWithScreenshot).toBeDefined();
    expect(
      (await stat(join(outputDirectory, firstRunId, findingWithScreenshot!.artifacts!.screenshot!))).size,
    ).toBeGreaterThan(0);
    expect(findingWithScreenshot?.artifacts?.trace).toBe('trace.zip');
  } finally {
    await writer.abort(firstSession);
    await firstSession.close();
  }

  const saved = await readRunReport(reportPath);
  expect(saved.trace[0]?.selector).toBe('#broken-handler');
  expect(saved.metadata.seed).toBe(options.seed);

  const replaySession = await openRun(options);
  try {
    const replay = await runFuzzer(replaySession, options, clickBrokenHandler(options.seed), {
      replayTrace: saved.trace,
    });
    expect(replay.trace.map(({ kind, selector, value }) => ({ kind, selector, value }))).toEqual(
      saved.trace.map(({ kind, selector, value }) => ({ kind, selector, value })),
    );
    expect(replay.actionsPerformed).toBe(saved.trace.length);
    expect(replay.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'page-error',
          detail: expect.stringContaining('fixture: deliberate uncaught error'),
        }),
      ]),
    );
  } finally {
    await replaySession.close();
    await rm(outputDirectory, { recursive: true, force: true });
  }
});

test('rejects malformed or unsupported report files', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nswi126-fuzzer-invalid-report-'));
  const invalidPath = join(directory, 'report.json');
  try {
    await writeFile(invalidPath, '{invalid json', 'utf8');
    await expect(readRunReport(invalidPath)).rejects.toThrow(/not valid JSON/);
    await writeFile(invalidPath, JSON.stringify({ schemaVersion: 999, result: {} }), 'utf8');
    await expect(readRunReport(invalidPath)).rejects.toThrow(/unsupported version or invalid run data/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});