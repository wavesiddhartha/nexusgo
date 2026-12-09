'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/lan/Icon';
import { REACTIONS, reactionKey, reactionLabel } from '@/components/lan/reactions';
import type { LanMessage } from '@/lan/useLan';

export { REACTIONS };

const PILL_H = 52;
const GAP = 10;
const ROW_H = 48;

/**
 * Long-press menu: the held bubble stays put on a white veil, a flat strip of six
 * standard emoji sits above it and the actions list below. Fades and a short slide only.
 */
export function Tapback({
  msg, rect, mine, myReaction, onClose, onReact, onReply, onCopy, onEdit, onSave, onShare, onDrop, onStar, starred, onForward, onInfo, onOpen, onRetry, onDelete, quick = REACTIONS as unknown as string[], onMore, onSelect,
}: {
  quick?: string[];
  onMore?: () => void;
  onSelect?: () => void;
  msg: LanMessage;
  rect: DOMRect;
  mine: boolean;
  myReaction: string;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onCopy?: () => void;
  /** My own plain text messages only: put the text back in the composer. */
  onEdit?: () => void;
  /** Received pictures and files: save another copy to Downloads or the gallery. */
  onSave?: () => void;
  onShare?: () => void;
  onDrop?: () => void;
  onStar?: () => void;
  onForward?: () => void;
  starred?: boolean;
  onInfo: () => void;
  onOpen?: () => void;
  onRetry?: () => void;
  onDelete: () => void;
  peerName: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [lifted, setLifted] = useState(false);
  const [closing, setClosing] = useState(false);
  const [picked, setPicked] = useState(myReaction ? reactionKey(myReaction) : myReaction);

  const actions: { icon: IconName; label: string; run: () => void; danger?: boolean }[] = [
    { icon: 'arrow-undo', label: 'Reply', run: onReply },
    ...(onCopy ? [{ icon: 'copy' as IconName, label: 'Copy', run: onCopy }] : []),
    ...(onEdit ? [{ icon: 'pencil' as IconName, label: 'Edit', run: onEdit }] : []),
    ...(onSave ? [{ icon: 'download' as IconName, label: 'Save to device', run: onSave }] : []),
    ...(onOpen ? [{ icon: 'open' as IconName, label: 'Open', run: onOpen }] : []),
    ...(onForward ? [{ icon: 'send' as IconName, label: 'Send to…', run: onForward }] : []),
    ...(onShare ? [{ icon: 'share' as IconName, label: 'Share', run: onShare }] : []),
    ...(onDrop ? [{ icon: 'qr' as IconName, label: 'Share by QR', run: onDrop }] : []),
    ...(onStar ? [{ icon: 'star' as IconName, label: starred ? 'Unstar' : 'Star', run: onStar }] : []),
    ...(onRetry ? [{ icon: 'reload' as IconName, label: 'Send again', run: onRetry }] : []),
    { icon: 'information-circle', label: 'Info', run: onInfo },
    ...(onSelect ? [{ icon: 'checkmark-circle' as IconName, label: 'Select', run: onSelect }] : []),
    { icon: 'trash', label: 'Delete', run: onDelete, danger: true },
  ];

  const vw = typeof window === 'undefined' ? 390 : window.innerWidth;
  const vh = typeof window === 'undefined' ? 800 : window.innerHeight;
  const menuH = actions.length * ROW_H + 8;
  const topSafe = 44 + PILL_H + GAP;
  const bottomSafe = vh - 28 - menuH - GAP;
  const height = Math.min(rect.height, Math.max(80, bottomSafe - topSafe));
  const top = Math.max(topSafe, Math.min(rect.top, bottomSafe - height));
  const shift = top - rect.top;
  const side = mine ? { right: Math.max(10, vw - rect.right) } : { left: Math.max(10, rect.left) };

  // Copy the real bubble so the lifted one looks exactly like it.
  useLayoutEffect(() => {
    const node = document.querySelector<HTMLElement>(`[data-bubble="${CSS.escape(msg.id)}"]`);
    const box = host.current;
    if (!node || !box) return;
    const copy = node.cloneNode(true) as HTMLElement;
    copy.style.visibility = 'visible';
    copy.removeAttribute('data-bubble');
    copy.querySelectorAll('[data-msg]').forEach(item => item.removeAttribute('data-msg'));
    copy.style.pointerEvents = 'none';
    copy.style.width = `${Math.ceil(rect.width) + 1}px`;
    box.replaceChildren(copy);
  }, [msg.id]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setLifted(true));
    const back = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', back);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', back); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function close(then?: () => void) {
    setClosing(true);
    window.setTimeout(() => { onClose(); then?.(); }, 150);
  }

  return (
    <div className="fixed inset-0 z-40" role="dialog" aria-label="Message actions" onClick={() => close()}
      style={{ background: 'var(--veil)', opacity: closing ? 0 : 1, transition: 'opacity 220ms var(--ease)', animation: 'nexus-fade 220ms var(--ease)' }}>
      {/* The lifted bubble */}
      <div className="pointer-events-none absolute"
        style={{
          top: rect.top, left: rect.left, width: Math.ceil(rect.width) + 1, maxHeight: height, overflow: rect.height > height ? 'hidden' : 'visible',
          transform: lifted && !closing ? `translateY(${shift}px)` : 'none',
          transition: 'transform 220ms var(--ease)',
        }}>
        <div ref={host} />
      </div>
      {/* Reactions pill */}
      <div className="absolute flex items-center rounded-full px-1.5" role="group" aria-label="React" onClick={event => event.stopPropagation()}
        style={{
          ...side, top: top - PILL_H - GAP, height: PILL_H,
          background: 'var(--surface)', border: '1px solid var(--line)', boxShadow: 'var(--shadow-pop)',
          animation: 'nexus-spring 220ms var(--ease) both',
        }}>
        {quick.map((emoji, index) => {
          const on = picked === emoji;
          return (
            <button key={emoji} type="button" aria-label={`React: ${reactionLabel(emoji) === 'Reaction' ? emoji : reactionLabel(emoji)}`} aria-pressed={on}
              onClick={() => { setPicked(on ? '' : emoji); onReact(emoji); close(); }}
              className="relative isolate flex h-11 w-11 items-center justify-center rounded-full text-[26px] leading-none active:opacity-50"
              style={{ animation: `nexus-pop 220ms ${index * 15}ms var(--ease) both` }}>
              {emoji}
              {on && <span className="absolute inset-0.5 -z-10 rounded-full" style={{ background: 'var(--fill)' }} aria-hidden />}
            </button>
          );
        })}
        {onMore && (
          <button type="button" aria-label="More reactions" onClick={() => close(onMore)}
            className="ml-0.5 flex h-10 w-10 items-center justify-center rounded-full active:opacity-50" style={{ background: 'var(--fill)', color: 'var(--ink)', animation: 'nexus-pop 220ms 90ms var(--ease) both' }}>
            <Icon name="add" size={22} />
          </button>
        )}
      </div>
      {/* Actions */}
      <div className="absolute w-[220px] overflow-hidden rounded-[18px]" onClick={event => event.stopPropagation()}
        style={{
          ...side, top: top + height + GAP,
          background: 'var(--surface)', border: '1px solid var(--line)', boxShadow: 'var(--shadow-pop)',
          animation: 'nexus-spring 220ms 30ms var(--ease) both',
        }}>
        {actions.map((action, index) => (
          <button key={action.label} type="button" onClick={() => close(action.run)}
            className={`nx-row-label flex h-12 w-full items-center justify-between px-4 text-left active:bg-[var(--fill)] ${index < actions.length - 1 ? 'border-b' : ''}`}
            style={{ color: action.danger ? 'var(--danger)' : 'var(--ink)', borderColor: 'var(--line)' }}>
            {action.label}
            <Icon name={action.icon} size={20} />
          </button>
        ))}
      </div>
    </div>
  );
}
