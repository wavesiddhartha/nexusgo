'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useLan, UNDO_MS, type LanMessage, type LanPeer, type LanTransfer } from '@/lan/useLan';
import { IntroSheet } from '@/components/lan/IntroSheet';
import { InAppLegal } from '@/components/lan/InAppLegal';
import { Avatar } from '@/components/lan/Avatar';
import { APP_VERSION, CONTACT, dataSections, privacySections, termsSections, type LegalSection } from '@/legal/copy';
import { playReceivedSound, playSentSound } from '@/lib/sounds';

type LegalKind = 'privacy' | 'terms' | 'data';
type Tab = 'chats' | 'files' | 'you';

const LEGAL: Record<LegalKind, { title: string; sections: LegalSection[] }> = {
  privacy: { title: 'Privacy policy', sections: privacySections },
  terms: { title: 'Terms', sections: termsSections },
  data: { title: 'Data on this phone', sections: dataSections },
};

/** Quick reactions in the long-press sheet. */
const REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🙏'];
const DISPLAY = { fontFamily: 'var(--font-display), Outfit, sans-serif' } as const;

export function LanApp() {
  const lan = useLan();
  const [tab, setTab] = useState<Tab>('chats');
  const [openId, setOpenId] = useState<string | null>(null);
  const [legal, setLegal] = useState<LegalKind | null>(null);
  const [intro, setIntro] = useState(true);
  const [setupName, setSetupName] = useState('');
  const [askPerm, setAskPerm] = useState(false);
  const [needLan, setNeedLan] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const lanRef = useRef(lan);
  lanRef.current = lan;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // NexusGo is light only. Ignore the phone's dark mode and any old saved choice.
  useEffect(() => {
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = 'light';
    try { localStorage.removeItem('nexus.theme'); } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    if (!lan.demo) return;
    if (lan.demo === 'settings') setTab('you');
    if (lan.demo === 'intro') setIntro(true);
    if (['chat', 'media', 'typing', 'files'].includes(lan.demo)) setOpenId(lan.peers[0]?.id ?? null);
  }, [lan.demo, lan.peers]);

  useEffect(() => {
    if (!lan.started) return;
    if (lan.demo) {
      setIntro(lan.demo === 'intro');
      return;
    }
    let seen = false;
    try { seen = localStorage.getItem('nexus.intro') === '1'; } catch { seen = true; }
    setIntro(!seen);
    if (!seen) {
      try { setAskPerm(localStorage.getItem('nexus.ask') !== '1'); } catch { setAskPerm(false); }
    }
  }, [lan.started, lan.demo]);

  useEffect(() => { if (lan.me?.name) setSetupName(lan.me.name); }, [lan.me?.name]);
  useEffect(() => { void lanRef.current.watch(openId).catch(() => undefined); }, [openId]);

  useEffect(() => {
    return lan.subscribe(event => {
      if (event.type === 'open' && event.peerId) {
        setTab('chats');
        setOpenId(event.peerId);
        return;
      }
      if (event.type === 'file-failed') { toast.error(event.text || 'Could not send the file'); return; }
      if ((event.type === 'chat' || event.type === 'file') && !event.mine && event.peerId && event.peerId !== openId) playReceivedSound();
    });
  }, [lan.subscribe, openId]);

  async function acceptIntro() {
    const next = setupName.trim();
    if (next && next !== lan.me?.name) {
      try { await lan.rename(next); } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not save the name'); return; }
    }
    try { localStorage.setItem('nexus.intro', '1'); } catch { /* storage blocked */ }
    setIntro(false);
    try { setAskPerm(localStorage.getItem('nexus.ask') !== '1'); } catch { setAskPerm(false); }
  }

  function allowPerms() {
    try { localStorage.setItem('nexus.ask', '1'); } catch { /* ignore */ }
    setAskPerm(false);
    void lan.requestNotifications().catch(() => undefined);
    // Re-check once the system dialog has had time to answer.
    window.setTimeout(() => void lan.localNetworkAllowed().then(ok => setNeedLan(!ok)), 4000);
  }

  // Android 17 blocks Wi-Fi traffic until Nearby devices is allowed, so ask again whenever it is missing.
  useEffect(() => {
    if (intro || !lan.started) return;
    let live = true;
    const check = () => void lanRef.current.localNetworkAllowed().then(ok => { if (live) setNeedLan(!ok); });
    check();
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { live = false; document.removeEventListener('visibilitychange', onVisible); };
  }, [intro, lan.started]);

  function openFile(id: string) {
    void lan.openFile(id).catch(err => toast.error(err instanceof Error ? err.message : 'Could not open the file'));
  }

  const openPeer = lan.peers.find(peer => peer.id === openId) || null;
  const screen = intro ? 'intro'
    : legal ? legal
    : openPeer ? (lan.demo === 'files' ? 'files' : lan.demo === 'media' ? 'media' : lan.demo === 'typing' ? 'typing' : 'chat')
    : tab === 'you' ? 'settings'
    : tab === 'files' ? 'library'
    : 'home';
  const covered = intro || !!legal;
  const onlineCount = lan.peers.filter(peer => peer.linked || peer.online).length;

  return (
    <div data-ready={lan.ready ? 'true' : 'false'} data-screen={screen} className="flex h-[100dvh] flex-col" style={{ background: 'var(--bg)', color: 'var(--ink)' }}>
      <div className="flex min-h-0 flex-1 flex-col" inert={covered || undefined} aria-hidden={covered || undefined}>
        {openPeer ? (
          <ChatView
            peer={openPeer}
            messages={lan.messages[openPeer.id] || []}
            typing={isTyping(lan.typing[openPeer.id], now) || lan.demo === 'typing'}
            transfers={Object.values(lan.transfers).filter(item => item.peerId === openPeer.id)}
            waiting={lan.waiting.filter(item => item.peerId === openPeer.id)}
            now={now}
            onBack={() => setOpenId(null)}
            onSend={text => { playSentSound(); void lan.sendChat(openPeer.id, text).catch(err => toast.error(err instanceof Error ? err.message : 'Send failed')); }}
            onTyping={on => void lan.sendTyping(openPeer.id, on).catch(() => undefined)}
            onFile={(file, ms) => { void lan.sendFile(openPeer.id, file, ms).catch(err => toast.error(err instanceof Error ? err.message : 'Send failed')); }}
            onCancel={id => lan.cancelTransfer(id)}
            onRetry={id => void lan.retryMessage(openPeer.id, id).catch(() => undefined)}
            onReact={(id, emoji) => void lan.sendReact(openPeer.id, id, emoji).catch(err => toast.error(err instanceof Error ? err.message : 'Could not react'))}
            onOpenFile={openFile}
            myId={lan.me?.id || ''}
            onBlock={() => { const name = openPeer.name; void lan.block(openPeer.id).then(() => { setOpenId(null); toast(`Blocked ${name}`); }).catch(() => toast.error('Could not block')); }}
            onPick={lan.nativeFiles ? kind => void lan.pickFile(openPeer.id, kind).catch(err => toast.error(err instanceof Error ? err.message : 'Could not open the picker')) : undefined}
            onDelete={(id, everyone) => {
              lan.deleteMessage(openPeer.id, id, everyone);
              toast('Message deleted', { duration: UNDO_MS - 500, action: { label: 'Undo', onClick: () => lan.undoDelete(id) } });
            }}
          />
        ) : tab === 'you' ? (
          <ProfileView
            me={lan.me}
            onRename={async name => {
              try { await lan.rename(name); toast('Name updated on this Wi-Fi'); }
              catch (err) { toast.error(err instanceof Error ? err.message : 'Could not rename'); }
            }}
            onAbout={about => lan.sendAbout(about).catch(err => toast.error(err instanceof Error ? err.message : 'Could not save'))}
            onOpen={setLegal}
            onErase={() => lan.eraseLocal().then(() => toast('Deleted on this phone')).catch(err => toast.error(err instanceof Error ? err.message : 'Could not delete'))}
          />
        ) : tab === 'files' ? (
          <FilesView messages={lan.messages} peers={lan.peers} transfers={Object.values(lan.transfers)} now={now} onCancel={id => lan.cancelTransfer(id)} onOpen={setOpenId} onOpenFile={openFile} />
        ) : (
          <ChatList
            meName={lan.me?.name || ''}
            ready={lan.ready}
            onlineCount={onlineCount}
            peers={lan.peers}
            messages={lan.messages}
            typing={lan.typing}
            now={now}
            onOpen={id => { setTab('chats'); setOpenId(id); }}
            askPerm={(askPerm || needLan) && !lan.demo}
            needLan={needLan}
            onAllow={allowPerms}
          />
        )}
        {!openPeer && !legal && !intro && (
          <nav className="grid grid-cols-3 border-t" style={{ borderColor: 'var(--line)', background: 'var(--bg)', paddingBottom: 'var(--safe-bottom)' }}>
            <TabButton active={tab === 'chats'} label="Chats" onClick={() => setTab('chats')} icon="chat" badge={totalUnread(lan.messages)} />
            <TabButton active={tab === 'files'} label="Files" onClick={() => setTab('files')} icon="file" />
            <TabButton active={tab === 'you'} label="You" onClick={() => setTab('you')} icon="you" />
          </nav>
        )}
      </div>
      {legal && <InAppLegal title={LEGAL[legal].title} sections={LEGAL[legal].sections} onBack={() => setLegal(null)} />}
      {intro && !legal && (
        <IntroSheet name={setupName} seed={lan.me?.id || 'nexus'} onName={setSetupName} onContinue={() => void acceptIntro()} />
      )}
    </div>
  );
}

