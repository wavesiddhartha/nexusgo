'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { useLan, UNDO_MS, type LanMessage, type LanPeer, type LanReply, type LanSettings, type LanTransfer } from '@/lan/useLan';
import { Tapback, REACTIONS } from '@/components/lan/Tapback';
import { Sticker, stickerKey } from '@/components/lan/Sticker';
import { HeroArt } from '@/components/lan/HeroArt';
import { BG_KEY, CHAT_BACKGROUNDS, PEER_BG_KEY, chatBackgroundStyle, isBackground, type ChatBackground } from '@/components/lan/chatBackground';
import { IntroSheet } from '@/components/lan/IntroSheet';
import { InAppLegal } from '@/components/lan/InAppLegal';
import { Avatar, Illustration } from '@/components/lan/Avatar';
import { AvatarPicker } from '@/components/lan/AvatarPicker';
import { CoachMark, useTip } from '@/components/lan/Coach';
import { Icon, type IconName } from '@/components/lan/Icon';
import { AstryxRoot, Sheet, SheetAction, SheetGroup } from '@/components/lan/Sheet';
import { APP_VERSION, CONTACT, dataSections, privacySections, termsSections, type LegalSection } from '@/legal/copy';
import { playReceivedSound, playSentSound } from '@/lib/sounds';

type LegalKind = 'privacy' | 'terms' | 'data';
type Tab = 'chats' | 'files' | 'you';

const LEGAL: Record<LegalKind, { title: string; sections: LegalSection[] }> = {
  privacy: { title: 'Privacy policy', sections: privacySections },
  terms: { title: 'Terms', sections: termsSections },
  data: { title: 'Data on this phone', sections: dataSections },
};

/** Bundled message tones (res/raw/tone_*.wav, original synthesized audio) plus the phone's default. */
const SOUND_LABELS: Record<string, string> = { default: 'Phone default', pebble: 'Pebble', bloom: 'Bloom', chirp: 'Chirp', marimba: 'Marimba', bubble: 'Bubble' };
/** Alerts can be sent once per 30 s per person; the engine enforces the same window. */
const NUDGE_MS = 30_000;
/** Hand-made display face (Mali) for titles; body text stays DM Sans. */
const DISPLAY = { fontFamily: 'var(--font-sans), sans-serif', letterSpacing: '-0.03em', fontWeight: 600 } as const;
/** Bubbles from the same person within this window sit together with tight spacing. */
const GROUP_MS = 3 * 60_000;

export function LanApp() {
  return <AstryxRoot><LanAppInner /></AstryxRoot>;
}

function LanAppInner() {
  const lan = useLan();
  const [tab, setTab] = useState<Tab>('chats');
  const [openId, setOpenId] = useState<string | null>(null);
  const [legal, setLegal] = useState<LegalKind | null>(null);
  const [intro, setIntro] = useState(true);
  const [setupName, setSetupName] = useState('');
  const [setupFace, setSetupFace] = useState<string | undefined>(undefined);
  const [askPerm, setAskPerm] = useState(false);
  const [needLan, setNeedLan] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const lanRef = useRef(lan);
  lanRef.current = lan;
  const [settings, setSettings] = useState<LanSettings | null>(null);
  const [background, setBackground] = useState<ChatBackground>('plain');
  const [peerBackgrounds, setPeerBackgrounds] = useState<Record<string, ChatBackground>>({});
  const [nudgedAt, setNudgedAt] = useState<Record<string, number>>({});
  const [calling, setCalling] = useState<{ peerId: string; name: string } | null>(null);

  useEffect(() => {
    try { const saved = localStorage.getItem(BG_KEY); if (isBackground(saved)) setBackground(saved); } catch { /* ignore */ }
    try {
      const saved = JSON.parse(localStorage.getItem(PEER_BG_KEY) || '{}') as Record<string, unknown>;
      setPeerBackgrounds(Object.fromEntries(Object.entries(saved).filter(([, id]) => isBackground(id))) as Record<string, ChatBackground>);
    } catch { /* ignore */ }
  }, []);
  useEffect(() => { if (lan.started) void lan.settings().then(next => { if (next) setSettings(next); }); }, [lan.started]); // eslint-disable-line react-hooks/exhaustive-deps

  function chooseBackground(id: ChatBackground) {
    setBackground(id);
    try { localStorage.setItem(BG_KEY, id); } catch { /* ignore */ }
  }
  /** One chat's own background; null goes back to the default from Settings. */
  function choosePeerBackground(peerId: string, id: ChatBackground | null) {
    setPeerBackgrounds(prev => {
      const next = { ...prev };
      if (id) next[peerId] = id; else delete next[peerId];
      try { localStorage.setItem(PEER_BG_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }
  async function chooseSound(sound: string) {
    setSettings(prev => prev ? { ...prev, sound } : prev);
    try { await lan.setSound(sound); } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not change the sound'); }
  }
  async function toggleAlerts(on: boolean) {
    setSettings(prev => prev ? { ...prev, alerts: on } : prev);
    try { await lan.setAlerts(on); } catch { toast.error('Could not save'); }
  }
  async function togglePeerAlerts(peerId: string, on: boolean) {
    setSettings(prev => prev ? { ...prev, alertsOff: on ? prev.alertsOff.filter(id => id !== peerId) : [...prev.alertsOff.filter(id => id !== peerId), peerId] } : prev);
    try { await lan.setPeerAlerts(peerId, on); } catch { toast.error('Could not save'); }
  }
  async function sendNudge(peer: LanPeer) {
    try {
      await lan.nudge(peer.id);
      setNudgedAt(prev => ({ ...prev, [peer.id]: Date.now() }));
      navigator.vibrate?.(20);
      toast(`Alert sent to ${peer.name}`, { icon: '🔔' });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send the alert');
    }
  }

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
  useEffect(() => { if (lan.me?.avatar) setSetupFace(lan.me.avatar); }, [lan.me?.avatar]);
  useEffect(() => { void lanRef.current.watch(openId).catch(() => undefined); }, [openId]);

  useEffect(() => {
    return lan.subscribe(event => {
      if (event.type === 'open' && event.peerId) {
        setTab('chats');
        setOpenId(event.peerId);
        return;
      }
      if (event.type === 'file-failed') { toast.error(event.text || 'Could not send the file'); return; }
      if (event.type === 'nudge' && event.peerId) { setCalling({ peerId: event.peerId, name: event.name || 'Someone' }); return; }
      if (event.type === 'nudge-ack' && event.state === 'off') { toast(`${event.name || 'They'} turned alerts off`, { description: 'Your message still arrives as usual.' }); return; }
      // The phone app plays the chosen tone natively; the browser preview uses Web Audio.
      if ((event.type === 'chat' || event.type === 'file') && !event.mine && event.peerId && event.peerId !== openId && !lanRef.current.isNative()) playReceivedSound();
    });
  }, [lan.subscribe, openId]);

  // Android back: close the top sheet or tapback first, then step back through the app.
  const backState = useRef({ legal, openId, tab });
  backState.current = { legal, openId, tab };
  useEffect(() => {
    let remove: (() => void) | undefined;
    let live = true;
    void import('@capacitor/app').then(({ App }) => App.addListener('backButton', () => {
      const sheet = [...document.querySelectorAll('dialog[open]')].pop();
      if (sheet) { sheet.dispatchEvent(new Event('cancel', { cancelable: true })); return; }
      if (document.querySelector('[aria-label="Message actions"]')) { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return; }
      const now = backState.current;
      if (now.legal) { setLegal(null); return; }
      if (now.openId) { setOpenId(null); return; }
      if (now.tab !== 'chats') { setTab('chats'); return; }
      void App.minimizeApp();
    })).then(handle => { if (live) remove = () => void handle.remove(); else void handle.remove(); }).catch(() => undefined);
    return () => { live = false; remove?.(); };
  }, []);

  async function acceptIntro() {
    const next = setupName.trim();
    if (next && next !== lan.me?.name) {
      try { await lan.rename(next); } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not save the name'); return; }
    }
    if (setupFace && setupFace !== lan.me?.avatar) void lan.sendAvatar(setupFace).catch(() => undefined);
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
    <div data-ready={lan.ready ? 'true' : 'false'} data-screen={screen} className="nx-paper flex h-[100dvh] flex-col" style={{ color: 'var(--ink)' }}>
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
            onSend={(text, reply) => { playSentSound(); void lan.sendChat(openPeer.id, text, reply).catch(err => toast.error(err instanceof Error ? err.message : 'Send failed')); }}
            onTyping={on => void lan.sendTyping(openPeer.id, on).catch(() => undefined)}
            onFile={(file, ms) => { void lan.sendFile(openPeer.id, file, ms).catch(err => toast.error(err instanceof Error ? err.message : 'Send failed')); }}
            onCancel={id => lan.cancelTransfer(id)}
            onRetry={id => void lan.retryMessage(openPeer.id, id).catch(() => undefined)}
            onReact={(id, emoji) => void lan.sendReact(openPeer.id, id, emoji).catch(err => toast.error(err instanceof Error ? err.message : 'Could not react'))}
            onOpenFile={openFile}
            myId={lan.me?.id || ''}
            onNudge={() => void sendNudge(openPeer)}
            nudgeWait={Math.max(0, Math.ceil(((nudgedAt[openPeer.id] || 0) + NUDGE_MS - now) / 1000))}
            peerAlerts={!settings?.alertsOff.includes(openPeer.id)}
            onPeerAlerts={on => void togglePeerAlerts(openPeer.id, on)}
            background={peerBackgrounds[openPeer.id] || background}
            ownBackground={!!peerBackgrounds[openPeer.id]}
            defaultBackground={background}
            onBackground={id => choosePeerBackground(openPeer.id, id)}
            onDefaultBackground={chooseBackground}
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
              try { await lan.rename(name); toast('Name updated on this Wi‑Fi'); }
              catch (err) { toast.error(err instanceof Error ? err.message : 'Could not rename'); }
            }}
            onAbout={about => lan.sendAbout(about).catch(err => toast.error(err instanceof Error ? err.message : 'Could not save'))}
            onAvatar={key => void lan.sendAvatar(key).catch(err => toast.error(err instanceof Error ? err.message : 'Could not save'))}
            onOpen={setLegal}
            settings={settings}
            onSound={sound => void chooseSound(sound)}
            onPreviewSound={sound => void lan.previewSound(sound).catch(() => undefined)}
            onAlerts={on => void toggleAlerts(on)}
            background={background}
            onBackground={chooseBackground}
            onErase={() => lan.eraseLocal().then(() => toast('Deleted on this phone')).catch(err => toast.error(err instanceof Error ? err.message : 'Could not delete'))}
          />
        ) : tab === 'files' ? (
          <FilesView messages={lan.messages} peers={lan.peers} transfers={Object.values(lan.transfers)} now={now} onCancel={id => lan.cancelTransfer(id)} onOpen={id => { setTab('chats'); setOpenId(id); }} onOpenFile={openFile} />
        ) : (
          <ChatList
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
          <nav className="nx-tabbar relative grid grid-cols-3" style={{ background: 'rgba(255,255,255,0.94)', backdropFilter: 'blur(20px)', paddingBottom: 'var(--safe-bottom)' }}>
            <span className="pointer-events-none absolute left-0 top-0 h-px w-full" style={{ background: 'var(--line)' }} aria-hidden />
            <TabButton active={tab === 'chats'} label="Chats" onClick={() => setTab('chats')} icon="chats" badge={totalUnread(lan.messages)} />
            <TabButton active={tab === 'files'} label="Files" onClick={() => setTab('files')} icon="files" />
            <TabButton active={tab === 'you'} label="You" onClick={() => setTab('you')} icon="you" />
          </nav>
        )}
      </div>
      {legal && <InAppLegal title={LEGAL[legal].title} sections={LEGAL[legal].sections} onBack={() => setLegal(null)} />}
      <AlertSheet
        call={calling}
        peer={lan.peers.find(peer => peer.id === calling?.peerId)}
        onDismiss={() => { if (calling) void lan.dismissAlert(calling.peerId).catch(() => undefined); setCalling(null); }}
        onReply={() => { if (!calling) return; void lan.dismissAlert(calling.peerId).catch(() => undefined); setLegal(null); setTab('chats'); setOpenId(calling.peerId); setCalling(null); }}
      />
      {intro && !legal && (
        <IntroSheet name={setupName} seed={lan.me?.id || 'nexus'} avatar={setupFace} onName={setSetupName} onAvatar={setSetupFace} onContinue={() => void acceptIntro()} />
      )}
    </div>
  );
}

