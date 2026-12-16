import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { RunOptions } from './types.ts';

/**
 * Browser and run lifecycle.
 *
 * Issue #2 owns launch and teardown. #3 builds the loop on top of `openRun` and
 * must always release the returned resources, including on error.
 */

export interface RunSession {
  browser: Browser;
  context: BrowserContext;
  page: Page;
  /** Navigates to the configured target and returns the final URL. */
  start(): Promise<string>;
  /** Idempotent; safe to call from a finally block. */
  close(): Promise<void>;
}

export async function openRun(options: RunOptions): Promise<RunSession> {
  const browser = await chromium.launch({ headless: true });

  try {
    const context = await browser.newContext({
      viewport: options.viewport,
      // A fuzzer should see the same first-visit experience every run.
      bypassCSP: false,
    });

    context.setDefaultTimeout(options.actionTimeoutMs);
    context.setDefaultNavigationTimeout(options.navigationTimeoutMs);

    const page = await context.newPage();

    return {
      browser,
      context,
      page,
      async start() {
        await page.goto(options.url.toString(), { waitUntil: 'load' });
        return page.url();
      },
      async close() {
        // Closing the browser also closes its contexts and pages.
        await browser.close();
      },
    };
  } catch (error) {
    // Never leak a browser if setup fails partway through.
    await browser.close().catch(() => {});
    throw error;
  }
}
