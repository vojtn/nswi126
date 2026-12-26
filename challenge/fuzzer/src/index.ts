import { CliError, HelpRequested, USAGE, isDryRun, parseRunOptions } from './cli.ts';
import { openRun } from './browser.ts';

/**
 * Entry point: validate input, launch a browser, open the target, tear down.
 *
 * Issue #3 replaces the placeholder marked below with the seeded action loop and
 * the oracle pass. Everything around it (validation, lifecycle, limits) is already
 * in place and must not be duplicated.
 */

async function main(argv: string[]): Promise<number> {
  const options = parseRunOptions(argv);

  if (isDryRun(argv)) {
    console.log(
      `dry run: seed=${options.seed} budget=${options.actionBudget} ` +
        `scope=${options.scope} target=${options.url.toString()}`,
    );
    return 0;
  }

  const session = await openRun(options);

  try {
    const finalUrl = await session.start();
    console.log(
      `run ready: target=${finalUrl} seed=${options.seed} budget=${options.actionBudget} ` +
        `viewport=${options.viewport.width}x${options.viewport.height}`,
    );
    // TODO(#3): seeded action loop and oracle pass go here, bounded by
    // options.actionBudget, emitting ActionTraceEntry and Finding values.
    console.log('bootstrap: no actions performed (action loop lands in #3)');
    return 0;
  } finally {
    await session.close();
  }
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    if (error instanceof HelpRequested) {
      console.log(error.message);
      return;
    }
    console.error(error instanceof CliError ? `error: ${error.message}` : error);
    process.exitCode = 1;
  });
