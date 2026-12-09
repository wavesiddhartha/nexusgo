import clsx, { type ClassValue } from 'clsx';

/**
 * Merge Tailwind class names conditionally.
 * Thin wrapper around clsx (no twMerge needed since we control all classes).
 */
export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}

/** Invite link another device can scan. Native builds use the public site, not the webview origin. */
export function inviteLink(peerId: string): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '');
  if (typeof window === 'undefined') {
    return `${configured || 'https://nexusgo.me'}/?connect=${peerId}`;
  }
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  const native = cap?.isNativePlatform?.() === true;
  if (native) return `${configured || 'https://nexusgo.me'}/?connect=${peerId}`;
  const path = window.location.pathname || '/';
  return `${window.location.origin}${path}?connect=${peerId}`;
}

/** Pull a peer id out of a scanned code, invite link, or pasted id. */
export function parseConnectId(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  const idOk = (id: string | null | undefined): id is string =>
    !!id && /^[A-Za-z0-9_-]{4,80}$/.test(id);

  try {
    const url = new URL(text);
    const fromQuery = url.searchParams.get('connect');
    if (idOk(fromQuery)) return fromQuery;
    if (url.protocol === 'nexus:') {
      const fromPath = url.pathname.split('/').filter(Boolean).pop();
      if (idOk(fromPath)) return fromPath;
    }
  } catch {
    /* not a URL */
  }

  const fromText = text.match(/[?&]connect=([A-Za-z0-9_-]{4,80})/);
  if (fromText) return fromText[1];
  if (idOk(text)) return text;
  return null;
}
