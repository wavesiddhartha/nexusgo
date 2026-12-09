import test from 'node:test';
import assert from 'node:assert/strict';
import { addRoomMessage, readRooms, memberLine, closedText } from '../src/lan/rooms.ts';

const m = (id, ts, room = 'r1') => ({ room, id, text: id, from: 'a', name: 'A', ts, mine: false });

test('rooms: messages are deduped, ordered and capped per room', () => {
  let s = {};
  s = addRoomMessage(s, m('a', 2));
  s = addRoomMessage(s, m('a', 2));
  s = addRoomMessage(s, m('b', 1));
  s = addRoomMessage(s, m('c', 3, 'r2'));
  assert.deepEqual(s.r1.map(x => x.id), ['b', 'a']);
  assert.equal(s.r2.length, 1);
  for (let i = 0; i < 20; i++) s = addRoomMessage(s, m('x' + i, 10 + i), 5);
  assert.equal(s.r1.length, 5);
  assert.equal(s.r1[4].id, 'x19');
  assert.equal(addRoomMessage(s, { room: '', id: '' }), s);
});

test('rooms: nearby list is cleaned and sorted, current kept', () => {
  const r = readRooms({ nearby: [{ id: '2', name: 'Zed', host: 'h', hostName: 'H' }, { id: '1', name: 'Alpha', host: 'h', hostName: 'H' }, null, { id: '3' }], current: { id: '9', name: 'Mine', host: 'me', hostName: 'Me' } });
  assert.deepEqual(r.nearby.map(x => x.name), ['Alpha', 'Zed']);
  assert.equal(r.current.id, '9');
  assert.equal(readRooms({}).current, null);
});

test('rooms: labels', () => {
  assert.equal(memberLine({ id: '1', name: 'x', host: '', hostName: '', count: 1 }), '1 person');
  assert.equal(memberLine({ id: '1', name: 'x', host: '', hostName: '', members: [{}, {}, {}] }), '3 people');
  assert.equal(closedText('ended'), 'The host ended the room.');
  assert.equal(closedText('full'), 'That room is full.');
  assert.equal(closedText(), 'That room has closed.');
});
