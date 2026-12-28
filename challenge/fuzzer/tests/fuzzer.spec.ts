import { expect, test } from '@playwright/test';
import { openRun } from '../src/browser.ts';
import type { ActionPlan } from '../src/actions.ts';
import { parseRunOptions } from '../src/cli.ts';
import { runFuzzer } from '../src/fuzzer.ts';
import type { RandomSource } from '../src/random.ts';

const fixtureOrigin = process.env.FIXTURE_ORIGIN ?? 'http://localhost:8080';

function options(seed: number, budget: number, path = 'clean.html', actionTimeout?: number) {
  const args = [
    '--url',
    `${fixtureOrigin}/${path}`,
    '--seed',
    String(seed),
    '--budget',
    String(budget),
  ];
  if (actionTimeout !== undefined) args.push('--action-timeout', String(actionTimeout));
  return parseRunOptions(args);
}

async function run(seed: number, budget: number) {
  const runOptions = options(seed, budget);
  const session = await openRun(runOptions);
  try {
    return await runFuzzer(session, runOptions);
  } finally {
    await session.close();
  }
}

test('same seed repeats choices and the runner respects its action budget', async () => {
  const first = await run(827, 6);
  const second = await run(827, 6);
  const choices = (result: typeof first) =>
    result.trace.map(({ kind, selector, value }) => ({ kind, selector, value }));

  expect(first.actionsPerformed).toBe(6);
  expect(first.actionsPerformed).toBeLessThanOrEqual(first.metadata.actionBudget);
  expect(first.trace).toHaveLength(6);
  expect(choices(second)).toEqual(choices(first));
});

test('the action loop rescans and can act on a control revealed by a prior action', async () => {
  const runOptions = options(5, 2);
  const session = await openRun(runOptions);
  let selection = 0;
  const scriptedRandom: RandomSource = {
    seed: runOptions.seed,
    next: () => 0,
    int: (min) => min,
    pick: <T>(plans: readonly T[]) => {
      const actions = plans as readonly ActionPlan[];
      const wanted = selection++ === 0 ? '#reveal' : '#late-button';
      return (actions.find((action) => action.kind === 'click' && action.selector === wanted) ?? actions[0]) as T | undefined;
    },
  };

  try {
    const result = await runFuzzer(session, runOptions, scriptedRandom);
    expect(result.trace.map(({ kind, selector }) => ({ kind, selector }))).toEqual([
      { kind: 'click', selector: '#reveal' },
      { kind: 'click', selector: '#late-button' },
    ]);
    expect(result.trace).toHaveLength(2);
    expect(result.actionsPerformed).toBeLessThanOrEqual(runOptions.actionBudget);
  } finally {
    await session.close();
  }
});

test('page errors become findings and navigation URLs are captured in the trace', async () => {
  const errorOptions = options(12, 1, 'faulty.html');
  const errorSession = await openRun(errorOptions);
  const clickBrokenControl: RandomSource = {
    seed: errorOptions.seed,
    next: () => 0,
    int: (min) => min,
    pick: <T>(plans: readonly T[]) => {
      const actions = plans as readonly ActionPlan[];
      return actions.find((action) => action.kind === 'click' && action.selector === '#broken-handler') as T | undefined;
    },
  };

  try {
    const result = await runFuzzer(errorSession, errorOptions, clickBrokenControl);
    expect(result.trace[0]?.outcome).toBe('succeeded');
    expect(result.findings.some((finding) => finding.kind === 'page-error')).toBe(true);
  } finally {
    await errorSession.close();
  }

  const linkOptions = options(13, 1);
  const linkSession = await openRun(linkOptions);
  const clickLocalLink: RandomSource = {
    seed: linkOptions.seed,
    next: () => 0,
    int: (min) => min,
    pick: <T>(plans: readonly T[]) => {
      const actions = plans as readonly ActionPlan[];
      return actions.find((action) => action.kind === 'click' && action.selector === '#to-faulty') as T | undefined;
    },
  };

  try {
    const result = await runFuzzer(linkSession, linkOptions, clickLocalLink);
    expect(result.trace[0]?.urlBefore).toContain('/clean.html');
    expect(result.trace[0]?.urlAfter).toContain('/faulty.html');
  } finally {
    await linkSession.close();
  }
});

test('action timeouts are findings and do not stop the bounded run', async () => {
  const runOptions = options(19, 2, 'faulty.html', 250);
  const session = await openRun(runOptions);
  let choice = 0;
  const timeoutThenScroll: RandomSource = {
    seed: runOptions.seed,
    next: () => 0,
    int: (min) => min,
    pick: <T>(plans: readonly T[]) => {
      const actions = plans as readonly ActionPlan[];
      const selected =
        choice++ === 0
          ? actions.find((action) => action.kind === 'click' && action.selector === '#covered')
          : actions.find((action) => action.kind === 'scroll');
      return selected as T | undefined;
    },
  };

  try {
    const result = await runFuzzer(session, runOptions, timeoutThenScroll);
    expect(result.actionsPerformed).toBe(2);
    expect(result.trace[0]?.outcome).toBe('timed-out');
    expect(result.trace[1]?.kind).toBe('scroll');
    expect(result.findings.some((finding) => finding.kind === 'action-failed')).toBe(true);
  } finally {
    await session.close();
  }
});