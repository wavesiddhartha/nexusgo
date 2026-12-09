import type { LanEvent, LanMe, LanPeer } from '@/lan/useLan';

const hinata = 'a4c1e09b12d44f07';
const gojo = 'b81de44290ac7713';
const tanjiro = 'c0ffee12ab984411';
const nezuko = 'd73aa0198e2210bc';
const meId = 'e5a09c3317bb20d1';

const plate = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffb199"/><stop offset="1" stop-color="#ff4d6d"/></linearGradient></defs>
  <rect width="640" height="480" fill="url(#g)"/>
  <circle cx="320" cy="250" r="120" fill="#fff6ee"/>
  <circle cx="320" cy="250" r="78" fill="#ffd7a8"/>
  <circle cx="292" cy="236" r="16" fill="#ff4d3a"/>
  <circle cx="338" cy="228" r="12" fill="#2f6b4f"/>
  <circle cx="326" cy="268" r="14" fill="#f0b429"/>
  <path d="M250 360c40 28 120 28 160 0" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round"/>
</svg>`)}`;

const clip = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
  <rect width="640" height="360" fill="#241b33"/>
  <circle cx="480" cy="80" r="36" fill="#ffd7a8"/>
  <path d="M40 280c80-120 180-40 260-40s140-70 300-20v140H40z" fill="#ff4d3a"/>
  <path d="M40 300c120-20 200 20 320 0s160-30 240 10v50H40z" fill="#5b4dff" opacity="0.9"/>
</svg>`)}`;

