'use client';

import { useEffect, useMemo, useState } from 'react';
import { Avatar } from '@/components/lan/Avatar';
import { Icon } from '@/components/lan/Icon';
import { Sheet } from '@/components/lan/Sheet';
import type { LanMessage, LanPeer, LanShare, LanTransfer } from '@/lan/useLan';

function size(bytes: number) {
  if (bytes < 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** One line saying what is being sent: the text, the file, or "3 files · 12.4 MB". */
function summary(share: LanShare) {
  const files = share.items.length;
  const bytes = share.items.reduce((sum, item) => sum + Math.max(0, item.size), 0);
  const what = files === 1 ? share.items[0].name : files > 1 ? `${files} files` : '';
  const parts = [what, files && bytes ? size(bytes) : '', share.text && files === 0 ? share.text : ''].filter(Boolean);
  return parts.join(' · ');
}

/**
 * "Send to…": pick one or more nearby phones and send the same thing to each. After sending, every
 * phone gets its own row with its own progress, so a slow phone never hides the others.
 */
export function SendTo({ share, peers, messages, transfers, onSend, onClose }: {
  share: LanShare | null;
  peers: LanPeer[];
  messages: Record<string, LanMessage[]>;
  transfers: Record<string, LanTransfer>;
  onSend: (peerIds: string[]) => Promise<{ peerId: string; id: string }[]>;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [sent, setSent] = useState<{ peerId: string; ids: string[]; bytes: number }[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setPicked([]); setSent(null); setBusy(false); }, [share?.at, share]);
  // Online first, then whoever you talked to last.
  const list = useMemo(() => {
    const last = (id: string) => { const m = messages[id]; return m && m.length ? m[m.length - 1].ts : 0; };
    return [...peers].sort((a, b) => Number(!!(b.linked || b.online)) - Number(!!(a.linked || a.online)) || last(b.id) - last(a.id));
  }, [peers, messages]);
  const toggle = (id: string) => setPicked(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  const go = async () => {
    if (!picked.length || busy) return;
    setBusy(true);
    try {
      const ids = await onSend(picked);
      if (share && share.items.length) setSent(picked.map(peerId => ({ peerId, ids: ids.filter(item => item.peerId === peerId).map(item => item.id), bytes: share.items.reduce((sum, item) => sum + Math.max(0, item.size), 0) })));
      else onClose();
    } finally {
      setBusy(false);
    }
  };
  const name = (id: string) => peers.find(peer => peer.id === id)?.name || 'Phone';
  return (
    <Sheet open={!!share} onClose={onClose} label="Send to">
      {share && (
        <>
          <p className="pt-2 text-[20px] font-semibold">{sent ? 'Sending' : 'Send to…'}</p>
          <p className="mt-1 truncate text-[14px]" style={{ color: 'var(--ink-soft)' }}>{summary(share)}</p>
          {sent ? (
            <div className="mt-4">
              {sent.map(row => {
                // Every file for this phone counts; finished ones have left the transfer list.
                const live = row.ids.map(id => transfers[id]).filter(Boolean) as LanTransfer[];
                const done = live.length === 0;
                const left = live.reduce((sum, t) => sum + Math.max(0, t.size - t.sent), 0);
                const pct = done ? 1 : row.bytes > 0 ? Math.max(0, Math.min(1, 1 - left / row.bytes)) : 0;
                return (
                  <div key={row.peerId} className="flex min-h-[56px] items-center gap-3 border-b" style={{ borderColor: 'var(--line)' }}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-medium">{name(row.peerId)}</span>
                      <span className="mt-1.5 block h-[3px] overflow-hidden rounded-full" style={{ background: 'var(--fill)' }}>
                        <span className="block h-full origin-left rounded-full transition-transform duration-300" style={{ background: 'var(--ink)', transform: `scaleX(${done ? 1 : pct})` }} />
                      </span>
                    </span>
                    <span className="nx-micro w-16 text-right tabular-nums" style={{ color: 'var(--ink-faint)' }}>{done ? 'Sent' : `${Math.round(pct * 100)}%`}</span>
                  </div>
                );
              })}
              <button type="button" onClick={onClose} className="nx-btn nx-btn-secondary mt-5 w-full">Done</button>
            </div>
          ) : (
            <>
              <div className="mt-3 max-h-[48vh] overflow-y-auto">
                {list.length === 0 && <p className="py-6 text-[14px]" style={{ color: 'var(--ink-soft)' }}>No one nearby yet. Open NexusGo on another phone on this Wi‑Fi.</p>}
                {list.map(peer => {
                  const on = picked.includes(peer.id);
                  return (
                    <button key={peer.id} type="button" onClick={() => toggle(peer.id)} aria-pressed={on}
                      className="flex min-h-[60px] w-full items-center gap-3 text-left active:bg-[var(--fill)]">
                      <Avatar seed={peer.id} name={peer.name} choice={peer.avatar} size={40} online={!!(peer.linked || peer.online)} />
                      <span className="min-w-0 flex-1 truncate text-[16px] font-medium">{peer.name}</span>
                      <span className="flex h-6 w-6 items-center justify-center rounded-full" aria-hidden
                        style={{ background: on ? 'var(--ink)' : 'transparent', border: on ? 'none' : '1.5px solid var(--mute-fill)', color: 'var(--on-ink)' }}>
                        {on && <Icon name="checkmark" size={16} />}
                      </span>
                    </button>
                  );
                })}
              </div>
              <button type="button" onClick={() => void go()} disabled={!picked.length || busy} className="nx-btn nx-btn-primary mt-4 w-full disabled:opacity-40">
                {picked.length > 1 ? `Send to ${picked.length}` : 'Send'}
              </button>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}