/* ── Chats list ─────────────────────────────────────────────────────────── */

function ChatList({
  meName, ready, onlineCount, peers, messages, typing, now, onOpen, askPerm, onAllow, needLan,
}: {
  meName: string;
  ready: boolean;
  onlineCount: number;
  peers: LanPeer[];
  messages: Record<string, LanMessage[]>;
  typing: Record<string, number>;
  now: number;
  onOpen: (id: string) => void;
  askPerm: boolean;
  needLan?: boolean;
  onAllow: () => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const unreadTotal = peers.filter(peer => unreadOf(messages[peer.id]) > 0).length;
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return peers
      .filter(peer => !q || peer.name.toLowerCase().includes(q) || (lastOf(messages[peer.id])?.text || '').toLowerCase().includes(q))
      .filter(peer => filter === 'all' || unreadOf(messages[peer.id]) > 0)
      .sort((a, b) => {
        const ao = isOnline(a) ? 1 : 0;
        const bo = isOnline(b) ? 1 : 0;
        if (ao !== bo) return bo - ao;
        return (lastOf(messages[b.id])?.ts || b.seen || 0) - (lastOf(messages[a.id])?.ts || a.seen || 0);
      });
  }, [peers, messages, query, filter]);

  return (
    <div className="flex-1 overflow-y-auto" style={{ paddingTop: 'calc(var(--safe-top) + 14px)' }}>
      <div className="px-5">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[14px]" style={{ color: 'var(--muted)' }}>Hello, {meName || 'there'}</p>
            <h1 className="text-[40px] font-light leading-none tracking-[-0.045em]" style={DISPLAY}>Chats</h1>
          </div>
          <WifiPill ready={ready} count={onlineCount} />
        </div>
        <label className="mt-4 flex h-12 items-center gap-2 rounded-full px-4" style={{ background: 'var(--surface)', boxShadow: 'var(--shadow)' }}>
          <SearchIcon />
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search" aria-label="Search chats" className="h-full flex-1 bg-transparent text-[16px]" />
        </label>
        <div className="mt-3 flex gap-2">
          <Chip active={filter === 'all'} onClick={() => setFilter('all')}>All</Chip>
          <Chip active={filter === 'unread'} onClick={() => setFilter('unread')}>Unread{unreadTotal ? ` ${unreadTotal}` : ''}</Chip>
        </div>
        {askPerm && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-[24px] px-4 py-3" style={{ background: 'var(--mint)' }}>
            <span className="text-[15px] leading-snug">{needLan ? 'Allow Nearby devices so NexusGo can find family on this Wi-Fi.' : 'Allow alerts so you know when family writes.'}</span>
            <button type="button" onClick={onAllow} className="flex h-11 shrink-0 items-center rounded-full px-4 text-[15px]" style={{ background: 'var(--ink)', color: '#ffffff' }}>Allow</button>
          </div>
        )}
      </div>
      <div className="mt-2 pb-6">
        {peers.length === 0 ? (
          <div className="flex flex-col items-center px-8 pt-14 text-center">
            <Avatar seed="nexus-empty" size={72} />
            <p className="mt-5 text-[22px] font-light leading-tight tracking-[-0.03em]" style={DISPLAY}>No one on this Wi-Fi yet</p>
            <p className="mt-2 text-[15px] leading-snug" style={{ color: 'var(--muted)' }}>Open NexusGo on another phone on the same Wi-Fi. It connects by itself.</p>
          </div>
        ) : rows.length === 0 ? (
          <p className="px-5 pt-10 text-center text-[15px]" style={{ color: 'var(--muted)' }}>{filter === 'unread' ? 'No unread chats' : 'No chats match'}</p>
        ) : rows.map(peer => {
          const last = lastOf(messages[peer.id]);
          const unread = unreadOf(messages[peer.id]);
          const online = isOnline(peer);
          const typingNow = isTyping(typing[peer.id], now);
          return (
            <button key={peer.id} type="button" onClick={() => onOpen(peer.id)} className="flex min-h-[72px] w-full items-center gap-3 px-5 py-2.5 text-left active:opacity-70">
              <Avatar seed={peer.id} size={52} online={online} />
              <span className="min-w-0 flex-1 border-b py-1" style={{ borderColor: 'var(--line)' }}>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-[17px] font-medium">{peer.name}</span>
                  <span className="shrink-0 text-[12px]" style={{ color: unread ? 'var(--ink)' : 'var(--faint)', fontWeight: unread ? 600 : 400 }}>{last ? when(last.ts, now) : ''}</span>
                </span>
                <span className="mt-0.5 flex items-center justify-between gap-3">
                  <span className="truncate text-[14px]" style={{ color: typingNow ? 'var(--ok-ink)' : 'var(--muted)' }}>
                    {typingNow ? 'typing…' : last?.mine ? `You: ${previewOf(last, online, peer)}` : previewOf(last, online, peer)}
                  </span>
                  {unread > 0 && <span className="flex h-[22px] min-w-[22px] shrink-0 items-center justify-center rounded-full px-1.5 text-[12px] font-semibold" style={{ background: 'var(--ink)', color: '#ffffff' }}>{unread > 99 ? '99+' : unread}</span>}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WifiPill({ ready, count }: { ready: boolean; count: number }) {
  const label = !ready ? 'Looking…' : count === 0 ? 'Only you' : `${count} on Wi-Fi`;
  return (
    <span className="mb-1 flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px]" style={{ background: count ? 'var(--mint)' : 'var(--chip)' }} aria-label={`Connected phones: ${count}`}>
      <span className="h-2 w-2 rounded-full" style={{ background: count ? 'var(--online)' : 'var(--faint)' }} />
      {label}
    </span>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="h-9 rounded-full px-4 text-[14px]" style={{ background: active ? 'var(--ink)' : 'var(--chip)', color: active ? '#ffffff' : 'var(--ink)' }}>
      {children}
    </button>
  );
}

/* ── Chat ───────────────────────────────────────────────────────────────── */

function ChatView({
  peer, messages, typing, transfers, waiting, now, onBack, onSend, onTyping, onFile, onCancel, onDelete, onRetry, onReact, onOpenFile, onPick, myId, onBlock,
}: {
  peer: LanPeer;
  messages: LanMessage[];
  typing: boolean;
  transfers: LanTransfer[];
  waiting: { name: string }[];
  now: number;
  onBack: () => void;
  onSend: (text: string) => void;
  onTyping: (on: boolean) => void;
  onFile: (file: File, ms?: number) => void;
  onCancel: (id: string) => void;
  onDelete: (id: string, everyone: boolean) => void;
  onRetry: (id: string) => void;
  onReact: (id: string, emoji: string) => void;
  onOpenFile: (id: string) => void;
  onPick?: (kind: 'any' | 'media') => void;
  myId: string;
  onBlock: () => void;
}) {
  const [peerMenu, setPeerMenu] = useState<'menu' | 'confirm' | null>(null);
  const reportHref = `mailto:contactwithworth@gmail.com?subject=${encodeURIComponent('NexusGo report')}&body=${encodeURIComponent(`Reported device id: ${peer.id}\nReported name: ${peer.name}\nMy device id: ${myId}\n\nWhat happened:\n`)}`;
  const [text, setText] = useState('');
  const [menu, setMenu] = useState<LanMessage | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const recTimer = useRef(0);
  const discard = useRef(false);
  const typeTimer = useRef(0);
  const hold = useRef(0);
  const held = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const linked = peer.linked;
  const online = isOnline(peer);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [messages.length, transfers.length, typing]);

  function changeText(value: string) {
    setText(value);
    onTyping(!!value);
    window.clearTimeout(typeTimer.current);
    typeTimer.current = window.setTimeout(() => onTyping(false), 1500);
  }

  function myReaction(msg: LanMessage) { return msg.reactions?.find(item => item.mine)?.emoji || ''; }
  function toggleReaction(msg: LanMessage, emoji: string) { onReact(msg.id, myReaction(msg) === emoji ? '' : emoji); }

  // One tap does nothing except retry a failed send; reactions and delete live on long-press only.
  function tapBubble(msg: LanMessage) {
    if (held.current) { held.current = false; return; }
    if (msg.receipt === 'failed' && msg.text) onRetry(msg.id);
  }

  async function startVoice() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false });
      const types = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
      const mime = types.find(item => MediaRecorder.isTypeSupported(item)) || '';
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      const started = Date.now();
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        window.clearInterval(recTimer.current);
        const blob = new Blob(chunks, { type: recorder.mimeType || mime || 'audio/mp4' });
        if (!discard.current && blob.size > 0) onFile(new File([blob], 'Voice message', { type: blob.type }), Date.now() - started);
        discard.current = false;
        setRecording(false);
      };
      recorder.start(200);
      rec.current = recorder;
      setRecording(true);
      setElapsed(0);
      recTimer.current = window.setInterval(() => setElapsed(Date.now() - started), 200);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Microphone is unavailable');
    }
  }

  const status = typing ? 'typing…' : linked ? 'Online · same Wi-Fi' : online ? 'Connecting…' : `Offline · ${ago(peer.seen, now).toLowerCase()}`;

  return (
    <>
      <header className="flex items-center gap-2 border-b px-2 pb-2" style={{ paddingTop: 'calc(var(--safe-top) + 6px)', borderColor: 'var(--line)', background: 'var(--bg)' }}>
        <button type="button" onClick={onBack} aria-label="Back" className="flex h-12 w-10 items-center justify-center"><BackIcon /></button>
        <Avatar seed={peer.id} size={42} online={online} />
        <div className="min-w-0 flex-1 pl-1">
          <div className="truncate text-[18px] font-medium tracking-[-0.01em]">{peer.name}</div>
          <div className="flex items-center gap-1.5 text-[13px]" style={{ color: typing || linked ? 'var(--ok-ink)' : 'var(--muted)' }} aria-live="polite">{status}</div>
        </div>
        <button type="button" onClick={() => setPeerMenu('menu')} aria-label="More options" className="flex h-12 w-11 items-center justify-center rounded-full">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg>
        </button>
      </header>
      {peerMenu && (
        <div className="fixed inset-0 z-40 flex items-end" style={{ background: 'rgba(22,22,22,0.28)' }} onClick={() => setPeerMenu(null)}>
          <div className="w-full rounded-t-[22px] px-3 pt-3" style={{ background: 'var(--surface)', paddingBottom: 'calc(var(--safe-bottom) + 12px)' }} onClick={event => event.stopPropagation()}>
            {peerMenu === 'menu' ? (
              <>
                <SheetButton onClick={() => setPeerMenu('confirm')}>Block {peer.name}</SheetButton>
                <SheetButton onClick={() => { setPeerMenu(null); window.location.href = reportHref; }}>Report {peer.name}</SheetButton>
                <SheetButton muted onClick={() => setPeerMenu(null)}>Cancel</SheetButton>
              </>
            ) : (
              <>
                <p className="px-3 pb-2 pt-1 text-[14px]" style={{ color: 'var(--muted)' }}>{peer.name} will be hidden and their messages dropped on this phone. They are not told.</p>
                <SheetButton onClick={() => { setPeerMenu(null); onBlock(); }}>Block</SheetButton>
                <SheetButton muted onClick={() => setPeerMenu(null)}>Cancel</SheetButton>
              </>
            )}
          </div>
        </div>
      )}
      <div className="flex-1 overflow-y-auto px-3 py-2">
        {messages.map((msg, index) => {
          const previous = messages[index - 1];
          const day = !previous || new Date(previous.ts).toDateString() !== new Date(msg.ts).toDateString();
          const dayPill = day ? <DayPill ts={msg.ts} /> : null;
          if (msg.kind === 'system') {
            return <div key={msg.id}>{dayPill}<p className="my-2 text-center text-[12px]" style={{ color: 'var(--muted)' }}>{msg.text}</p></div>;
          }
          const groupedWithPrev = !!previous && !day && previous.kind !== 'system' && previous.mine === msg.mine;
          const isImage = !!msg.file && msg.file.mime.startsWith('image/') && !!(msg.file.thumb || msg.file.href);
          return (
            <div key={msg.id}>
              {dayPill}
              <div className={`flex ${msg.mine ? 'justify-end' : 'justify-start'} ${groupedWithPrev ? 'mt-0.5' : 'mt-2'} ${msg.reactions?.length ? 'mb-4' : ''}`}>
                <div className="relative max-w-[80%]">
                  <button
                    type="button"
                    data-msg={msg.id}
                    onContextMenu={event => { event.preventDefault(); setMenu(msg); }}
                    onPointerDown={event => {
                      held.current = false;
                      start.current = { x: event.clientX, y: event.clientY };
                      window.clearTimeout(hold.current);
                      hold.current = window.setTimeout(() => { held.current = true; navigator.vibrate?.(12); setMenu(msg); }, 450);
                    }}
                    onPointerMove={event => {
                      const s = start.current;
                      if (s && Math.hypot(event.clientX - s.x, event.clientY - s.y) > 10) window.clearTimeout(hold.current);
                    }}
                    onPointerUp={() => window.clearTimeout(hold.current)}
                    onPointerCancel={() => window.clearTimeout(hold.current)}
                    onClick={() => tapBubble(msg)}
                    className={`block select-none text-left text-[16px] leading-snug ${isImage ? 'p-1' : 'px-3.5 pb-1.5 pt-2'}`}
                    style={{
                      background: msg.mine ? 'var(--mine)' : 'var(--theirs)',
                      color: 'var(--ink)',
                      borderRadius: 20,
                      [msg.mine ? 'borderBottomRightRadius' : 'borderBottomLeftRadius']: groupedWithPrev ? 20 : 6,
                      boxShadow: msg.mine ? 'none' : '0 1px 2px rgba(22,22,22,0.06)',
                    }}
                  >
                    {msg.file
                      ? (msg.file.mime.startsWith('audio/')
                        ? <VoiceNote file={msg.file} />
                        : <FileBody file={msg.file} mine={msg.mine} onOpen={() => onOpenFile(msg.id)} />)
                      : <span className="whitespace-pre-wrap break-words">{msg.text}</span>}
                    <span className={`flex items-center justify-end gap-1 text-[11px] ${isImage ? 'px-2 pb-1 pt-1' : 'mt-0.5'}`} style={{ color: 'var(--muted)' }}>
                      {clock(msg.ts)}
                      {msg.mine && <Ticks state={msg.receipt || 'sent'} />}
                    </span>
                  </button>
                  {!!msg.reactions?.length && (
                    <button type="button" onClick={() => setMenu(msg)} aria-label="Reactions" className={`absolute -bottom-4 flex h-7 items-center gap-0.5 rounded-full border px-2 text-[14px] ${msg.mine ? 'right-2' : 'left-2'}`} style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}>
                      {groupReactions(msg.reactions).map(item => <span key={item.emoji}>{item.emoji}{item.count > 1 ? <span className="ml-0.5 text-[11px]">{item.count}</span> : null}</span>)}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        {typing && (
          <div className="mt-2 flex justify-start">
            <span className="flex h-9 items-center gap-1 rounded-[20px] px-4" style={{ background: 'var(--theirs)', borderBottomLeftRadius: 6 }} aria-label={`${peer.name} is typing`}>
              <span className="nexus-dot h-1.5 w-1.5 rounded-full" style={{ background: 'var(--muted)' }} />
              <span className="nexus-dot h-1.5 w-1.5 rounded-full" style={{ background: 'var(--muted)', animationDelay: '0.15s' }} />
              <span className="nexus-dot h-1.5 w-1.5 rounded-full" style={{ background: 'var(--muted)', animationDelay: '0.3s' }} />
            </span>
          </div>
        )}
        {transfers.map(transfer => (
          <div key={transfer.id} className={`mt-2 flex ${transfer.mine ? 'justify-end' : 'justify-start'}`}>
            <TransferCard transfer={transfer} now={now} onCancel={() => onCancel(transfer.id)} />
          </div>
        ))}
        <div ref={endRef} className="h-1" />
      </div>
      {menu && (
        <div className="fixed inset-0 z-40 flex items-end" style={{ background: 'rgba(22,22,22,0.28)' }} onClick={() => setMenu(null)}>
          <div className="w-full rounded-t-[28px] px-4 pt-4" style={{ background: 'var(--surface)', paddingBottom: 'calc(var(--safe-bottom) + 12px)' }} onClick={event => event.stopPropagation()}>
            <div className="flex justify-between rounded-full px-2 py-1" style={{ background: 'var(--chip)' }} role="group" aria-label="React">
              {REACTIONS.map(emoji => (
                <button key={emoji} type="button" aria-label={`React ${emoji}`} aria-pressed={myReaction(menu) === emoji} onClick={() => { toggleReaction(menu, emoji); setMenu(null); }} className="flex h-12 w-12 items-center justify-center rounded-full text-[26px]" style={{ background: myReaction(menu) === emoji ? 'var(--lilac)' : 'transparent' }}>{emoji}</button>
              ))}
            </div>
            <div className="mt-2">
              {menu.text && <SheetButton onClick={() => { void navigator.clipboard?.writeText(menu.text || '').then(() => toast('Copied')).catch(() => undefined); setMenu(null); }}>Copy</SheetButton>}
              {menu.file && !menu.mine && menu.file.uri && <SheetButton onClick={() => { onOpenFile(menu.id); setMenu(null); }}>Open</SheetButton>}
              <SheetButton onClick={() => { onDelete(menu.id, false); setMenu(null); }}>Delete for me</SheetButton>
              {menu.mine && <SheetButton onClick={() => { onDelete(menu.id, true); setMenu(null); }}>Delete for everyone</SheetButton>}
              <SheetButton muted onClick={() => setMenu(null)}>Cancel</SheetButton>
            </div>
          </div>
        </div>
      )}
      {!linked && (
        <p className="px-5 pb-1 pt-2 text-center text-[13px]" style={{ color: 'var(--muted)' }}>
          {online ? `Connecting to ${peer.name}…` : `${peer.name} is not on this Wi-Fi. Messages send when they're back.`}
        </p>
      )}
      {waiting.map(item => <p key={item.name} className="px-5 pb-1 text-center text-[12px]" style={{ color: 'var(--muted)' }}>Waiting to send · {item.name}</p>)}
      <form className="flex items-end gap-2 px-2 pt-2" style={{ paddingBottom: 'calc(var(--safe-bottom) + 8px)', background: 'var(--bg)' }} onSubmit={event => { event.preventDefault(); const value = text.trim(); if (!value) return; setText(''); onTyping(false); onSend(value); }}>
        <input ref={fileRef} type="file" className="hidden" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onFile(file); }} />
        <input ref={photoRef} type="file" accept="image/*,video/*" className="hidden" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onFile(file); }} />
        {recording ? (
          <>
            <button type="button" onClick={() => { discard.current = true; rec.current?.stop(); }} className="flex h-12 items-center px-3 text-[16px]" style={{ color: 'var(--muted)' }}>Cancel</button>
            <div className="flex h-12 flex-1 items-center gap-2 rounded-full px-4" style={{ background: 'var(--pink)' }}><span className="nexus-dot h-2.5 w-2.5 rounded-full" style={{ background: '#e5484d' }} />Recording {formatVoice(elapsed)}</div>
            <button type="button" aria-label="Send voice note" onClick={() => rec.current?.stop()} className="flex h-12 w-12 items-center justify-center rounded-full" style={{ background: 'var(--ink)', color: '#ffffff' }}><SendIcon /></button>
          </>
        ) : (
          <>
            <button type="button" aria-label="Attach a file" onClick={() => (onPick ? onPick('any') : fileRef.current?.click())} className="flex h-12 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: 'var(--ink)' }}><PlusIcon /></button>
            <div className="flex min-h-12 flex-1 items-center rounded-full pl-4 pr-1" style={{ background: 'var(--surface)', boxShadow: 'var(--shadow)' }}>
              <input value={text} onChange={event => changeText(event.target.value)} placeholder="Message" aria-label="Message" className="h-12 min-w-0 flex-1 bg-transparent text-[16px]" />
              {!text.trim() && <button type="button" aria-label="Record a voice note" onClick={() => void startVoice()} className="flex h-10 w-10 items-center justify-center rounded-full" style={{ color: 'var(--muted)' }}><MicIcon /></button>}
            </div>
            {text.trim() ? (
              <button type="submit" aria-label="Send" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--ink)', color: '#ffffff' }}><SendIcon /></button>
            ) : (
              <button type="button" aria-label="Send a photo or video" onClick={() => (onPick ? onPick('media') : photoRef.current?.click())} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--lilac)', color: 'var(--ink)' }}><PhotoIcon /></button>
            )}
          </>
        )}
      </form>
    </>
  );
}

