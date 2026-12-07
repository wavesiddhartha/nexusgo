'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { useLan, type LanMessage, type LanPeer, type LanTransfer } from '@/lan/useLan';
import { IntroSheet } from '@/components/lan/IntroSheet';
import { InAppLegal } from '@/components/lan/InAppLegal';
import { Avatar } from '@/components/lan/Avatar';
import { APP_VERSION, CONTACT, dataSections, privacySections, termsSections, type LegalSection } from '@/legal/copy';
import { playReceivedSound, playSentSound } from '@/lib/sounds';

type LegalKind = 'privacy' | 'terms' | 'data';
type Tab = 'devices' | 'settings';
type ThemeChoice = 'system' | 'light' | 'dark';
const REACTIONS = ['❤️', '😂', '😮', '😢', '👍', '🔥'];

const LEGAL: Record<LegalKind, { title: string; sections: LegalSection[] }> = {
  privacy: { title: 'Privacy policy', sections: privacySections },
  terms: { title: 'Terms', sections: termsSections },
  data: { title: 'Data on this phone', sections: dataSections },
};

export function LanApp() {
  const lan = useLan();
  const [tab, setTab] = useState<Tab>('devices');
  const [openId, setOpenId] = useState<string | null>(null);
  const [legal, setLegal] = useState<LegalKind | null>(null);
  const [intro, setIntro] = useState(true);
  const [theme, setTheme] = useState<ThemeChoice>('system');
  const [now, setNow] = useState(() => Date.now());
  const lanRef = useRef(lan);
  lanRef.current = lan;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const saved = (localStorage.getItem('nexus.theme') as ThemeChoice | null) || 'system';
    setTheme(saved);
    const dark = applyTheme(saved);
    void paintStatus(dark);
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onScheme = () => {
      const choice = (localStorage.getItem('nexus.theme') as ThemeChoice | null) || 'system';
      if (choice === 'system') void paintStatus(applyTheme('system'));
    };
    media.addEventListener('change', onScheme);
    return () => media.removeEventListener('change', onScheme);
  }, []);

  useEffect(() => {
    if (!lan.demo) return;
    if (lan.demo === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.style.colorScheme = 'dark';
    }
    if (lan.demo === 'settings') setTab('settings');
    if (lan.demo === 'intro') setIntro(true);
    if (['chat', 'media', 'typing', 'files'].includes(lan.demo)) {
      setOpenId(lan.peers[0]?.id ?? null);
    }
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
    if (seen) void lanRef.current.requestNotifications().catch(() => undefined);
  }, [lan.started, lan.demo]);

  useEffect(() => {
    void lanRef.current.watch(openId).catch(() => undefined);
  }, [openId]);

  useEffect(() => {
    return lan.subscribe(event => {
      if (event.type === 'open' && event.peerId) {
        setTab('devices');
        setOpenId(event.peerId);
        return;
      }
      if ((event.type === 'chat' || event.type === 'file') && !event.mine && event.peerId && event.peerId !== openId) {
        playReceivedSound();
      }
    });
  }, [lan.subscribe, openId]);

  function acceptIntro() {
    try { localStorage.setItem('nexus.intro', '1'); } catch { /* storage blocked */ }
    setIntro(false);
    void lanRef.current.requestNotifications().catch(() => undefined);
  }

  function chooseTheme(choice: ThemeChoice) {
    setTheme(choice);
    try { localStorage.setItem('nexus.theme', choice); } catch { /* ignore */ }
    void paintStatus(applyTheme(choice));
  }

  const openPeer = lan.peers.find(peer => peer.id === openId) || null;
  const screen = intro ? 'intro'
    : legal ? legal
    : lan.demo === 'dark' ? 'dark'
    : openPeer ? (lan.demo === 'files' ? 'files' : lan.demo === 'media' ? 'media' : lan.demo === 'typing' ? 'typing' : 'chat')
    : tab === 'settings' ? 'settings'
    : 'home';
  const covered = intro || !!legal;
  const onlineCount = lan.peers.filter(peer => peer.online ?? peer.linked).length;

  return (
    <div
      data-ready={lan.ready ? 'true' : 'false'}
      data-screen={screen}
      className="flex h-[100dvh] flex-col text-[var(--ink)]"
      style={{ background: 'var(--bg)' }}
    >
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
            onSend={text => {
              playSentSound();
              void lan.sendChat(openPeer.id, text).catch(err => toast.error(err instanceof Error ? err.message : 'Send failed'));
            }}
            onTyping={on => void lan.sendTyping(openPeer.id, on).catch(() => undefined)}
            onFile={(file, ms) => {
              void lan.sendFile(openPeer.id, file, ms).catch(err => toast.error(err instanceof Error ? err.message : 'Send failed'));
            }}
            onCancel={id => lan.cancelTransfer(id)}
            onReact={(id, emoji) => void lan.sendReact(openPeer.id, id, emoji).catch(err => toast.error(err instanceof Error ? err.message : 'Could not react'))}
            onSeen={id => void lan.sendReceipt(openPeer.id, id).catch(() => undefined)}
          />
        ) : tab === 'settings' ? (
          <SettingsView
            me={lan.me}
            theme={theme}
            onTheme={chooseTheme}
            onRename={async name => {
              try {
                await lan.rename(name);
                toast('Name updated on this Wi-Fi');
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Could not rename');
              }
            }}
            onAbout={about => lan.sendAbout(about).catch(err => toast.error(err instanceof Error ? err.message : 'Could not save'))}
            onOpen={setLegal}
            onErase={() => lan.eraseLocal().then(() => toast('Cleared on this phone')).catch(err => toast.error(err instanceof Error ? err.message : 'Could not erase'))}
          />
        ) : (
          <DeviceList
            ready={lan.ready}
            onlineCount={onlineCount}
            peers={lan.peers}
            messages={lan.messages}
            typing={lan.typing}
            now={now}
            onOpen={setOpenId}
          />
        )}
        {!openPeer && !legal && !intro && (
          <nav className="grid grid-cols-2 border-t" style={{ borderColor: 'var(--line)', background: 'var(--surface)', paddingBottom: 'var(--safe-bottom)' }}>
            <TabButton active={tab === 'devices'} label="Chats" onClick={() => setTab('devices')} />
            <TabButton active={tab === 'settings'} label="You" onClick={() => setTab('settings')} />
          </nav>
        )}
      </div>
      {legal && (
        <InAppLegal title={LEGAL[legal].title} kicker={legal === 'data' ? 'Stays on this phone' : undefined} sections={LEGAL[legal].sections} onBack={() => setLegal(null)} />
      )}
      {intro && !legal && <IntroSheet onContinue={acceptIntro} onPrivacy={() => setLegal('privacy')} />}
    </div>
  );
}