/** A short speech-like clip (syllable bursts of a few mixed tones) as a WAV data URL, so demo voice notes really play. */
function voiceClip(seconds: number, seed: number) {
  const rate = 8000;
  const n = Math.floor(rate * seconds);
  const bytes = new Uint8Array(44 + n * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => { for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i); };
  text(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, n * 2, true);
  let h = seed;
  const rnd = () => { h = (Math.imul(h, 1103515245) + 12345) >>> 0; return h / 4294967296; };
  let t = 0;
  while (t < n) {
    const len = Math.floor(rate * (0.12 + rnd() * 0.28));
    const gap = Math.floor(rate * (rnd() < 0.2 ? 0.35 : 0.05 + rnd() * 0.08));
    const amp = 0.25 + rnd() * 0.6;
    const f = 140 + rnd() * 120;
    for (let i = 0; i < len && t + i < n; i++) {
      const env = Math.sin((Math.PI * i) / len);
      const x = (t + i) / rate;
      const v = amp * env * (0.6 * Math.sin(2 * Math.PI * f * x) + 0.3 * Math.sin(2 * Math.PI * f * 2.02 * x) + 0.1 * Math.sin(2 * Math.PI * f * 3.1 * x));
      view.setInt16(44 + (t + i) * 2, Math.max(-1, Math.min(1, v)) * 32000, true);
    }
    t += len + gap;
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(bin)}`;
}

export interface DemoPack {
  me: LanMe;
  peers: LanPeer[];
  events: LanEvent[];
  typing?: string;
  transfer?: { id: string; peerId: string; name: string; sent: number; size: number; t0: number; mine: boolean };
}

function peer(id: string, name: string, online: boolean, linked: boolean, about = '', avatar?: string): LanPeer {
  return { id, name, avatar, host: '192.168.1.20', port: 5000, linked, online, about, seen: Date.now() - (online ? 1000 : 3_600_000), rev: 2 };
}

export function demoPack(scene: string): DemoPack {
  const now = Date.now();
  const me: LanMe = { id: meId, name: 'Levi', about: 'Kitchen table', host: '192.168.1.8', port: 5123, rev: 3, avatar: 'e10.lilac' };
  const peers = [
    peer(hinata, 'Hinata', true, true, 'Upstairs', 'e20.pink'),
    peer(gojo, 'Gojo', true, true, 'Living room', 'e1.sky'),
    peer(tanjiro, 'Tanjiro', false, false, 'Was in the garden', 'e23.mint'),
    peer(nezuko, 'Nezuko', true, true, '', 'i.peach'),
  ];
  const events: LanEvent[] = [
    { type: 'chat', peerId: hinata, id: 'm1', text: 'Are you home?', ts: now - 1000 * 60 * 42, mine: false, seen: true, name: 'Hinata' },
    { type: 'chat', peerId: hinata, id: 'm2', text: 'Just walked in.', ts: now - 1000 * 60 * 41, mine: true, receipt: 'read', seen: true },
    { type: 'system', peerId: hinata, id: 'sys1', text: 'Sasuke is now Hinata', ts: now - 1000 * 60 * 40, mine: false, seen: true },
    { type: 'chat', peerId: hinata, id: 'm3', text: 'Dinner is on the table. Come before it gets cold.', ts: now - 1000 * 60 * 6, mine: false, seen: scene === 'chat' || scene === 'media', name: 'Hinata' },
    { type: 'chat', peerId: hinata, id: 'm4', text: 'Two minutes.', ts: now - 1000 * 60 * 5, mine: true, receipt: 'delivered', seen: true },
    { type: 'chat', peerId: hinata, id: 'm5', text: 'I saved you the corner piece.', ts: now - 1000 * 60 * 2, mine: false, seen: false, name: 'Hinata' },
    { type: 'file', peerId: hinata, id: 'f1', name: 'dinner.jpg', mime: 'image/jpeg', size: 2_400_000, ts: now - 1000 * 50, mine: false, seen: false, thumb: plate },
    { type: 'chat', peerId: gojo, id: 'g1', text: 'Movie in ten?', ts: now - 1000 * 30, mine: false, seen: false, name: 'Gojo' },
    { type: 'chat', peerId: tanjiro, id: 't1', text: 'On my way back.', ts: now - 1000 * 60 * 50, mine: false, seen: true, name: 'Tanjiro' },
    { type: 'chat', peerId: tanjiro, id: 't2', text: 'Door is open.', ts: now - 1000 * 60 * 48, mine: true, receipt: 'queued', seen: true },
    { type: 'file', peerId: nezuko, id: 'v1', name: 'Voice message', mime: 'audio/mp4', size: 84000, ms: 14000, ts: now - 1000 * 60 * 12, mine: false, seen: true },
    { type: 'file', peerId: hinata, id: 'vid', name: 'clip.mp4', mime: 'video/mp4', size: 48_000_000, ts: now - 1000 * 20, mine: true, receipt: 'sent', seen: true, thumb: clip },
  ];
  if (scene === 'voice') {
    events.push(
      { type: 'file', peerId: hinata, id: 'vh1', name: 'Voice message', mime: 'audio/wav', size: 112_000, ms: 7000, ts: now - 1000 * 15, mine: false, seen: true, href: voiceClip(7, 7) },
      { type: 'file', peerId: hinata, id: 'vm1', name: 'Voice message', mime: 'audio/wav', size: 64_000, ms: 4000, ts: now - 1000 * 6, mine: true, receipt: 'read', seen: true, href: voiceClip(4, 42) },
    );
  }
  if (scene === 'chat') {
    events.push(
      { type: 'chat', peerId: hinata, id: 'm6', text: 'Coming down.', ts: now - 1000 * 12, mine: true, receipt: 'delivered', seen: true },
      { type: 'chat', peerId: hinata, id: 'm7', text: 'Leave the light on.', ts: now - 1000 * 4, mine: false, seen: true, name: 'Hinata' },
    );
  }
  if (scene === 'features') {
    const day = 86_400_000;
    const at = (daysAgo: number, h: number, m: number) => { const d = new Date(now - daysAgo * day); d.setHours(h, m, 0, 0); return d.getTime(); };
    events.push(
      { type: 'chat', peerId: hinata, id: 'd1', text: 'Found the recipe: https://www.bbcgoodfood.com/recipes/easy-pad-thai', ts: at(3, 18, 4), mine: false, seen: true, name: 'Hinata', reactions: [{ emoji: '😋', mine: true }] },
      { type: 'chat', peerId: hinata, id: 'd2', text: 'Perfect, I will get the noodles.', ts: at(3, 18, 6), mine: true, receipt: 'read', seen: true },
      { type: 'file', peerId: hinata, id: 'd3', name: 'groceries.pdf', mime: 'application/pdf', size: 182_000, ts: at(3, 18, 9), mine: true, receipt: 'read', seen: true },
      { type: 'file', peerId: hinata, id: 'd4', name: 'Voice message', mime: 'audio/wav', size: 96_000, ms: 6000, ts: at(1, 21, 30), mine: false, seen: true, href: voiceClip(6, 3), reactions: [{ emoji: '😂', mine: true }, { emoji: '😂', mine: false }] },
      { type: 'chat', peerId: hinata, id: 'd5', text: 'Oops, wrong chat', ts: at(1, 21, 32), mine: false, seen: true, name: 'Hinata', deleted: true },
      { type: 'chat', peerId: hinata, id: 'd6', text: 'Playlist for tomorrow: https://open.spotify.com/playlist/37i9dQZF1DX4WYpdgoIcn6', ts: at(1, 21, 40), mine: true, receipt: 'read', seen: true, reactions: [{ emoji: '❤️', mine: false }, { emoji: '🔥', mine: false }, { emoji: '👍', mine: true }] },
      { type: 'file', peerId: hinata, id: 'd7', name: 'kitchen.jpg', mime: 'image/jpeg', size: 1_900_000, ts: at(1, 21, 44), mine: true, receipt: 'read', seen: true, thumb: clip },
      { type: 'file', peerId: gojo, id: 'd8', name: 'tickets.pdf', mime: 'application/pdf', size: 420_000, ts: at(2, 12, 0), mine: false, seen: true },
      { type: 'file', peerId: gojo, id: 'd9', name: 'budget.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 64_000, ts: at(2, 12, 2), mine: true, receipt: 'read', seen: true },
      { type: 'chat', peerId: hinata, id: 'd10', text: 'Love this', ts: now - 1000 * 40, mine: false, seen: true, name: 'Hinata', reactions: [{ emoji: '❤️', mine: true }, { emoji: '❤️', mine: false }, { emoji: '😮', mine: true }] },
    );
    for (const ev of events) if (ev.id === 'f1') ev.reactions = [{ emoji: '😍', mine: true }, { emoji: '🔥', mine: false }];
    events.sort((a, b) => (a.ts || 0) - (b.ts || 0));
  }
  if (scene === 'long' || scene === 'many') {
    // Stress scenes for speed checks: a 1,500-message chat, or 120 chats.
    let h = 7;
    const rnd = () => { h = (Math.imul(h, 1103515245) + 12345) >>> 0; return h / 4294967296; };
    const words = 'dinner tonight movie later home door light mango kitchen table coffee ok sure see you soon thanks great maybe tomorrow phone charger wifi music walk'.split(' ');
    const line = () => Array.from({ length: 2 + Math.floor(rnd() * 14) }, () => words[Math.floor(rnd() * words.length)]).join(' ');
    if (scene === 'long') {
      for (let i = 0; i < 1500; i++) {
        const mine = rnd() < 0.45;
        events.push({ type: 'chat', peerId: hinata, id: `L${i}`, text: line(), ts: now - (1500 - i) * 1000 * 60 * 25, mine, receipt: mine ? 'read' : undefined, seen: true, name: mine ? undefined : 'Hinata', reactions: rnd() < 0.05 ? [{ emoji: '👍', mine: rnd() < 0.5 }] : undefined });
      }
    } else {
      for (let i = 0; i < 120; i++) {
        const id = `p${(1000 + i).toString(16)}${i.toString(16).padStart(12, '0')}`;
        peers.push(peer(id, `Friend ${i + 1}`, i % 3 === 0, i % 3 === 0, '', `e${i % 30}.${['peach', 'mint', 'lilac', 'pink', 'sky', 'lemon'][i % 6]}`));
        for (let j = 0; j < 4; j++) events.push({ type: 'chat', peerId: id, id: `m${i}-${j}`, text: line(), ts: now - (i * 7 + j) * 1000 * 60 * 9, mine: j % 2 === 1, receipt: j % 2 ? 'read' : undefined, seen: i % 5 !== 0, name: `Friend ${i + 1}` });
      }
    }
    events.sort((a, b) => (a.ts || 0) - (b.ts || 0));
  }
  const transfer = scene === 'files' ? {
    id: 'up1', peerId: hinata, name: 'family-album.zip', sent: 734_003_200, size: 1_610_612_736, t0: now - 42_000, mine: true,
  } : undefined;
  return { me, peers, events, typing: scene === 'typing' || scene === 'home' ? gojo : undefined, transfer };
}