function SheetButton({ onClick, children, muted }: { onClick: () => void; children: React.ReactNode; muted?: boolean }) {
  return <button type="button" onClick={onClick} className="flex h-14 w-full items-center px-2 text-[17px]" style={{ color: muted ? 'var(--muted)' : 'var(--ink)' }}>{children}</button>;
}

function DayPill({ ts }: { ts: number }) {
  return (
    <div className="my-3 flex justify-center">
      <span className="rounded-full px-3 py-1 text-[12px]" style={{ background: 'var(--chip)', color: 'var(--muted)' }}>{dayLabel(ts)}</span>
    </div>
  );
}

/* ── Files ──────────────────────────────────────────────────────────────── */

function FilesView({
  messages, peers, transfers, now, onCancel, onOpen, onOpenFile,
}: {
  messages: Record<string, LanMessage[]>;
  peers: LanPeer[];
  transfers: LanTransfer[];
  now: number;
  onCancel: (id: string) => void;
  onOpen: (id: string) => void;
  onOpenFile: (id: string) => void;
}) {
  const files = Object.values(messages).flat().filter(item => item.file).sort((a, b) => b.ts - a.ts);
  return (
    <div className="flex-1 overflow-y-auto px-5" style={{ paddingTop: 'calc(var(--safe-top) + 14px)' }}>
      <p className="text-[14px]" style={{ color: 'var(--muted)' }}>Shared on this Wi-Fi</p>
      <h1 className="text-[40px] font-light leading-none tracking-[-0.045em]" style={DISPLAY}>Files</h1>
      <div className="mt-5 space-y-2 pb-8">
        {transfers.map(transfer => <TransferCard key={transfer.id} transfer={transfer} now={now} onCancel={() => onCancel(transfer.id)} wide />)}
        {files.map(item => {
          const peer = peers.find(person => person.id === item.peerId);
          const canOpen = !item.mine && !!item.file?.uri;
          return (
            <button key={item.id} type="button" onClick={() => (canOpen ? onOpenFile(item.id) : onOpen(item.peerId))} className="flex w-full items-center gap-3 rounded-[20px] p-3 text-left" style={{ background: 'var(--surface)' }}>
              <FileTile file={item.file!} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px]">{item.file!.name}</span>
                <span className="block truncate text-[13px]" style={{ color: 'var(--muted)' }}>{item.mine ? `To ${peer?.name || 'someone'}` : `From ${peer?.name || 'someone'}`} · {formatSize(item.file!.size || 0)} · {when(item.ts, now)}</span>
              </span>
              {canOpen && <span className="text-[13px]" style={{ color: 'var(--ok-ink)' }}>Open</span>}
            </button>
          );
        })}
        {files.length === 0 && transfers.length === 0 && <p className="pt-8 text-[18px] leading-snug" style={{ color: 'var(--muted)' }}>No files yet. Open a chat and tap +.</p>}
      </div>
    </div>
  );
}

