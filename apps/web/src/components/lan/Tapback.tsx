'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/lan/Icon';
import { Sticker, stickerKey, stickerLabel } from '@/components/lan/Sticker';
import type { LanMessage } from '@/lan/useLan';
import type { ChatBackground } from '@/components/lan/chatBackground';

/** Hero sticker reactions: heart shield, fist bump, laugh mask, lightning wow, sad chibi, fire cape. */
export const REACTIONS = ['❤️', '👊', '😂', '⚡', '😢', '🔥'];

const PILL_H = 54;
const GAP = 10;
const ROW_H = 48;

/**
 * iMessage-style tapback: the held bubble lifts above a blurred backdrop, a pill of
 * six reactions springs out above it and the actions sit below. Transform and
 * opacity only, so it stays at 60 fps.
 */
export function Tapback({
  msg, rect, mine, myReaction, onClose, onReact, onReply, onCopy, onInfo, onOpen, onRetry, onDelete,
}: {
  msg: LanMessage;
  rect: DOMRect;
  mine: boolean;
  myReaction: string;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onCopy?: () => void;
  onInfo: () => void;
  onOpen?: () => void;
  onRetry?: () => void;
  onDelete: () => void;
  peerName: string;
  background: ChatBackground;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [lifted, setLifted] = useState(false);
  const [closing, setClosing] = useState(false);
  const [picked, setPicked] = useState(myReaction ? stickerKey(myReaction) : myReaction);

  const actions: { icon: IconName; label: string; run: () => void; danger?: boolean }[] = [
    { icon: 'arrow-undo', label: 'Reply', run: onReply },
    ...(onCopy ? [{ icon: 'copy' as IconName, label: 'Copy', run: onCopy }] : []),
    ...(onOpen ? [{ icon: 'open' as IconName, label: 'Open', run: onOpen }] : []),
    ...(onRetry ? [{ icon: 'reload' as IconName, label: 'Send again', run: onRetry }] : []),
    { icon: 'information-circle', label: 'Info', run: onInfo },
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
      style={{ background: 'rgba(255,255,255,0.6)', backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)', opacity: closing ? 0 : 1, transition: 'opacity 150ms ease-out', animation: 'nexus-fade 160ms ease-out' }}>
      {/* The lifted bubble */}
      <div className="pointer-events-none absolute"
        style={{
          top: rect.top, left: rect.left, width: Math.ceil(rect.width) + 1, maxHeight: height, overflow: rect.height > height ? 'hidden' : 'visible',
          transform: lifted && !closing ? `translateY(${shift}px) scale(1.035)` : 'none',
          transformOrigin: mine ? 'right center' : 'left center',
          transition: 'transform 260ms cubic-bezier(.2,.9,.3,1.2)',
          filter: 'drop-shadow(0 10px 22px rgba(27,27,31,0.16))',
        }}>
        <div ref={host} />
      </div>
      {/* Reactions pill */}
      <div className="absolute flex items-center gap-0.5 rounded-full px-1.5" role="group" aria-label="React" onClick={event => event.stopPropagation()}
        style={{
          ...side, top: top - PILL_H - GAP, height: PILL_H,
          background: 'var(--surface)', boxShadow: 'var(--pencil)',
          transformOrigin: mine ? 'right bottom' : 'left bottom',
          animation: 'nexus-spring 420ms cubic-bezier(.2,.9,.3,1) both',
        }}>
        {REACTIONS.map((emoji, index) => {
          const on = picked === emoji;
          return (
            <button key={emoji} type="button" aria-label={`React: ${stickerLabel(emoji)}`} aria-pressed={on}
              onClick={() => { setPicked(on ? '' : emoji); onReact(emoji); close(); }}
              className="flex h-11 w-11 items-center justify-center rounded-full transition-transform duration-150 active:scale-125"
              style={{ background: on ? 'var(--accent-soft)' : 'transparent', animation: `nexus-pop 320ms ${60 + index * 28}ms cubic-bezier(.2,.9,.3,1.3) both` }}>
              <Sticker emoji={emoji} size={34} />
            </button>
          );
        })}
      </div>
      {/* Actions */}
      <div className="nx-card absolute w-[236px] overflow-hidden rounded-[18px] py-1" onClick={event => event.stopPropagation()}
        style={{
          ...side, top: top + height + GAP,
          background: 'var(--surface)', boxShadow: 'var(--pencil)',
          transformOrigin: mine ? 'right top' : 'left top',
          animation: 'nexus-spring 380ms 40ms cubic-bezier(.2,.9,.3,1) both',
        }}>
        {actions.map((action, index) => (
          <button key={action.label} type="button" onClick={() => close(action.run)}
            className={`flex h-12 w-full items-center justify-between px-4 text-left text-[16px] active:bg-black/5 ${index < actions.length - 1 ? 'border-b' : ''}`}
            style={{ color: action.danger ? 'var(--danger)' : 'var(--ink)', borderColor: 'var(--line)' }}>
            {action.label}
            <Icon name={action.icon} size={20} style={{ color: action.danger ? 'var(--danger)' : 'var(--accent)' }} />
          </button>
        ))}
      </div>
    </div>
  );
}