/* ── Shared bits ────────────────────────────────────────────────────────── */

/** A tiny live preview of a chat background with two bubbles. */
function BackgroundThumb({ id, selected, label, onClick, width, height = 132 }: { id: ChatBackground; selected: boolean; label: string; onClick: () => void; width?: number; height?: number }) {
  return (
    <button type="button" role="radio" aria-checked={selected} aria-label={label} onClick={onClick} className="nexus-press flex min-w-0 shrink-0 flex-col items-center gap-1.5" style={{ width }}>
      <span className="relative flex w-full flex-col justify-end gap-1 overflow-hidden rounded-[18px] p-2 transition-shadow duration-200"
        style={{ height, ...chatBackgroundStyle(id), backgroundAttachment: 'scroll', boxShadow: selected ? '0 0 0 2.5px var(--accent)' : 'inset 0 0 0 1px var(--line)' }}>
        <span className="self-start rounded-[10px] px-2 py-0.5 text-[10px]" style={{ background: 'var(--theirs)', color: 'var(--ink)' }}>yo!</span>
        <span className="self-end rounded-[10px] px-2 py-0.5 text-[10px]" style={{ background: 'var(--mine)', color: '#fff' }}>omw ⚡</span>
        {selected && <span className="nexus-pop absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full" style={{ background: 'var(--accent)', color: '#fff' }}><Icon name="checkmark" size={13} /></span>}
      </span>
      <span className="max-w-full truncate text-[12px] font-medium" style={{ color: selected ? 'var(--accent)' : 'var(--ink-soft)' }}>{label}</span>
    </button>
  );
}

/** Compact in-chat picker: tap a thumbnail and the chat behind changes instantly. */
function BackgroundSheet({ open, onClose, name, value, own, fallback, onPick, onMakeDefault }: {
  open: boolean; onClose: () => void; name: string; value: ChatBackground; own: boolean; fallback: ChatBackground;
  onPick: (id: ChatBackground | null) => void; onMakeDefault: (id: ChatBackground) => void;
}) {
  const fallbackLabel = CHAT_BACKGROUNDS.find(item => item.id === fallback)?.label || 'White';
  return (
    <Sheet open={open} onClose={onClose} label="Chat background">
      <div className="px-2 pt-1">
        <p className="text-[20px] leading-tight" style={DISPLAY}>Pick a vibe</p>
        <p className="mt-0.5 text-[13px]" style={{ color: 'var(--ink-faint)' }}>Just for your chat with {name}. Tap to try it on. Default: {fallbackLabel}.</p>
      </div>
      <div className="-mx-3 mt-3 flex gap-2.5 overflow-x-auto px-5 pb-1" role="radiogroup" aria-label="Chat background">
        {CHAT_BACKGROUNDS.map(item => <BackgroundThumb key={item.id} id={item.id} label={item.label} selected={value === item.id} onClick={() => onPick(item.id)} width={92} />)}
      </div>
      <div className="mt-3 flex items-center gap-2 px-1">
        <button type="button" disabled={!own} onClick={() => onPick(null)} className="nx-btn nx-btn-secondary nx-btn-sm flex-1 whitespace-nowrap">Use default</button>
        <button type="button" disabled={own ? value === fallback : true} onClick={() => { onMakeDefault(value); onPick(null); toast('Set as the default for every chat'); }} className="nx-btn nx-btn-ghost nx-btn-sm flex-1 whitespace-nowrap">Make default</button>
      </div>
    </Sheet>
  );
}

function LargeTitle({ title, trailing }: { title: string; trailing?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3 px-5" style={{ paddingTop: 'calc(var(--safe-top) + 18px)' }}>
      <div>
        <h1 className="text-[34px] leading-[1.05]" style={{ ...DISPLAY, color: 'var(--ink)', letterSpacing: '-0.04em' }}>{title}</h1>
      </div>
      {trailing}
    </div>
  );
}

function RoundButton({ icon, label, onClick, active }: { icon: IconName; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="nexus-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ background: active ? 'var(--mine)' : 'var(--fill)', color: active ? 'var(--accent)' : 'var(--ink)' }}>
      <Icon name={icon} size={20} />
    </button>
  );
}

function SearchField({ value, onChange, label, autoFocus, placeholder = 'Search' }: { value: string; onChange: (v: string) => void; label: string; autoFocus?: boolean; placeholder?: string }) {
  return (
    <label className="flex h-11 items-center gap-2 rounded-full bg-[#f4f4f4] pl-4 pr-1 transition-colors duration-150 focus-within:bg-[#ececec]">
      <Icon name="search" size={18} style={{ color: 'var(--ink-faint)' }} />
      <input value={value} autoFocus={autoFocus} onChange={event => onChange(event.target.value)} placeholder={placeholder} aria-label={label} enterKeyHint="search"
        className="nx-hand-ph h-full min-w-0 flex-1 bg-transparent text-[16px]" />
      {value && <button type="button" aria-label="Clear search" onClick={() => onChange('')} className="nexus-pop flex h-10 w-10 items-center justify-center rounded-full active:scale-90" style={{ color: 'var(--ink-faint)' }}><Icon name="close-circle" size={22} /></button>}
    </label>
  );
}

/* ── Chats list ─────────────────────────────────────────────────────────── */