function TransferCard({ transfer, now, onCancel, wide }: { transfer: LanTransfer; now: number; onCancel: () => void; wide?: boolean }) {
  const pct = transfer.size ? Math.min(100, (transfer.sent / transfer.size) * 100) : 0;
  const seconds = Math.max(0.4, (now - transfer.t0) / 1000);
  const speed = transfer.sent / seconds;
  const left = speed > 0 && transfer.size > transfer.sent ? (transfer.size - transfer.sent) / speed : 0;
  return (
    <div className={`${wide ? 'w-full' : 'w-[80%]'} rounded-[20px] p-3`} style={{ background: transfer.mine ? 'var(--mine)' : 'var(--theirs)' }} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${transfer.mine ? 'Sending' : 'Receiving'} ${transfer.name}`}>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-[11px] font-semibold" style={{ background: 'var(--peach)' }}>{transfer.mine ? '↑' : '↓'}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px]">{transfer.name}</span>
          <span className="block text-[12px]" style={{ color: 'var(--muted)' }}>{transfer.mine ? 'Sending' : 'Receiving'} · {formatSize(transfer.sent)} of {formatSize(transfer.size)}</span>
        </span>
        <button type="button" onClick={onCancel} className="h-10 px-2 text-[14px]" style={{ color: 'var(--muted)' }}>Cancel</button>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'rgba(22,22,22,0.08)' }}>
        <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${pct}%`, background: 'var(--ink)' }} />
      </div>
      <p className="mt-1 text-[12px]" style={{ color: 'var(--muted)' }}>{Math.round(pct)}% · {formatSize(speed)}/s{left ? ` · ${formatVoice(left * 1000)} left` : ''}</p>
    </div>
  );
}

