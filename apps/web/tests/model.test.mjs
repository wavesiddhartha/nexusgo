// Run: node --test apps/web/tests  (Node 22.18+/24 strips the TypeScript types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../src/lan/model.ts';

const base = (over = {}) => ({ id: 'a', peerId: 'P', mine: false, ts: 1, text: 'hi', kind: 'chat', ...over });

test('reaction: add, replace own, keep theirs, remove', () => {
  let msg = base();
  msg = m.withReaction(msg, '❤️', true);
  msg = m.withReaction(msg, '😂', false);
  msg = m.withReaction(msg, '👍', true);
  assert.deepEqual(msg.reactions, [{ emoji: '😂', mine: false }, { emoji: '👍', mine: true }]);
  msg = m.withReaction(msg, '', true);
  assert.deepEqual(msg.reactions, [{ emoji: '😂', mine: false }]);
});

test('reaction works on every message type', () => {
  for (const file of [undefined, { name: 'Voice message', mime: 'audio/mp4' }, { name: 'a.jpg', mime: 'image/jpeg' }, { name: 'x.pdf', mime: 'application/pdf' }]) {
    const msg = m.withReaction(base({ file, text: file ? undefined : '😀' }), '🔥', true);
    assert.equal(msg.reactions.length, 1);
  }
});

test('reaction on a deleted placeholder is ignored', () => {
  const dead = m.tombstone(base());
  assert.equal(m.withReaction(dead, '❤️', false), dead);
});

test('toggle: same emoji removes, other emoji replaces', () => {
  const msg = m.withReaction(base(), '❤️', true);
  assert.equal(m.toggleReaction(msg, '❤️'), '');
  assert.equal(m.toggleReaction(msg, '😂'), '😂');
  assert.equal(m.toggleReaction(base(), '❤️'), '❤️');
});

test('group reactions: counts, mine flag, order', () => {
  const g = m.groupReactions([{ emoji: '😂', mine: false }, { emoji: '❤️', mine: true }, { emoji: '❤️', mine: false }]);
  assert.deepEqual(g.map(x => [x.emoji, x.count, x.mine]), [['❤️', 2, true], ['😂', 1, false]]);
  assert.deepEqual(g[0].who, ['you', 'them']);
  assert.deepEqual(m.groupReactions([]), []);
});

test('delete for everyone leaves a placeholder in place', () => {
  const list = [base({ id: '1' }), base({ id: '2', mine: true, file: { name: 'v', mime: 'audio/mp4', data: 'AAA' }, reactions: [{ emoji: '❤️', mine: false }] }), base({ id: '3' })];
  const out = m.applyDelete(list, '2', true);
  assert.equal(out.length, 3);
  assert.equal(out[1].deleted, true);
  assert.equal(out[1].file, undefined);
  assert.equal(out[1].reactions, undefined);
  assert.equal(out[1].text, undefined);
  assert.equal(out[1].mine, true);
});

test('delete for me removes it; unknown id is a no-op', () => {
  const list = [base({ id: '1' }), base({ id: '2' })];
  assert.deepEqual(m.applyDelete(list, '1', false).map(x => x.id), ['2']);
  assert.equal(m.applyDelete(list, 'zz', true), list);
});

test('delete options: mine both, received only me', () => {
  assert.deepEqual(m.deleteOptions(base({ mine: true })), ['everyone', 'me']);
  assert.deepEqual(m.deleteOptions(base({ mine: false })), ['me']);
  assert.deepEqual(m.deleteOptions(m.tombstone(base({ mine: true }))), ['me']);
});

test('recent reactions feed the quick row', () => {
  assert.deepEqual(m.quickReactions([]), ['❤️', '👍', '😂', '😮', '😢', '😡']);
  let recent = m.pushRecent([], '🔥');
  recent = m.pushRecent(recent, '🙏');
  recent = m.pushRecent(recent, '🔥');
  assert.deepEqual(recent, ['🔥', '🙏']);
  assert.deepEqual(m.quickReactions(recent), ['🔥', '🙏', '❤️', '👍', '😂', '😮']);
  assert.equal(m.pushRecent(Array.from({ length: 30 }, (_, i) => String(i)), 'x').length, 24);
});

