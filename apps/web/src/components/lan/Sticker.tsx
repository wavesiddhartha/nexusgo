'use client';

import { STICKERS, STICKER_LABELS } from '@/components/lan/heroArtData';

/** Older plain-emoji reactions map onto the matching sticker. */
const LEGACY: Record<string, string> = { '👍': '👊', '😮': '⚡', '🙏': '🔥', '❤': '❤️' };
export function stickerKey(emoji: string) { return LEGACY[emoji] || emoji; }
export function stickerLabel(emoji: string) { return STICKER_LABELS[stickerKey(emoji)] || emoji; }

/** One of NexusGo's hero sticker reactions (original SVG art). Falls back to the emoji itself. */
export function Sticker({ emoji, size = 24, pop, className = '' }: { emoji: string; size?: number; pop?: boolean; className?: string }) {
  const art = STICKERS[stickerKey(emoji)];
  if (!art) return <span className={className} style={{ fontSize: size * 0.8, lineHeight: 1 }}>{emoji}</span>;
  return (
    <svg viewBox="-4 -4 72 72" width={size} height={size} className={`${pop ? 'nx-sticker-pop' : ''} ${className}`} role="img" aria-label={stickerLabel(emoji)}
      style={{ filter: 'drop-shadow(0 1px 1.5px rgba(20,10,60,0.18))', overflow: 'visible' }} dangerouslySetInnerHTML={{ __html: art }} />
  );
}
