import test from 'node:test';
import assert from 'node:assert/strict';
import { toggleStar } from '../src/lan/starred.ts';

test('star: newest first, toggling removes, capped', () => {
  let list = toggleStar([], 'P', 'a', 1);
  list = toggleStar(list, 'Q', 'b', 2);
  assert.deepEqual(list.map(s => s.id), ['b', 'a']);
  list = toggleStar(list, 'P', 'a', 3);
  assert.deepEqual(list.map(s => s.id), ['b']);
  let many = [];
  for (let i = 0; i < 600; i++) many = toggleStar(many, 'P', 'm' + i, i);
  assert.equal(many.length, 500);
  assert.equal(many[0].id, 'm599');
});
