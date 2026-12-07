/** The standard reaction set: plain emoji, nothing custom. */
export const REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '😡'] as const;

const LABELS: Record<string, string> = { '❤️': 'Love', '👍': 'Like', '😂': 'Laugh', '😮': 'Wow', '😢': 'Sad', '😡': 'Angry' };

/** Older builds sent hero stickers and a few other emoji; show them as the nearest standard one. */
const LEGACY: Record<string, string> = { '👊': '👍', '⚡': '😮', '🔥': '❤️', '🙏': '👍', '❤': '❤️', '♥️': '❤️' };

export function reactionKey(emoji: string) { return LEGACY[emoji] || emoji; }
export function reactionLabel(emoji: string) { return LABELS[reactionKey(emoji)] || 'Reaction'; }
