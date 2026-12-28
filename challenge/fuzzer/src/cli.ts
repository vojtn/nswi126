import type { RunOptions, TargetScope } from './types.ts';
import { resolve } from 'node:path';

/**
 * CLI parsing and validation.
 *
 * Everything the rest of the fuzzer relies on is checked here, once, so the loop
 * and the oracles can assume a well-formed RunOptions.
 */

/** Hard ceilings. A fuzzer must not be able to run away from its caller. */
export const MAX_ACTION_BUDGET = 200;
export const MIN_TIMEOUT_MS = 250;
export const MAX_TIMEOUT_MS = 30_000;
export const MAX_VIEWPORT_EDGE = 4096;

const DEFAULTS = {
  actionTimeoutMs: 3_000,
  navigationTimeoutMs: 5_000,
  width: 1280,
  height: 720,
} as const;

export class CliError extends Error {}

/** Thrown by --help so the entry point can print usage and exit successfully. */
export class HelpRequested extends Error {}

interface Flags {
  [key: string]: string | boolean;
}

const VALUE_FLAGS = new Set([
  'url',
  'seed',
  'budget',
  'action-timeout',
  'navigation-timeout',
  'width',
  'height',
  'report-dir',
  'replay',
]);

export const USAGE = `Usage: node src/cli.ts --url <url> --seed <n> --budget <n> [options]

Required:
  --url <url>                 Target page. Loopback only unless --allow-remote.
  --seed <n>                  Integer 0..4294967295. Same seed replays the same walk.
  --budget <n>                Max actions, integer 1..${MAX_ACTION_BUDGET}.

Optional:
  --allow-remote              Permit a non-loopback target you are authorized to test.
  --action-timeout <ms>       ${MIN_TIMEOUT_MS}..${MAX_TIMEOUT_MS}, default ${DEFAULTS.actionTimeoutMs}.
  --navigation-timeout <ms>   ${MIN_TIMEOUT_MS}..${MAX_TIMEOUT_MS}, default ${DEFAULTS.navigationTimeoutMs}.
  --width <px> / --height <px>  Viewport, 1..${MAX_VIEWPORT_EDGE}. Default ${DEFAULTS.width}x${DEFAULTS.height}.
  --dry-run                   Validate and launch, but perform no actions.
  --report-dir <path>         Artifact directory, default ./reports.
  --replay <report.json>      Replay the action trace from a previous report.
  --help                      Show this text.
`;

/** Deliberately narrow: only loopback is fuzzable without an explicit opt-in. */
function isLoopback(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1') return true;
  if (h.endsWith('.localhost')) return true;
  // IPv4 127.0.0.0/8
  return /^127(\.\d{1,3}){3}$/.test(h);
}

function parseFlags(argv: string[]): Flags {
  const flags: Flags = {};

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];

    if (!token.startsWith('--')) {
      throw new CliError(`Unexpected argument '${token}'.`);
    }

    const name = token.slice(2);

    if (name === 'help') {
      flags.help = true;
      continue;
    }

    if (!VALUE_FLAGS.has(name)) {
      // Bare flag: boolean switch such as --allow-remote.
      flags[name] = true;
      continue;
    }

    const value = argv[++i];
    if (value === undefined || value.startsWith('--')) {
      throw new CliError(`Flag --${name} requires a value.`);
    }
    if (Object.hasOwn(flags, name)) {
      throw new CliError(`Flag --${name} given more than once.`);
    }
    flags[name] = value;
  }

  return flags;
}

function requireValue(flags: Flags, name: string): string {
  const value = flags[name];
  if (typeof value !== 'string' || value.length === 0) {
    throw new CliError(`Missing required flag --${name}.`);
  }
  return value;
}

function parseIntInRange(raw: string, name: string, min: number, max: number): number {
  // Rejects hex, exponent, trailing junk and floats.
  if (!/^-?\d+$/.test(raw)) {
    throw new CliError(`--${name} must be an integer, got '${raw}'.`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new CliError(`--${name} must be between ${min} and ${max}, got '${raw}'.`);
  }
  return value;
}

function parseTimeout(flags: Flags, name: string, fallback: number): number {
  const raw = flags[name];
  if (raw === undefined) return fallback;
  return parseIntInRange(String(raw), name, MIN_TIMEOUT_MS, MAX_TIMEOUT_MS);
}

export function parseRunOptions(argv: string[]): RunOptions {
  const flags = parseFlags(argv);

  if (flags.help) {
    throw new HelpRequested(USAGE);
  }

  const rawUrl = requireValue(flags, 'url');

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new CliError(`--url is not an absolute URL: '${rawUrl}'.`);
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new CliError(`--url must use http or https, got '${url.protocol}'.`);
  }

  const allowRemote = flags['allow-remote'] === true;
  if (!isLoopback(url.hostname) && !allowRemote) {
    throw new CliError(
      `Refusing to fuzz '${url.hostname}': only loopback hosts are allowed by default. ` +
        `Pass --allow-remote only for a target you are explicitly authorized to test.`,
    );
  }

  const seed = parseIntInRange(requireValue(flags, 'seed'), 'seed', 0, 4294967295);
  const actionBudget = parseIntInRange(requireValue(flags, 'budget'), 'budget', 1, MAX_ACTION_BUDGET);

  const width = parseIntInRange(
    flags.width === undefined ? String(DEFAULTS.width) : String(flags.width),
    'width',
    1,
    MAX_VIEWPORT_EDGE,
  );
  const height = parseIntInRange(
    flags.height === undefined ? String(DEFAULTS.height) : String(flags.height),
    'height',
    1,
    MAX_VIEWPORT_EDGE,
  );

  const scope: TargetScope = allowRemote ? 'authorized' : 'local';

  return {
    url,
    seed,
    actionBudget,
    actionTimeoutMs: parseTimeout(flags, 'action-timeout', DEFAULTS.actionTimeoutMs),
    navigationTimeoutMs: parseTimeout(flags, 'navigation-timeout', DEFAULTS.navigationTimeoutMs),
    scope,
    viewport: { width, height },
    reportDirectory: resolve(flags['report-dir'] === undefined ? 'reports' : String(flags['report-dir'])),
    replayReport: flags.replay === undefined ? undefined : resolve(String(flags.replay)),
  };
}

export function isDryRun(argv: string[]): boolean {
  return argv.includes('--dry-run');
}
