'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useLan, UNDO_MS, type LanMessage, type LanPeer, type LanReply, type LanSettings, type LanTransfer } from '@/lan/useLan';
import { Tapback, REACTIONS } from '@/components/lan/Tapback';
import { reactionKey } from '@/components/lan/reactions';
import { IntroSheet } from '@/components/lan/IntroSheet';
import { InAppLegal } from '@/components/lan/InAppLegal';
import { Avatar, AVATAR_COLORS, AVATAR_COLOR_KEYS, AVATAR_EMOJI, avatarKey, initialsOf, parseAvatar, type AvatarPick } from '@/components/lan/Avatar';
import { CoachMark, useTip } from '@/components/lan/Coach';
import { Icon, type IconName } from '@/components/lan/Icon';
import { AstryxRoot, Sheet, SheetAction, SheetGroup } from '@/components/lan/Sheet';
import { CONTACT, dataSections, privacySections, termsSections, type LegalSection } from '@/legal/copy';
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
/** Sheet and dialog titles: Inter 600, tight, sentence case (ChatGPT scale). */
const SERIF = { fontFamily: 'var(--font-sans), system-ui, sans-serif', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--ink)', textTransform: 'none', lineHeight: 1.1 } as const;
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
  const [askPerm, setAskPerm] = useState(false);
  const [needLan, setNeedLan] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const lanRef = useRef(lan);
  lanRef.current = lan;
  const [settings, setSettings] = useState<LanSettings | null>(null);
  const [nudgedAt, setNudgedAt] = useState<Record<string, number>>({});
  const [calling, setCalling] = useState<{ peerId: string; name: string } | null>(null);

  useEffect(() => { if (lan.started) void lan.settings().then(next => { if (next) setSettings(next); }); }, [lan.started]); // eslint-disable-line react-hooks/exhaustive-deps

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
      toast(`Alert sent to ${peer.name}`);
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
        <div key={openPeer ? `chat:${openPeer.id}` : `tab:${tab}`} className={`flex min-h-0 flex-1 flex-col ${openPeer ? 'nx-screen-push' : 'nx-screen-fade'}`}>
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
              try { await lan.rename(name); toast('Name saved'); }
              catch (err) { toast.error(err instanceof Error ? err.message : 'Could not rename'); }
            }}
            onOpen={setLegal}
            onAvatar={async key => {
              try { await lan.sendAvatar(key); toast('Avatar saved'); }
              catch { toast.error('Could not save avatar'); }
            }}
            settings={settings}
            onSound={sound => void chooseSound(sound)}
            onPreviewSound={sound => void lan.previewSound(sound).catch(() => undefined)}
            onAlerts={on => void toggleAlerts(on)}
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
        </div>
        {!openPeer && !legal && !intro && (
          <nav className="nx-tabbar relative grid grid-cols-3 border-t" style={{ background: 'var(--surface)', borderColor: 'var(--line)', paddingBottom: 'var(--safe-bottom)' }}>
            <TabButton active={tab === 'chats'} label="Chats" onClick={() => setTab('chats')} badge={totalUnread(lan.messages)} />
            <TabButton active={tab === 'files'} label="Files" onClick={() => setTab('files')} />
            <TabButton active={tab === 'you'} label="Profile" onClick={() => setTab('you')} />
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
        <IntroSheet name={setupName} seed={lan.me?.id || 'nexus'} onName={setSetupName} onContinue={() => void acceptIntro()} />
      )}
    </div>
  );
}

/* ── Shared bits ────────────────────────────────────────────────────────── */

function LargeTitle({ title, trailing }: { title: string; trailing?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3 px-5" style={{ paddingTop: 'calc(var(--safe-top) + 24px)' }}>
      {title === 'NexusGo'
        ? <h1 className="nx-wordmark text-[28px]" style={{ color: 'var(--ink)' }}>NexusGo</h1>
        : <h1 className="nx-serif text-[28px]" style={{ color: 'var(--ink)' }}>{title}</h1>}
      {trailing}
    </div>
  );
}

function RoundButton({ icon, label, onClick, active }: { icon: IconName; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-pressed={active} className="nexus-press flex h-11 w-11 shrink-0 items-center justify-center" style={{ color: 'var(--ink)' }}>
      <Icon name={icon} size={20} />
    </button>
  );
}

