/*
 * Pure chat rules shared by the UI and the tests (node --test runs this file directly):
 * reactions, delete for me / for everyone, link extraction, file kinds and previews.
 * No imports, so it loads anywhere.
 */

export interface Reaction { emoji: string; mine: boolean }
export interface MessageLike {
  id: string; peerId: string; mine: boolean; ts: number;
  text?: string; kind?: 'chat' | 'file' | 'system'; deleted?: boolean;
  file?: { name: string; mime: string; size?: number; ms?: number; href?: string; thumb?: string; uri?: string; data?: string };
  reactions?: Reaction[];
  reply?: unknown;
  receipt?: string;
}

/** One reaction per person: setting yours replaces it, an empty emoji removes it. Placeholders take none. */
export function withReaction<T extends MessageLike>(msg: T, emoji: string, mine: boolean): T {
  if (msg.deleted) return msg;
  const rest = (msg.reactions || []).filter(item => item.mine !== mine);
  return { ...msg, reactions: emoji ? [...rest, { emoji, mine }] : rest };
}

/** Tapping a reaction: the same emoji again removes yours, anything else becomes yours. Returns what to send. */
export function toggleReaction(msg: MessageLike, emoji: string): string {
  const current = msg.reactions?.find(item => item.mine)?.emoji || '';
  return current === emoji ? '' : emoji;
}

export interface ReactionGroup { emoji: string; count: number; mine: boolean; who: ('you' | 'them')[] }

/** Chips under a bubble: one per emoji with a count, yours marked, most-used first, then oldest first. */
export function groupReactions(list: Reaction[] = []): ReactionGroup[] {
  const groups: ReactionGroup[] = [];
  for (const item of list) {
    if (!item.emoji) continue;
    let group = groups.find(g => g.emoji === item.emoji);
    if (!group) { group = { emoji: item.emoji, count: 0, mine: false, who: [] }; groups.push(group); }
    group.count += 1;
    group.mine = group.mine || item.mine;
    group.who.push(item.mine ? 'you' : 'them');
  }
  return groups.map((g, i) => ({ g, i })).sort((x, y) => y.g.count - x.g.count || x.i - y.i).map(x => x.g);
}

/** What is left of a message deleted for everyone: same place, no content. */
export function tombstone<T extends MessageLike>(msg: T): T {
  return { id: msg.id, peerId: msg.peerId, mine: msg.mine, ts: msg.ts, kind: 'chat', deleted: true, receipt: msg.receipt } as T;
}

/** Applies a delete: for everyone leaves a placeholder, for me removes it. Unknown ids change nothing. */
export function applyDelete<T extends MessageLike>(list: T[], id: string, everyone: boolean): T[] {
  if (!list.some(item => item.id === id)) return list;
  return everyone ? list.map(item => (item.id === id ? tombstone(item) : item)) : list.filter(item => item.id !== id);
}

/** Who may delete what: your own messages for everyone or for you; received ones only for you. */
export function deleteOptions(msg: MessageLike): ('everyone' | 'me')[] {
  if (msg.deleted) return ['me'];
  return msg.mine && msg.kind !== 'system' ? ['everyone', 'me'] : ['me'];
}

export const DEFAULT_REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '😡'];

/** Most recent first, no repeats, capped. */
export function pushRecent(recent: string[], emoji: string, cap = 24): string[] {
  return [emoji, ...recent.filter(item => item !== emoji)].slice(0, cap);
}

/** The six quick reactions: your recent picks first, topped up with the defaults. */
export function quickReactions(recent: string[]): string[] {
  const out: string[] = [];
  for (const emoji of [...recent, ...DEFAULT_REACTIONS]) {
    if (!out.includes(emoji)) out.push(emoji);
    if (out.length === 6) break;
  }
  return out;
}

export type FileKind = 'media' | 'voice' | 'file';
export function fileKind(file: { mime: string; name?: string }): FileKind {
  const mime = file.mime || '';
  if (mime.startsWith('audio/')) return 'voice';
  if (mime.startsWith('image/') || mime.startsWith('video/')) return 'media';
  return 'file';
}

export interface LinkItem { url: string; domain: string; title: string; id: string; peerId: string; mine: boolean; ts: number }

