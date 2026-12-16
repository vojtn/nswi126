import { expect, test } from '@playwright/test';
import { createRandom, deriveSeed } from '../src/random.ts';

test('same seed produces the same sequence', () => {
  const a = createRandom(42);
  const b = createRandom(42);

  const first = Array.from({ length: 10 }, () => a.next());
  const second = Array.from({ length: 10 }, () => b.next());

  expect(second).toEqual(first);
});

test('different seeds diverge', () => {
  const a = createRandom(1);
  const b = createRandom(2);

  const first = Array.from({ length: 5 }, () => a.next());
  const second = Array.from({ length: 5 }, () => b.next());

  expect(first).not.toEqual(second);
});

test('seed 0 still produces a usable sequence', () => {
  const random = createRandom(0);
  const values = Array.from({ length: 20 }, () => random.next());

  expect(new Set(values).size).toBe(values.length);
  for (const value of values) {
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThan(1);
  }
});

test('int stays inside the inclusive range', () => {
  const random = createRandom(7);

  for (let i = 0; i < 500; i++) {
    const value = random.int(3, 6);
    expect(value).toBeGreaterThanOrEqual(3);
    expect(value).toBeLessThanOrEqual(6);
  }

  expect(random.int(4, 4)).toBe(4);
  expect(() => random.int(5, 1)).toThrow(RangeError);
});

test('pick is deterministic and empty-safe', () => {
  const items = ['a', 'b', 'c'] as const;
  const a = createRandom(99);
  const b = createRandom(99);

  expect(Array.from({ length: 8 }, () => a.pick(items))).toEqual(
    Array.from({ length: 8 }, () => b.pick(items)),
  );
  expect(createRandom(1).pick([])).toBeUndefined();
});

test('deriveSeed is stable and label-sensitive', () => {
  expect(deriveSeed(7, 'click')).toBe(deriveSeed(7, 'click'));
  expect(deriveSeed(7, 'click')).not.toBe(deriveSeed(7, 'hover'));
  expect(deriveSeed(7, 'click')).not.toBe(deriveSeed(8, 'click'));
});