function DeviceList({
  ready, onlineCount, peers, messages, typing, now, onOpen,
}: {
  ready: boolean;
  onlineCount: number;
  peers: LanPeer[];
  messages: Record<string, LanMessage[]>;
  typing: Record<string, number>;
  now: number;
  onOpen: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const q = query.trim().toLowerCase();
  const rows = peers
    .map(peer => {
      const thread = messages[peer.id] || [];
      const last = [...thread].reverse().find(item => item.kind !== 'system') || thread.at(-1);
      const unread = thread.filter(item => !item.mine && !item.seen && item.kind !== 'system').length;
      return { peer, last, unread };
    })
    .filter(row => !q || row.peer.name.toLowerCase().includes(q))
    .filter(row => filter === 'all' || row.unread > 0);

  const status = !ready
    ? 'Looking for this Wi-Fi'
    : peers.length === 0
      ? 'No one else on this Wi-Fi yet'
      : onlineCount === 0
        ? 'No one here right now'
        : `${onlineCount} ${onlineCount === 1 ? 'person' : 'people'} on this Wi-Fi`;

  return (
    <>
      <header className="px-5 pb-3" style={{ paddingTop: 'calc(var(--safe-top) + 18px)' }}>
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--accent)' }}>NexusGo</p>
            <h1 className="mt-1 text-[34px] font-semibold leading-none tracking-[-0.045em]">Chats</h1>
          </div>
        </div>
        <p className="mt-2 text-[14px]" style={{ color: 'var(--muted)' }}>{status}</p>
        <div className="mt-4 flex h-11 items-center gap-2 rounded-full px-3.5" style={{ background: 'var(--surface)', boxShadow: 'var(--shadow)' }}>
          <SearchIcon />
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search" aria-label="Search chats" className="flex-1 bg-transparent text-[15px] placeholder:text-[var(--faint)]" />
        </div>
        <div className="mt-3 flex gap-2">
          {(['all', 'unread'] as const).map(key => (
            <button key={key} type="button" onClick={() => setFilter(key)} className="h-8 rounded-full px-3.5 text-[13px] font-medium" style={{ background: filter === key ? 'var(--ink)' : 'var(--surface)', color: filter === key ? 'var(--bg)' : 'var(--ink)' }}>
              {key === 'all' ? 'All' : 'Unread'}
            </button>
          ))}
        </div>
      </header>
      <div className="flex-1 overflow-y-auto px-3 pb-4">
        {rows.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-8 pb-16 text-center">
            <span className="relative flex h-24 w-24 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full opacity-30" style={{ background: 'var(--accent)' }} />
              <span className="relative flex h-16 w-16 items-center justify-center rounded-full text-white" style={{ background: 'var(--accent)' }}>
                <WifiIcon />
              </span>
            </span>
            <p className="mt-6 text-[18px] font-semibold tracking-[-0.03em]">{filter === 'unread' ? 'No unread chats' : 'Anyone on this Wi-Fi'}</p>
            <p className="mt-2 max-w-[280px] text-[15px] leading-relaxed" style={{ color: 'var(--muted)' }}>
              {filter === 'unread' ? 'You are caught up.' : 'Open NexusGo on another phone. It shows up here on its own. No account, no internet.'}
            </p>
          </div>
        ) : rows.map(({ peer, last, unread }) => {
          const online = peer.online ?? peer.linked;
          const typingNow = isTyping(typing[peer.id], now);
          const preview = typingNow ? 'typing…' : previewOf(last, online, peer);
          return (
            <button key={peer.id} type="button" onClick={() => onOpen(peer.id)} className="mb-1 flex w-full items-center gap-3 rounded-3xl px-3 py-3 text-left active:scale-[0.99]" style={{ background: 'transparent' }}>
              <Avatar seed={peer.id} size={56} online={online} dim={!online} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-[16px] font-semibold tracking-[-0.02em]">{peer.name}</span>
                  {last && <span className="shrink-0 text-[12px]" style={{ color: unread ? 'var(--accent)' : 'var(--faint)' }}>{clock(last.ts)}</span>}
                </span>
                <span className="mt-0.5 flex items-center justify-between gap-2">
                  <span className="truncate text-[14px]" style={{ color: typingNow ? 'var(--accent)' : 'var(--muted)', fontWeight: typingNow ? 600 : 400 }}>{preview}</span>
                  {unread > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold text-white" style={{ background: 'var(--accent)' }}>
                      {unread > 99 ? '99+' : unread}
                    </span>
                  )}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

function ChatView({
  peer, messages, typing, transfers, waiting, now, onBack, onSend, onTyping, onFile, onCancel, onReact, onSeen,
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
  onReact: (id: string, emoji: string) => void;
  onSeen: (id: string) => void;
}) {
  const [text, setText] = useState('');
  const [picker, setPicker] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const hold = useRef(0);
  const seen = useRef(new Set<string>());
  const rec = useRef<MediaRecorder | null>(null);
  const recTimer = useRef(0);
  const discard = useRef(false);
  const typeTimer = useRef(0);
  const online = peer.online ?? peer.linked;

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [messages.length, transfers.length, typing]);
  useEffect(() => {
    for (const msg of messages) {
      if (!msg.mine && msg.kind !== 'system' && !seen.current.has(msg.id)) {
        seen.current.add(msg.id);
        onSeen(msg.id);
      }
    }
  }, [messages, onSeen]);

  function changeText(value: string) {
    setText(value);
    onTyping(true);
    window.clearTimeout(typeTimer.current);
    typeTimer.current = window.setTimeout(() => onTyping(false), 1200);
  }

  async function startVoice() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false });
      const types = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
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

  return (
    <>
      <header className="flex items-center gap-1 border-b px-2 py-2" style={{ borderColor: 'var(--line)', background: 'var(--surface)', paddingTop: 'calc(var(--safe-top) + 8px)' }}>
        <button type="button" onClick={onBack} aria-label="Back" className="flex h-11 w-11 items-center justify-center"><BackIcon /></button>
        <Avatar seed={peer.id} size={40} online={online} />
        <div className="min-w-0 flex-1 pl-2">
          <div className="truncate text-[16px] font-semibold tracking-[-0.02em]">{peer.name}</div>
          <div className="text-[12px]" style={{ color: typing ? 'var(--accent)' : 'var(--muted)' }}>
            {typing ? 'typing…' : online ? (peer.linked ? 'Connected' : 'On this Wi-Fi') : ago(peer.seen, now)}
          </div>
        </div>
      </header>
      <div className="nx-chat flex-1 overflow-y-auto px-4 py-4" style={{ background: 'radial-gradient(circle at 12% 0%, color-mix(in srgb, var(--accent) 12%, transparent), transparent 36%), var(--bg)' }}>
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <Avatar seed={peer.id} size={72} />
            <p className="mt-4 text-[16px] font-semibold">{peer.name}</p>
            <p className="mt-1 max-w-[240px] text-[13px] leading-relaxed" style={{ color: 'var(--muted)' }}>Messages stay on this Wi-Fi. Say hello.</p>
          </div>
        )}
        {messages.map((msg, index) => {
          const previous = messages[index - 1];
          const day = !previous || new Date(previous.ts).toDateString() !== new Date(msg.ts).toDateString();
          if (msg.kind === 'system') {
            return (
              <div key={msg.id}>
                {day && <DayChip ts={msg.ts} />}
                <p className="mx-auto my-3 max-w-[280px] rounded-full px-3 py-1.5 text-center text-[12px]" style={{ background: 'var(--chip)', color: 'var(--muted)' }}>{msg.text}</p>
              </div>
            );
          }
          return (
            <div key={msg.id}>
              {day && <DayChip ts={msg.ts} />}
              <Bubble msg={msg} picker={picker} setPicker={setPicker} onReact={onReact} />
            </div>
          );
        })}
        {typing && (
          <div className="mb-3 flex justify-start">
            <div className="flex h-9 items-center gap-1 rounded-full px-3" style={{ background: 'var(--theirs)' }}>
              {[0, 1, 2].map(i => <span key={i} className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--muted)', animation: `typing-bounce .85s ease-in-out ${i * 0.15}s infinite` }} />)}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>
      {transfers.map(transfer => <TransferBar key={transfer.id} transfer={transfer} now={now} onCancel={() => onCancel(transfer.id)} />)}
      {waiting.map(item => (
        <p key={item.name} className="px-5 pb-1 text-[12px]" style={{ color: 'var(--muted)' }}>Waiting for {peer.name} · {item.name}</p>
      ))}
      <form
        className="flex items-end gap-2 px-3 py-2"
        style={{ background: 'var(--surface)', paddingBottom: 'calc(var(--safe-bottom) + 10px)' }}
        onSubmit={event => {
          event.preventDefault();
          const value = text.trim();
          if (!value) return;
          setText('');
          onTyping(false);
          onSend(value);
        }}
      >
        <input ref={fileRef} type="file" className="hidden" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) onFile(file);
        }} />
        {recording ? (
          <>
            <button type="button" onClick={() => { discard.current = true; rec.current?.stop(); }} className="px-2 text-[14px]" style={{ color: 'var(--muted)' }}>Cancel</button>
            <div className="flex h-12 flex-1 items-center gap-2 rounded-full px-4" style={{ background: 'var(--chip)' }}>
              <span className="h-2 w-2 animate-pulse rounded-full" style={{ background: 'var(--accent)' }} />
              <span className="tabular-nums">{formatVoice(elapsed)}</span>
            </div>
            <button type="button" aria-label="Send voice message" onClick={() => rec.current?.stop()} className="flex h-12 w-12 items-center justify-center rounded-full text-white" style={{ background: 'var(--accent)' }}><SendIcon /></button>
          </>
        ) : (
          <>
            <button type="button" aria-label="Send a file" onClick={() => fileRef.current?.click()} className="flex h-12 w-11 items-center justify-center"><ClipIcon /></button>
            <input value={text} onChange={event => changeText(event.target.value)} placeholder="Message" className="h-12 flex-1 rounded-full px-4 text-[16px] placeholder:text-[var(--faint)]" style={{ background: 'var(--chip)' }} />
            {text.trim() ? (
              <button type="submit" aria-label="Send" className="flex h-12 w-12 items-center justify-center rounded-full text-white" style={{ background: 'var(--accent)' }}><SendIcon /></button>
            ) : (
              <button type="button" aria-label="Voice message" onClick={() => void startVoice()} className="flex h-12 w-12 items-center justify-center rounded-full text-white" style={{ background: 'var(--ink)' }}><MicIcon /></button>
            )}
          </>
        )}
      </form>
    </>
  );
}