const URL_RE = /\b((?:https?:\/\/|www\.)[^\s<>"']+)/gi;

/** Every link in text messages, newest first. Trailing punctuation is not part of a link. */
export function extractLinks(messages: MessageLike[]): LinkItem[] {
  const out: LinkItem[] = [];
  for (const msg of messages) {
    if (msg.deleted || msg.kind === 'system' || msg.file || !msg.text) continue;
    for (const match of msg.text.matchAll(URL_RE)) {
      let raw = match[1];
      while (/[.,!?;:)\]}>…]$/.test(raw)) {
        if (raw.endsWith(')') && (raw.match(/\(/g) || []).length >= (raw.match(/\)/g) || []).length) break;
        raw = raw.slice(0, -1);
      }
      const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      let domain = '';
      let path = '';
      try { const parsed = new URL(url); domain = parsed.hostname.replace(/^www\./, ''); path = decodeURIComponent(parsed.pathname).replace(/\/+$/, ''); } catch { continue; }
      if (!domain.includes('.')) continue;
      const around = msg.text.replace(match[1], '').replace(/\s+/g, ' ').trim();
      const fromPath = path.split('/').filter(Boolean).pop()?.replace(/[-_]+/g, ' ').replace(/\.[a-z0-9]+$/i, '') || '';
      const title = around || (fromPath ? fromPath.charAt(0).toUpperCase() + fromPath.slice(1) : domain);
      out.push({ url, domain, title, id: msg.id, peerId: msg.peerId, mine: msg.mine, ts: msg.ts });
    }
  }
  return out.sort((a, b) => b.ts - a.ts);
}

/** Chat-list preview: an icon for voice/photo/file and a short line. */
export function previewOf(msg: MessageLike | undefined): { icon: '' | 'mic' | 'image' | 'video' | 'file' | 'ban'; text: string } {
  if (!msg) return { icon: '', text: '' };
  if (msg.deleted) return { icon: 'ban', text: msg.mine ? 'You deleted this message' : 'Message deleted' };
  if (msg.file) {
    const kind = fileKind(msg.file);
    if (kind === 'voice') return { icon: 'mic', text: `Voice message${msg.file.ms ? ` · ${clock(msg.file.ms)}` : ''}` };
    if (kind === 'media') return msg.file.mime.startsWith('video/') ? { icon: 'video', text: 'Video' } : { icon: 'image', text: 'Photo' };
    return { icon: 'file', text: msg.file.name || 'File' };
  }
  return { icon: '', text: (msg.text || '').replace(/\s+/g, ' ').trim() };
}

export function clock(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Chats: pinned first (in pin order), then newest activity. */
export function sortChats<P extends { id: string }>(peers: P[], lastTs: (id: string) => number, pins: string[]): P[] {
  return [...peers].sort((a, b) => {
    const pa = pins.indexOf(a.id), pb = pins.indexOf(b.id);
    if (pa >= 0 || pb >= 0) return (pa < 0 ? 1e9 : pa) - (pb < 0 ? 1e9 : pb);
    return lastTs(b.id) - lastTs(a.id);
  });
}

/** Files screen filter: who sent it and a search over name, text, domain. */
export function matchesFilter(item: { mine: boolean; name?: string; text?: string; domain?: string }, who: 'all' | 'sent' | 'received', query: string) {
  if (who === 'sent' && !item.mine) return false;
  if (who === 'received' && item.mine) return false;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [item.name, item.text, item.domain].some(value => (value || '').toLowerCase().includes(q));
}

export interface SearchGroup<T> { peerId: string; hits: T[]; total: number }
/**
 * One search over every chat: message text (links included) and file names, newest first, grouped by
 * chat. Groups with the newest hit come first; each keeps at most `per` hits but reports the total.
 */
export function searchAll<T extends MessageLike>(byPeer: Record<string, T[] | undefined>, query: string, per = 4): SearchGroup<T>[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const groups: SearchGroup<T>[] = [];
  for (const peerId of Object.keys(byPeer)) {
    const list = byPeer[peerId] || [];
    const hits: T[] = [];
    let total = 0;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const msg = list[i];
      if (msg.kind === 'system' || msg.deleted) continue;
      if (!`${msg.text || ''} ${msg.file?.name || ''}`.toLowerCase().includes(q)) continue;
      total += 1;
      if (hits.length < per) hits.push(msg);
    }
    if (total) groups.push({ peerId, hits, total });
  }
  return groups.sort((a, b) => b.hits[0].ts - a.hits[0].ts);
}