function ChatList({
  ready, onlineCount, peers, messages, typing, now, onOpen, askPerm, onAllow, needLan,
}: {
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
  const [pins, setPins] = useState<string[]>([]);
  useEffect(() => { try { setPins(JSON.parse(localStorage.getItem(PIN_KEY) || '[]')); } catch { /* storage blocked */ } }, []);
  const [pinMenu, setPinMenu] = useState<LanPeer | null>(null);
  const press = useLongPress<LanPeer>(peer => setPinMenu(peer));
  const togglePin = (id: string) => {
    setPins(prev => {
      const next = prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id].slice(-6);
      try { localStorage.setItem(PIN_KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
      return next;
    });
  };
  const pinTip = useTip('pin', peers.length > 0);
  const pinned = pins.map(id => peers.find(peer => peer.id === id)).filter((peer): peer is LanPeer => !!peer);
  const unreadTotal = peers.filter(peer => unreadOf(messages[peer.id]) > 0).length;
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return peers
      .filter(peer => !q || peer.name.toLowerCase().includes(q) || !!matchOf(messages[peer.id], q))
      .filter(peer => filter === 'all' || unreadOf(messages[peer.id]) > 0)
      .filter(peer => !!q || filter === 'unread' || !pins.includes(peer.id))
      .sort((a, b) => {
        const ao = isOnline(a) ? 1 : 0;
        const bo = isOnline(b) ? 1 : 0;
        if (ao !== bo) return bo - ao;
        return (lastOf(messages[b.id])?.ts || b.seen || 0) - (lastOf(messages[a.id])?.ts || a.seen || 0);
      });
  }, [peers, messages, query, filter, pins]);

  return (
    <div className="flex-1 overflow-y-auto">
      <LargeTitle title="Chats" trailing={<WifiPill ready={ready} count={onlineCount} />} />
      <div className="px-5 pt-3">
        <SearchField value={query} onChange={setQuery} label="Search chats and messages" placeholder="Search chats & messages" />
        <div className="mt-3">
          <SegmentedControl value={filter} onChange={value => setFilter(value as 'all' | 'unread')} label="Show" size="md" layout="fill">
            <SegmentedControlItem value="all" label="All" />
            <SegmentedControlItem value="unread" label={unreadTotal ? `Unread ${unreadTotal}` : 'Unread'} />
          </SegmentedControl>
        </div>
        {askPerm && (
          <div className="nexus-rise mt-3 flex items-center gap-3 rounded-[24px] px-4 py-3" style={{ background: 'var(--card)' }}>
            <Icon name={needLan ? 'wifi' : 'sparkles'} size={22} style={{ color: 'var(--accent)' }} />
            <span className="nx-mono flex-1 text-[13px] leading-snug">{needLan ? 'Allow Nearby devices so NexusGo can find family on this Wi‑Fi.' : 'Allow alerts so you know when family writes.'}</span>
            <button type="button" onClick={onAllow} className="nx-btn nx-btn-primary nx-btn-sm shrink-0">Allow</button>
          </div>
        )}
      </div>
      {pinned.length > 0 && !query.trim() && filter === 'all' && (
        <div className="nexus-rise flex flex-wrap justify-center gap-y-4 px-3 pb-2 pt-5" role="list" aria-label="Pinned">
          {pinned.map(peer => {
            const unread = unreadOf(messages[peer.id]);
            const typingNow = isTyping(typing[peer.id], now);
            return (
              <button key={peer.id} type="button" role="listitem" {...press(peer)} onClick={() => press.clicked() && onOpen(peer.id)}
                className="nexus-press flex w-1/3 min-w-0 flex-col items-center gap-1.5 px-1" aria-label={`${peer.name}, pinned${unread ? `, ${unread} unread` : ''}`}>
                <span className="relative">
                  <Avatar seed={peer.id} choice={peer.avatar} size={76} online={isOnline(peer)} />
                  {unread > 0 && <span className="nexus-pop absolute -left-0.5 top-0.5 h-4 w-4 rounded-full" style={{ background: 'var(--accent)', boxShadow: '0 0 0 2.5px var(--bg)' }} />}
                  {typingNow && <span className="nexus-pop absolute -right-2 -top-1 flex h-6 items-center gap-0.5 rounded-full px-2" style={{ background: 'var(--theirs)', boxShadow: '0 0 0 2px var(--bg)' }}>
                    <span className="nexus-dot h-1.5 w-1.5 rounded-full" style={{ background: 'var(--faint)' }} />
                    <span className="nexus-dot h-1.5 w-1.5 rounded-full" style={{ background: 'var(--faint)', animationDelay: '0.15s' }} />
                    <span className="nexus-dot h-1.5 w-1.5 rounded-full" style={{ background: 'var(--faint)', animationDelay: '0.3s' }} />
                  </span>}
                </span>
                <span className="max-w-full truncate text-[13px] leading-none" style={{ ...DISPLAY, color: 'var(--ink)' }}>{peer.name}</span>
              </button>
            );
          })}
        </div>
      )}
      <Sheet open={!!pinMenu} onClose={() => setPinMenu(null)} label={pinMenu ? pinMenu.name : 'Chat'}>
        {pinMenu && (
          <>
            <div className="flex flex-col items-center pb-1 pt-1">
              <Avatar seed={pinMenu.id} choice={pinMenu.avatar} size={64} />
              <p className="mt-2 text-[22px] leading-none" style={DISPLAY}>{pinMenu.name}</p>
            </div>
            <SheetGroup>
              <SheetAction icon="pin" label={pins.includes(pinMenu.id) ? 'Unpin' : 'Pin to top'} onClick={() => { togglePin(pinMenu.id); setPinMenu(null); }} />
              <SheetAction icon="chatbubble" label="Open chat" last onClick={() => { const id = pinMenu.id; setPinMenu(null); onOpen(id); }} />
            </SheetGroup>
          </>
        )}
      </Sheet>
      <CoachMark open={pinTip.show && !pinMenu} onDone={pinTip.done} title="Pin your favourites"
        body="Hold a chat to pin the people you talk to most. They stay at the top, big and easy to tap."
        art={<PinArt peers={peers} />} />
      <div className={`mx-4 mt-4 mb-4 ${rows.length && peers.length ? 'nx-card overflow-hidden' : ''}`}>
        {peers.length === 0 ? (
          <div className="nexus-rise mt-3 relative flex flex-col items-center px-8 pb-8 pt-6 text-center">
            <HeroArt pose="fist" size={150} label="A hero waiting for the squad" />
            <p className="mt-3 text-[24px] leading-[1.15]" style={DISPLAY}>Your squad isn’t here yet</p>
            <p className="mt-2 max-w-[290px] text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>Open NexusGo on another phone on this Wi‑Fi and they pop up here. No sign-up, no numbers.</p>
          </div>
        ) : rows.length === 0 ? (
          <div className="nexus-rise flex flex-col items-center px-5 pt-10 text-center">
            <Icon name={filter === 'unread' ? 'checkmark-done' : 'search'} size={28} style={{ color: 'var(--accent)' }} />
            <p className="mt-2 text-[17px]" style={DISPLAY}>{filter === 'unread' ? 'All caught up' : `No hits for “${query.trim()}”`}</p>
            <p className="mt-1 text-[13px]" style={{ color: 'var(--ink-faint)' }}>{filter === 'unread' ? 'Nothing new. Hero rest unlocked.' : 'Try a name or another word.'}</p>
          </div>
        ) : rows.map((peer, index) => {
          const last = lastOf(messages[peer.id]);
          const unread = unreadOf(messages[peer.id]);
          const online = isOnline(peer);
          const typingNow = isTyping(typing[peer.id], now);
          const q = query.trim().toLowerCase();
          const hit = q && !peer.name.toLowerCase().includes(q) ? matchOf(messages[peer.id], q) : undefined;
          return (
            <button key={peer.id} type="button" {...press(peer)} onClick={() => press.clicked() && onOpen(peer.id)} className="flex w-full items-center gap-3 pl-4 text-left active:bg-[var(--wash)]">
              <Avatar seed={peer.id} choice={peer.avatar} size={54} online={online} />
              <span className={`min-w-0 flex-1 py-3.5 pr-4 ${index < rows.length - 1 ? 'border-b' : ''}`} style={{ borderColor: 'var(--line)' }}>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-[17px] leading-tight" style={DISPLAY}>{peer.name}</span>
                  <span className="nx-mono shrink-0 text-[12px]" style={{ color: unread ? 'var(--ink)' : 'var(--ink-faint)' }}>{last ? when(last.ts, now) : ''}</span>
                </span>
                <span className="mt-0.5 flex items-center justify-between gap-3">
                  <span className="nx-mono flex min-w-0 items-center gap-1 text-[13px]" style={{ color: typingNow ? 'var(--ink)' : 'var(--ink-soft)' }}>
                    {!typingNow && last?.mine && <Ticks state={last.receipt || 'sent'} compact />}
                    <span className="truncate">{typingNow ? 'typing…' : hit ? <Highlight text={hit.text || hit.file?.name || ''} query={query.trim()} /> : previewOf(last, online, peer)}</span>
                  </span>
                  {unread > 0 && <span className="nexus-pop flex h-[22px] min-w-[22px] shrink-0 items-center justify-center rounded-full px-1.5 text-[13px] font-semibold" style={{ background: 'var(--accent)', color: '#ffffff' }}>{unread > 99 ? '99+' : unread}</span>}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const PIN_KEY = 'nexus.pinned.v1';

/** Hold to open a menu; a normal tap still works. */
function useLongPress<T>(onHold: (item: T) => void) {
  const timer = useRef<number | undefined>(undefined);
  const held = useRef(false);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const bind = (item: T) => ({
    onPointerDown: (event: React.PointerEvent) => {
      held.current = false;
      origin.current = { x: event.clientX, y: event.clientY };
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => { held.current = true; navigator.vibrate?.(12); onHold(item); }, 450);
    },
    onPointerMove: (event: React.PointerEvent) => {
      const o = origin.current;
      if (o && Math.hypot(event.clientX - o.x, event.clientY - o.y) > 10) window.clearTimeout(timer.current);
    },
    onPointerUp: () => window.clearTimeout(timer.current),
    onPointerCancel: () => window.clearTimeout(timer.current),
    onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
  });
  /** True for a real tap, false right after a hold. */
  bind.clicked = () => { const ok = !held.current; held.current = false; return ok; };
  return bind;
}

function ReactArt() {
  return (
    <div className="flex w-full max-w-[260px] flex-col gap-2">
      <div className="flex items-end gap-2">
        <Illustration index={2} size={44} />
        <span className="relative rounded-[18px] px-3.5 py-2 text-[16px]" style={{ background: 'var(--surface)' }}>
          Dinner is ready!
          <span className="absolute -right-3 -top-3 flex h-8 w-8 items-center justify-center rounded-full" style={{ background: 'var(--surface)', boxShadow: '0 1px 3px rgba(27,27,31,0.16)' }}><Sticker emoji="❤️" size={24} /></span>
        </span>
      </div>
      <div className="ml-12 flex gap-1 self-start rounded-full px-2 py-1" style={{ background: 'var(--surface)', boxShadow: 'var(--shadow)' }}>
        {REACTIONS.slice(0, 5).map(emoji => <span key={emoji} className="flex h-8 w-8 items-center justify-center"><Sticker emoji={emoji} size={26} /></span>)}
      </div>
    </div>
  );
}

function PinArt({ peers }: { peers: LanPeer[] }) {
  const people = peers.slice(0, 3);
  const faces = people.length ? people.map(peer => ({ key: peer.id, seed: peer.id, choice: peer.avatar, name: peer.name }))
    : [{ key: 'a', seed: 'a', choice: 'c0.peach', name: 'Mochi' }, { key: 'b', seed: 'b', choice: 'c2.lilac', name: 'Neko' }, { key: 'c', seed: 'c', choice: 'c11.mint', name: 'Kaeru' }];
  return (
    <div className="flex items-end justify-center gap-5">
      {faces.map((face, index) => (
        <div key={face.key} className="flex flex-col items-center gap-1.5" style={{ transform: index === 1 ? 'translateY(-6px)' : undefined }}>
          <Avatar seed={face.seed} choice={face.choice} size={index === 1 ? 72 : 60} />
          <span className="text-[12px] font-medium" style={{ color: 'var(--muted)' }}>{face.name}</span>
        </div>
      ))}
    </div>
  );
}

function WifiPill({ ready, count }: { ready: boolean; count: number }) {
  const label = !ready ? 'Scanning…' : count === 0 ? 'Just you' : `${count} online`;
  return (
    <span className="nx-chip mb-3 flex shrink-0 items-center gap-1.5" aria-label={`Connected phones: ${count}`}>
      <span className={`h-2 w-2 rounded-full ${!ready ? 'nexus-dot' : ''}`} style={{ background: count ? 'var(--online)' : 'var(--ink-faint)' }} />
      {label}
    </span>
  );
}

/* ── Chat ───────────────────────────────────────────────────────────────── */

function ChatView({
  peer, messages, typing, transfers, waiting, now, onBack, onSend, onTyping, onFile, onCancel, onDelete, onRetry, onReact, onOpenFile, onPick, myId, onBlock,
  onNudge, nudgeWait, peerAlerts, onPeerAlerts, background, ownBackground, defaultBackground, onBackground, onDefaultBackground,
}: {
  ownBackground: boolean;
  defaultBackground: ChatBackground;
  onBackground: (id: ChatBackground | null) => void;
  onDefaultBackground: (id: ChatBackground) => void;
  onNudge: () => void;
  nudgeWait: number;
  peerAlerts: boolean;
  onPeerAlerts: (on: boolean) => void;
  background: ChatBackground;
  peer: LanPeer;
  messages: LanMessage[];
  typing: boolean;
  transfers: LanTransfer[];
  waiting: { name: string }[];
  now: number;
  onBack: () => void;
  onSend: (text: string, reply?: LanReply) => void;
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
  const [peerMenu, setPeerMenu] = useState<'menu' | 'confirm' | 'background' | null>(null);
  const bgHold = useRef<number | undefined>(undefined);
  const [attach, setAttach] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const reportHref = `mailto:${CONTACT}?subject=${encodeURIComponent('NexusGo report')}&body=${encodeURIComponent(`Reported device id: ${peer.id}\nReported name: ${peer.name}\nMy device id: ${myId}\n\nWhat happened:\n`)}`;
  const [text, setText] = useState('');
  const [menu, setMenuState] = useState<{ msg: LanMessage; rect: DOMRect } | null>(null);
  const [info, setInfo] = useState<LanMessage | null>(null);
  const [replyTo, setReplyTo] = useState<LanMessage | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<LanMessage | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** Opens the tapback overlay for the bubble under the finger. */
  const setMenu = (msg: LanMessage | null) => {
    if (!msg) { setMenuState(null); return; }
    const node = scroller.current?.querySelector<HTMLElement>(`[data-bubble="${CSS.escape(msg.id)}"]`);
    const rect = node?.getBoundingClientRect();
    if (rect) setMenuState({ msg, rect });
  };
  function jumpTo(id: string) {
    const node = scroller.current?.querySelector<HTMLElement>(`[data-msg="${CSS.escape(id)}"]`);
    if (!node) { toast('That message is no longer here'); return; }
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    node.animate([{ filter: 'brightness(0.86)' }, { filter: 'none' }], { duration: 900, easing: 'ease-out' });
  }
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [atBottom, setAtBottom] = useState(true);
  const [unseen, setUnseen] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const recTimer = useRef(0);
  const discard = useRef(false);
  const typeTimer = useRef(0);
  const hold = useRef(0);
  const held = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const lastCount = useRef(messages.length);
  const linked = peer.linked;
  const online = isOnline(peer);
  const q = query.trim().toLowerCase();
  const shown = q ? messages.filter(msg => (msg.text || msg.file?.name || '').toLowerCase().includes(q)) : messages;

  function toBottom(smooth: boolean) {
    const node = scroller.current;
    if (node) node.scrollTo({ top: node.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }

  // Open at the newest message; then follow new ones only when already at the bottom.
  useLayoutEffect(() => { toBottom(false); }, []);
  useEffect(() => {
    const added = messages.length - lastCount.current;
    lastCount.current = messages.length;
    const mineLast = messages[messages.length - 1]?.mine;
    if (atBottom || mineLast) { requestAnimationFrame(() => toBottom(true)); setUnseen(0); }
    else if (added > 0) setUnseen(count => count + added);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, transfers.length, typing]);

  function onScroll() {
    const node = scroller.current;
    if (!node) return;
    const bottom = node.scrollHeight - node.scrollTop - node.clientHeight < 80;
    setAtBottom(bottom);
    if (bottom) setUnseen(0);
  }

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

  function pick(kind: 'any' | 'media') {
    setAttach(false);
    if (onPick) onPick(kind);
    else (kind === 'media' ? photoRef : fileRef).current?.click();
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
      toast.error(err instanceof Error && err.name === 'NotAllowedError' ? 'Allow the microphone to record' : 'Microphone is unavailable');
    }
  }

  function submit() {
    const value = text.trim();
    if (!value) return;
    setText('');
    onTyping(false);
    const reply = replyTo ? { id: replyTo.id, text: snippetOf(replyTo), from: replyTo.mine ? myId : peer.id } : undefined;
    setReplyTo(null);
    onSend(value, reply);
  }

  const reactTip = useTip('react', shown.some(item => !item.mine && item.kind !== 'system'));
  const status = typing ? 'typing…' : linked ? 'Online' : online ? 'Connecting…' : `Offline · ${ago(peer.seen, now).toLowerCase()}`;
  const hasText = !!text.trim();

  return (
    <>
      <header className="relative z-10 grid grid-cols-[132px_1fr_132px] items-center px-1 pb-1.5" style={{ paddingTop: 'calc(var(--safe-top) + 4px)', background: 'var(--bar)', backdropFilter: 'blur(20px)', boxShadow: 'none' }}>
        <button type="button" aria-label="Back" onClick={onBack} className="nexus-press flex h-11 w-11 items-center justify-center rounded-full" style={{ color: 'var(--accent)' }}>
          <Icon name="chevron-back" size={28} />
        </button>
        <button type="button" aria-label={`${peer.name}, contact info`} onClick={() => setPeerMenu('menu')} className="nexus-press mx-auto flex min-w-0 max-w-full flex-col items-center rounded-2xl px-3 py-0.5">
          <Avatar seed={peer.id} choice={peer.avatar} size={44} online={online} />
          <span className="mt-1 flex max-w-full items-center gap-0.5 text-[16px] leading-none" style={DISPLAY}>
            <span className="truncate">{peer.name}</span>
            <Icon name="chevron-forward" size={11} style={{ color: 'var(--faint)' }} />
          </span>
          <span className="nx-mono truncate text-[11px] leading-tight" style={{ color: typing ? 'var(--accent)' : linked ? 'var(--ok-ink)' : 'var(--faint)' }} aria-live="polite">{status}</span>
        </button>
        <div className="flex items-center justify-self-end">
          <button type="button" aria-label="Chat background" onClick={() => setPeerMenu('background')}
            className="nexus-press flex h-11 w-11 items-center justify-center rounded-full" style={{ color: 'var(--accent)' }}>
            <Icon name="color-palette" size={22} />
          </button>
          <button type="button" aria-label={nudgeWait > 0 ? `Alert again in ${nudgeWait} seconds` : `Alert ${peer.name}`} disabled={!linked || nudgeWait > 0} onClick={onNudge}
            className="nexus-press relative flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-40" style={{ color: 'var(--accent)' }}>
            <Icon name="notifications" size={22} />
            {nudgeWait > 0 && <span className="absolute bottom-1 right-0.5 rounded-full px-1 text-[10px] font-semibold tabular-nums" style={{ background: 'var(--accent)', color: '#fff' }}>{nudgeWait}</span>}
          </button>
          <button type="button" aria-label="Search in chat" aria-pressed={searching} onClick={() => { setSearching(on => !on); setQuery(''); }}
            className="nexus-press flex h-11 w-11 items-center justify-center rounded-full" style={{ color: 'var(--accent)', background: searching ? 'var(--accent-soft)' : 'transparent' }}>
            <Icon name="search" size={22} />
          </button>
        </div>
        <span className="pointer-events-none absolute bottom-0 left-0 h-px w-full" style={{ background: 'var(--line)' }} aria-hidden />
      </header>
      {searching && (
        <div className="nexus-rise px-3 pb-2 pt-1" style={{ background: 'var(--bar)' }}>
          <SearchField value={query} onChange={setQuery} label="Search messages" placeholder="Search this chat" autoFocus />
          {q && <p className="mt-1 px-1 text-[12px]" style={{ color: 'var(--faint)' }}>{shown.length} {shown.length === 1 ? 'match' : 'matches'}</p>}
        </div>
      )}
      <Sheet open={peerMenu === 'menu'} onClose={() => setPeerMenu(null)} label={`${peer.name} options`}>
        <div className="flex flex-col items-center pb-2 pt-1">
          <Avatar seed={peer.id} choice={peer.avatar} size={64} />
          <p className="mt-2 text-[22px] leading-none" style={DISPLAY}>{peer.name}</p>
          {peer.about && <p className="nx-mono text-[13px]" style={{ color: 'var(--ink-soft)' }}>{peer.about}</p>}
          <p className="nx-mono mt-1 text-[12px]" style={{ color: linked ? 'var(--ok-ink)' : 'var(--ink-faint)' }}>{status}</p>
        </div>
        <div className="mt-1 grid grid-cols-3 gap-2">
          <button type="button" disabled={!linked || nudgeWait > 0} onClick={() => { setPeerMenu(null); onNudge(); }}
            className="nexus-press flex h-[64px] flex-col items-center justify-center gap-0.5 rounded-[18px] text-[13px] font-medium disabled:opacity-40" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <Icon name="notifications" size={22} />{nudgeWait > 0 ? `Alert in ${nudgeWait}s` : 'Alert'}
          </button>
          <button type="button" onClick={() => { setPeerMenu(null); setSearching(true); }}
            className="nexus-press flex h-[64px] flex-col items-center justify-center gap-0.5 rounded-[18px] text-[13px] font-medium" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <Icon name="search" size={22} />Search
          </button>
          <button type="button" onClick={() => setPeerMenu('background')}
            className="nexus-press flex h-[64px] flex-col items-center justify-center gap-0.5 rounded-[18px] text-[13px] font-medium" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <Icon name="color-palette" size={22} />Background
          </button>
        </div>
        <SheetGroup>
          <ToggleRow icon="notifications" label={`Alerts from ${peer.name}`} on={peerAlerts} onChange={onPeerAlerts} last />
        </SheetGroup>
        <SheetGroup>
          <SheetAction icon="ban" label={`Block ${peer.name}`} danger onClick={() => setPeerMenu('confirm')} />
          <SheetAction icon="flag" label={`Report ${peer.name}`} last onClick={() => { setPeerMenu(null); window.location.href = reportHref; }} />
        </SheetGroup>
      </Sheet>
      <Sheet open={peerMenu === 'confirm'} onClose={() => setPeerMenu(null)} label={`Block ${peer.name}`}>
        <p className="px-2 pb-1 pt-2 text-center nx-mono text-[13px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>{peer.name} will be hidden and their messages dropped on this phone. They are not told.</p>
        <SheetGroup>
          <SheetAction icon="ban" label="Block" danger onClick={() => { setPeerMenu(null); onBlock(); }} />
          <SheetAction icon="close" label="Cancel" last onClick={() => setPeerMenu(null)} />
        </SheetGroup>
      </Sheet>
      <BackgroundSheet open={peerMenu === 'background'} onClose={() => setPeerMenu(null)} name={peer.name}
        value={background} own={ownBackground} fallback={defaultBackground} onPick={onBackground} onMakeDefault={onDefaultBackground} />
      <Sheet open={attach} onClose={() => setAttach(false)} label="Send">
        <SheetGroup>
          <SheetAction icon="images" label="Photo or video" onClick={() => pick('media')} />
          <SheetAction icon="document" label="File" last onClick={() => pick('any')} />
        </SheetGroup>
      </Sheet>
      <div ref={scroller} onScroll={onScroll} className="relative flex-1 overflow-y-auto px-3 pb-2 pt-1" style={chatBackgroundStyle(background)}
        onPointerDown={event => {
          // Hold on empty chat space (not a bubble) to change this chat's background.
          if ((event.target as HTMLElement).closest('button,a,[role="link"],[data-bubble]')) return;
          window.clearTimeout(bgHold.current);
          bgHold.current = window.setTimeout(() => { navigator.vibrate?.(10); setPeerMenu('background'); }, 550);
        }}
        onPointerUp={() => window.clearTimeout(bgHold.current)} onPointerCancel={() => window.clearTimeout(bgHold.current)} onPointerMove={() => window.clearTimeout(bgHold.current)}>
        {shown.map((msg, index) => {
          const previous = shown[index - 1];
          const following = shown[index + 1];
          const day = !previous || new Date(previous.ts).toDateString() !== new Date(msg.ts).toDateString();
          const dayPill = day ? <DayPill ts={msg.ts} /> : null;
          if (msg.kind === 'system') {
            return <div key={msg.id}>{dayPill}<p className="my-2 text-center text-[12px]" style={{ color: 'var(--faint)' }}>{msg.text}</p></div>;
          }
          const joinsPrev = !!previous && !day && previous.kind !== 'system' && previous.mine === msg.mine && msg.ts - previous.ts < GROUP_MS;
          const joinsNext = !!following && following.kind !== 'system' && following.mine === msg.mine && following.ts - msg.ts < GROUP_MS
            && new Date(following.ts).toDateString() === new Date(msg.ts).toDateString();
          const tail = !joinsNext;
          const isImage = !!msg.file && msg.file.mime.startsWith('image/') && !!(msg.file.thumb || msg.file.href);
          const isMedia = !!msg.file;
          const jumbo = !msg.file && isEmojiOnly(msg.text || '');
          // Outgoing runs are solid accent; the newest bubble of a run eases to a light tint.
          const solid = msg.mine && !isMedia;
          const theirs = 'var(--theirs)';
          const bg = jumbo ? 'transparent' : solid ? 'var(--mine)' : theirs;
          const ink = solid ? 'var(--mine-ink)' : 'var(--ink)';
          const showMeta = tail || msg.receipt === 'failed' || msg.receipt === 'queued';
          const big = 22;
          const small = 8;
          const radius = msg.mine
            ? { borderTopLeftRadius: big, borderBottomLeftRadius: big, borderTopRightRadius: joinsPrev ? small : big, borderBottomRightRadius: tail ? big : small }
            : { borderTopRightRadius: big, borderBottomRightRadius: big, borderTopLeftRadius: joinsPrev ? small : big, borderBottomLeftRadius: tail ? big : small };
          const reactions = msg.reactions?.length ? groupReactions(msg.reactions) : [];
          return (
            <div key={msg.id}>
              {dayPill}
              <div className={`flex flex-col ${msg.mine ? 'items-end pl-12' : 'items-start pr-12'} ${joinsPrev ? 'mt-[2px]' : 'mt-2.5'} ${reactions.length ? 'pt-4' : ''}`}>
                <div className="relative max-w-full" data-bubble={msg.id} style={{ visibility: menu?.msg.id === msg.id ? 'hidden' : undefined }}>
                  <button
                    type="button"
                    data-msg={msg.id}
                    onContextMenu={event => { event.preventDefault(); setMenu(msg); }}
                    onPointerDown={event => {
                      held.current = false;
                      start.current = { x: event.clientX, y: event.clientY };
                      window.clearTimeout(hold.current);
                      hold.current = window.setTimeout(() => { held.current = true; navigator.vibrate?.(12); setMenu(msg); }, 420);
                    }}
                    onPointerMove={event => {
                      const s = start.current;
                      if (s && Math.hypot(event.clientX - s.x, event.clientY - s.y) > 10) window.clearTimeout(hold.current);
                    }}
                    onPointerUp={() => window.clearTimeout(hold.current)}
                    onPointerCancel={() => window.clearTimeout(hold.current)}
                    onClick={() => tapBubble(msg)}
                    className={`relative block select-none text-left leading-[1.3] transition-[transform,background-color] duration-200 active:scale-[0.98] ${isImage ? 'overflow-hidden p-0' : jumbo ? 'px-0.5 py-0 text-[44px] leading-[1.15]' : 'px-3.5 py-[7px] text-[17px]'}`}
                    style={{ background: isImage ? 'transparent' : bg, color: ink, ...radius }}
                  >
                    {msg.reply && (
                      <span role="link" tabIndex={0} onClick={event => { event.stopPropagation(); jumpTo(msg.reply!.id); }}
                        className="mb-1 block max-w-[260px] rounded-[12px] px-2.5 py-1.5 text-[14px] leading-snug"
                        style={{ background: solid ? 'rgba(255,255,255,0.18)' : 'var(--wash)', borderLeft: `3px solid ${solid ? 'rgba(255,255,255,0.7)' : 'var(--accent)'}` }}>
                        <span className="block text-[12px] font-semibold" style={{ color: solid ? '#ffffff' : 'var(--accent)' }}>{msg.reply.from === myId ? 'You' : peer.name}</span>
                        <span className="line-clamp-2 block" style={{ opacity: 0.85 }}>{msg.reply.text}</span>
                      </span>
                    )}
                    {msg.file
                      ? (msg.file.mime.startsWith('audio/')
                        ? <VoiceNote file={msg.file} mine={msg.mine} />
                        : <FileBody file={msg.file} mine={msg.mine} onOpen={() => onOpenFile(msg.id)} />)
                      : <span className="whitespace-pre-wrap break-words">{msg.text}</span>}
                  </button>
                  
                  {reactions.length > 0 && (
                    <button type="button" onClick={() => setMenu(msg)} aria-label={`Reactions: ${reactions.map(item => item.emoji).join(' ')}`}
                      className={`nexus-pop absolute -top-[20px] flex h-8 min-w-8 items-center justify-center gap-0.5 rounded-full px-1 text-[14px] after:absolute after:-inset-2 after:content-[''] ${msg.mine ? '-left-[18px]' : '-right-[18px]'}`}
                      style={{ background: 'var(--surface)', boxShadow: '0 1px 2px rgba(0,0,0,0.06), 0 4px 14px rgba(0,0,0,0.1), 0 0 0 2px var(--bg)' }}>
                      {reactions.slice(0, 3).map(item => <Sticker key={item.emoji} emoji={item.emoji} size={22} pop />)}
                      {msg.reactions!.length > 1 && <span className="text-[11px] font-semibold" style={{ color: 'var(--muted)' }}>{msg.reactions!.length}</span>}
                    </button>
                  )}
                </div>
                {showMeta && <Meta msg={msg} />}
              </div>
            </div>
          );
        })}
        {typing && !q && (
          <div className="nexus-rise relative mt-2.5 flex justify-start">
            <span className="relative flex h-[36px] items-center gap-1 rounded-[20px] px-4" style={{ background: background === 'plain' ? 'var(--theirs)' : 'var(--surface)' }} aria-label={`${peer.name} is typing`}>
              <span className="nexus-dot h-2 w-2 rounded-full" style={{ background: 'var(--faint)' }} />
              <span className="nexus-dot h-2 w-2 rounded-full" style={{ background: 'var(--faint)', animationDelay: '0.15s' }} />
              <span className="nexus-dot h-2 w-2 rounded-full" style={{ background: 'var(--faint)', animationDelay: '0.3s' }} />
            </span>
          </div>
        )}
        {transfers.map(transfer => (
          <div key={transfer.id} className={`mt-2.5 flex ${transfer.mine ? 'justify-end' : 'justify-start'}`}>
            <TransferCard transfer={transfer} now={now} onCancel={() => onCancel(transfer.id)} />
          </div>
        ))}
        {q && shown.length === 0 && <p className="pt-16 text-center text-[15px]" style={{ color: 'var(--faint)' }}>No hits for “{query.trim()}” in this chat</p>}
        {!q && shown.length === 0 && transfers.length === 0 && !typing && (
          <div className="nexus-rise flex flex-col items-center px-10 pt-[14vh] text-center">
            <HeroArt size={150}><Avatar seed={peer.id} choice={peer.avatar} size={96} /></HeroArt>
            <p className="mt-3 text-[24px] leading-[1.15]" style={DISPLAY}>Say hi to {peer.name}</p>
            <p className="mt-1.5 text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>Messages fly straight across your Wi‑Fi. Nothing is stored online.</p>
            <button type="button" onClick={() => onSend('👋')} className="nx-btn nx-btn-secondary nx-btn-sm mt-4">Send a wave 👋</button>
          </div>
        )}
      </div>
      {!atBottom && (
        <button type="button" aria-label="Scroll to newest" onClick={() => toBottom(true)}
          className="nexus-pop fixed right-4 z-20 flex h-11 w-11 items-center justify-center rounded-full"
          style={{ bottom: 'calc(var(--safe-bottom) + 80px)', background: 'var(--surface)', color: 'var(--ink)', boxShadow: '0 2px 10px rgba(27,27,31,0.16)' }}>
          <Icon name="chevron-down" size={20} />
          {unseen > 0 && <span className="absolute -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-semibold" style={{ background: 'var(--accent)', color: '#fff' }}>{unseen}</span>}
        </button>
      )}
      <CoachMark open={reactTip.show && !menu && !peerMenu && !attach} onDone={reactTip.done} title="Hold to react"
        body="Press and hold any message to react, reply, copy or delete it."
        art={<ReactArt />} />
      {menu && (
        <Tapback
          msg={menu.msg}
          rect={menu.rect}
          mine={menu.msg.mine}
          myReaction={myReaction(menu.msg)}
          onClose={() => setMenu(null)}
          onReact={emoji => { toggleReaction(menu.msg, emoji); navigator.vibrate?.(8); }}
          onReply={() => { setReplyTo(menu.msg); setMenu(null); window.setTimeout(() => inputRef.current?.focus(), 60); }}
          onCopy={menu.msg.text ? () => { void navigator.clipboard?.writeText(menu.msg.text || '').then(() => toast('Copied')).catch(() => undefined); setMenu(null); } : undefined}
          onInfo={() => { setInfo(menu.msg); setMenu(null); }}
          onOpen={menu.msg.file && !menu.msg.mine && menu.msg.file.uri ? () => { onOpenFile(menu.msg.id); setMenu(null); } : undefined}
          onRetry={menu.msg.receipt === 'failed' && menu.msg.text ? () => { onRetry(menu.msg.id); setMenu(null); } : undefined}
          onDelete={() => { const target = menu.msg; setMenu(null); if (target.mine) setConfirmDelete(target); else onDelete(target.id, false); }}
          peerName={peer.name}
          background={background}
        />
      )}
      <Sheet open={!!confirmDelete} onClose={() => setConfirmDelete(null)} label="Delete message">
        <SheetGroup>
          <SheetAction icon="trash" label="Delete for everyone" danger onClick={() => { if (confirmDelete) onDelete(confirmDelete.id, true); setConfirmDelete(null); }} />
          <SheetAction icon="trash" label="Delete for me" danger onClick={() => { if (confirmDelete) onDelete(confirmDelete.id, false); setConfirmDelete(null); }} />
          <SheetAction icon="close" label="Cancel" last onClick={() => setConfirmDelete(null)} />
        </SheetGroup>
      </Sheet>
      <Sheet open={!!info} onClose={() => setInfo(null)} label="Message info">
        {info && <MessageInfo msg={info} peerName={peer.name} />}
      </Sheet>
      {(!linked || waiting.length > 0) && (
        <div className="px-5 pb-1 pt-1 text-center" style={{ color: 'var(--faint)', background: 'var(--chat-bg)' }}>
          {!linked && <p className="text-[12px] leading-snug">{online ? `Connecting to ${peer.name}…` : `${peer.name} is away. Messages send when they’re back.`}</p>}
          {waiting.map(item => <p key={item.name} className="text-[12px] leading-snug">Waiting to send · {item.name}</p>)}
        </div>
      )}
      {replyTo && (
        <div className="nexus-rise flex items-center gap-2 border-t px-3 py-2" style={{ borderColor: 'var(--line)', background: 'var(--bar)' }}>
          <Icon name="arrow-undo" size={18} style={{ color: 'var(--accent)' }} />
          <div className="min-w-0 flex-1 border-l-[3px] pl-2" style={{ borderColor: 'var(--accent)' }}>
            <p className="text-[12px] font-semibold" style={{ color: 'var(--accent)' }}>Replying to {replyTo.mine ? 'yourself' : peer.name}</p>
            <p className="nx-mono truncate text-[13px]" style={{ color: 'var(--ink-soft)' }}>{snippetOf(replyTo)}</p>
          </div>
          <button type="button" aria-label="Cancel reply" onClick={() => setReplyTo(null)} className="nexus-press flex h-11 w-11 items-center justify-center rounded-full" style={{ color: 'var(--faint)' }}><Icon name="close-circle" size={22} /></button>
        </div>
      )}
      <form className="relative flex items-end gap-2 px-2.5 pt-2" style={{ paddingBottom: 'calc(var(--safe-bottom) + 8px)', background: 'var(--bar)', boxShadow: '0 -0.5px 0 var(--line)' }} onSubmit={event => { event.preventDefault(); submit(); }}>
        <input ref={fileRef} type="file" className="hidden" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onFile(file); }} />
        <input ref={photoRef} type="file" accept="image/*,video/*" className="hidden" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onFile(file); }} />
        {recording ? (
          <>
            <button type="button" aria-label="Discard voice note" onClick={() => { discard.current = true; rec.current?.stop(); }} className="nexus-press flex h-11 w-11 shrink-0 items-center justify-center" style={{ color: 'var(--danger)' }}><Icon name="trash" size={22} /></button>
            <div className="flex h-11 flex-1 items-center gap-2 rounded-full px-4 text-[16px]" style={{ background: 'var(--fill)' }}>
              <span className="nexus-dot h-2.5 w-2.5 rounded-full" style={{ background: 'var(--danger)' }} />
              <span className="tabular-nums">{formatVoice(elapsed)}</span>
              <span className="ml-auto text-[14px]" style={{ color: 'var(--faint)' }}>Recording</span>
            </div>
            <button type="button" aria-label="Send voice note" onClick={() => rec.current?.stop()} className="nexus-pop flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--primary)', color: '#ffffff' }}><Icon name="arrow-up" size={22} /></button>
          </>
        ) : (
          <>
            <button type="button" aria-label="Attach a file" onClick={() => setAttach(true)} className="nexus-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}><Icon name="add" size={24} /></button>
            <div className="flex min-h-11 flex-1 items-center rounded-full pl-4 pr-0.5" style={{ background: 'var(--fill)' }}>
              <input ref={inputRef} value={text} onChange={event => changeText(event.target.value)} placeholder="Message…" aria-label="Message" enterKeyHint="send" className="h-11 min-w-0 flex-1 bg-transparent text-[17px]" />
              {!hasText && <button type="button" aria-label="Record a voice note" onClick={() => void startVoice()} className="nexus-press flex h-10 w-10 items-center justify-center rounded-full" style={{ color: 'var(--faint)' }}><Icon name="mic" size={20} /></button>}
            </div>
            <button type="submit" aria-label="Send" disabled={!hasText}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-[opacity,transform] duration-150 active:scale-90"
              style={{ background: 'var(--primary)', color: '#ffffff', opacity: hasText ? 1 : 0.25 }}>
              <Icon name="arrow-up" size={22} />
            </button>
          </>
        )}
      </form>
    </>
  );
}

/** Small curled tail on the last bubble of a group, like iMessage. */
function Tail({ mine, color }: { mine: boolean; color: string }) {
  // Covers the bubble's lower corner and curls out, like iMessage.
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden className="pointer-events-none absolute bottom-0"
      style={{ [mine ? 'right' : 'left']: -6, transform: mine ? undefined : 'scaleX(-1)' }}>
      <path d="M0 0H14V8C14 14 16 18 20 20C14 20 10 19 7 17C5 19 3 20 0 20Z" fill={color} style={{ fill: color }} />
    </svg>
  );
}

function Meta({ msg }: { msg: LanMessage }) {
  return (
    <span className={`nx-mono mt-[4px] inline-flex items-center gap-1 px-1.5 text-[11px] leading-none tabular-nums`} style={{ color: 'var(--ink-faint)' }}>
      {clock(msg.ts)}
      {msg.mine && <Ticks state={msg.receipt || 'sent'} />}
    </span>
  );
}

function DayPill({ ts }: { ts: number }) {
  return (
    <p className="mb-2 mt-5 flex justify-center">
      <span className="nx-chip">{dayLabel(ts)} · {clock(ts)}</span>
    </p>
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
  const [kind, setKind] = useState<'all' | 'media' | 'docs'>('all');
  const all = Object.values(messages).flat().filter(item => item.file).sort((a, b) => b.ts - a.ts);
  const isMedia = (item: LanMessage) => !!item.file && (item.file.mime.startsWith('image/') || item.file.mime.startsWith('video/')) && !!imageSrc(item.file);
  const media = all.filter(isMedia);
  const docs = all.filter(item => !isMedia(item));
  const open = (item: LanMessage) => (!item.mine && item.file?.uri ? onOpenFile(item.id) : onOpen(item.peerId));
  return (
    <div className="flex-1 overflow-y-auto">
      <LargeTitle title="Files" />
      <div className="px-5 pt-3">
        <SegmentedControl value={kind} onChange={value => setKind(value as 'all' | 'media' | 'docs')} label="Show" size="md" layout="fill">
          <SegmentedControlItem value="all" label="All" />
          <SegmentedControlItem value="media" label="Photos" />
          <SegmentedControlItem value="docs" label="Documents" />
        </SegmentedControl>
      </div>
      <div className="space-y-2 px-5 pt-3">
        {transfers.map(transfer => <TransferCard key={transfer.id} transfer={transfer} now={now} onCancel={() => onCancel(transfer.id)} wide />)}
      </div>
      {kind !== 'docs' && media.length > 0 && (
        <>
          {kind === 'all' && <SectionLabel>Photos and videos</SectionLabel>}
          <div className="grid grid-cols-3 gap-2 px-4">
            {media.map(item => (
              <button key={item.id} type="button" onClick={() => open(item)} className="relative aspect-square overflow-hidden rounded-[14px] active:opacity-80" style={{ background: 'var(--fill)' }}>
                <img src={imageSrc(item.file!)} alt={item.file!.name} className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        </>
      )}
      {kind !== 'media' && docs.length > 0 && (
        <>
          {kind === 'all' && <SectionLabel>Documents and voice</SectionLabel>}
          <div className="nx-card mx-4 overflow-hidden rounded-[20px]" style={{ background: 'var(--card)' }}>
            {docs.map((item, index) => {
              const peer = peers.find(person => person.id === item.peerId);
              return (
                <button key={item.id} type="button" onClick={() => open(item)} className={`flex w-full items-center gap-3 px-3 py-2.5 text-left active:bg-[var(--wash)] ${index < docs.length - 1 ? 'border-b' : ''}`} style={{ borderColor: 'var(--line)' }}>
                  <FileTile file={item.file!} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[16px] font-medium">{item.file!.name}</span>
                    <span className="block truncate text-[13px]" style={{ color: 'var(--faint)' }}>{item.mine ? `To ${peer?.name || 'someone'}` : `From ${peer?.name || 'someone'}`} · {formatSize(item.file!.size || 0)} · {when(item.ts, now)}</span>
                  </span>
                  <Icon name={!item.mine && item.file?.uri ? 'open' : 'chatbubble'} size={18} style={{ color: 'var(--faint)' }} />
                </button>
              );
            })}
          </div>
        </>
      )}
      {all.length === 0 && transfers.length === 0 && (
        <div className="nexus-rise mx-4 mt-6 relative flex flex-col items-center px-8 pb-8 pt-4 text-center">
          <HeroArt pose="hips" size={150} label="A hero guarding an empty vault" />
          <p className="mt-3 text-[24px] leading-[1.15]" style={DISPLAY}>Your vault is empty</p>
          <p className="mt-2 max-w-[290px] text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>Photos, voice notes and files you swap land here. Open a chat and tap + to send at full Wi‑Fi speed.</p>
        </div>
      )}
      <div className="h-6" />
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="px-6 pb-2 pt-6 text-[13px] font-medium leading-none" style={{ color: 'var(--ink-faint)' }}>{children}</p>;
}

function TransferCard({ transfer, now, onCancel, wide }: { transfer: LanTransfer; now: number; onCancel: () => void; wide?: boolean }) {
  const pct = transfer.size ? Math.min(100, (transfer.sent / transfer.size) * 100) : 0;
  const seconds = Math.max(0.4, (now - transfer.t0) / 1000);
  const speed = transfer.sent / seconds;
  const left = speed > 0 && transfer.size > transfer.sent ? (transfer.size - transfer.sent) / speed : 0;
  return (
    <div className={`${wide ? 'w-full' : 'w-[78%]'} rounded-[20px] p-3`} style={{ background: transfer.mine ? 'var(--mine)' : 'var(--theirs)' }} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${transfer.mine ? 'Sending' : 'Receiving'} ${transfer.name}`}>
      <div className="flex items-center gap-3">
        <span className="relative flex h-11 w-11 shrink-0 items-center justify-center">
          <svg viewBox="0 0 44 44" className="absolute inset-0" aria-hidden>
            <circle cx="22" cy="22" r="19" fill="#ffffff" />
            <circle cx="22" cy="22" r="19" fill="none" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${(pct / 100) * 119.4} 119.4`} transform="rotate(-90 22 22)" style={{ transition: 'stroke-dasharray 0.3s' }} />
          </svg>
          <Icon name={transfer.mine ? 'arrow-up' : 'download'} size={18} style={{ color: 'var(--ink)', position: 'relative' }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium">{transfer.name}</span>
          <span className="block text-[12px] tabular-nums" style={{ color: 'var(--muted)' }}>{formatSize(transfer.sent)} of {formatSize(transfer.size)} · {formatSize(speed)}/s{left ? ` · ${formatVoice(left * 1000)} left` : ''}</span>
        </span>
        <button type="button" onClick={onCancel} aria-label="Cancel transfer" className="nexus-press -my-1 flex h-11 w-11 items-center justify-center rounded-full" style={{ background: 'rgba(27,27,31,0.06)', color: 'var(--muted)' }}><Icon name="close" size={18} /></button>
      </div>
    </div>
  );
}

/* ── You ────────────────────────────────────────────────────────────────── */

function ProfileView({
  me, onRename, onAbout, onAvatar, onOpen, onErase, settings, onSound, onPreviewSound, onAlerts, background, onBackground,
}: {
  settings: LanSettings | null;
  onSound: (sound: string) => void;
  onPreviewSound: (sound: string) => void;
  onAlerts: (on: boolean) => void;
  background: ChatBackground;
  onBackground: (id: ChatBackground) => void;
  me: { id: string; name: string; about?: string; avatar?: string } | null;
  onRename: (name: string) => Promise<void>;
  onAbout: (about: string) => void;
  onAvatar: (key: string) => void;
  onOpen: (kind: LegalKind) => void;
  onErase: () => void;
}) {
  const [name, setName] = useState(me?.name || '');
  const [about, setAbout] = useState(me?.about || '');
  const [confirm, setConfirm] = useState(false);
  const [picking, setPicking] = useState(false);
  const [face, setFace] = useState<string | undefined>(me?.avatar);
  const [sheet, setSheet] = useState<'sound' | 'background' | null>(null);
  useEffect(() => { setName(me?.name || ''); }, [me?.name]);
  useEffect(() => { setAbout(me?.about || ''); }, [me?.about]);
  useEffect(() => { setFace(me?.avatar); }, [me?.avatar]);
  const dirty = !!name.trim() && name.trim() !== me?.name;
  return (
    <div className="flex-1 overflow-y-auto pb-10" style={{ background: 'var(--bg-grouped)' }}>
      <LargeTitle title="You" />
      <div className="flex flex-col items-center px-5 pt-1">
        <button type="button" onClick={() => setPicking(true)} aria-label="Change your face" className="nexus-press relative">
          <HeroArt size={150}><Avatar seed={me?.id || 'nexus'} choice={face} size={104} /></HeroArt>
          <span className="absolute bottom-5 right-5 flex h-9 w-9 items-center justify-center rounded-full" style={{ background: 'var(--primary)', color: '#fff', boxShadow: '0 0 0 3px var(--bg-grouped)' }}><Icon name="pencil" size={16} /></span>
        </button>
        <p className="-mt-1 text-[28px] leading-none" style={DISPLAY}>{me?.name || '—'}</p>
        <p className="nx-mono mt-1 text-[12px]" style={{ color: 'var(--ink-faint)' }}>No account · lives on this phone</p>
      </div>
      <Group label="Profile">
        <label className="flex min-h-[52px] items-center gap-3 border-b px-4" style={{ borderColor: 'var(--line)' }}>
          <span className="w-16 text-[16px]" style={{ color: 'var(--muted)' }}>Name</span>
          <input value={name} maxLength={24} onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && dirty) void onRename(name.trim()); }} aria-label="Name" className="h-[52px] min-w-0 flex-1 bg-transparent text-[17px]" />
          {dirty && <button type="button" onClick={() => void onRename(name.trim())} className="nexus-pop nx-btn nx-btn-primary nx-btn-sm">Save</button>}
        </label>
        <label className="flex min-h-[52px] items-center gap-3 px-4">
          <span className="w-16 text-[16px]" style={{ color: 'var(--muted)' }}>About</span>
          <input value={about} maxLength={80} onChange={event => setAbout(event.target.value)} onBlur={() => { if (about.trim() !== (me?.about || '')) onAbout(about.trim()); }} placeholder="A line under your name" aria-label="About" className="h-[52px] min-w-0 flex-1 bg-transparent text-[17px]" />
        </label>
      </Group>
      <Group label="Sounds and alerts">
        <Row icon="musical-notes" tint="var(--accent)" label="Message sound" value={settings ? SOUND_LABELS[settings.sound] || settings.sound : 'Phone app only'} onClick={() => settings ? setSheet('sound') : toast('Sounds are set in the phone app')} />
        <ToggleRow icon="notifications" tint="var(--marigold)" label="Allow alerts" on={settings?.alerts ?? true} onChange={onAlerts} disabled={!settings} last />
      </Group>
      <p className="px-8 pt-1.5 text-[13px] leading-snug" style={{ color: 'var(--faint)' }}>An alert rings loudly so you notice, even on silent. It’s not a call. Mute one person from their chat.</p>
      <Group label="Look">
        <Row icon="image" tint="#3fa56b" label="Default background" value={CHAT_BACKGROUNDS.find(item => item.id === background)?.label} onClick={() => setSheet('background')} last />
      </Group>
      <Group label="About NexusGo">
        <Row icon="shield-checkmark" tint="#3fa56b" label="Privacy policy" onClick={() => onOpen('privacy')} />
        <Row icon="document-text" tint="var(--accent)" label="Terms" onClick={() => onOpen('terms')} />
        <Row icon="information-circle" tint="#8d8a98" label="Data on this phone" onClick={() => onOpen('data')} last />
      </Group>
      <Group>
        <button type="button" onClick={() => setConfirm(true)} className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[17px] active:bg-[var(--wash)]" style={{ color: 'var(--danger)' }}>
          <span className="flex h-7 w-7 items-center justify-center rounded-[8px]" style={{ background: 'var(--danger)', color: '#fff' }}><Icon name="trash" size={16} /></span>
          Delete all my data
        </button>
      </Group>
      <p className="mt-6 text-center text-[13px]" style={{ color: 'var(--faint)' }}>NexusGo {APP_VERSION} · <a className="underline" href={`mailto:${CONTACT}`}>{CONTACT}</a></p>
      <Sheet open={picking} onClose={() => { setFace(me?.avatar); setPicking(false); }} label="Change your character">
        <div className="px-2 pt-1">
          <p className="pb-2 text-center text-[20px] leading-none" style={DISPLAY}>Change your character</p>
          <AvatarPicker seed={me?.id || 'nexus'} value={face} onChange={setFace} size={96} />
          <div className="mt-5 grid grid-cols-[auto_1fr] gap-2">
            <button type="button" onClick={() => { setFace(me?.avatar); setPicking(false); }} className="nx-btn nx-btn-ghost">Cancel</button>
            <button type="button" disabled={!face || face === me?.avatar} onClick={() => { if (face) onAvatar(face); setPicking(false); toast('New look saved ✨'); }} className="nx-btn nx-btn-primary w-full">Save</button>
          </div>
        </div>
      </Sheet>
      <Sheet open={sheet === 'sound'} onClose={() => setSheet(null)} label="Message sound">
        <div className="px-2 pb-1 pt-1">
          <p className="text-[20px] leading-tight" style={DISPLAY}>Message sound</p>
          <p className="mt-0.5 text-[13px]" style={{ color: 'var(--ink-faint)' }}>Tap one to hear it. It plays when a message lands.</p>
        </div>
        <SheetGroup>
          {(settings?.sounds || Object.keys(SOUND_LABELS)).map((sound, index, list) => (
            <button key={sound} type="button" role="radio" aria-checked={settings?.sound === sound} onClick={() => { onSound(sound); onPreviewSound(sound); }}
              className={`flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[17px] active:bg-[var(--wash)] ${index < list.length - 1 ? 'border-b' : ''}`} style={{ borderColor: 'var(--line)' }}>
              <Icon name={sound === 'default' ? 'phone-portrait' : 'musical-notes'} size={18} style={{ color: 'var(--accent)' }} />
              <span className="flex-1">{SOUND_LABELS[sound] || sound}</span>
              {settings?.sound === sound && <Icon name="checkmark" size={20} style={{ color: 'var(--accent)' }} />}
            </button>
          ))}
        </SheetGroup>
      </Sheet>
      <Sheet open={sheet === 'background'} onClose={() => setSheet(null)} label="Default chat background">
        <div className="px-2 pt-1">
          <p className="text-[20px] leading-tight" style={DISPLAY}>Default background</p>
          <p className="mt-0.5 text-[13px]" style={{ color: 'var(--ink-faint)' }}>Used in every chat. Change one chat from its header.</p>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-x-2 gap-y-3 px-1" role="radiogroup" aria-label="Default chat background">
          {CHAT_BACKGROUNDS.map(item => <BackgroundThumb key={item.id} id={item.id} label={item.label} selected={background === item.id} onClick={() => onBackground(item.id)} height={118} />)}
        </div>
      </Sheet>
      <Sheet open={confirm} onClose={() => setConfirm(false)} label="Delete all my data">
        <p className="px-3 pb-1 pt-2 text-center nx-mono text-[13px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>This clears every chat, file record and block on this phone. Your name stays so family still recognises you.</p>
        <SheetGroup>
          <SheetAction icon="trash" label="Delete all my data" danger onClick={() => { setConfirm(false); onErase(); }} />
          <SheetAction icon="close" label="Cancel" last onClick={() => setConfirm(false)} />
        </SheetGroup>
      </Sheet>
    </div>
  );
}

function Group({ label, children }: { label?: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 px-4">
      {label && <p className="px-4 pb-2 text-[13px] font-medium leading-none" style={{ color: 'var(--ink-faint)' }}>{label}</p>}
      <div className="nx-card overflow-hidden rounded-[20px]" style={{ background: 'var(--card)' }}>{children}</div>
    </section>
  );
}

function Row({ icon, tint, label, onClick, last, value }: { icon: IconName; tint: string; label: string; onClick: () => void; last?: boolean; value?: string }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-[52px] w-full items-center gap-3 pl-4 text-left text-[17px] active:bg-[var(--wash)]">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center" style={{ color: 'var(--accent)' }}><Icon name={icon} size={21} /></span>
      <span className={`flex min-h-[52px] flex-1 items-center justify-between pr-4 ${last ? '' : 'border-b'}`} style={{ borderColor: 'var(--line)' }}>
        {label}
        <span className="flex items-center gap-1.5">
          {value && <span className="text-[16px]" style={{ color: 'var(--faint)' }}>{value}</span>}
          <Icon name="chevron-back" size={16} style={{ color: '#c7c7cc', transform: 'scaleX(-1)' }} />
        </span>
      </span>
    </button>
  );
}

/** A settings row with an on/off switch. */
function ToggleRow({ icon, tint, label, on, onChange, last, disabled }: { icon: IconName; tint?: string; label: string; on: boolean; onChange: (on: boolean) => void; last?: boolean; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="flex min-h-[52px] w-full items-center gap-3 pl-4 text-left text-[17px] active:bg-[var(--wash)] disabled:opacity-50">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center" style={{ color: 'var(--accent)' }}><Icon name={icon} size={21} /></span>
      <span className={`flex min-h-[52px] flex-1 items-center justify-between pr-4 ${last ? '' : 'border-b'}`} style={{ borderColor: 'var(--line)' }}>
        {label}
        <span className="relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200" style={{ background: on ? 'var(--accent)' : 'var(--fill-strong)' }}>
          <span className="absolute top-[2px] h-[27px] w-[27px] rounded-full bg-[var(--surface)] transition-transform duration-200" style={{ left: 2, transform: on ? 'translateX(20px)' : 'none', boxShadow: '0 2px 4px rgba(0,0,0,0.18)' }} />
        </span>
      </span>
    </button>
  );
}

/** Full-width sheet when someone sends an alert. Not a call: Dismiss or Reply. */
function AlertSheet({ call, peer, onDismiss, onReply }: { call: { peerId: string; name: string } | null; peer?: LanPeer; onDismiss: () => void; onReply: () => void }) {
  return (
    <Sheet open={!!call} onClose={onDismiss} label="Alert">
      {call && (
        <div className="flex flex-col items-center px-2 pb-1 pt-3 text-center">
          <div className="relative flex h-[132px] w-[132px] items-center justify-center">
            <span className="nexus-ring absolute inset-0 rounded-full" style={{ background: 'var(--accent-soft)' }} />
            <span className="nexus-ring absolute inset-0 rounded-full" style={{ background: 'var(--accent-soft)', animationDelay: '0.6s' }} />
            <span className="nexus-wiggle relative"><Avatar seed={call.peerId} choice={peer?.avatar} size={104} /></span>
            <span className="absolute -right-1 top-1 flex h-10 w-10 items-center justify-center rounded-full" style={{ background: 'var(--marigold)', color: '#fff', boxShadow: '0 0 0 3px #fff' }}><Icon name="notifications" size={20} /></span>
          </div>
          <p className="mt-4 text-[26px] leading-[1.15]" style={DISPLAY}>{call.name} is calling for your attention</p>
          <p className="nx-mono mt-2 text-[13px]" style={{ color: 'var(--ink-soft)' }}>Not a call. Open the chat to answer.</p>
          <div className="mt-6 grid w-full grid-cols-2 gap-3">
            <button type="button" onClick={onDismiss} className="nx-btn nx-btn-secondary">Dismiss</button>
            <button type="button" onClick={onReply} className="nx-btn nx-btn-primary">Reply</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** Details for one message, opened from the tapback menu. */
function MessageInfo({ msg, peerName }: { msg: LanMessage; peerName: string }) {
  const status = msg.receipt === 'read' ? 'Read' : msg.receipt === 'delivered' ? 'Delivered' : msg.receipt === 'sent' ? 'Sent' : msg.receipt === 'queued' ? 'Waiting to send' : msg.receipt === 'failed' ? 'Not sent' : 'Sent';
  const rows: [string, string][] = [
    [msg.mine ? 'Sent' : 'Received', new Date(msg.ts).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })],
    ...(msg.mine ? [['Status', status] as [string, string]] : [['From', peerName] as [string, string]]),
    ...(msg.file ? [['Type', msg.file.mime.startsWith('audio/') ? 'Voice message' : msg.file.mime || 'File'] as [string, string]] : []),
    ...(msg.file?.size ? [['Size', formatSize(msg.file.size)] as [string, string]] : []),
    ...(msg.file?.ms ? [['Length', formatVoice(msg.file.ms)] as [string, string]] : []),
    ...(msg.reactions?.length ? [['Reactions', msg.reactions.map(item => `${item.emoji} ${item.mine ? 'You' : peerName}`).join(' · ')] as [string, string]] : []),
  ];
  return (
    <div className="px-1 pt-1">
      <p className="pb-3 text-center text-[20px]" style={DISPLAY}>Message info</p>
      <div className="overflow-hidden rounded-[14px]" style={{ background: 'var(--bg-grouped)' }}>
        {rows.map(([key, value], index) => (
          <div key={key} className={`flex min-h-[48px] items-center justify-between gap-4 px-4 text-[16px] ${index < rows.length - 1 ? 'border-b' : ''}`} style={{ borderColor: 'var(--line)' }}>
            <span style={{ color: 'var(--muted)' }}>{key}</span>
            <span className="text-right">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function snippetOf(msg: LanMessage) {
  if (msg.text) return msg.text.slice(0, 160);
  if (msg.file) return msg.file.mime.startsWith('audio/') ? 'Voice message' : msg.file.mime.startsWith('image/') ? 'Photo' : msg.file.name || 'File';
  return 'Message';
}

const TAB_ICONS = { chats: 'chatbubble', files: 'folder-open', you: 'person-circle' } as const;
function TabButton({ active, label, onClick, icon, badge }: { active: boolean; label: string; onClick: () => void; icon: keyof typeof TAB_ICONS; badge?: number }) {
  return (
    <button type="button" onClick={onClick} aria-current={active ? 'page' : undefined} className="flex min-h-[60px] flex-col items-center justify-center gap-1 pb-1 pt-2 text-[11px] font-semibold leading-none transition-colors duration-200" style={{ color: active ? 'var(--accent)' : 'var(--ink-faint)' }}>
      <span className="relative flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200" style={{ background: active ? 'var(--accent-soft)' : 'transparent' }}>
        <span key={active ? 'on' : 'off'} className={active ? 'nx-hop' : ''}><Icon name={TAB_ICONS[icon]} size={22} /></span>
        {!!badge && <span className="nexus-pop absolute -right-0.5 -top-1 flex h-[19px] min-w-[19px] items-center justify-center rounded-full px-1 text-[11px] font-semibold" style={{ background: 'var(--hero-red)', color: '#ffffff', boxShadow: '0 0 0 2px var(--paper)', fontFamily: 'var(--font-sans), sans-serif' }}>{badge > 99 ? '99+' : badge}</span>}
      </span>
      {label}
    </button>
  );
}

/* ── Bubble bodies ──────────────────────────────────────────────────────── */

function fileIcon(mime: string): IconName {
  if (mime.startsWith('audio/')) return 'mic';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'play';
  return 'document';
}

function FileTile({ file }: { file: NonNullable<LanMessage['file']> }) {
  const src = imageSrc(file);
  if (src) return <img src={src} alt="" className="h-11 w-11 shrink-0 rounded-[10px] object-cover" />;
  return (
    <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px]" style={{ background: 'var(--surface)', color: 'var(--ink)', boxShadow: 'inset 0 0 0 1px var(--line)' }}>
      <Icon name={fileIcon(file.mime)} size={22} />
      <span className="absolute -bottom-1 rounded-[4px] px-1 text-[8px] font-bold leading-[12px]" style={{ background: 'var(--ink)', color: '#fff' }}>{kindMark(file.mime, file.name)}</span>
    </span>
  );
}

function FileBody({ file, mine, onOpen }: { file: NonNullable<LanMessage['file']>; mine: boolean; onOpen: () => void }) {
  const src = imageSrc(file);
  const canOpen = !mine && !!file.uri;
  const detail = !mine && file.saved ? `${formatSize(file.size || 0)} · in ${file.saved}` : formatSize(file.size || 0);
  if (src) {
    return (
      <span className="block" onClick={event => { if (canOpen) { event.stopPropagation(); onOpen(); } }}>
        <img src={src} alt={file.name} className="block max-h-72 w-full min-w-[190px] max-w-[260px] rounded-[18px] object-cover" />
      </span>
    );
  }
  return (
    <span className="flex min-w-[220px] items-center gap-3 py-1" onClick={event => { if (canOpen) { event.stopPropagation(); onOpen(); } }}>
      <FileTile file={file} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium">{file.name}</span>
        <span className="block truncate text-[12px]" style={{ color: 'var(--muted)' }}>{detail}</span>
        {canOpen && <span className="mt-0.5 inline-flex items-center gap-1 text-[13px] font-semibold" style={{ color: 'var(--accent)' }}><Icon name="open" size={13} />Open</span>}
      </span>
    </span>
  );
}

function VoiceNote({ file, mine }: { file: NonNullable<LanMessage['file']>; mine: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const src = file.href || (file.data ? `data:${file.mime};base64,${file.data}` : '');
  const bars = Array.from({ length: 24 }, (_, i) => 5 + ((i * 37 + 11) % 17));
  return (
    <span className="flex min-w-[210px] items-center gap-2.5 py-0.5">
      {src && <audio ref={audio} src={src} onEnded={() => { setPlaying(false); setProgress(0); }} onTimeUpdate={event => { const node = event.currentTarget; if (node.duration) setProgress(node.currentTime / node.duration); }} />}
      <span role="button" aria-label={playing ? 'Pause voice note' : 'Play voice note'} className="nexus-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: mine ? 'var(--accent)' : 'var(--ink)', color: '#ffffff', opacity: src ? 1 : 0.4 }}
        onClick={event => { event.stopPropagation(); const node = audio.current; if (!node) return; if (node.paused) { void node.play(); setPlaying(true); } else { node.pause(); setPlaying(false); } }}>
        <Icon name={playing ? 'pause' : 'play'} size={16} style={playing ? undefined : { marginLeft: 2 }} />
      </span>
      <span className="flex h-7 flex-1 items-center gap-[2px]">{bars.map((h, i) => <span key={i} className="w-[3px] rounded-full" style={{ height: h, background: i / bars.length <= progress ? 'var(--ink)' : 'currentColor', opacity: i / bars.length <= progress ? 1 : 0.35 }} />)}</span>
      <span className="text-[12px] tabular-nums" style={{ color: 'var(--muted)' }}>{formatVoice(file.ms || 0)}</span>
    </span>
  );
}

/** WhatsApp-style ticks: clock while sending, one tick sent, two delivered, two in accent once read. */
function Ticks({ state, compact, light }: { state: NonNullable<LanMessage['receipt']>; compact?: boolean; light?: boolean }) {
  if (state === 'failed') return <span className="inline-flex items-center gap-0.5 font-semibold" style={{ color: 'var(--danger)' }}><Icon name="alert-circle" size={13} />{compact ? '' : 'Not sent'}</span>;
  if (state === 'queued') return <span aria-label="Waiting" className="inline-flex" style={{ color: light ? '#fff' : 'var(--faint)' }}><Icon name="time" size={13} /></span>;
  const color = state === 'read' ? (light ? '#d9ceff' : 'var(--read)') : light ? 'var(--surface)' : 'var(--faint)';
  return (
    <span aria-label={state === 'sent' ? 'Sent' : state === 'delivered' ? 'Delivered' : 'Read'} title={state} className="inline-flex shrink-0" style={{ color }}>
      <Icon name={state === 'sent' ? 'checkmark' : 'checkmark-done'} size={compact ? 16 : 15} />
    </span>
  );
}

/* ── Helpers ────────────────────────────────────────────────────────────── */

/** One to three emoji and nothing else: shown large, without a bubble. */
function isEmojiOnly(text: string) {
  const t = text.trim();
  if (!t || t.length > 24 || /[\p{L}\p{N}]/u.test(t.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, ''))) return false;
  const parts = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(t)].map(x => x.segment).filter(x => x.trim());
  return parts.length >= 1 && parts.length <= 3 && parts.every(x => /\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]/u.test(x));
}

/** The newest message in a chat whose text or file name contains q. */
function matchOf(list: LanMessage[] | undefined, q: string) {
  if (!list || !q) return undefined;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const msg = list[i];
    if (msg.kind === 'system') continue;
    if ((msg.text || msg.file?.name || '').toLowerCase().includes(q)) return msg;
  }
  return undefined;
}

/** Shows a snippet around the first match with the match marked. */
function Highlight({ text, query }: { text: string; query: string }) {
  const at = text.toLowerCase().indexOf(query.toLowerCase());
  if (at < 0 || !query) return <>{text}</>;
  const from = Math.max(0, at - 18);
  return (
    <>
      {from > 0 ? '…' : ''}{text.slice(from, at)}
      <mark className="rounded-[4px] px-0.5" style={{ background: 'var(--accent-soft)', color: 'var(--accent-deep)' }}>{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length)}
    </>
  );
}

function isOnline(peer: LanPeer) { return !!(peer.linked || peer.online); }
function isTyping(ts: number | undefined, now: number) { return !!ts && (ts > now || now - ts < 2800); }
function lastOf(list?: LanMessage[]) { return [...(list || [])].reverse().find(item => item.kind !== 'system'); }
function unreadOf(list?: LanMessage[]) { return (list || []).filter(item => !item.mine && !item.seen && item.kind !== 'system').length; }
function totalUnread(all: Record<string, LanMessage[]>) { return Object.values(all).reduce((sum, list) => sum + unreadOf(list), 0); }
function groupReactions(list: { emoji: string; mine: boolean }[]) {
  const map = new Map<string, number>();
  for (const item of list) { const key = stickerKey(item.emoji); map.set(key, (map.get(key) || 0) + 1); }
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
