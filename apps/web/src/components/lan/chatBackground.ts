import { CHARACTERS } from '@/components/lan/characters';

export type ChatBackground = 'doodles' | 'mint' | 'lavender' | 'plain';
export const CHAT_BACKGROUNDS: { id: ChatBackground; label: string; base: string }[] = [
  { id: 'plain', label: 'White', base: '#ffffff' },
  { id: 'doodles', label: 'Ink friends', base: '#ffffff' },
  { id: 'lavender', label: 'Mist', base: '#f4f4f5' },
  { id: 'mint', label: 'Cream', base: '#f8f6f1' },
];
export const BG_KEY = 'nexus.chatbg.v2';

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
export function chatBackgroundStyle(id: ChatBackground): React.CSSProperties {
  const meta = CHAT_BACKGROUNDS.find(item => item.id === id) || CHAT_BACKGROUNDS[0];
  if (id !== 'doodles') return { backgroundColor: meta.base };
  cache[id] ||= `url("data:image/svg+xml,${encodeURIComponent(tile('#2443C9'))}")`;
  return { backgroundColor: meta.base, backgroundImage: cache[id], backgroundSize: '200px 200px', backgroundAttachment: 'local' };
}
