'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useLan, type LanMessage, type LanPeer, type LanTransfer } from '@/lan/useLan';
import { IntroSheet } from '@/components/lan/IntroSheet';
import { InAppLegal } from '@/components/lan/InAppLegal';
import { Avatar, toneColor, toneOf } from '@/components/lan/Avatar';
import { APP_VERSION, CONTACT, dataSections, privacySections, termsSections, type LegalSection } from '@/legal/copy';
import { playReceivedSound, playSentSound } from '@/lib/sounds';

type LegalKind = 'privacy' | 'terms' | 'data';
type Tab = 'chats' | 'files' | 'you';
type ThemeChoice = 'system' | 'light' | 'dark';

const LEGAL: Record<LegalKind, { title: string; sections: LegalSection[] }> = {
  privacy: { title: 'Privacy policy', sections: privacySections },
  terms: { title: 'Terms', sections: termsSections },
  data: { title: 'Data on this phone', sections: dataSections },
};

export function LanApp() {
  const lan = useLan();
  const [tab, setTab] = useState<Tab>('chats');
  const [openId, setOpenId] = useState<string | null>(null);
  const [legal, setLegal] = useState<LegalKind | null>(null);
  const [intro, setIntro] = useState(true);
  const [setupName, setSetupName] = useState('');
  const [theme, setTheme] = useState<ThemeChoice>('system');
  const [askPerm, setAskPerm] = useState(false);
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
    : tab === 'you' ? 'settings'
    : tab === 'files' ? 'library'
    : 'home';
  const covered = intro || !!legal;
  const onlineCount = lan.peers.filter(peer => peer.online ?? peer.linked).length;

  return (
    <div data-ready={lan.ready ? 'true' : 'false'} data-screen={screen} className="flex h-[100dvh] flex-col" style={{ background: 'var(--bg)', color: 'var(--ink)' }}>
      <div className="flex min-h-0 flex-1 flex-col" inert={covered || undefined} aria-hidden={covered || undefined}>
        {openPeer ? (
          <ChatView
            peer={openPeer}
            meName={lan.me?.name || ''}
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
            onDelete={(id, everyone) => {
              lan.deleteMessage(openPeer.id, id, everyone);
              toast('Deleted', { action: { label: 'Undo', onClick: () => lan.undoDelete(id) } });
            }}
          />
        ) : tab === 'you' ? (
          <ProfileView
            me={lan.me}
            theme={theme}
            onTheme={chooseTheme}
            onRename={async name => {
              try { await lan.rename(name); toast('Name updated on this Wi-Fi'); }
              catch (err) { toast.error(err instanceof Error ? err.message : 'Could not rename'); }
            }}
            onAbout={about => lan.sendAbout(about).catch(err => toast.error(err instanceof Error ? err.message : 'Could not save'))}
            onOpen={setLegal}
            onErase={() => lan.eraseLocal().then(() => toast('Deleted on this phone')).catch(err => toast.error(err instanceof Error ? err.message : 'Could not delete'))}
          />
        ) : tab === 'files' ? (
          <FilesView messages={lan.messages} peers={lan.peers} transfers={Object.values(lan.transfers)} now={now} onCancel={id => lan.cancelTransfer(id)} onOpen={setOpenId} />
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
            askPerm={askPerm && !lan.demo}
            onAllow={allowPerms}
          />
        )}
        {!openPeer && !legal && !intro && (
          <nav className="grid grid-cols-3 border-t" style={{ borderColor: 'var(--line)', background: 'var(--bg)', paddingBottom: 'var(--safe-bottom)' }}>
            <TabButton active={tab === 'chats'} label="Chats" onClick={() => setTab('chats')} icon="chat" />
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

function ChatList({
  meName, ready, onlineCount, peers, messages, typing, now, onOpen, askPerm, onAllow,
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
  onAllow: () => void;
}) {
  const online = peers.filter(peer => peer.online ?? peer.linked);
  const rest = peers.filter(peer => !(peer.online ?? peer.linked));
  const headline = !ready ? 'Looking' : `On this Wi-Fi (${onlineCount})`;
  return (
    <div className="flex-1 overflow-y-auto px-5" style={{ paddingTop: 'calc(var(--safe-top) + 18px)' }}>
      <p className="text-[15px]" style={{ color: 'var(--muted)' }}>Hello, {meName || 'there'}</p>
      <h1 className="mt-1 text-[46px] font-light leading-[0.95] tracking-[-0.045em]" style={{ fontFamily: 'var(--font-display), Outfit, sans-serif' }}>{headline}</h1>
      {askPerm && (
        <button type="button" onClick={onAllow} className="mt-5 flex min-h-14 w-full items-center justify-between gap-3 rounded-[28px] px-4 text-left" style={{ background: 'var(--mint)' }}>
          <span className="text-[16px] leading-snug">Allow alerts so you know when family writes.</span>
          <span className="flex h-12 shrink-0 items-center rounded-full px-4 text-[15px]" style={{ background: 'var(--ink)', color: 'var(--bg)' }}>Allow</span>
        </button>
      )}
      {online.length > 0 && (
        <div className="mt-6 flex gap-3 overflow-x-auto pb-2">
          {online.map(peer => {
            const last = lastOf(messages[peer.id]);
            const unread = unreadOf(messages[peer.id]);
            return (
              <button key={peer.id} type="button" onClick={() => onOpen(peer.id)} className="w-[210px] shrink-0 rounded-[28px] p-4 text-left" style={{ background: toneColor(toneOf(peer.id)) }}>
                <span className="flex items-start justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full text-white" style={{ background: 'var(--ink)' }}><MiniIcon name="chat" light /></span>
                  {unread > 0 && <span className="h-2.5 w-2.5 rounded-full" style={{ background: 'var(--ink)' }} />}
                </span>
                <span className="mt-6 block text-[26px] font-light leading-none tracking-[-0.04em]" style={{ fontFamily: 'var(--font-display), Outfit, sans-serif' }}>{peer.name}</span>
                <span className="mt-6 flex items-center gap-2">
                  <Avatar seed={peer.id} size={28} />
                  <span className="truncate text-[13px]" style={{ color: 'var(--ink)' }}>{isTyping(typing[peer.id], now) ? 'typing…' : previewOf(last, true, peer)}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      <div className="mt-6">
        {(online.length === 0 && rest.length === 0) ? (
          <div className="flex flex-col items-start py-10">
            <p className="text-[28px] font-light leading-tight tracking-[-0.04em]" style={{ fontFamily: 'var(--font-display), Outfit, sans-serif' }}>No one on this Wi-Fi yet. Ask family to open NexusGo.</p>
          </div>
        ) : (
          <>
            {rest.length > 0 && <p className="mb-2 text-[13px]" style={{ color: 'var(--muted)' }}>Earlier</p>}
            {rest.map(peer => {
              const last = lastOf(messages[peer.id]);
              const unread = unreadOf(messages[peer.id]);
              return (
                <button key={peer.id} type="button" onClick={() => onOpen(peer.id)} className="flex min-h-14 w-full items-center gap-3 py-3 text-left">
                  <Avatar seed={peer.id} size={48} online={false} dim />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-[16px]">{peer.name}</span>
                      {last && <span className="text-[12px]" style={{ color: 'var(--faint)' }}>{clock(last.ts)}</span>}
                    </span>
                    <span className="mt-0.5 block truncate text-[14px]" style={{ color: 'var(--muted)' }}>{previewOf(last, false, peer)}</span>
                  </span>
                  {unread > 0 && <span className="h-2.5 w-2.5 rounded-full" style={{ background: 'var(--ink)' }} />}
                </button>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

function ChatView({
  peer, messages, typing, transfers, waiting, now, onBack, onSend, onTyping, onFile, onCancel, onDelete, onRetry,
}: {
  peer: LanPeer;
  meName: string;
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
}) {
  const [text, setText] = useState('');
  const [menu, setMenu] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const recTimer = useRef(0);
  const discard = useRef(false);
  const typeTimer = useRef(0);
  const hold = useRef(0);
  const online = peer.online ?? peer.linked;
  const tone = toneColor(toneOf(peer.id));

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [messages.length, transfers.length, typing]);

  function changeText(value: string) {
    setText(value);
    onTyping(true);
    window.clearTimeout(typeTimer.current);
    typeTimer.current = window.setTimeout(() => onTyping(false), 1200);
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

  return (
    <>
      <header className="flex items-center gap-2 px-3 py-2" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
        <button type="button" onClick={onBack} aria-label="Back" className="flex h-12 w-12 items-center justify-center text-[22px]">‹</button>
        <Avatar seed={peer.id} size={40} online={online} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[18px] font-light tracking-[-0.03em]" style={{ fontFamily: 'var(--font-display), Outfit, sans-serif' }}>{peer.name}</div>
          <div className="text-[14px]" style={{ color: 'var(--muted)' }}>{typing ? 'Typing…' : online ? 'Online' : 'Offline'}</div>
        </div>
      </header>
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {messages.map((msg, index) => {
          const previous = messages[index - 1];
          const day = !previous || new Date(previous.ts).toDateString() !== new Date(msg.ts).toDateString();
          if (msg.kind === 'system') {
            return <p key={msg.id} className="my-3 text-center text-[12px]" style={{ color: 'var(--muted)' }}>{day ? '' : ''}{msg.text}</p>;
          }
          return (
            <div key={msg.id}>
              {day && <p className="my-3 text-center text-[11px] uppercase tracking-[0.14em]" style={{ color: 'var(--faint)' }}>{dayLabel(msg.ts)}</p>}
              <div className={`mb-2 flex ${msg.mine ? 'justify-end' : 'justify-start'}`}>
                <button
                  type="button"
                  onContextMenu={event => { event.preventDefault(); setMenu(msg.id); }}
                  onPointerDown={() => { window.clearTimeout(hold.current); hold.current = window.setTimeout(() => setMenu(msg.id), 450); }}
                  onPointerUp={() => window.clearTimeout(hold.current)}
                  onPointerCancel={() => window.clearTimeout(hold.current)}
                  onClick={() => { if (msg.receipt === 'failed' && msg.text) onRetry(msg.id); }}
                  className="max-w-[82%] rounded-[22px] px-3.5 py-2.5 text-left text-[16px] leading-snug"
                  style={{ background: msg.mine ? 'var(--mine)' : tone, color: msg.mine ? 'var(--mine-ink)' : 'var(--ink)' }}
                >
                  {msg.file ? (msg.file.mime.startsWith('audio/') ? <VoiceNote file={msg.file} /> : <FileBody file={msg.file} />) : msg.text}
                  <span className="mt-1 flex items-center justify-end gap-1 text-[13px]" style={{ color: msg.mine ? 'var(--on-mine)' : 'var(--on-card)' }}>
                    {clock(msg.ts)}
                    {msg.mine && <Ticks state={msg.receipt || 'sent'} />}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      {menu && (
        <div className="fixed inset-0 z-40 flex items-end bg-black/30" onClick={() => setMenu(null)}>
          <div className="w-full rounded-t-[28px] px-4 pt-3" style={{ background: 'var(--surface)', paddingBottom: 'calc(var(--safe-bottom) + 12px)' }} onClick={event => event.stopPropagation()}>
            <button type="button" className="flex h-14 w-full items-center text-[17px]" onClick={() => { onDelete(menu, false); setMenu(null); }}>Delete for me</button>
            <button type="button" className="flex h-14 w-full items-center text-[17px]" onClick={() => { onDelete(menu, true); setMenu(null); }}>Delete for everyone</button>
            <button type="button" className="flex h-14 w-full items-center text-[17px]" style={{ color: 'var(--muted)' }} onClick={() => setMenu(null)}>Cancel</button>
          </div>
        </div>
      )}
      {transfers.map(transfer => <TransferCard key={transfer.id} transfer={transfer} now={now} onCancel={() => onCancel(transfer.id)} />)}
      {waiting.map(item => <p key={item.name} className="px-5 pb-1 text-[12px]" style={{ color: 'var(--muted)' }}>Waiting · {item.name}</p>)}
      <form className="flex items-center gap-2 px-3 py-2" style={{ paddingBottom: 'calc(var(--safe-bottom) + 10px)' }} onSubmit={event => { event.preventDefault(); const value = text.trim(); if (!value) return; setText(''); onTyping(false); onSend(value); }}>
        <input ref={fileRef} type="file" className="hidden" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onFile(file); }} />
        {recording ? (
          <>
            <button type="button" onClick={() => { discard.current = true; rec.current?.stop(); }} className="flex h-12 items-center px-2 text-[16px]" style={{ color: 'var(--muted)' }}>Cancel</button>
            <div className="flex h-12 flex-1 items-center gap-2 rounded-full px-4" style={{ background: 'var(--pink)' }}><span className="h-2 w-2 rounded-full" style={{ background: 'var(--ink)' }} />{formatVoice(elapsed)}</div>
            <button type="button" aria-label="Send voice note" onClick={() => rec.current?.stop()} className="flex h-12 w-12 items-center justify-center rounded-full" style={{ background: 'var(--ink)', color: 'var(--bg)' }}>↑</button>
          </>
        ) : (
          <>
            <button type="button" aria-label="Add a file" onClick={() => fileRef.current?.click()} className="flex h-12 w-12 items-center justify-center rounded-full text-[20px]" style={{ background: 'var(--surface)' }}>+</button>
            <input value={text} onChange={event => changeText(event.target.value)} placeholder="Message" aria-label="Message" className="h-12 flex-1 rounded-full px-4 text-[16px]" style={{ background: 'var(--surface)' }} />
            <button type="button" aria-label="Record a voice note" onClick={() => void startVoice()} className="flex h-12 w-12 items-center justify-center rounded-full" style={{ background: 'var(--surface)' }}><MicIcon /></button>
            <button type="submit" aria-label="Send" disabled={!text.trim()} className="flex h-12 w-12 items-center justify-center rounded-full disabled:opacity-30" style={{ background: 'var(--ink)', color: 'var(--bg)' }}>↑</button>
          </>
        )}
      </form>
    </>
  );
}

function FilesView({
  messages, peers, transfers, now, onCancel, onOpen,
}: {
  messages: Record<string, LanMessage[]>;
  peers: LanPeer[];
  transfers: LanTransfer[];
  now: number;
  onCancel: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  const files = Object.values(messages).flat().filter(item => item.file).sort((a, b) => b.ts - a.ts);
  return (
    <div className="flex-1 overflow-y-auto px-5" style={{ paddingTop: 'calc(var(--safe-top) + 18px)' }}>
      <p className="text-[15px]" style={{ color: 'var(--muted)' }}>Shared</p>
      <h1 className="mt-1 text-[46px] font-light leading-none tracking-[-0.045em]" style={{ fontFamily: 'var(--font-display), Outfit, sans-serif' }}>Files ({files.length})</h1>
      <div className="mt-6 space-y-3 pb-8">
        {transfers.map(transfer => <TransferCard key={transfer.id} transfer={transfer} now={now} onCancel={() => onCancel(transfer.id)} />)}
        {files.map(item => {
          const peer = peers.find(person => person.id === item.peerId);
          return (
            <button key={item.id} type="button" onClick={() => onOpen(item.peerId)} className="block w-full rounded-[28px] p-4 text-left" style={{ background: toneColor(toneOf(item.peerId)) }}>
              <span className="flex h-9 w-9 items-center justify-center rounded-full text-[12px] text-white" style={{ background: 'var(--ink)' }}>{kindMark(item.file!.mime)}</span>
              <span className="mt-4 block text-[26px] font-light leading-tight tracking-[-0.04em]" style={{ fontFamily: 'var(--font-display), Outfit, sans-serif' }}>{item.file!.name}</span>
              <span className="mt-3 block text-[13px]" style={{ color: 'var(--ink)' }}>{peer?.name || 'Someone'} · {formatSize(item.file!.size || 0)}</span>
            </button>
          );
        })}
        {files.length === 0 && transfers.length === 0 && <p className="pt-8 text-[22px] font-light leading-snug tracking-[-0.03em]" style={{ fontFamily: 'var(--font-display), Outfit, sans-serif' }}>No files yet. Open a chat and tap +.</p>}
      </div>
    </div>
  );
}

function TransferCard({ transfer, now, onCancel }: { transfer: LanTransfer; now: number; onCancel: () => void }) {
  const pct = transfer.size ? Math.min(100, (transfer.sent / transfer.size) * 100) : 0;
  const seconds = Math.max(0.4, (now - transfer.t0) / 1000);
  const speed = transfer.sent / seconds;
  const left = speed > 0 && transfer.size > transfer.sent ? (transfer.size - transfer.sent) / speed : 0;
  return (
    <div className="mx-3 mb-2 rounded-[28px] p-4" style={{ background: 'var(--peach)' }}>
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-full text-[11px] text-white" style={{ background: 'var(--ink)' }}>FILE</span>
        <button type="button" onClick={onCancel} className="flex h-12 items-center px-2 text-[16px]">Cancel</button>
      </div>
      <p className="mt-3 text-[26px] font-light leading-tight tracking-[-0.04em]" style={{ fontFamily: 'var(--font-display), Outfit, sans-serif' }}>{transfer.name}</p>
      <div className="mt-4 h-px w-full" style={{ background: 'rgba(22,22,22,0.15)' }}>
        <div className="h-px" style={{ width: `${pct}%`, background: 'var(--ink)' }} />
      </div>
      <p className="mt-2 text-[12px]" style={{ color: 'var(--ink)' }}>{Math.round(pct)}% · {formatSize(speed)}/s{left ? ` · ${formatVoice(left * 1000)} left` : ''}</p>
    </div>
  );
}

function ProfileView({
  me, theme, onTheme, onRename, onAbout, onOpen, onErase,
}: {
  me: { id: string; name: string; about?: string } | null;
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
  const dirty = !!name.trim() && name.trim() !== me?.name;
  return (
    <div className="flex-1 overflow-y-auto px-5 pb-10" style={{ paddingTop: 'calc(var(--safe-top) + 18px)' }}>
      <p className="text-[15px]" style={{ color: 'var(--muted)' }}>This phone</p>
      <h1 className="mt-1 text-[46px] font-light leading-none tracking-[-0.045em]" style={{ fontFamily: 'var(--font-display), Outfit, sans-serif' }}>You</h1>
      <div className="mt-6 flex items-center gap-4">
        <Avatar seed={me?.id || 'nexus'} size={72} />
        <div>
          <div className="text-[28px] font-light tracking-[-0.04em]" style={{ fontFamily: 'var(--font-display), Outfit, sans-serif' }}>{me?.name || '—'}</div>
          <div className="font-mono text-[12px]" style={{ color: 'var(--muted)' }}>{me?.id}</div>
        </div>
      </div>
      <p className="mt-6 text-[16px]" style={{ color: 'var(--muted)' }}>No account. This name stays on the phone.</p>
      <div className="mt-4 flex gap-2">
        <input value={name} maxLength={24} onChange={event => setName(event.target.value)} aria-label="Name" className="h-12 flex-1 rounded-full px-4" style={{ background: 'var(--surface)' }} />
        <button type="button" disabled={!dirty} onClick={() => void onRename(name.trim())} className="h-12 rounded-full px-5 text-[14px] disabled:opacity-40" style={{ background: 'var(--ink)', color: 'var(--bg)' }}>Save</button>
      </div>
      <input value={about} maxLength={80} onChange={event => setAbout(event.target.value)} onBlur={() => { if (about.trim() !== (me?.about || '')) onAbout(about.trim()); }} placeholder="A line under your name" aria-label="Profile" className="mt-3 h-12 w-full rounded-full px-4" style={{ background: 'var(--surface)' }} />
      <p className="mt-6 text-[13px]" style={{ color: 'var(--muted)' }}>Appearance</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {(['system', 'light', 'dark'] as const).map(choice => (
          <button key={choice} type="button" onClick={() => onTheme(choice)} className="h-12 rounded-full text-[15px] capitalize" style={{ background: theme === choice ? 'var(--ink)' : 'var(--surface)', color: theme === choice ? 'var(--bg)' : 'var(--ink)' }}>{choice}</button>
        ))}
      </div>
      <div className="mt-6">
        <Row label="Privacy policy" onClick={() => onOpen('privacy')} />
        <Row label="Terms" onClick={() => onOpen('terms')} />
        <Row label="Data on this phone" onClick={() => onOpen('data')} />
      </div>
      {confirm ? (
        <div className="mt-6 rounded-[28px] p-4" style={{ background: 'var(--pink)' }}>
          <p className="text-[16px] leading-snug">This clears chats on this phone. Your name stays.</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => { setConfirm(false); onErase(); }} className="h-12 rounded-full px-4" style={{ background: 'var(--ink)', color: 'var(--bg)' }}>Delete all my data</button>
            <button type="button" onClick={() => setConfirm(false)} className="h-12 px-3" style={{ color: 'var(--muted)' }}>Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className="mt-6 text-[15px] underline underline-offset-4">Delete all my data</button>
      )}
      <p className="mt-10 text-[13px]" style={{ color: 'var(--muted)' }}>NexusGo {APP_VERSION} · <a className="underline" href={`mailto:${CONTACT}`}>{CONTACT}</a></p>
    </div>
  );
}

function Row({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="flex min-h-14 w-full items-center justify-between border-b text-left text-[16px]" style={{ borderColor: 'var(--line)' }}>{label}<span aria-hidden="true">›</span></button>;
}

function TabButton({ active, label, onClick, icon }: { active: boolean; label: string; onClick: () => void; icon: 'chat' | 'file' | 'you' }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-12 flex-col items-center justify-center gap-1 py-2 text-[12px]" style={{ color: active ? 'var(--ink)' : 'var(--muted)' }}>
      <MiniIcon name={icon} />
      {label}
    </button>
  );
}

function MiniIcon({ name, light }: { name: 'chat' | 'file' | 'you'; light?: boolean }) {
  const stroke = light ? 'var(--bg)' : 'currentColor';
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round">
      {name === 'chat' && <path d="M5 6h14v9H8l-3 3V6z" />}
      {name === 'file' && <path d="M7 3h7l5 5v13H7zM14 3v5h5" />}
      {name === 'you' && <><circle cx="12" cy="8" r="3" /><path d="M5 19c1.4-3 3.6-4.5 7-4.5S17.6 16 19 19" /></>}
    </svg>
  );
}

function MicIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M6 11a6 6 0 0 0 12 0M12 17v4" />
    </svg>
  );
}

function VoiceNote({ file }: { file: NonNullable<LanMessage['file']> }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const src = file.href || (file.data ? `data:${file.mime};base64,${file.data}` : '');
  const bars = Array.from({ length: 18 }, (_, i) => 6 + ((i * 17) % 16));
  return (
    <span className="flex items-center gap-2">
      {src && <audio ref={audio} src={src} onEnded={() => setPlaying(false)} />}
      <span role="button" aria-label={playing ? 'Pause voice note' : 'Play voice note'} className="flex h-12 w-12 items-center justify-center rounded-full" style={{ background: 'var(--ink)', color: 'var(--bg)' }} onClick={event => { event.stopPropagation(); const node = audio.current; if (!node) return; if (node.paused) { void node.play(); setPlaying(true); } else { node.pause(); setPlaying(false); } }}>{playing ? 'Ⅱ' : '▶'}</span>
      <span className="flex h-6 items-end gap-0.5">{bars.map((h, i) => <span key={i} className="w-0.5 rounded-full" style={{ height: h, background: 'currentColor', opacity: 0.7 }} />)}</span>
      <span className="text-[12px]">{formatVoice(file.ms || 0)}</span>
    </span>
  );
}

function FileBody({ file }: { file: NonNullable<LanMessage['file']> }) {
  const src = file.thumb?.startsWith('data:') ? file.thumb : file.thumb ? `data:image/jpeg;base64,${file.thumb}` : (file.mime.startsWith('image/') && file.href) || '';
  return (
    <span className="block">
      {src && <img src={src} alt="" className="mb-2 max-h-48 rounded-2xl object-cover" />}
      <span className="block text-[16px]">{file.name}</span>
      <span className="text-[12px] opacity-70">{file.saved ? `Saved to ${file.saved}` : formatSize(file.size || 0)}</span>
    </span>
  );
}

function Ticks({ state }: { state: NonNullable<LanMessage['receipt']> }) {
  if (state === 'failed') return <span>Tap to try again</span>;
  if (state === 'queued') return <span>Waiting</span>;
  if (state === 'sent') return <span aria-label="Sent">Sent</span>;
  if (state === 'delivered') return <span aria-label="Delivered">Delivered</span>;
  return <span aria-label="Read">Read</span>;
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
    await StatusBar.setBackgroundColor({ color: dark ? '#121214' : '#f7f6f3' }).catch(() => undefined);
  } catch { /* browser */ }
}
function isTyping(ts: number | undefined, now: number) { return !!ts && (ts > now || now - ts < 2800); }
function lastOf(list?: LanMessage[]) { return [...(list || [])].reverse().find(item => item.kind !== 'system'); }
function unreadOf(list?: LanMessage[]) { return (list || []).filter(item => !item.mine && !item.seen && item.kind !== 'system').length; }
function previewOf(last: LanMessage | undefined, online: boolean, peer: LanPeer) {
  if (!last) return online ? 'On this Wi-Fi' : ago(peer.seen, Date.now());
  if (last.file?.mime.startsWith('audio/')) return 'Voice message';
  if (last.file?.mime.startsWith('image/')) return 'Photo';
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
function dayLabel(ts: number) {
  const date = new Date(ts);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return 'Today';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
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
function kindMark(mime: string) {
  if (mime.startsWith('audio/')) return 'VO';
  if (mime.startsWith('image/')) return 'IMG';
  if (mime.startsWith('video/')) return 'VID';
  return 'FILE';
}
