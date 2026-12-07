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
  if (scene === 'chat') {
    events.push(
      { type: 'chat', peerId: hinata, id: 'm6', text: 'Coming down.', ts: now - 1000 * 12, mine: true, receipt: 'delivered', seen: true },
      { type: 'chat', peerId: hinata, id: 'm7', text: 'Leave the light on.', ts: now - 1000 * 4, mine: false, seen: true, name: 'Hinata' },
    );
  }
  const transfer = scene === 'files' ? {
    id: 'up1', peerId: hinata, name: 'family-album.zip', sent: 734_003_200, size: 1_610_612_736, t0: now - 42_000, mine: true,
  } : undefined;
  return { me, peers, events, typing: scene === 'typing' || scene === 'home' ? gojo : undefined, transfer };
}