/* ── You ────────────────────────────────────────────────────────────────── */

function ProfileView({
  me, onRename, onAbout, onOpen, onErase,
}: {
  me: { id: string; name: string; about?: string } | null;
  onRename: (name: string) => Promise<void>;
  onAbout: (about: string) => void;
  onOpen: (kind: LegalKind) => void;
  onErase: () => void;
}) {
  const [name, setName] = useState(me?.name || '');
  const [about, setAbout] = useState(me?.about || '');
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { setName(me?.name || ''); }, [me?.name]);
  useEffect(() => { setAbout(me?.about || ''); }, [me?.about]);
  const dirty = !!name.trim() && name.trim() !== me?.name;
  return (
    <div className="flex-1 overflow-y-auto px-5 pb-10" style={{ paddingTop: 'calc(var(--safe-top) + 14px)' }}>
      <p className="text-[14px]" style={{ color: 'var(--muted)' }}>This phone</p>
      <h1 className="text-[40px] font-light leading-none tracking-[-0.045em]" style={DISPLAY}>You</h1>
      <div className="mt-6 flex items-center gap-4 rounded-[24px] p-4" style={{ background: 'var(--surface)' }}>
        <Avatar seed={me?.id || 'nexus'} size={64} />
        <div className="min-w-0">
          <div className="truncate text-[24px] font-light tracking-[-0.03em]" style={DISPLAY}>{me?.name || '—'}</div>
          <div className="text-[13px]" style={{ color: 'var(--muted)' }}>No account. Your face comes from this phone, so family always knows it's you.</div>
        </div>
      </div>
      <p className="mt-6 text-[13px]" style={{ color: 'var(--muted)' }}>Name</p>
      <div className="mt-1.5 flex gap-2">
        <input value={name} maxLength={24} onChange={event => setName(event.target.value)} aria-label="Name" className="h-12 min-w-0 flex-1 rounded-full px-4" style={{ background: 'var(--surface)' }} />
        <button type="button" disabled={!dirty} onClick={() => void onRename(name.trim())} className="h-12 rounded-full px-5 text-[15px] disabled:opacity-40" style={{ background: 'var(--ink)', color: '#ffffff' }}>Save</button>
      </div>
      <p className="mt-4 text-[13px]" style={{ color: 'var(--muted)' }}>About</p>
      <input value={about} maxLength={80} onChange={event => setAbout(event.target.value)} onBlur={() => { if (about.trim() !== (me?.about || '')) onAbout(about.trim()); }} placeholder="A line under your name" aria-label="About" className="mt-1.5 h-12 w-full rounded-full px-4" style={{ background: 'var(--surface)' }} />
      <div className="mt-6 overflow-hidden rounded-[20px]" style={{ background: 'var(--surface)' }}>
        <Row label="Privacy policy" onClick={() => onOpen('privacy')} />
        <Row label="Terms" onClick={() => onOpen('terms')} />
        <Row label="Data on this phone" onClick={() => onOpen('data')} last />
      </div>
      {confirm ? (
        <div className="mt-6 rounded-[24px] p-4" style={{ background: 'var(--pink)' }}>
          <p className="text-[16px] leading-snug">This clears every chat and file record on this phone. Your name and face stay so family still recognises you.</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => { setConfirm(false); onErase(); }} className="h-12 rounded-full px-4" style={{ background: 'var(--ink)', color: '#ffffff' }}>Delete all my data</button>
            <button type="button" onClick={() => setConfirm(false)} className="h-12 px-3" style={{ color: 'var(--muted)' }}>Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className="mt-6 h-12 text-[15px]" style={{ color: '#c2362f' }}>Delete all my data</button>
      )}
      <p className="mt-8 text-[13px]" style={{ color: 'var(--muted)' }}>NexusGo {APP_VERSION} · <a className="underline" href={`mailto:${CONTACT}`}>{CONTACT}</a></p>
    </div>
  );
}

