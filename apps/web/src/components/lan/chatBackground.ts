import { CHARACTERS } from '@/components/lan/characters';
import { HERO_SCENES } from '@/components/lan/heroArtData';

export type ChatBackground = 'plain' | 'lavender' | 'doodles' | 'herocity' | 'chibi' | 'night' | 'power' | 'skydash';
export const CHAT_BACKGROUNDS: { id: ChatBackground; label: string; base: string; hero?: boolean }[] = [
  { id: 'plain', label: 'White', base: '#ffffff' },
  { id: 'lavender', label: 'Mist', base: '#f4f4f7' },
  { id: 'doodles', label: 'Ink friends', base: '#ffffff' },
  { id: 'herocity', label: 'Hero City', base: '#fbfbff', hero: true },
  { id: 'chibi', label: 'Chibi Squad', base: '#ffffff', hero: true },
  { id: 'night', label: 'Night Patrol', base: '#eef0fa', hero: true },
  { id: 'power', label: 'Power Burst', base: '#fffdf6', hero: true },
  { id: 'skydash', label: 'Sky Dash', base: '#f5f8ff', hero: true },
];
/** The global default lives here; per-chat picks live in PEER_BG_KEY. */
export const BG_KEY = 'nexus.chatbg.v2';
export const PEER_BG_KEY = 'nexus.chatbg.peer.v1';
export function isBackground(id: unknown): id is ChatBackground { return CHAT_BACKGROUNDS.some(item => item.id === id); }

/** A 200 px tile of our ink friends, drawn as faint outlines. */
function tile(ink: string) {
  const picks: [number, number, number, number][] = [
    [1, 10, 8, -8], [4, 112, 18, 10], [3, 58, 92, 6], [9, 140, 118, -10], [6, 4, 132, 12], [10, 96, 160, -4],
  ];
  const parts = picks.map(([index, x, y, rot]) => {
    const body = CHARACTERS[index].parts.filter(part => part.k !== 'paper').map(part => part.k === 'patch'
      ? `<path d="${part.d}" fill="${ink}"/>`
      : `<path d="${part.d}" fill="none" stroke="${ink}" stroke-width="${part.k === 'dot' ? 5 : 2.6}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
    return `<g transform="translate(${x} ${y}) rotate(${rot} 20 20) scale(0.5)">${body}</g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><g opacity="0.07">${parts}</g></svg>`;
}

const cache: Record<string, string> = {};
const url = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
export function chatBackgroundStyle(id: ChatBackground): React.CSSProperties {
  const meta = CHAT_BACKGROUNDS.find(item => item.id === id) || CHAT_BACKGROUNDS[0];
  if (id === 'plain' || id === 'lavender') return { backgroundColor: meta.base };
  if (id === 'doodles') {
    cache[id] ||= url(tile('#1C00CA'));
    return { backgroundColor: meta.base, backgroundImage: cache[id], backgroundSize: '200px 200px', backgroundAttachment: 'local' };
  }
  cache[id] ||= url(HERO_SCENES[id]);
  return { backgroundColor: meta.base, backgroundImage: cache[id], backgroundSize: '240px 240px', backgroundAttachment: 'local' };
}
