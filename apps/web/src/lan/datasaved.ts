/** Data saved counter: what the Profile card shows. Bytes come from the native engine. */
export interface DataSavedState {
  month: string; monthSent: number; monthReceived: number; monthSkipped: number; monthTotal: number;
  allTime: number; allSkipped: number; resetAt?: number; history?: { month: string; total: number; skipped: number }[];
}

/** Short, friendly sizes: 0 MB, 12 MB, 1.4 GB, 12 GB. */
export function savedSize(bytes: number): string {
  const b = Math.max(0, bytes || 0);
  if (b >= 1e9) return `${(b / 1e9).toFixed(b >= 1e10 ? 0 : 1)} GB`;
  if (b >= 1e6) return `${Math.round(b / 1e6)} MB`;
  if (b >= 1e3) return `${Math.round(b / 1e3)} KB`;
  return b ? `${b} B` : '0 MB';
}

/** Count-up value at time t (ms) of a `duration` ms ease-out animation from `from` to `to`. */
export function countUp(from: number, to: number, t: number, duration = 900): number {
  if (duration <= 0 || t >= duration) return to;
  if (t <= 0) return from;
  const p = t / duration;
  const eased = 1 - Math.pow(1 - p, 3);
  return from + (to - from) * eased;
}

export function monthName(key: string): string {
  const [y, m] = key.split('-').map(Number);
  if (!y || !m) return key;
  return new Date(y, m - 1, 1).toLocaleDateString('en', { month: 'long', year: 'numeric' });
}