function Row({ label, onClick, last }: { label: string; onClick: () => void; last?: boolean }) {
  return <button type="button" onClick={onClick} className={`flex min-h-14 w-full items-center justify-between px-4 text-left text-[16px] ${last ? '' : 'border-b'}`} style={{ borderColor: 'var(--line)' }}>{label}<span aria-hidden="true" style={{ color: 'var(--muted)' }}>›</span></button>;
}

function TabButton({ active, label, onClick, icon, badge }: { active: boolean; label: string; onClick: () => void; icon: 'chat' | 'file' | 'you'; badge?: number }) {
  return (
    <button type="button" onClick={onClick} aria-current={active ? 'page' : undefined} className="flex min-h-14 flex-col items-center justify-center gap-1 py-2 text-[12px]" style={{ color: active ? 'var(--ink)' : 'var(--muted)', fontWeight: active ? 600 : 400 }}>
      <span className="relative flex h-7 w-14 items-center justify-center rounded-full" style={{ background: active ? 'var(--lilac)' : 'transparent' }}>
        <MiniIcon name={icon} />
        {!!badge && <span className="absolute -right-0.5 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-semibold" style={{ background: 'var(--ink)', color: '#ffffff' }}>{badge > 99 ? '99+' : badge}</span>}
      </span>
      {label}
    </button>
  );
}

