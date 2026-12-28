import { CliError, HelpRequested, USAGE, isDryRun, parseRunOptions } from './cli.ts';
import { openRun } from './browser.ts';
import { runFuzzer } from './fuzzer.ts';

/**
 * Entry point: validate input, launch a browser, fuzz the target, tear down.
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
    const result = await runFuzzer(session, options);
    console.log(
      `run complete: target=${result.metadata.url} seed=${options.seed} ` +
        `actions=${result.actionsPerformed}/${options.actionBudget} findings=${result.findings.length}`,
    );
    for (const finding of result.findings) {
      console.log(`[${finding.severity}] ${finding.kind}: ${finding.detail}`);
    }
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
