import test from 'node:test';
import assert from 'node:assert/strict';
import { savedSize, countUp, monthName } from '../src/lan/datasaved.ts';

test('data saved: sizes read well', () => {
  assert.equal(savedSize(0), '0 MB');
  assert.equal(savedSize(-5), '0 MB');
  assert.equal(savedSize(512), '512 B');
  assert.equal(savedSize(83_000), '83 KB');
  assert.equal(savedSize(20_000_000), '20 MB');
  assert.equal(savedSize(1_400_000_000), '1.4 GB');
  assert.equal(savedSize(25_000_000_000), '25 GB');
});

test('data saved: count-up eases out and lands exactly', () => {
  assert.equal(countUp(0, 100, 0), 0);
  assert.equal(countUp(0, 100, 900), 100);
  assert.equal(countUp(0, 100, 5000), 100);
  const mid = countUp(0, 100, 450);
  assert.ok(mid > 50 && mid < 100, String(mid));
  assert.equal(countUp(10, 20, 100, 0), 20);
});

test('data saved: month labels', () => {
  assert.equal(monthName('2026-12'), 'December 2026');
  assert.equal(monthName('bad'), 'bad');
});
