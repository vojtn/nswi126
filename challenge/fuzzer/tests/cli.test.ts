import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import { CliError, HelpRequested, parseRunOptions } from '../src/cli.ts';

const BASE = ['--url', 'http://localhost:8080/clean.html', '--seed', '7', '--budget', '20'];

test('accepts a loopback target with defaults applied', () => {
  const options = parseRunOptions(BASE);

  expect(options.url.toString()).toBe('http://localhost:8080/clean.html');
  expect(options.seed).toBe(7);
  expect(options.actionBudget).toBe(20);
  expect(options.scope).toBe('local');
  expect(options.viewport).toEqual({ width: 1280, height: 720 });
  expect(options.actionTimeoutMs).toBeLessThan(options.navigationTimeoutMs);
});

test('127.0.0.1 and *.localhost count as loopback', () => {
  for (const host of ['http://127.0.0.1:3000/', 'http://myapp.localhost:8080/', 'http://[::1]/']) {
    const options = parseRunOptions(['--url', host, '--seed', '1', '--budget', '1']);
    expect(options.scope).toBe('local');
  }
});

test('requires explicit authorization for the unspecified IPv4 address', () => {
  const unspecified = ['--url', 'http://0.0.0.0:8080/', '--seed', '1', '--budget', '1'];

  expect(() => parseRunOptions(unspecified)).toThrow(/only loopback hosts are allowed/);
  expect(parseRunOptions([...unspecified, '--allow-remote']).scope).toBe('authorized');
});

test('refuses a non-loopback target unless explicitly authorized', () => {
  const remote = ['--url', 'https://example.com/', '--seed', '1', '--budget', '1'];

  expect(() => parseRunOptions(remote)).toThrow(/only loopback hosts are allowed/);

  const authorized = parseRunOptions([...remote, '--allow-remote']);
  expect(authorized.scope).toBe('authorized');
});

test('rejects non-http schemes and malformed URLs', () => {
  for (const url of ['file:///etc/passwd', 'not a url', 'localhost:8080']) {
    expect(() => parseRunOptions(['--url', url, '--seed', '1', '--budget', '1'])).toThrow(CliError);
  }
});

test('rejects out-of-range and non-integer numbers', () => {
  const cases = [
    ['--seed', 'abc'],
    ['--seed', '-1'],
    ['--seed', '1.5'],
    ['--seed', '0x10'],
    ['--budget', '0'],
    ['--budget', '9999'],
    ['--width', '0'],
    ['--action-timeout', '10'],
    ['--navigation-timeout', '999999'],
  ];

  for (const [flag, value] of cases) {
    expect(() => parseRunOptions(['--url', 'http://localhost/', '--seed', '1', '--budget', '1', flag, value])).toThrow(
      CliError,
    );
  }
});

test('rejects missing, unknown and repeated flags', () => {
  expect(() => parseRunOptions(['--seed', '1', '--budget', '1'])).toThrow(/Missing required flag --url/);
  expect(() => parseRunOptions([...BASE, '--budget'])).toThrow(CliError);
  expect(() => parseRunOptions([...BASE, '--seed', '9'])).toThrow(/given more than once/);
  expect(() => parseRunOptions([...BASE, 'positional'])).toThrow(/Unexpected argument/);
});

test('--help requests usage output', () => {
  expect(() => parseRunOptions(['--help'])).toThrow(HelpRequested);
});

test('viewport overrides are honoured', () => {
  const options = parseRunOptions([...BASE, '--width', '375', '--height', '667']);

  expect(options.viewport).toEqual({ width: 375, height: 667 });
});

test('report and replay paths are resolved from the current directory', () => {
  const options = parseRunOptions([...BASE, '--report-dir', './artifacts', '--replay', './run/report.json']);

  expect(options.reportDirectory).toBe(resolve('./artifacts'));
  expect(options.replayReport).toBe(resolve('./run/report.json'));
});