/* ── Bubble bodies ──────────────────────────────────────────────────────── */

function FileTile({ file }: { file: NonNullable<LanMessage['file']> }) {
  const src = imageSrc(file);
  if (src) return <img src={src} alt="" className="h-12 w-12 shrink-0 rounded-[12px] object-cover" />;
  return <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] text-[11px] font-semibold" style={{ background: 'var(--peach)', color: 'var(--ink)' }}>{kindMark(file.mime, file.name)}</span>;
}

function FileBody({ file, mine, onOpen }: { file: NonNullable<LanMessage['file']>; mine: boolean; onOpen: () => void }) {
  const src = imageSrc(file);
  const canOpen = !mine && !!file.uri;
  const detail = mine ? formatSize(file.size || 0) : file.saved ? `${formatSize(file.size || 0)} · Saved to ${file.saved}` : formatSize(file.size || 0);
  if (src) {
    return (
      <span className="block" onClick={event => { if (canOpen) { event.stopPropagation(); onOpen(); } }}>
        <img src={src} alt={file.name} className="block max-h-64 w-full min-w-[180px] rounded-[16px] object-cover" />
      </span>
    );
  }
  return (
    <span className="flex min-w-[210px] items-center gap-3 py-1" onClick={event => { if (canOpen) { event.stopPropagation(); onOpen(); } }}>
      <FileTile file={file} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px]">{file.name}</span>
        <span className="block truncate text-[12px]" style={{ color: 'var(--muted)' }}>{detail}</span>
        {canOpen && <span className="block text-[12px] font-medium" style={{ color: 'var(--ok-ink)' }}>Tap to open</span>}
      </span>
    </span>
  );
}

