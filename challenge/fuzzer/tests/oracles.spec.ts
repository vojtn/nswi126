import { expect, test } from '@playwright/test';
import { chooseAction, scanInteractiveElements, type ActionPlan } from '../src/actions.ts';
import { evaluatePageOracles } from '../src/oracles.ts';
import type { RandomSource } from '../src/random.ts';

test('clean fixture has no known UI oracle findings', async ({ page }) => {
  await page.goto('/clean.html');
  const snapshot = await scanInteractiveElements(page);

  expect(
    evaluatePageOracles(snapshot, {
      actionIndex: 0,
      urlBefore: page.url(),
      urlAfter: page.url(),
      targetOrigin: new URL(page.url()).origin,
    }),
  ).toEqual([]);
});

test('transparent controls that remain pointer-interactive are reported as hidden', async ({ page }) => {
  await page.setContent(
    '<button id="transparent" style="opacity: 0">Invisible control</button>' +
      '<button id="pointer-disabled" style="opacity: 0; pointer-events: none">Not interactive</button>',
  );
  const snapshot = await scanInteractiveElements(page);
  const findings = evaluatePageOracles(snapshot, {
    actionIndex: 0,
    urlBefore: page.url(),
    urlAfter: page.url(),
    targetOrigin: new URL(page.url()).origin,
  });

  expect(
    snapshot.elements.find((element) => element.selector === '#pointer-disabled')?.hiddenInteractive,
  ).toBe(false);
  expect(findings.some((finding) => finding.kind === 'hidden-interactive-control')).toBe(true);
});

test('faulty fixture reports offscreen, hidden, occluded, and external-link controls', async ({ page }) => {
  await page.goto('/faulty.html');
  const snapshot = await scanInteractiveElements(page);
  const findings = evaluatePageOracles(snapshot, {
    actionIndex: 0,
    urlBefore: page.url(),
    urlAfter: page.url(),
    targetOrigin: new URL(page.url()).origin,
  });

  expect(findings.map((finding) => finding.kind)).toEqual(
    expect.arrayContaining([
      'element-outside-viewport',
      'hidden-interactive-control',
      'occluded-control',
      'unexpected-navigation',
    ]),
  );
  expect(findings.find((finding) => finding.kind === 'unexpected-navigation')?.detail).toContain(
    'https://example.invalid/unexpected',
  );
});

test('external links are reported but excluded from click choices', async ({ page }) => {
  await page.goto('/faulty.html');
  const snapshot = await scanInteractiveElements(page);
  let candidates: readonly ActionPlan[] = [];
  const inspectCandidates: RandomSource = {
    seed: 1,
    next: () => 0,
    int: (min) => min,
    pick: <T>(plans: readonly T[]) => {
      candidates = plans as readonly ActionPlan[];
      return candidates.find((action) => action.kind === 'scroll') as T | undefined;
    },
  };

  const selected = chooseAction(
    snapshot,
    inspectCandidates,
    1,
    0,
    new URL(page.url()).origin,
  );

  expect(candidates.some((action) => action.kind === 'click' && action.selector === '#bad-link')).toBe(false);
  expect(selected?.kind).toBe('scroll');
});

test('rescanning after a reveal action discovers the newly visible control', async ({ page }) => {
  await page.goto('/clean.html');
  const initial = await scanInteractiveElements(page);
  expect(initial.elements.some((element) => element.selector === '#late-button' && element.visible)).toBe(false);

  await page.locator('#reveal').click();
  const rescanned = await scanInteractiveElements(page);
  expect(rescanned.elements.some((element) => element.selector === '#late-button' && element.visible)).toBe(true);
});