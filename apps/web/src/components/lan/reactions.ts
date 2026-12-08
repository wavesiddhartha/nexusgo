/** The standard reaction set: plain emoji, nothing custom. */
export const REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '😡'] as const;

const LABELS: Record<string, string> = { '❤️': 'Love', '👍': 'Like', '😂': 'Laugh', '😮': 'Wow', '😢': 'Sad', '😡': 'Angry' };

/** Older builds sent hero stickers and a few other emoji; show them as the nearest standard one. */
const LEGACY: Record<string, string> = { '❤': '❤️', '♥️': '❤️' };

export function reactionKey(emoji: string) { return LEGACY[emoji] || emoji; }
export function reactionLabel(emoji: string) { return LABELS[reactionKey(emoji)] || 'Reaction'; }

const RECENT_KEY = 'nexus.recentEmoji.v1';
export function loadRecent(): string[] {
  try { const value = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(value) ? value.filter(item => typeof item === 'string') : []; } catch { return []; }
}
export function saveRecent(list: string[]) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* storage blocked */ }
}
