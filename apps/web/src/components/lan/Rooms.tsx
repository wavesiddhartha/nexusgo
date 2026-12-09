'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '@/components/lan/Icon';
import { Avatar } from '@/components/lan/Avatar';
import { Sheet, SheetAction, SheetGroup } from '@/components/lan/Sheet';
import { memberLine, type RoomInfo, type RoomMessage, type RoomsState } from '@/lan/rooms';

const TITLE = { fontFamily: 'var(--font-sans), system-ui, sans-serif', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--ink)', lineHeight: 1.1 } as const;

function size(bytes?: number) {
  if (!bytes || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

/** "Rooms nearby" in the chat list: the room I'm in first, then rooms other phones announce. */
export function RoomsSection({ rooms, latest, onOpen, onJoin, onCreate }: {
  rooms: RoomsState; latest?: RoomMessage; onOpen: () => void; onJoin: (room: RoomInfo) => void; onCreate: () => void;
}) {
  const current = rooms.current;
  return (
    <section className="mt-5" aria-label="Rooms nearby">
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-medium uppercase tracking-[0.04em]" style={{ color: 'var(--ink-soft)' }}>Rooms nearby</h2>
        {!current && <button type="button" onClick={onCreate} className="nx-btn nx-btn-sm" style={{ background: 'var(--fill)' }}>New room</button>}
      </div>
      <div className="mt-2 grid gap-2">
        {current && (
          <button type="button" onClick={onOpen} className="nexus-press flex items-center gap-3 rounded-[18px] px-4 py-3 text-left" style={{ background: 'var(--fill)' }}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--ink)', color: 'var(--surface)' }}><Icon name="people" size={20} /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[16px] font-medium">{current.name}</span>
              <span className="block truncate text-[14px]" style={{ color: 'var(--ink-soft)' }}>
                {current.mine ? 'You’re hosting' : current.connected === false ? 'Reconnecting…' : current.pending ? 'Joining…' : `Hosted by ${current.hostName}`} · {memberLine(current)}
                {latest ? ` · ${latest.file ? latest.file.name : latest.text}` : ''}
              </span>
            </span>
            <Icon name="chevron-forward" size={20} />
          </button>
        )}
        {rooms.nearby.map(room => (
          <div key={room.id} className="flex items-center gap-3 rounded-[18px] px-4 py-3" style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--fill)' }}><Icon name="people" size={20} /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[16px] font-medium">{room.name}</span>
              <span className="block truncate text-[14px]" style={{ color: 'var(--ink-soft)' }}>{room.hostName} · {memberLine(room)}</span>
            </span>
            <button type="button" onClick={() => onJoin(room)} className="nx-btn nx-btn-primary nx-btn-sm shrink-0">Join</button>
          </div>
        ))}
        {!current && !rooms.nearby.length && (
          <p className="text-[14px]" style={{ color: 'var(--ink-soft)' }}>No rooms on this Wi‑Fi. Start one and everyone nearby can join.</p>
        )}
      </div>
    </section>
  );
}

export function CreateRoomSheet({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setName(''); setBusy(false); } }, [open]);
  const submit = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    const ok = await onCreate(name.trim());
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} label="New room">
      <p className="pt-2 text-[20px]" style={TITLE}>New room</p>
      <p className="pt-2 text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>Everyone on this Wi‑Fi sees it and can join. Messages and files reach everyone in the room. It closes when you end it.</p>
      <input aria-label="Room name" value={name} maxLength={32} autoFocus onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void submit(); }}
        placeholder="Room name" className="mt-4 h-12 w-full rounded-[14px] px-4 text-[16px] outline-none" style={{ background: 'var(--fill)', color: 'var(--ink)' }} />
      <button type="button" disabled={!name.trim() || busy} onClick={() => void submit()} className="nx-btn nx-btn-primary mt-4 w-full disabled:opacity-50">{busy ? 'Starting…' : 'Start room'}</button>
    </Sheet>
  );
}

