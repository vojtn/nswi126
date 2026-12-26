import { expect, test } from '@playwright/test';

/**
 * Guards the fixture itself: issue #3's oracle tests assert against these pages, so
 * a silent fixture change would make their pass/fail results meaningless.
 */

test('clean fixture keeps every control inside the viewport', async ({ page }) => {
  await page.goto('/clean.html');

  await expect(page).toHaveTitle(/clean fixture/i);

  const outside = await page.evaluate(() => {
    const interactive = 'a[href], button, input, select, textarea';
    return [...document.querySelectorAll<HTMLElement>(interactive)].filter((element) => {
      const box = element.getBoundingClientRect();
      return box.right > innerWidth || box.bottom > innerHeight || box.left < 0 || box.top < 0;
    }).length;
  });

  expect(outside).toBe(0);
});

test('clean fixture reveals controls only after an action', async ({ page }) => {
  await page.goto('/clean.html');

  await expect(page.getByRole('button', { name: 'Late control' })).toBeHidden();

  await page.getByRole('button', { name: 'Reveal more controls' }).click();

  const late = page.getByRole('button', { name: 'Late control' });
  await expect(late).toBeVisible();

  // In-place update must not navigate: fuzzers must not treat it as a defect.
  const url = page.url();
  await late.click();
  await expect(late).toHaveAttribute('data-pressed', 'true');
  expect(page.url()).toBe(url);
});

test('faulty fixture exposes the known-bad states', async ({ page }) => {
  await page.goto('/faulty.html');

  const state = await page.evaluate(() => {
    const rect = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      const box = element?.getBoundingClientRect();
      return box ? { right: box.right, left: box.left } : null;
    };

    const covered = document.querySelector('#covered');
    const box = covered?.getBoundingClientRect();
    const hit = box
      ? document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      : null;

    return {
      offscreenRight: rect('#offscreen')?.right ?? 0,
      viewportWidth: innerWidth,
      ariaHidden: document.querySelector('#aria-hidden-button')?.closest('[aria-hidden="true"]'),
      coveredHitIsOverlay: hit?.id === 'overlay',
    };
  });

  expect(state.offscreenRight).toBeGreaterThan(state.viewportWidth);
  expect(state.ariaHidden).toBeTruthy();
  expect(state.coveredHitIsOverlay).toBe(true);
});

test('faulty fixture throws an uncaught page error on click', async ({ page }) => {
  await page.goto('/faulty.html');

  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.getByRole('button', { name: 'Throws on click' }).click();

  expect(errors.join('\n')).toContain('deliberate uncaught error');
});
