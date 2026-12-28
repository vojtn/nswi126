import { CliError, HelpRequested, USAGE, isDryRun, parseRunOptions } from './cli.ts';
import { openRun } from './browser.ts';
import { runFuzzer } from './fuzzer.ts';
import { ReportError, RunReportWriter, readRunReport } from './report.ts';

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

  const replayResult = options.replayReport ? await readRunReport(options.replayReport) : undefined;
  if (replayResult) {
    const metadata = replayResult.metadata;
    if (metadata.requestedUrl !== options.url.toString()) {
      throw new CliError('Replay report target does not match --url. Use the original target URL.');
    }
    if (
      metadata.seed !== options.seed ||
      metadata.actionBudget !== options.actionBudget ||
      metadata.actionTimeoutMs !== options.actionTimeoutMs ||
      metadata.navigationTimeoutMs !== options.navigationTimeoutMs ||
      metadata.scope !== options.scope ||
      metadata.viewport.width !== options.viewport.width ||
      metadata.viewport.height !== options.viewport.height
    ) {
      throw new CliError('Replay options differ from the original run; match its seed, budget, timeouts, scope, and viewport.');
    }
  }

  const session = await openRun(options);
  const reportWriter = new RunReportWriter(options.reportDirectory);
  let tracingStarted = false;
  let reportSaved = false;

  try {
    await reportWriter.start(session);
    tracingStarted = true;
    const result = await runFuzzer(session, options, undefined, {
      replayTrace: replayResult?.trace,
      captureFinding: (runId, finding, page) => reportWriter.captureFinding(runId, finding, page),
    });
    const files = await reportWriter.finish(session, result);
    tracingStarted = false;
    reportSaved = true;
    console.log(
      `run complete: target=${result.metadata.url} seed=${options.seed} ` +
        `actions=${result.actionsPerformed}/${options.actionBudget} findings=${result.findings.length}`,
    );
    console.log(`report: ${files.reportPath}`);
    for (const finding of result.findings) {
      console.log(`[${finding.severity}] ${finding.kind}: ${finding.detail}`);
    }
    return 0;
  } finally {
    if (tracingStarted && !reportSaved) await reportWriter.abort(session);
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
    console.error(error instanceof CliError || error instanceof ReportError ? `error: ${error.message}` : error);
    process.exitCode = 1;
  });