export function RoomView({ room, messages, myId, error, onBack, onSend, onFile, onLeave, onEnd, onOpenFile }: {
  room: RoomInfo; messages: RoomMessage[]; myId: string; error?: string;
  onBack: () => void; onSend: (text: string) => Promise<boolean>; onFile: () => void; onLeave: () => void; onEnd: () => void; onOpenFile: (fileId: string) => void;
}) {
  const [text, setText] = useState('');
  const [showMembers, setShowMembers] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { const el = scroller.current; if (el) el.scrollTop = el.scrollHeight; }, [messages.length]);
  const members = room.members || [];
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    if (!(await onSend(t))) setText(t);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-screen="room">
      <header className="flex items-center gap-2 border-b px-2 pb-2" style={{ paddingTop: 'calc(var(--safe-top) + 8px)', borderColor: 'var(--line)', background: 'var(--surface)' }}>
        <button type="button" onClick={onBack} aria-label="Back" className="nexus-press flex h-11 w-11 items-center justify-center"><Icon name="chevron-back" size={24} /></button>
        <button type="button" onClick={() => setShowMembers(true)} className="min-w-0 flex-1 text-left" aria-label="Members">
          <span className="block truncate text-[17px] font-semibold">{room.name}</span>
          <span className="block truncate text-[13px]" style={{ color: 'var(--ink-soft)' }}>
            {room.connected === false ? 'Reconnecting to the host…' : room.pending ? 'Joining…' : `${memberLine(room)} · tap for members`}
          </span>
        </button>
        <button type="button" onClick={() => setConfirm(true)} className="nx-btn nx-btn-sm" style={{ background: 'var(--fill)', color: room.mine ? 'var(--danger)' : 'var(--ink)' }}>{room.mine ? 'End' : 'Leave'}</button>
      </header>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {!messages.length && <p className="mt-10 text-center text-[14px]" style={{ color: 'var(--ink-soft)' }}>Say hi to the room.</p>}
        {messages.map((msg, i) => {
          const mine = msg.mine || msg.from === myId;
          const showName = !mine && (i === 0 || messages[i - 1].from !== msg.from);
          return (
            <div key={msg.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'} ${showName ? 'mt-3' : 'mt-1'}`}>
              {showName && <span className="mb-0.5 px-3 text-[12px]" style={{ color: 'var(--ink-soft)' }}>{msg.name}</span>}
              {msg.file ? (
                <button type="button" onClick={() => msg.file?.fileId && onOpenFile(msg.file.fileId)} className="flex max-w-[78%] items-center gap-3 rounded-[20px] px-4 py-2.5 text-left"
                  style={{ background: mine ? 'var(--ink)' : 'var(--fill)', color: mine ? 'var(--surface)' : 'var(--ink)' }}>
                  <Icon name="document" size={20} />
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-medium">{msg.file.name}</span>
                    <span className="block text-[12px] opacity-70">{size(msg.file.size)}{mine && msg.file.count ? ` · sent to ${msg.file.count === 1 ? "1 person" : `${msg.file.count} people`}` : ''}</span>
                  </span>
                </button>
              ) : (
                <span className="max-w-[78%] whitespace-pre-wrap break-words rounded-[20px] px-4 py-2 text-[16px] leading-snug"
                  style={{ background: mine ? 'var(--ink)' : 'var(--fill)', color: mine ? 'var(--surface)' : 'var(--ink)' }}>{msg.text}</span>
              )}
            </div>
          );
        })}
      </div>
      {error && <p role="alert" className="px-5 pb-1 text-[13px]" style={{ color: 'var(--danger)' }}>{error}</p>}
      <div className="flex items-end gap-2 border-t px-3 py-2" style={{ borderColor: 'var(--line)', paddingBottom: 'calc(var(--safe-bottom) + 8px)', background: 'var(--surface)' }}>
        <button type="button" onClick={onFile} aria-label="Send a file to the room" className="nexus-press flex h-10 w-10 items-center justify-center rounded-full" style={{ background: 'var(--fill)' }}><Icon name="add" size={20} /></button>
        <input aria-label="Message the room" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void send(); }}
          placeholder="Message" className="h-10 min-w-0 flex-1 rounded-full px-4 text-[16px] outline-none" style={{ background: 'var(--fill)', color: 'var(--ink)' }} />
        <button type="button" onClick={() => void send()} disabled={!text.trim()} aria-label="Send" className="nexus-press flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-40" style={{ background: 'var(--ink)', color: 'var(--surface)' }}><Icon name="arrow-up" size={20} /></button>
      </div>
      <Sheet open={showMembers} onClose={() => setShowMembers(false)} label="Members">
        <p className="pt-2 text-[20px]" style={TITLE}>{room.name}</p>
        <p className="pt-1 text-[14px]" style={{ color: 'var(--ink-soft)' }}>{memberLine(room)}</p>
        <SheetGroup>
          {members.map((m, i) => (
            <div key={m.id} className={`flex min-h-[56px] items-center gap-3 ${i === members.length - 1 ? '' : 'border-b'}`} style={{ borderColor: 'var(--line)' }}>
              <Avatar seed={m.id} name={m.name} size={36} />
              <span className="flex-1 text-[16px]">{m.id === myId ? `${m.name} (you)` : m.name}</span>
              {m.host && <span className="text-[13px]" style={{ color: 'var(--ink-soft)' }}>Host</span>}
            </div>
          ))}
        </SheetGroup>
      </Sheet>
      <Sheet open={confirm} onClose={() => setConfirm(false)} label={room.mine ? 'End room' : 'Leave room'}>
        <p className="pt-2 text-[20px]" style={TITLE}>{room.mine ? 'End the room for everyone?' : `Leave ${room.name}?`}</p>
        <p className="pt-2 text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>{room.mine ? 'Everyone is removed and the room disappears from Rooms nearby.' : 'You can join again while it’s nearby.'}</p>
        <SheetGroup>
          <SheetAction label={room.mine ? 'End room' : 'Leave room'} danger last onClick={() => { setConfirm(false); if (room.mine) onEnd(); else onLeave(); }} />
        </SheetGroup>
      </Sheet>
    </div>
  );
}
