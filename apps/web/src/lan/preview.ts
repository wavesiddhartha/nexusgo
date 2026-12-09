/** Offline link previews: the sender fetched these, so the card shows even on a Wi-Fi with no internet. */
export interface LinkPreviewData { url: string; title: string; desc?: string; site: string; thumb?: string }

/** Reads a preview from a native event, or undefined. */
export function readPreview(raw: unknown): LinkPreviewData | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const p = raw as Record<string, unknown>;
  const url = typeof p.url === 'string' ? p.url : '';
  if (!/^https?:\/\//i.test(url)) return undefined;
  const title = typeof p.title === 'string' ? p.title : '';
  const thumb = typeof p.thumb === 'string' && /^[A-Za-z0-9+/=]+$/.test(p.thumb) ? p.thumb : undefined;
  if (!title && !thumb) return undefined;
  return {
    url,
    title,
    desc: typeof p.desc === 'string' && p.desc ? p.desc : undefined,
    site: typeof p.site === 'string' ? p.site : '',
    thumb,
  };
}

/** The card to show under a text bubble: only while the text still has that link (an edit can remove it). */
export function previewToShow(msg: { text?: string; deleted?: boolean; preview?: LinkPreviewData }): LinkPreviewData | undefined {
  const p = msg.preview;
  if (!p || msg.deleted || !msg.text) return undefined;
  const bare = p.url.replace(/^https:\/\/(?=www\.)/i, '');
  return msg.text.includes(p.url) || msg.text.includes(bare) ? p : undefined;
}
