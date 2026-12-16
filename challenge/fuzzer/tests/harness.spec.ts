import { expect, test } from '@playwright/test';

// Harness smoke test only: it proves the fixture server, the browser launch and
// the Playwright config all work. Real oracle coverage belongs to issues #3 and #4.
test('fixture is served and the browser is functional', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle(/fuzzer fixture/i);
  await expect(page.getByRole('button', { name: 'Working control' })).toBeVisible();

  // JS execution and real input events, which is what the fuzzer relies on.
  await page.evaluate(() => {
    const button = document.querySelector<HTMLButtonElement>('#ok-button');
    button?.addEventListener('click', () => {
      button.dataset.clicked = 'true';
    });
  });
  await page.getByRole('button', { name: 'Working control' }).click();

  await expect(page.locator('#ok-button')).toHaveAttribute('data-clicked', 'true');
});