function Bubble({ msg, picker, setPicker, onReact }: { msg: LanMessage; picker: string | null; setPicker: (id: string | null) => void; onReact: (id: string, emoji: string) => void }) {
  const hold = useRef(0);
  const mine = msg.mine;
  return (
    <div className={`relative mb-2 flex ${picker === msg.id ? 'mb-16' : ''} ${mine ? 'justify-end' : 'justify-start'}`}>
      <div
        className="max-w-[82%] rounded-[22px] px-3 py-2 text-[15.5px] leading-snug"
        style={{ background: mine ? 'var(--mine)' : 'var(--theirs)', color: mine ? 'var(--mine-ink)' : 'var(--ink)', borderBottomRightRadius: mine ? 6 : 22, borderBottomLeftRadius: mine ? 22 : 6, boxShadow: mine ? 'none' : 'var(--shadow)' }}
        onContextMenu={event => event.preventDefault()}
        onPointerDown={() => { window.clearTimeout(hold.current); hold.current = window.setTimeout(() => setPicker(msg.id), 360); }}
        onPointerUp={() => window.clearTimeout(hold.current)}
        onPointerLeave={() => window.clearTimeout(hold.current)}
        onPointerCancel={() => window.clearTimeout(hold.current)}
      >
        {msg.file ? <FileBody file={msg.file} mine={mine} /> : msg.text}
        <span className="mt-1 flex items-center justify-end gap-1 text-[11px]" style={{ color: mine ? 'color-mix(in srgb, var(--mine-ink) 72%, transparent)' : 'var(--faint)' }}>
          {clock(msg.ts)}
          {mine && <Ticks state={msg.receipt || 'sent'} />}
        </span>
      </div>
      {picker === msg.id && (
        <div className={`absolute top-full z-10 mt-1 flex gap-1 rounded-full px-1.5 py-1 ${mine ? 'right-0' : 'left-0'}`} style={{ background: 'var(--surface)', boxShadow: 'var(--shadow)' }}>
          {REACTIONS.map(emoji => (
            <button key={emoji} type="button" className="flex h-9 w-9 items-center justify-center text-[20px]" onClick={() => { const current = msg.reactions?.find(item => item.mine)?.emoji; onReact(msg.id, current === emoji ? '' : emoji); setPicker(null); }}>{emoji}</button>
          ))}
        </div>
      )}
      {!!msg.reactions?.length && (
        <div className={`absolute -bottom-2 flex ${mine ? 'right-3' : 'left-3'}`}>
          {msg.reactions.map(item => (
            <button key={item.mine ? 'mine' : 'theirs'} type="button" className="rounded-full border px-1.5 text-[13px] leading-5" style={{ background: 'var(--surface)', borderColor: 'var(--line)' }} onClick={() => item.mine && onReact(msg.id, '')}>{item.emoji}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function FileBody({ file, mine }: { file: NonNullable<LanMessage['file']>; mine: boolean }) {
  const src = fileSrc(file);
  if (file.mime.startsWith('audio/')) return <VoiceNote file={file} mine={mine} />;
  if (file.mime.startsWith('image/') && src) {
    return (
      <button type="button" onClick={() => openFile(file)} className="block text-left">
        <img src={src} alt={file.name} className="mb-1 max-h-56 rounded-2xl object-cover" />
        <span className="text-[12px] opacity-70">{file.saved ? `Saved to ${file.saved}` : file.name}{file.size ? ` · ${formatSize(file.size)}` : ''}</span>
      </button>
    );
  }
  if (file.mime.startsWith('video/')) {
    return (
      <button type="button" onClick={() => openFile(file)} className="block text-left">
        {src && <img src={src} alt="" className="mb-1 max-h-48 rounded-2xl object-cover" />}
        <span className="block font-medium">{file.name}</span>
        <span className="text-[12px] opacity-70">{file.saved ? `Saved to ${file.saved}` : 'Video'}{file.size ? ` · ${formatSize(file.size)}` : ''}</span>
      </button>
    );
  }
  return (
    <button type="button" onClick={() => openFile(file)} className="block text-left">
      <span className="block font-medium underline decoration-current/30">{file.name}</span>
      <span className="text-[12px] opacity-70">{file.saved ? `Saved to ${file.saved}` : 'File'}{file.size ? ` · ${formatSize(file.size)}` : ''}</span>
    </button>
  );
}

function TransferBar({ transfer, now, onCancel }: { transfer: LanTransfer; now: number; onCancel: () => void }) {
  const pct = transfer.size ? Math.min(100, Math.round((transfer.sent / transfer.size) * 100)) : 0;
  const seconds = Math.max(0.4, (now - transfer.t0) / 1000);
  const speed = transfer.sent / seconds;
  const left = speed > 0 && transfer.size > transfer.sent ? (transfer.size - transfer.sent) / speed : 0;
  return (
    <div className="mx-3 mb-2 rounded-2xl px-3 py-2" style={{ background: 'var(--chip)' }}>
      <div className="flex items-center justify-between gap-3 text-[12px]">
        <span className="truncate font-medium">{transfer.mine ? 'Sending' : 'Receiving'} {transfer.name}</span>
        <button type="button" onClick={onCancel} className="shrink-0 font-medium" style={{ color: 'var(--accent)' }}>Cancel</button>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--line)' }}>
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--accent)' }} />
      </div>
      <p className="mt-1 text-[11px]" style={{ color: 'var(--muted)' }}>{pct}% · {formatSize(speed)}/s{left ? ` · ${formatVoice(left * 1000)} left` : ''}</p>
    </div>
  );
}

function SettingsView({
  me, theme, onTheme, onRename, onAbout, onOpen, onErase,
}: {
  me: { id: string; name: string; about?: string; rev?: number } | null;
  theme: ThemeChoice;
  onTheme: (choice: ThemeChoice) => void;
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
  const dirty = name.trim() && name.trim() !== me?.name;

  return (
    <div className="flex-1 overflow-y-auto px-6 pb-16" style={{ paddingTop: 'calc(var(--safe-top) + 20px)' }}>
      <p className="text-[12px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--accent)' }}>NexusGo</p>
      <h1 className="mt-1 text-[34px] font-semibold leading-none tracking-[-0.045em]">You</h1>
      <div className="mt-6 flex items-center gap-4">
        <Avatar seed={me?.id || 'me'} size={76} />
        <div className="min-w-0">
          <div className="truncate text-[22px] font-semibold tracking-[-0.03em]">{me?.name || '—'}</div>
          <div className="mt-1 font-mono text-[12px]" style={{ color: 'var(--muted)' }}>{me ? me.id : 'Connecting'}</div>
        </div>
      </div>
      <label className="mt-8 block text-[13px] font-medium" style={{ color: 'var(--muted)' }} htmlFor="display-name">Name</label>
      <div className="mt-2 flex gap-2">
        <input id="display-name" value={name} maxLength={24} onChange={event => setName(event.target.value)} className="h-12 flex-1 rounded-2xl px-4 text-[16px]" style={{ background: 'var(--surface)' }} />
        <button type="button" disabled={!dirty} onClick={() => void onRename(name.trim()).catch(() => undefined)} className="h-12 rounded-full px-4 text-[14px] font-semibold disabled:cursor-default" style={{ background: dirty ? 'var(--accent)' : 'var(--chip)', color: dirty ? '#fff' : 'var(--faint)' }}>Save</button>
      </div>
      <p className="mt-2 px-1 text-[13px] leading-relaxed" style={{ color: 'var(--muted)' }}>
        You can change this name. People you have talked to see “{me?.name || 'Your name'} is now …” and the chat stays on this phone. The face stays too. Someone else can pick the same words. They cannot become this phone.
      </p>
      <label className="mt-6 block text-[13px] font-medium" style={{ color: 'var(--muted)' }} htmlFor="profile-line">Profile</label>
      <input id="profile-line" value={about} maxLength={80} onChange={event => setAbout(event.target.value)} onBlur={() => { if (about.trim() !== (me?.about || '')) onAbout(about.trim()); }} placeholder="A line under your name" className="mt-2 h-12 w-full rounded-2xl px-4 text-[16px] placeholder:text-[var(--faint)]" style={{ background: 'var(--surface)' }} />
      <p className="mt-6 text-[13px] font-medium" style={{ color: 'var(--muted)' }}>Appearance</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {(['system', 'light', 'dark'] as const).map(choice => (
          <button key={choice} type="button" onClick={() => onTheme(choice)} className="h-10 rounded-full text-[13px] font-medium capitalize" style={{ background: theme === choice ? 'var(--ink)' : 'var(--surface)', color: theme === choice ? 'var(--bg)' : 'var(--ink)' }}>{choice}</button>
        ))}
      </div>
      <div className="mt-8 border-t" style={{ borderColor: 'var(--line)' }}>
        <SettingsRow label="Privacy policy" onClick={() => onOpen('privacy')} />
        <SettingsRow label="Terms" onClick={() => onOpen('terms')} />
        <SettingsRow label="Data on this phone" onClick={() => onOpen('data')} />
      </div>
      {confirm ? (
        <div className="mt-8">
          <p className="text-[15px] leading-relaxed">This clears messages, queued sends, and the profile line on this phone. Your name and face stay, so the same people still recognize you. Files already in Downloads stay.</p>
          <div className="mt-4 flex gap-3">
            <button type="button" onClick={() => { setConfirm(false); onErase(); }} className="h-11 rounded-full px-5 text-[15px] font-medium text-white" style={{ background: 'var(--ink)' }}>Erase</button>
            <button type="button" onClick={() => setConfirm(false)} className="h-11 px-3 text-[15px]" style={{ color: 'var(--muted)' }}>Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className="mt-8 text-[15px] underline underline-offset-4">Erase on this phone</button>
      )}
      <p className="mt-12 text-[13px]" style={{ color: 'var(--muted)' }}>
        NexusGo {APP_VERSION}
        <span className="px-2">·</span>
        <a href={`mailto:${CONTACT}`} className="underline underline-offset-4">{CONTACT}</a>
      </p>
    </div>
  );
}

function SettingsRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center justify-between border-b py-4 text-left text-[16px]" style={{ borderColor: 'var(--line)' }}>
      {label}
      <span aria-hidden style={{ color: 'var(--faint)' }}>›</span>
    </button>
  );
}

function TabButton({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="py-3 text-[13px] font-semibold tracking-wide" style={{ color: active ? 'var(--accent)' : 'var(--faint)' }}>{label}</button>
  );
}

function DayChip({ ts }: { ts: number }) {
  const date = new Date(ts);
  const today = new Date();
  const yday = new Date(today);
  yday.setDate(today.getDate() - 1);
  const label = date.toDateString() === today.toDateString() ? 'Today' : date.toDateString() === yday.toDateString() ? 'Yesterday' : date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return <p className="my-3 text-center text-[11px] font-medium uppercase tracking-[0.14em]" style={{ color: 'var(--faint)' }}>{label}</p>;
}

function VoiceNote({ file, mine }: { file: NonNullable<LanMessage['file']>; mine: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const src = file.href || (file.data ? `data:${file.mime};base64,${file.data}` : '');
  const bars = Array.from({ length: 14 }, (_, i) => 8 + ((file.name.length * 13 + i * 17) % 18));
  return (
    <button type="button" className="flex items-center gap-2" onClick={() => {
      const node = audio.current;
      if (!node) return;
      if (node.paused) { void node.play(); setPlaying(true); } else { node.pause(); setPlaying(false); }
    }}>
      {src && <audio ref={audio} src={src} preload="metadata" onEnded={() => setPlaying(false)} />}
      <span className="flex h-8 w-8 items-center justify-center rounded-full" style={{ background: mine ? 'var(--mine-ink)' : 'var(--ink)', color: mine ? 'var(--mine)' : 'var(--bg)' }}>{playing ? '❚❚' : '▶'}</span>
      <span className="flex h-6 items-end gap-0.5">
        {bars.map((h, i) => <span key={i} className="w-0.5 rounded-full" style={{ height: playing ? h : Math.max(6, h * 0.55), background: 'currentColor', opacity: 0.8 }} />)}
      </span>
      <span className="text-[12px] tabular-nums">{formatVoice(file.ms || 0)}</span>
    </button>
  );
}

function Ticks({ state }: { state: NonNullable<LanMessage['receipt']> }) {
  if (state === 'queued') return <svg width="12" height="12" viewBox="0 0 12 12" aria-label="Waiting"><circle cx="6" cy="6" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.2" /><path d="M6 3.5V6l1.6 1.2" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" /></svg>;
  if (state === 'sent') return <svg width="14" height="10" viewBox="0 0 14 10" aria-label="Sent"><path d="M1 5.2l3.2 3.2L12.5 1" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>;
  const read = state === 'read';
  return <svg width="18" height="10" viewBox="0 0 18 10" aria-label={read ? 'Read' : 'Delivered'} style={{ color: read ? 'var(--tick)' : 'currentColor' }}><path d="M1 5.2l3.2 3.2L9.5 2" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M6 5.2l3.2 3.2L16.5 1" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>;
}

function applyTheme(choice: ThemeChoice) {
  const dark = choice === 'dark' || (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  return dark;
}

async function paintStatus(dark: boolean) {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return;
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: dark ? Style.Light : Style.Dark });
    await StatusBar.setBackgroundColor({ color: dark ? '#100e16' : '#f4f1ea' }).catch(() => undefined);
  } catch { /* browser */ }
}

function isTyping(ts: number | undefined, now: number) {
  if (!ts) return false;
  return ts > now || now - ts < 2800;
}
function previewOf(last: LanMessage | undefined, online: boolean, peer: LanPeer) {
  if (!last) return peer.about || (online ? 'On this Wi-Fi' : ago(peer.seen, Date.now()));
  if (last.kind === 'system') return last.text || '';
  if (last.file) {
    if (last.file.mime.startsWith('audio/')) return 'Voice message';
    if (last.file.mime.startsWith('image/')) return 'Photo';
    if (last.file.mime.startsWith('video/')) return 'Video';
    return last.file.name;
  }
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
function clock(ts: number) {
  return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
function formatSize(bytes: number) {
  if (!bytes || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
function formatVoice(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
function fileSrc(file: NonNullable<LanMessage['file']>) {
  if (file.thumb?.startsWith('data:')) return file.thumb;
  if (file.thumb) return `data:image/jpeg;base64,${file.thumb}`;
  if (file.mime.startsWith('image/') && file.href) return file.href;
  if (file.mime.startsWith('image/') && file.data) return `data:${file.mime};base64,${file.data}`;
  return '';
}
function openFile(file: NonNullable<LanMessage['file']>) {
  if (file.saved) { toast.success(`${file.name} is in ${file.saved}`); return; }
  const href = file.href || (file.data ? `data:${file.mime};base64,${file.data}` : '');
  if (!href) return;
  const a = document.createElement('a');
  a.href = href;
  a.download = file.name;
  a.click();
}

function Icon({ children }: { children: ReactNode }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;
}
function BackIcon() { return <Icon><path d="M14.5 5.5L8 12l6.5 6.5" /></Icon>; }
function ClipIcon() { return <Icon><path d="M8.2 12.2V7.8a3.8 3.8 0 0 1 7.6 0v7.6a2.8 2.8 0 0 1-5.6 0V9.2" /></Icon>; }
function MicIcon() { return <Icon><rect x="9" y="3" width="6" height="10" rx="3" /><path d="M6.5 11a5.5 5.5 0 0 0 11 0" /><path d="M12 16.5V20" /></Icon>; }
function SendIcon() { return <Icon><path d="M12 19V6" /><path d="M6.5 11.5L12 6l5.5 5.5" /></Icon>; }
function SearchIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--faint)" strokeWidth="1.8"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>; }
function WifiIcon() { return <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.7" strokeLinecap="round"><path d="M5 9.5a10 10 0 0 1 14 0" /><path d="M8 13a6 6 0 0 1 8 0" /><path d="M12 17h.01" /></svg>; }