test('links: schemes, www, punctuation, parentheses, titles, newest first', () => {
  const msgs = [
    base({ id: '1', ts: 1, text: 'look https://example.com/docs/getting-started.html.' }),
    base({ id: '2', ts: 3, text: 'www.youtube.com/watch?v=abc, and https://en.wikipedia.org/wiki/Mango_(fruit))', mine: true }),
    base({ id: '3', ts: 2, text: 'no link here: example dot com' }),
    base({ id: '4', ts: 4, file: { name: 'https://x.com', mime: 'text/plain' }, text: undefined }),
    m.tombstone(base({ id: '5', ts: 5, text: 'https://gone.com' })),
    base({ id: '6', ts: 6, text: 'http://localhost:3000 nope' }),
  ];
  const links = m.extractLinks(msgs);
  assert.deepEqual(links.map(l => l.url), ['https://www.youtube.com/watch?v=abc', 'https://en.wikipedia.org/wiki/Mango_(fruit)', 'https://example.com/docs/getting-started.html']);
  assert.deepEqual(links.map(l => l.domain), ['youtube.com', 'en.wikipedia.org', 'example.com']);
  assert.equal(links[2].title, 'look');
  assert.equal(links[0].mine, true);
  const bare = m.extractLinks([base({ text: 'https://example.com/docs/getting-started' })]);
  assert.equal(bare[0].title, 'Getting started');
});

test('file kinds and previews', () => {
  assert.equal(m.fileKind({ mime: 'audio/webm' }), 'voice');
  assert.equal(m.fileKind({ mime: 'video/mp4' }), 'media');
  assert.equal(m.fileKind({ mime: 'application/zip' }), 'file');
  assert.deepEqual(m.previewOf(base({ file: { name: 'Voice message', mime: 'audio/mp4', ms: 65000 } })), { icon: 'mic', text: 'Voice message · 1:05' });
  assert.deepEqual(m.previewOf(base({ file: { name: 'a.jpg', mime: 'image/jpeg' } })), { icon: 'image', text: 'Photo' });
  assert.deepEqual(m.previewOf(m.tombstone(base({ mine: true }))), { icon: 'ban', text: 'You deleted this message' });
  assert.deepEqual(m.previewOf(base({ text: 'a\n b' })), { icon: '', text: 'a b' });
});

test('chats sort: pins first in order, then newest', () => {
  const peers = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const ts = { a: 1, b: 4, c: 3, d: 2 };
  assert.deepEqual(m.sortChats(peers, id => ts[id], ['d', 'a']).map(p => p.id), ['d', 'a', 'b', 'c']);
});

test('files filter: sent/received and search', () => {
  assert.equal(m.matchesFilter({ mine: true, name: 'Report.pdf' }, 'received', ''), false);
  assert.equal(m.matchesFilter({ mine: true, name: 'Report.pdf' }, 'sent', 'report'), true);
  assert.equal(m.matchesFilter({ mine: false, domain: 'youtube.com' }, 'all', 'tube'), true);
  assert.equal(m.matchesFilter({ mine: false, name: 'a' }, 'all', 'zzz'), false);
});

test('search: every chat, text and file names, grouped and newest first', () => {
  const byPeer = {
    P: [base({ id: 'p1', ts: 1, text: 'see https://example.com/menu' }), base({ id: 'p2', ts: 5, text: 'Menu tonight?' }), base({ id: 'p3', ts: 6, text: 'gone menu', deleted: true })],
    Q: [base({ id: 'q1', ts: 9, kind: 'file', text: undefined, file: { name: 'menu.pdf', mime: 'application/pdf' } }), base({ id: 'q2', ts: 2, text: 'nothing' })],
    R: [base({ id: 'r1', ts: 3, text: 'unrelated' })],
  };
  const groups = m.searchAll(byPeer, 'MENU', 1);
  assert.deepEqual(groups.map(g => g.peerId), ['Q', 'P']);
  assert.deepEqual(groups[1].hits.map(h => h.id), ['p2']);
  assert.equal(groups[1].total, 2);
  assert.deepEqual(m.searchAll(byPeer, 'm'), [], 'one letter is too broad');
});