function VoiceNote({ file }: { file: NonNullable<LanMessage['file']> }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const src = file.href || (file.data ? `data:${file.mime};base64,${file.data}` : '');
  const bars = Array.from({ length: 18 }, (_, i) => 6 + ((i * 17) % 16));
  return (
    <span className="flex min-w-[200px] items-center gap-2 py-0.5">
      {src && <audio ref={audio} src={src} onEnded={() => setPlaying(false)} />}
      <span role="button" aria-label={playing ? 'Pause voice note' : 'Play voice note'} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px]" style={{ background: 'var(--ink)', color: '#ffffff', opacity: src ? 1 : 0.4 }} onClick={event => { event.stopPropagation(); const node = audio.current; if (!node) return; if (node.paused) { void node.play(); setPlaying(true); } else { node.pause(); setPlaying(false); } }}>{playing ? 'Ⅱ' : '▶'}</span>
      <span className="flex h-6 flex-1 items-end gap-0.5">{bars.map((h, i) => <span key={i} className="w-0.5 rounded-full" style={{ height: h, background: 'currentColor', opacity: 0.55 }} />)}</span>
      <span className="text-[12px]" style={{ color: 'var(--muted)' }}>{formatVoice(file.ms || 0)}</span>
    </span>
  );
}

function Ticks({ state }: { state: NonNullable<LanMessage['receipt']> }) {
  if (state === 'failed') return <span style={{ color: '#c2362f' }}>Not sent · tap to retry</span>;
  if (state === 'queued') return <span aria-label="Waiting"><ClockIcon /></span>;
  const color = state === 'read' ? 'var(--read)' : 'var(--muted)';
  return (
    <span aria-label={state === 'sent' ? 'Sent' : state === 'delivered' ? 'Delivered' : 'Read'} title={state} className="inline-flex" style={{ color }}>
      <svg width={state === 'sent' ? 12 : 17} height="11" viewBox={state === 'sent' ? '0 0 12 11' : '0 0 17 11'} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M1 6l3.2 3.2L11 2" />
        {state !== 'sent' && <path d="M7.5 8.6l.6.6L16 2" />}
      </svg>
    </span>
  );
}

/* ── Icons ──────────────────────────────────────────────────────────────── */

function MiniIcon({ name }: { name: 'chat' | 'file' | 'you' }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {name === 'chat' && <path d="M5 6h14v9H8l-3 3V6z" />}
      {name === 'file' && <path d="M7 3h7l5 5v13H7zM14 3v5h5" />}
      {name === 'you' && <><circle cx="12" cy="8" r="3" /><path d="M5 19c1.4-3 3.6-4.5 7-4.5S17.6 16 19 19" /></>}
    </svg>
  );
}
function BackIcon() { return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>; }
function SearchIcon() { return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" strokeWidth="1.8" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>; }
function PlusIcon() { return <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>; }
function SendIcon() { return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M6 11l6-6 6 6" /></svg>; }
function PhotoIcon() { return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3.5" y="5" width="17" height="14" rx="3" /><circle cx="9" cy="10" r="1.6" /><path d="M20.5 16l-5-5-8 8" /></svg>; }
function ClockIcon() { return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>; }
function MicIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M6 11a6 6 0 0 0 12 0M12 17v4" />
    </svg>
  );
}

/* ── Helpers ────────────────────────────────────────────────────────────── */

function isOnline(peer: LanPeer) { return !!(peer.linked || peer.online); }
function isTyping(ts: number | undefined, now: number) { return !!ts && (ts > now || now - ts < 2800); }
function lastOf(list?: LanMessage[]) { return [...(list || [])].reverse().find(item => item.kind !== 'system'); }
function unreadOf(list?: LanMessage[]) { return (list || []).filter(item => !item.mine && !item.seen && item.kind !== 'system').length; }
function totalUnread(all: Record<string, LanMessage[]>) { return Object.values(all).reduce((sum, list) => sum + unreadOf(list), 0); }
function groupReactions(list: { emoji: string; mine: boolean }[]) {
  const map = new Map<string, number>();
  for (const item of list) map.set(item.emoji, (map.get(item.emoji) || 0) + 1);
  return [...map.entries()].map(([emoji, count]) => ({ emoji, count }));
}
function imageSrc(file: NonNullable<LanMessage['file']>) {
  if (file.thumb) return file.thumb.startsWith('data:') ? file.thumb : `data:image/jpeg;base64,${file.thumb}`;
  if (file.mime.startsWith('image/') && file.href) return file.href;
  return '';
}
function previewOf(last: LanMessage | undefined, online: boolean, peer: LanPeer) {
  if (!last) return online ? 'On this Wi-Fi · say hi' : ago(peer.seen, Date.now());
  if (last.file?.mime.startsWith('audio/')) return 'Voice message';
  if (last.file?.mime.startsWith('image/')) return 'Photo';
  if (last.file?.mime.startsWith('video/')) return 'Video';
  if (last.file) return last.file.name;
  return last.text || '';
}
function ago(ts: number | undefined, now: number) {
  if (!ts) return 'Away';
  const s = Math.max(1, Math.round((now - ts) / 1000));
  if (s < 60) return 'Just left';
  if (s < 3600) return `Last seen ${Math.round(s / 60)}m ago`;
  if (s < 86400) return `Last seen ${Math.round(s / 3600)}h ago`;
  return `Last seen ${Math.round(s / 86400)}d ago`;
}
function clock(ts: number) { return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
function when(ts: number, now: number) {
  const date = new Date(ts);
  const today = new Date(now);
  if (date.toDateString() === today.toDateString()) return clock(ts);
  const yesterday = new Date(now - 86_400_000);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
function dayLabel(ts: number) {
  const date = new Date(ts);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return 'Today';
  const yesterday = new Date(Date.now() - 86_400_000);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}
function formatSize(bytes: number) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
function formatVoice(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
function kindMark(mime: string, name = '') {
  if (mime.startsWith('audio/')) return 'AUD';
  if (mime.startsWith('image/')) return 'IMG';
  if (mime.startsWith('video/')) return 'VID';
  const ext = name.includes('.') ? name.split('.').pop()!.slice(0, 4).toUpperCase() : '';
  return ext || 'FILE';
}