function SearchField({ value, onChange, label, autoFocus, placeholder = 'Search' }: { value: string; onChange: (v: string) => void; label: string; autoFocus?: boolean; placeholder?: string }) {
  return (
    <label className="flex h-11 items-center gap-2.5 rounded-full pl-4 pr-1" style={{ background: 'var(--fill)' }}>
      <Icon name="search" size={18} style={{ color: 'var(--ink-faint)' }} />
      <input value={value} autoFocus={autoFocus} onChange={event => onChange(event.target.value)} placeholder={placeholder} aria-label={label} enterKeyHint="search"
        className="nx-hand-ph h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none" />
      {value && <button type="button" aria-label="Clear search" onClick={() => onChange('')} className="nexus-pop flex h-10 w-10 items-center justify-center" style={{ color: 'var(--ink)' }}><Icon name="close" size={18} /></button>}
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
      <LargeTitle title="NexusGo" trailing={<WifiPill ready={ready} count={onlineCount} />} />
      <div className="px-5 pt-6">
        <SearchField value={query} onChange={setQuery} label="Search chats and messages" placeholder="Search chats and messages" />
        <TextTabs label="Show" value={filter} onChange={value => setFilter(value as 'all' | 'unread')}
          items={[{ value: 'all', label: 'All' }, { value: 'unread', label: unreadTotal ? `Unread ${unreadTotal}` : 'Unread' }]} />
        {askPerm && (
          <div className="nexus-rise mt-2 flex items-center gap-3 rounded-[20px] px-4 py-3" style={{ background: 'var(--fill)' }}>
            <span className="flex-1 text-[16px] font-normal leading-snug">{needLan ? 'Allow Nearby devices so NexusGo can find people on this Wi‑Fi.' : 'Allow notifications so you know when someone writes.'}</span>
            <button type="button" onClick={onAllow} className="nx-btn nx-btn-primary nx-btn-sm shrink-0">Allow</button>
          </div>
        )}
      </div>
      {pinned.length > 0 && !query.trim() && filter === 'all' && (
        <div className="nexus-rise flex flex-wrap gap-y-4 px-2 pb-2 pt-5" role="list" aria-label="Pinned">
          {pinned.map(peer => {
            const unread = unreadOf(messages[peer.id]);
            const typingNow = isTyping(typing[peer.id], now);
            return (
              <button key={peer.id} type="button" role="listitem" {...press(peer)} onClick={() => press.clicked() && onOpen(peer.id)}
                className="nexus-press flex w-1/3 min-w-0 flex-col items-center gap-1.5 px-1" aria-label={`${peer.name}, pinned${unread ? `, ${unread} unread` : ''}`}>
                <span className="relative">
                  <Avatar seed={peer.id} name={peer.name} choice={peer.avatar} size={72} online={isOnline(peer)} />
                  {unread > 0 && <span className="absolute -right-1 top-0 flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[12px] font-medium tabular-nums" style={{ background: 'var(--badge)', color: '#fff' }}>{unread > 99 ? '99+' : unread}</span>}
                </span>
                <span className="nx-name max-w-full truncate text-[12px] leading-none">{peer.name}</span>
                <span className="nx-micro h-3 leading-none" style={{ color: 'var(--ink-faint)' }}>{typingNow ? 'Typing…' : ''}</span>
              </button>
            );
          })}
        </div>
      )}
      <Sheet open={!!pinMenu} onClose={() => setPinMenu(null)} label={pinMenu ? pinMenu.name : 'Chat'}>
        {pinMenu && (
          <>
            <div className="flex flex-col items-center pb-1 pt-1">
              <Avatar seed={pinMenu.id} name={pinMenu.name} choice={pinMenu.avatar} size={64} />
              <p className="mt-3 text-[20px]" style={SERIF}>{pinMenu.name}</p>
            </div>
            <SheetGroup>
              <SheetAction icon="pin" label={pins.includes(pinMenu.id) ? 'Unpin' : 'Pin to top'} onClick={() => { togglePin(pinMenu.id); setPinMenu(null); }} />
              <SheetAction icon="chatbubble" label="Open chat" last onClick={() => { const id = pinMenu.id; setPinMenu(null); onOpen(id); }} />
            </SheetGroup>
          </>
        )}
      </Sheet>
      <CoachMark open={pinTip.show && !pinMenu} onDone={pinTip.done} title="Pin your favourites"
        body="Hold a chat to pin the people you talk to most. They stay at the top."
        art={<PinArt peers={peers} />} />
      <div className={`mt-2 mb-4 ${rows.length && peers.length ? 'border-t' : ''}`} style={{ borderColor: 'var(--line)' }}>
        {peers.length === 0 ? (
          <div className="nexus-rise px-5 pb-8 pt-[12vh]">
            <p className="nx-serif text-[20px]">No one here yet</p>
            <p className="mt-3 max-w-[300px] text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>Open NexusGo on another phone on this Wi‑Fi. They appear here. No sign-up, no numbers.</p>
          </div>
        ) : rows.length === 0 ? (
          <div className="nexus-rise px-5 pt-12">
            <p className="nx-label">{filter === 'unread' ? 'Nothing unread' : `No results for “${query.trim()}”`}</p>
            <p className="mt-2 text-[14px]" style={{ color: 'var(--ink-faint)' }}>{filter === 'unread' ? 'You are up to date.' : 'Try a name or another word.'}</p>
          </div>
        ) : rows.map((peer, index) => {
          const last = lastOf(messages[peer.id]);
          const unread = unreadOf(messages[peer.id]);
          const online = isOnline(peer);
          const typingNow = isTyping(typing[peer.id], now);
          const q = query.trim().toLowerCase();
          const hit = q && !peer.name.toLowerCase().includes(q) ? matchOf(messages[peer.id], q) : undefined;
          return (
            <button key={peer.id} type="button" {...press(peer)} onClick={() => press.clicked() && onOpen(peer.id)} className="flex w-full items-center gap-4 px-5 text-left active:bg-[var(--fill)]">
              <Avatar seed={peer.id} name={peer.name} choice={peer.avatar} size={48} online={online} />
              <span className="min-w-0 flex-1 py-4">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="nx-name truncate leading-tight">{peer.name}</span>
                  <span className="nx-micro shrink-0" style={{ color: unread ? 'var(--badge)' : 'var(--ink-faint)' }}>{last ? when(last.ts, now) : ''}</span>
                </span>
                <span className="mt-1 flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-1 text-[16px] font-normal" style={{ color: typingNow ? 'var(--ink)' : 'var(--ink-soft)' }}>
                    {!typingNow && last?.mine && <Ticks state={last.receipt || 'sent'} compact />}
                    <span className="truncate">{typingNow ? <span className="nx-micro" style={{ color: 'var(--ink-faint)' }}>Typing…</span> : hit ? <Highlight text={hit.text || hit.file?.name || ''} query={query.trim()} /> : previewOf(last, online, peer)}</span>
                  </span>
                  {unread > 0 && <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[12px] font-medium tabular-nums" style={{ background: 'var(--badge)', color: '#ffffff' }}>{unread > 99 ? '99+' : unread}</span>}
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
      <div className="flex self-start border" style={{ borderColor: 'var(--ink)' }}>
        {REACTIONS.map(emoji => <span key={emoji} className="flex h-10 w-10 items-center justify-center text-[22px]">{emoji}</span>)}
      </div>
      <span className="relative self-start border px-3.5 py-2.5 text-[16px]" style={{ borderColor: 'var(--bubble-line)' }}>
        Dinner is ready.
        <span className="absolute -bottom-3 right-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-white px-1 text-[13px]" style={{ border: '1px solid var(--line)' }}>❤️</span>
      </span>
    </div>
  );
}

function PinArt({ peers }: { peers: LanPeer[] }) {
  const people = peers.slice(0, 3);
  const faces = people.length ? people.map(peer => ({ key: peer.id, seed: peer.id, choice: peer.avatar, name: peer.name }))
    : [{ key: 'a', seed: 'a', choice: 'e8.peach', name: 'Mochi' }, { key: 'b', seed: 'b', choice: 'e11.lilac', name: 'Neko' }, { key: 'c', seed: 'c', choice: 'e13.mint', name: 'Kaeru' }];
  return (
    <div className="flex items-end justify-center gap-5">
      {faces.map((face, index) => (
        <div key={face.key} className="flex flex-col items-center gap-1.5" style={{ transform: index === 1 ? 'translateY(-6px)' : undefined }}>
          <Avatar seed={face.seed} name={face.name} choice={face.choice} size={index === 1 ? 72 : 60} />
          <span className="nx-name text-[12px]">{face.name}</span>
        </div>
      ))}
    </div>
  );
}

function WifiPill({ ready, count }: { ready: boolean; count: number }) {
  const label = !ready ? 'Searching…' : count === 0 ? 'Only you' : `${count} online`;
  return (
    <span className="nx-micro mb-1.5 flex shrink-0 items-center gap-1.5" style={{ color: count ? 'var(--ink)' : 'var(--ink-faint)' }} aria-label={`Connected phones: ${count}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${!ready ? 'nexus-dot' : ''}`} style={{ background: count ? 'var(--online)' : 'var(--ink-faint)' }} />
      {label}
    </span>
  );
}

/* ── Chat ───────────────────────────────────────────────────────────────── */

function ChatView({
  peer, messages, typing, transfers, waiting, now, onBack, onSend, onTyping, onFile, onCancel, onDelete, onRetry, onReact, onOpenFile, onPick, myId, onBlock,
  onNudge, nudgeWait, peerAlerts, onPeerAlerts,
}: {
  onNudge: () => void;
  nudgeWait: number;
  peerAlerts: boolean;
  onPeerAlerts: (on: boolean) => void;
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
  const [peerMenu, setPeerMenu] = useState<'menu' | 'confirm' | null>(null);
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
    node.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 700, easing: 'ease-out' });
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
  const status = typing ? 'Typing…' : linked ? 'Online' : online ? 'Connecting…' : `Offline · ${ago(peer.seen, now).toLowerCase()}`;
  const hasText = !!text.trim();

  return (
    <>
      <header className="relative z-10 grid grid-cols-[96px_1fr_96px] items-center border-b px-[10px] pb-2" style={{ paddingTop: 'calc(var(--safe-top) + 8px)', background: 'var(--surface)', borderColor: 'var(--line)' }}>
        <button type="button" aria-label="Back" onClick={onBack} className="nexus-press flex h-11 w-11 items-center justify-center" style={{ color: 'var(--ink)' }}>
          <Icon name="chevron-back" size={24} />
        </button>
        <button type="button" aria-label={`${peer.name}, contact info`} onClick={() => setPeerMenu('menu')} className="nexus-press mx-auto flex min-w-0 max-w-full flex-col items-center px-2 py-0.5">
          <Avatar seed={peer.id} name={peer.name} choice={peer.avatar} size={36} />
          <span className="nx-head-name mt-1 max-w-full truncate">{peer.name}</span>
          <span className="nx-micro mt-1 flex items-center gap-1 truncate leading-none" style={{ color: typing || linked ? 'var(--ink)' : 'var(--ink-faint)' }} aria-live="polite">
            {linked && !typing && <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--online)' }} />}{status}
          </span>
        </button>
        <div className="flex items-center justify-self-end">
          <button type="button" aria-label="More" onClick={() => setPeerMenu('menu')}
            className="nexus-press relative flex h-11 w-11 items-center justify-center" style={{ color: 'var(--ink)' }}>
            <Icon name="ellipsis-horizontal" size={24} />
          </button>
        </div>
      </header>
      {searching && (
        <div className="nexus-rise px-5 pb-2 pt-1" style={{ background: 'var(--surface)' }}>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1"><SearchField value={query} onChange={setQuery} label="Search messages" placeholder="Search this chat" autoFocus /></div>
            <button type="button" onClick={() => { setSearching(false); setQuery(''); }} className="nx-link h-11" aria-label="Close search">Done</button>
          </div>
          {q && <p className="nx-micro mt-2" style={{ color: 'var(--faint)' }}>{shown.length} {shown.length === 1 ? 'result' : 'results'}</p>}
        </div>
      )}
      <Sheet open={peerMenu === 'menu'} onClose={() => setPeerMenu(null)} label={`${peer.name} options`}>
        <div className="flex items-center gap-4 pb-1 pt-2">
          <Avatar seed={peer.id} name={peer.name} choice={peer.avatar} size={64} online={online} />
          <div className="min-w-0">
            <p className="truncate text-[20px]" style={SERIF}>{peer.name}</p>
            {peer.about && <p className="mt-1 truncate text-[14px]" style={{ color: 'var(--ink-soft)' }}>{peer.about}</p>}
            <p className="nx-micro mt-1.5" style={{ color: linked ? 'var(--ink)' : 'var(--ink-faint)' }}>{status}</p>
          </div>
        </div>
        <SheetGroup>
          <SheetAction icon="notifications" label={nudgeWait > 0 ? `Alert again in ${nudgeWait}s` : `Alert ${peer.name}`} disabled={!linked || nudgeWait > 0} onClick={() => { setPeerMenu(null); onNudge(); }} />
          <SheetAction icon="search" label="Search in chat" onClick={() => { setPeerMenu(null); setSearching(true); }} />
          <ToggleRow icon="notifications" label={`Alerts from ${peer.name}`} on={peerAlerts} onChange={onPeerAlerts} flush />
          <SheetAction icon="ban" label={`Block ${peer.name}`} danger onClick={() => setPeerMenu('confirm')} />
          <SheetAction icon="flag" label={`Report ${peer.name}`} danger last onClick={() => { setPeerMenu(null); window.location.href = reportHref; }} />
        </SheetGroup>
      </Sheet>
      <Sheet open={peerMenu === 'confirm'} onClose={() => setPeerMenu(null)} label={`Block ${peer.name}`}>
        <p className="pt-2 text-[20px]" style={SERIF}>Block {peer.name}</p>
        <p className="pb-1 pt-3 text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>{peer.name} will be hidden and their messages dropped on this phone. They are not told.</p>
        <div className="mt-5 grid gap-2">
          <button type="button" onClick={() => { setPeerMenu(null); onBlock(); }} className="nx-btn nx-btn-danger w-full">Block</button>
          <button type="button" onClick={() => setPeerMenu(null)} className="nx-btn nx-btn-secondary w-full">Cancel</button>
        </div>
      </Sheet>
      <Sheet open={attach} onClose={() => setAttach(false)} label="Send">
        <SheetGroup>
          <SheetAction icon="images" label="Photo or video" onClick={() => pick('media')} />
          <SheetAction icon="document" label="File" last onClick={() => pick('any')} />
        </SheetGroup>
      </Sheet>
      <div ref={scroller} onScroll={onScroll} className="relative flex-1 overflow-y-auto px-5 pb-4 pt-2" style={{ background: 'var(--chat-bg)' }}>
        {shown.map((msg, index) => {
          const previous = shown[index - 1];
          const following = shown[index + 1];
          const day = !previous || new Date(previous.ts).toDateString() !== new Date(msg.ts).toDateString();
          const dayPill = day ? <DayPill ts={msg.ts} /> : null;
          if (msg.kind === 'system') {
            return <div key={msg.id}>{dayPill}<p className="nx-micro my-3 text-center" style={{ color: 'var(--faint)' }}>{msg.text}</p></div>;
          }
          const joinsPrev = !!previous && !day && previous.kind !== 'system' && previous.mine === msg.mine && msg.ts - previous.ts < GROUP_MS;
          const joinsNext = !!following && following.kind !== 'system' && following.mine === msg.mine && following.ts - msg.ts < GROUP_MS
            && new Date(following.ts).toDateString() === new Date(msg.ts).toDateString();
          const tail = !joinsNext;
          const isImage = !!msg.file && msg.file.mime.startsWith('image/') && !!(msg.file.thumb || msg.file.href);
          const isMedia = !!msg.file;
          const jumbo = !msg.file && isEmojiOnly(msg.text || '');
          // Mine: black with white text. Theirs: soft grey, no line. Round, tighter where bubbles join.
          const solid = msg.mine && !isMedia;
          const bg = jumbo ? 'transparent' : solid ? 'var(--mine)' : 'var(--theirs)';
          const ink = solid ? 'var(--mine-ink)' : 'var(--ink)';
          const edge = 'none';
          const R = 20, r = 6;
          const radius = msg.mine
            ? `${R}px ${joinsPrev ? r : R}px ${joinsNext ? r : R}px ${R}px`
            : `${joinsPrev ? r : R}px ${R}px ${R}px ${joinsNext ? r : R}px`;
          const showMeta = tail || msg.receipt === 'failed' || msg.receipt === 'queued';
          const reactions = msg.reactions?.length ? groupReactions(msg.reactions) : [];
          return (
            <div key={msg.id}>
              {dayPill}
              <div className={`flex flex-col ${msg.mine ? 'items-end pl-14' : 'items-start pr-14'} ${joinsPrev ? 'mt-[3px]' : 'mt-3'} ${reactions.length ? 'pb-3' : ''}`}>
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
                    className={`relative block select-none overflow-hidden text-left leading-[1.45] transition-opacity duration-150 active:opacity-70 ${isImage ? 'p-0' : jumbo ? 'overflow-visible px-0.5 py-0 text-[44px] leading-[1.15]' : 'px-4 py-2.5 text-[16px]'}`}
                    style={{ background: isImage ? 'transparent' : bg, color: ink, border: edge, borderRadius: jumbo ? 0 : radius }}
                  >
                    {msg.reply && (
                      <span role="link" tabIndex={0} onClick={event => { event.stopPropagation(); jumpTo(msg.reply!.id); }}
                        className="mb-1.5 block max-w-[260px] py-0.5 pl-2.5 text-[16px] font-normal leading-snug"
                        style={{ borderLeft: `2px solid ${solid ? 'rgba(255,255,255,0.88)' : 'var(--ink)'}`, borderRadius: 2 }}>
                        <span className="nx-micro block" style={{ color: solid ? '#ffffff' : 'var(--ink)' }}>{msg.reply.from === myId ? 'You' : peer.name}</span>
                        <span className="line-clamp-2 block" style={{ opacity: 0.8 }}>{msg.reply.text}</span>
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
                      className={`nexus-pop absolute -bottom-3.5 flex h-[26px] min-w-[26px] items-center justify-center gap-0.5 rounded-full px-1.5 text-[14px] leading-none after:absolute after:-inset-2 after:content-[''] ${msg.mine ? 'left-2' : 'right-2'}`}
                      style={{ background: 'var(--surface)', boxShadow: '0 0 0 2px var(--surface)', border: '1px solid var(--line)' }}>
                      {reactions.slice(0, 3).map(item => <span key={item.emoji}>{item.emoji}</span>)}
                      {msg.reactions!.length > 1 && <span className="nx-micro pl-0.5" style={{ color: 'var(--ink)' }}>{msg.reactions!.length}</span>}
                    </button>
                  )}
                </div>
                {showMeta && <Meta msg={msg} lifted={reactions.length > 0} />}
              </div>
            </div>
          );
        })}
        {typing && !q && (
          <p className="nexus-rise nx-micro mt-3" style={{ color: 'var(--ink-faint)' }} aria-live="polite">{peer.name} is typing…</p>
        )}
        {transfers.map(transfer => (
          <div key={transfer.id} className={`mt-2.5 flex ${transfer.mine ? 'justify-end' : 'justify-start'}`}>
            <TransferCard transfer={transfer} now={now} onCancel={() => onCancel(transfer.id)} />
          </div>
        ))}
        {q && shown.length === 0 && <p className="nx-label pt-16 text-center" style={{ color: 'var(--faint)' }}>No results for “{query.trim()}”</p>}
        {!q && shown.length === 0 && transfers.length === 0 && !typing && (
          <div className="nexus-rise flex flex-col items-center px-8 pt-[16vh] text-center">
            <Avatar seed={peer.id} name={peer.name} choice={peer.avatar} size={72} />
            <p className="mt-5 text-[20px]" style={SERIF}>{peer.name}</p>
            <p className="mt-3 max-w-[280px] text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>Messages go straight across your Wi‑Fi. Nothing is stored online.</p>
            <button type="button" onClick={() => onSend('Hello')} className="nx-btn nx-btn-ghost nx-btn-sm mt-3">Say hello</button>
          </div>
        )}
      </div>
      {!atBottom && (
        <button type="button" aria-label="Scroll to newest" onClick={() => toBottom(true)}
          className="nexus-pop fixed right-5 z-20 flex h-10 w-10 items-center justify-center rounded-full"
          style={{ bottom: 'calc(var(--safe-bottom) + 80px)', background: 'var(--fill)', color: 'var(--ink)' }}>
          <Icon name="chevron-down" size={20} />
          {unseen > 0 && <span className="absolute -top-2 -right-2 flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[12px] font-medium" style={{ background: 'var(--badge)', color: '#fff' }}>{unseen}</span>}
        </button>
      )}
      <CoachMark open={reactTip.show && !menu && !peerMenu && !attach} onDone={reactTip.done} title="Hold to react"
        body="Press and hold a message to react, reply, copy or delete it."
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
      {((!linked && online) || waiting.length > 0) && (
        <div className="px-5 pb-2 pt-1 text-center" style={{ color: 'var(--faint)', background: 'var(--chat-bg)' }}>
          {!linked && online && <p className="nx-micro">Connecting to {peer.name}…</p>}
          {waiting.map(item => <p key={item.name} className="nx-micro">Waiting to send · {item.name}</p>)}
        </div>
      )}
      {replyTo && (
        <div className="nexus-rise flex items-center gap-2 border-t pl-5 pr-2 py-2" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}>
          <div className="min-w-0 flex-1 border-l pl-2.5" style={{ borderColor: 'var(--ink)' }}>
            <p className="nx-micro">Replying to {replyTo.mine ? 'yourself' : peer.name}</p>
            <p className="mt-0.5 truncate text-[14px]" style={{ color: 'var(--ink-soft)' }}>{snippetOf(replyTo)}</p>
          </div>
          <button type="button" aria-label="Cancel reply" onClick={() => setReplyTo(null)} className="nexus-press flex h-11 w-11 items-center justify-center" style={{ color: 'var(--ink)' }}><Icon name="close" size={20} /></button>
        </div>
      )}
      <form className="relative flex items-end gap-2 border-t px-[10px] pt-2" style={{ paddingBottom: 'calc(var(--safe-bottom) + 8px)', background: 'var(--surface)', borderColor: 'var(--line)' }} onSubmit={event => { event.preventDefault(); submit(); }}>
        <input ref={fileRef} type="file" className="hidden" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onFile(file); }} />
        <input ref={photoRef} type="file" accept="image/*,video/*" className="hidden" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onFile(file); }} />
        {recording ? (
          <>
            <button type="button" aria-label="Discard voice note" onClick={() => { discard.current = true; rec.current?.stop(); }} className="nexus-press flex h-11 w-11 shrink-0 items-center justify-center" style={{ color: 'var(--ink)' }}><Icon name="trash" size={22} /></button>
            <div className="flex h-11 flex-1 items-center gap-2 rounded-full px-4 text-[16px]" style={{ background: 'var(--fill)' }}>
              <span className="nexus-dot h-2 w-2 rounded-full" style={{ background: 'var(--ink)' }} />
              <span className="tabular-nums font-normal">{formatVoice(elapsed)}</span>
              <span className="nx-micro ml-auto" style={{ color: 'var(--faint)' }}>Recording</span>
            </div>
            <button type="button" aria-label="Send voice note" onClick={() => rec.current?.stop()} className="nx-btn nx-btn-primary nexus-pop h-11 shrink-0 px-4">Send</button>
          </>
        ) : (
          <>
            <button type="button" aria-label="Attach a file" onClick={() => setAttach(true)} className="nexus-press flex h-11 w-11 shrink-0 items-center justify-center" style={{ color: 'var(--ink)' }}><Icon name="add" size={24} /></button>
            <input ref={inputRef} value={text} onChange={event => changeText(event.target.value)} placeholder="Message" aria-label="Message" enterKeyHint="send"
              className="nx-hand-ph h-11 min-w-0 flex-1 rounded-full px-4 text-[16px] outline-none" style={{ background: 'var(--fill)' }} />
            {hasText
              ? <button type="submit" aria-label="Send" className="nexus-pop flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--ink)', color: '#fff' }}><Icon name="arrow-up" size={22} /></button>
              : <button type="button" aria-label="Record a voice note" onClick={() => void startVoice()} className="nexus-press flex h-11 w-11 shrink-0 items-center justify-center" style={{ color: 'var(--ink)' }}><Icon name="mic" size={22} /></button>}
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

function Meta({ msg, lifted }: { msg: LanMessage; lifted?: boolean }) {
  return (
    <span className={`nx-micro inline-flex items-center gap-1 px-0.5 leading-none tabular-nums ${lifted ? 'mt-4' : 'mt-1.5'}`} style={{ color: 'var(--ink-faint)' }}>
      {clock(msg.ts)}
      {msg.mine && <Ticks state={msg.receipt || 'sent'} />}
    </span>
  );
}

function DayPill({ ts }: { ts: number }) {
  return (
    <p className="mb-1 mt-6 flex justify-center">
      <span className="nx-micro" style={{ color: 'var(--ink-faint)' }}>{dayLabel(ts)} · {clock(ts)}</span>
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
      <div className="px-5 pt-4">
        <TextTabs label="Show" value={kind} onChange={value => setKind(value as 'all' | 'media' | 'docs')}
          items={[{ value: 'all', label: 'All' }, { value: 'media', label: 'Photos' }, { value: 'docs', label: 'Documents' }]} />
      </div>
      <div className="space-y-2 px-5 pt-2">
        {transfers.map(transfer => <TransferCard key={transfer.id} transfer={transfer} now={now} onCancel={() => onCancel(transfer.id)} wide />)}
      </div>
      {kind !== 'docs' && media.length > 0 && (
        <>
          {kind === 'all' && <div className="h-6" />}
          <div className="grid grid-cols-3 gap-2 px-5">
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
          {kind === 'all' && <div className="h-6" />}
          <div className="border-t" style={{ borderColor: 'var(--line)' }}>
            {docs.map(item => {
              const peer = peers.find(person => person.id === item.peerId);
              return (
                <button key={item.id} type="button" onClick={() => open(item)} className="flex w-full items-center gap-4 border-b px-5 py-3.5 text-left active:bg-[var(--fill)]" style={{ borderColor: 'var(--line)' }}>
                  <FileTile file={item.file!} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[16px]">{item.file!.name}</span>
                    <span className="nx-micro mt-1 block truncate" style={{ color: 'var(--faint)' }}>{item.mine ? `To ${peer?.name || 'someone'}` : `From ${peer?.name || 'someone'}`} · {formatSize(item.file!.size || 0)} · {when(item.ts, now)}</span>
                  </span>
                  <Icon name={!item.mine && item.file?.uri ? 'open' : 'chevron-forward'} size={18} style={{ color: 'var(--ink)' }} />
                </button>
              );
            })}
          </div>
        </>
      )}
      {all.length > 0 && ((kind === 'media' && media.length === 0) || (kind === 'docs' && docs.length === 0)) && (
        <div className="px-5 pt-8">
          <p className="nx-label">{kind === 'media' ? 'No photos or videos yet' : 'No documents yet'}</p>
          <p className="mt-2 text-[14px]" style={{ color: 'var(--ink-faint)' }}>{kind === 'media' ? 'Photos and videos you share appear here.' : 'Files and voice notes you share appear here.'}</p>
        </div>
      )}
      {all.length === 0 && transfers.length === 0 && (
        <div className="nexus-rise px-5 pb-8 pt-[12vh]">
          <p className="nx-serif text-[20px]">Nothing here yet</p>
          <p className="mt-3 max-w-[300px] text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>Photos, voice notes and files you share appear here. Open a chat and tap + to send one.</p>
        </div>
      )}
      <div className="h-6" />
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="nx-label px-5 pb-3 pt-7" style={{ color: 'var(--ink-faint)' }}>{children}</p>;
}

function TransferCard({ transfer, now, onCancel, wide }: { transfer: LanTransfer; now: number; onCancel: () => void; wide?: boolean }) {
  const pct = transfer.size ? Math.min(100, (transfer.sent / transfer.size) * 100) : 0;
  const seconds = Math.max(0.4, (now - transfer.t0) / 1000);
  const speed = transfer.sent / seconds;
  const left = speed > 0 && transfer.size > transfer.sent ? (transfer.size - transfer.sent) / speed : 0;
  return (
    <div className={`${wide ? 'w-full' : 'w-[78%]'} rounded-[20px] p-3`} style={{ background: 'var(--fill)' }} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${transfer.mine ? 'Sending' : 'Receiving'} ${transfer.name}`}>
      <div className="flex items-center gap-3">
        <span className="relative flex h-11 w-11 shrink-0 items-center justify-center">
          <svg viewBox="0 0 44 44" className="absolute inset-0" aria-hidden>
            <circle cx="22" cy="22" r="19" fill="#ffffff" stroke="var(--line)" strokeWidth="1" />
            <circle cx="22" cy="22" r="19" fill="none" stroke="var(--ink)" strokeWidth="1.5" strokeLinecap="butt" strokeDasharray={`${(pct / 100) * 119.4} 119.4`} transform="rotate(-90 22 22)" style={{ transition: 'stroke-dasharray 0.3s' }} />
          </svg>
          <Icon name={transfer.mine ? 'arrow-up' : 'download'} size={18} style={{ color: 'var(--ink)', position: 'relative' }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px]">{transfer.name}</span>
          <span className="nx-micro mt-1 block tabular-nums" style={{ color: 'var(--faint)' }}>{formatSize(transfer.sent)} of {formatSize(transfer.size)} · {formatSize(speed)}/s{left ? ` · ${formatVoice(left * 1000)} left` : ''}</span>
        </span>
        <button type="button" onClick={onCancel} aria-label="Cancel transfer" className="nexus-press -my-1 flex h-11 w-11 items-center justify-center" style={{ color: 'var(--ink)' }}><Icon name="close" size={18} /></button>
      </div>
    </div>
  );
}

/* ── You ────────────────────────────────────────────────────────────────── */

function ProfileView({
  me, onRename, onOpen, onErase, settings, onSound, onPreviewSound, onAlerts, onAvatar,
}: {
  onAvatar: (key: string) => Promise<void>;
  settings: LanSettings | null;
  onSound: (sound: string) => void;
  onPreviewSound: (sound: string) => void;
  onAlerts: (on: boolean) => void;
  me: { id: string; name: string; about?: string; avatar?: string } | null;
  onRename: (name: string) => Promise<void>;
  onOpen: (kind: LegalKind) => void;
  onErase: () => void;
}) {
  const [name, setName] = useState(me?.name || '');
  const [confirm, setConfirm] = useState(false);
  const [sheet, setSheet] = useState<'sound' | 'name' | 'avatar' | null>(null);
  useEffect(() => { setName(me?.name || ''); }, [me?.name]);
  const dirty = !!name.trim() && name.trim() !== me?.name;
  return (
    <div className="flex-1 overflow-y-auto pb-10" style={{ background: 'var(--bg)' }}>
      <LargeTitle title="Profile" />
      <div className="flex w-full items-center gap-5 px-5 pt-10">
        <button type="button" onClick={() => setSheet('avatar')} aria-label="Change avatar" className="nexus-press relative shrink-0">
          <Avatar seed={me?.id || 'nexus'} name={me?.name} choice={me?.avatar} size={80} />
          <span className="absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full" style={{ background: 'var(--surface)', boxShadow: '0 0 0 1px var(--line)', color: 'var(--ink)' }}><Icon name="pencil" size={14} /></span>
        </button>
        <button type="button" onClick={() => { setName(me?.name || ''); setSheet('name'); }} aria-label="Edit your name" className="min-w-0 flex-1 text-left active:opacity-70">
          <span className="block truncate text-[22px]" style={SERIF}>{me?.name || '—'}</span>
          <span className="nx-link mt-2 inline-block">Edit name</span>
        </button>
      </div>
      <Group label="Notifications and sound">
        <Row icon="musical-notes" tint="" label="Message sound" value={settings ? SOUND_LABELS[settings.sound] || settings.sound : 'Phone app only'} onClick={() => settings ? setSheet('sound') : toast('Sounds are set in the phone app')} />
        <ToggleRow icon="notifications" label="Allow alerts" on={settings?.alerts ?? true} onChange={onAlerts} disabled={!settings} last />
      </Group>
      <div className="px-5 pt-12">
        <button type="button" onClick={() => setConfirm(true)} className="nx-link nx-danger py-1">Delete all my data</button>
      </div>
      <div className="mt-16 flex items-center gap-6 px-5">
        <button type="button" onClick={() => onOpen('privacy')} className="nx-link">Privacy</button>
        <button type="button" onClick={() => onOpen('terms')} className="nx-link">Terms</button>
        <button type="button" onClick={() => onOpen('data')} className="nx-link">Data</button>
      </div>
      <Sheet open={sheet === 'name'} onClose={() => setSheet(null)} label="Your name">
        <p className="pt-2 text-[20px]" style={SERIF}>Your name</p>
        <input value={name} maxLength={24} autoFocus onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && dirty) { void onRename(name.trim()); setSheet(null); } }} aria-label="Name"
          className="mt-5 h-12 w-full rounded-full px-5 text-[17px] outline-none" style={{ background: 'var(--fill)' }} />
        <button type="button" disabled={!dirty} onClick={() => { void onRename(name.trim()); setSheet(null); }} className="nx-btn nx-btn-primary mt-8 w-full">Save</button>
      </Sheet>
      <AvatarSheet open={sheet === 'avatar'} me={me} onClose={() => setSheet(null)} onSave={key => { setSheet(null); void onAvatar(key); }} />
      <Sheet open={sheet === 'sound'} onClose={() => setSheet(null)} label="Message sound">
        <p className="pt-2 text-[20px]" style={SERIF}>Message sound</p>
        <SheetGroup>
          {(settings?.sounds || Object.keys(SOUND_LABELS)).map((sound, index, list) => (
            <button key={sound} type="button" role="radio" aria-checked={settings?.sound === sound} onClick={() => { onSound(sound); onPreviewSound(sound); }}
              className={`nx-row-label flex min-h-[52px] w-full items-center gap-3 px-0 text-left active:bg-[var(--fill)] ${index < list.length - 1 ? 'border-b' : ''}`} style={{ borderColor: 'var(--line)', fontWeight: settings?.sound === sound ? 600 : 500, color: 'var(--ink)' }}>
              <span className="flex-1">{SOUND_LABELS[sound] || sound}</span>
              {settings?.sound === sound && <Icon name="checkmark" size={20} />}
            </button>
          ))}
        </SheetGroup>
      </Sheet>
      <Sheet open={confirm} onClose={() => setConfirm(false)} label="Delete all my data">
        <p className="pt-2 text-[20px]" style={SERIF}>Delete all my data</p>
        <p className="pb-1 pt-3 text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>This clears every chat, file record and block on this phone. Your name stays so people still recognise you.</p>
        <div className="mt-4 grid gap-2">
          <button type="button" onClick={() => { setConfirm(false); onErase(); }} className="nx-btn nx-btn-danger w-full">Delete</button>
          <button type="button" onClick={() => setConfirm(false)} className="nx-btn nx-btn-secondary w-full">Cancel</button>
        </div>
      </Sheet>
    </div>
  );
}

/** Pick an emoji (or initials) and a soft colour. Shared with nearby phones in hello. */
function AvatarSheet({ open, me, onClose, onSave }: { open: boolean; me: { id: string; name: string; avatar?: string } | null; onClose: () => void; onSave: (key: string) => void }) {
  const [pick, setPick] = useState<AvatarPick>(() => parseAvatar(me?.avatar) || { emoji: null, color: 'cloud' });
  useEffect(() => { if (open) setPick(parseAvatar(me?.avatar) || { emoji: null, color: 'cloud' }); }, [open, me?.avatar]);
  const key = avatarKey(pick);
  const bg = AVATAR_COLORS[pick.color];
  const cells: (number | null)[] = [null, ...AVATAR_EMOJI.map((_, index) => index)];
  return (
    <Sheet open={open} onClose={onClose} label="Avatar">
      <p className="pt-2 text-[20px]" style={SERIF}>Avatar</p>
      <div className="flex justify-center pt-5"><Avatar seed={me?.id || 'nexus'} name={me?.name} choice={key} size={88} /></div>
      <div role="radiogroup" aria-label="Colour" className="mt-6 flex justify-between px-1">
        {AVATAR_COLOR_KEYS.map(color => (
          <button key={color} type="button" role="radio" aria-checked={pick.color === color} aria-label={color} onClick={() => setPick(prev => ({ ...prev, color }))}
            className="nexus-press h-9 w-9 rounded-full" style={{ background: AVATAR_COLORS[color], boxShadow: pick.color === color ? '0 0 0 2px var(--surface), 0 0 0 4px var(--ink)' : 'inset 0 0 0 1px rgba(0,0,0,0.04)' }} />
        ))}
      </div>
      <div role="radiogroup" aria-label="Emoji" className="mt-6 grid max-h-[34vh] grid-cols-6 gap-2.5 overflow-y-auto pb-1">
        {cells.map(emoji => {
          const on = pick.emoji === emoji;
          return (
            <button key={emoji ?? 'initials'} type="button" role="radio" aria-checked={on} aria-label={emoji == null ? 'Initials' : AVATAR_EMOJI[emoji]} onClick={() => setPick(prev => ({ ...prev, emoji }))}
              className="nexus-press mx-auto flex aspect-square w-full max-w-[52px] items-center justify-center rounded-full"
              style={{ background: on ? bg : 'var(--fill)', boxShadow: on ? '0 0 0 2px var(--ink)' : undefined }}>
              {emoji == null
                ? <span className="text-[15px] font-semibold" style={{ color: 'var(--ink)' }}>{initialsOf(me?.name) || 'Aa'}</span>
                : <span className="text-[26px] leading-none">{AVATAR_EMOJI[emoji]}</span>}
            </button>
          );
        })}
      </div>
      <button type="button" disabled={key === me?.avatar} onClick={() => onSave(key)} className="nx-btn nx-btn-primary mt-6 w-full">Save</button>
    </Sheet>
  );
}

function Group({ label, children }: { label?: string; children: React.ReactNode }) {
  return (
    <section className="mt-9">
      {label && <p className="nx-label px-5 pb-3" style={{ color: 'var(--ink-faint)' }}>{label}</p>}
      <div className="nx-card overflow-hidden">{children}</div>
    </section>
  );
}

function Row({ icon, tint, label, onClick, last, value }: { icon: IconName; tint: string; label: string; onClick: () => void; last?: boolean; value?: string }) {
  return (
    <button type="button" onClick={onClick} data-icon={icon} data-tint={tint || undefined} className="flex min-h-[56px] w-full items-center pl-5 text-left active:bg-[var(--fill)]">
      <span className={`flex min-h-[56px] flex-1 items-center justify-between pr-4 ${last ? '' : 'border-b'}`} style={{ borderColor: 'var(--line)' }}>
        <span className="nx-row-label" style={{ color: 'var(--ink)' }}>{label}</span>
        <span className="flex items-center gap-1.5">
          {value && <span className="text-[14px]" style={{ color: 'var(--ink-soft)' }}>{value}</span>}
          <Icon name="chevron-forward" size={18} style={{ color: 'var(--ink)' }} />
        </span>
      </span>
    </button>
  );
}

/** A settings row with an on/off switch. */
function ToggleRow({ icon, tint, label, on, onChange, last, disabled, flush }: { icon: IconName; tint?: string; label: string; on: boolean; onChange: (on: boolean) => void; last?: boolean; disabled?: boolean; flush?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} data-icon={icon} data-tint={tint || undefined} className={`flex min-h-[56px] w-full items-center ${flush ? '' : 'pl-5'} text-left active:bg-[var(--fill)] disabled:opacity-50`}>
      <span className={`flex min-h-[56px] flex-1 items-center justify-between ${flush ? '' : 'pr-5'} ${last ? '' : 'border-b'}`} style={{ borderColor: 'var(--line)' }}>
        <span className="nx-row-label" style={{ color: 'var(--ink)' }}>{label}</span>
        <span className="relative h-[28px] w-[48px] shrink-0 rounded-full transition-colors duration-200" style={{ background: on ? 'var(--ink)' : 'var(--fill-strong)' }}>
          <span className="absolute top-[3px] h-[22px] w-[22px] rounded-full transition-transform duration-200" style={{ left: 3, transform: on ? 'translateX(20px)' : 'none', background: '#fff' }} />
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
        <div className="flex flex-col items-center pb-1 pt-4 text-center">
          <Avatar seed={call.peerId} name={call.name} choice={peer?.avatar} size={88} />
          <p className="nx-label mt-6" style={{ color: 'var(--ink-faint)' }}>Alert</p>
          <p className="mt-3 text-[24px]" style={SERIF}>{call.name}</p>
          <p className="mt-3 text-[14px]" style={{ color: 'var(--ink-soft)' }}>wants your attention. This is not a call.</p>
          <div className="mt-7 grid w-full grid-cols-2 gap-2">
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
    <div className="pt-1">
      <p className="pb-4 pt-1 text-[20px]" style={SERIF}>Message info</p>
      <div className="overflow-hidden border-y" style={{ borderColor: 'var(--line)' }}>
        {rows.map(([key, value], index) => (
          <div key={key} className={`flex min-h-[48px] items-center justify-between gap-4 text-[16px] ${index < rows.length - 1 ? 'border-b' : ''}`} style={{ borderColor: 'var(--line)' }}>
            <span className="nx-label" style={{ color: 'var(--ink-faint)' }}>{key}</span>
            <span className="text-right font-normal">{value}</span>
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

/** Bottom bar item: a word, not an icon. Active is black and underlined; the unread count sits beside it. */
function TabButton({ active, label, onClick, badge }: { active: boolean; label: string; onClick: () => void; badge?: number }) {
  return (
    <button type="button" onClick={onClick} aria-current={active ? 'page' : undefined} className="nx-tab flex min-h-[56px] items-center justify-center" style={{ height: 56 }}>
      <span className="relative inline-flex items-start gap-1">
        {label}
        {!!badge && <span className="text-[12px] font-medium leading-none tabular-nums" style={{ color: 'var(--badge)' }} aria-label={`${badge} unread`}>{badge > 99 ? '99+' : badge}</span>}
      </span>
    </button>
  );
}

/** Text tabs (ALL / UNREAD): words, the chosen one black with a hairline under it. */
function TextTabs<T extends string>({ label, value, onChange, items }: { label: string; value: T; onChange: (value: T) => void; items: { value: T; label: string }[] }) {
  return (
    <div role="tablist" aria-label={label} className="mt-3 flex gap-6">
      {items.map(item => (
        <button key={item.value} type="button" role="tab" aria-selected={value === item.value} onClick={() => onChange(item.value)} className="nx-tab">
          {item.label}
        </button>
      ))}
    </div>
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
  if (src) return <img src={src} alt="" className="h-11 w-11 shrink-0 rounded-[12px] object-cover" />;
  return (
    <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]" style={{ background: 'var(--fill)', color: 'var(--ink)' }}>
      <Icon name={fileIcon(file.mime)} size={20} />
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
        <img src={src} alt={file.name} className="block max-h-72 w-full min-w-[190px] max-w-[260px] object-cover" />
      </span>
    );
  }
  return (
    <span className="flex min-w-[220px] items-center gap-3 py-1" onClick={event => { if (canOpen) { event.stopPropagation(); onOpen(); } }}>
      <FileTile file={file} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px]">{file.name}</span>
        <span className="nx-micro mt-1 block truncate" style={{ color: mine ? 'rgba(255,255,255,0.88)' : 'var(--faint)' }}>{detail}</span>
        {canOpen && <span className="nx-link mt-1.5 inline-block" style={{ color: 'var(--ink)' }}>Open</span>}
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
      <span role="button" aria-label={playing ? 'Pause voice note' : 'Play voice note'} className="nexus-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full border" style={{ borderColor: mine ? '#ffffff' : 'var(--ink)', color: mine ? '#ffffff' : 'var(--ink)', opacity: src ? 1 : 0.4 }}
        onClick={event => { event.stopPropagation(); const node = audio.current; if (!node) return; if (node.paused) { void node.play(); setPlaying(true); } else { node.pause(); setPlaying(false); } }}>
        <Icon name={playing ? 'pause' : 'play'} size={16} style={playing ? undefined : { marginLeft: 2 }} />
      </span>
      <span className="flex h-7 flex-1 items-center gap-[2px]">{bars.map((h, i) => <span key={i} className="w-[2px]" style={{ height: h, background: 'currentColor', opacity: progress > 0 && i / bars.length <= progress ? 1 : 0.35 }} />)}</span>
      <span className="nx-micro tabular-nums" style={{ color: mine ? 'rgba(255,255,255,0.88)' : 'var(--faint)' }}>{formatVoice(file.ms || 0)}</span>
    </span>
  );
}

/** WhatsApp-style ticks: clock while sending, one tick sent, two delivered, two in black once read. */
function Ticks({ state, compact, light }: { state: NonNullable<LanMessage['receipt']>; compact?: boolean; light?: boolean }) {
  if (state === 'failed') return <span className="inline-flex items-center gap-1" style={{ color: 'var(--ink)', fontWeight: 500 }}><Icon name="alert-circle" size={13} />{compact ? '' : 'Not sent · tap to retry'}</span>;
  if (state === 'queued') return <span aria-label="Waiting" className="inline-flex" style={{ color: light ? '#fff' : 'var(--faint)' }}><Icon name="time" size={13} /></span>;
  const color = state === 'read' ? (light ? '#6CC4FF' : 'var(--read)') : light ? 'rgba(255,255,255,0.88)' : 'var(--faint)';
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
      <mark className="underline underline-offset-2" style={{ background: 'transparent', color: 'var(--ink)', fontWeight: 500 }}>{text.slice(at, at + query.length)}</mark>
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
  for (const item of list) { const key = reactionKey(item.emoji); map.set(key, (map.get(key) || 0) + 1); }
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
