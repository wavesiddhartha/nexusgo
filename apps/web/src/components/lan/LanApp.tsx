'use client';

import { previewToShow, type LinkPreviewData } from '@/lan/preview';
import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useLan, UNDO_MS, type LanMessage, type LanPeer, type LanReply, type LanSettings, type LanShare, type LanStorage, type LanTransfer, type TraceMode } from '@/lan/useLan';
import { NexusLogo } from '@/components/lan/Logo';
import { Tapback, REACTIONS } from '@/components/lan/Tapback';
import { reactionKey, loadRecent, saveRecent } from '@/components/lan/reactions';
import { IntroSheet } from '@/components/lan/IntroSheet';
import { previewOf as previewLine, sortChats, groupReactions as groupReactionList, deleteOptions, extractLinks, fileKind, matchesFilter, pushRecent, quickReactions, searchAll } from '@/lan/model';
const EmojiPicker = lazy(() => import('@/components/lan/EmojiPicker'));
const LegalScreen = lazy(() => import('@/components/lan/LegalScreen'));
import { VoiceNote, VoiceRecorder, formatVoice, type VoiceClip } from '@/components/lan/Voice';
import { Avatar, AVATAR_COLORS, AVATAR_COLOR_KEYS, AVATAR_EMOJI, avatarKey, initialsOf, parseAvatar, type AvatarPick } from '@/components/lan/Avatar';
import { CoachMark, useTip } from '@/components/lan/Coach';
import { Icon, type IconName } from '@/components/lan/Icon';
import { useChatBg, BACKGROUNDS, type BgId } from '@/lan/chatbg';
import { useStars } from '@/lan/starred';
import { SendTo } from '@/components/lan/SendTo';
import { GuestDropSheet } from '@/components/lan/GuestDrop';
import { HotspotSheet, type HotspotState } from '@/components/lan/HotspotSheet';
import { DataSavedCard } from '@/components/lan/DataSavedCard';
import type { DataSavedState } from '@/lan/datasaved';
import { CreateRoomSheet, RoomView, RoomsSection } from '@/components/lan/Rooms';
import { closedText } from '@/lan/rooms';
import { ChatBg, ChatBgPicker } from '@/components/lan/ChatBg';
import { AstryxRoot, Sheet, SheetAction, SheetGroup, warmSheets } from '@/components/lan/Sheet';
import { CONTACT } from '@/legal/copy';
import type { LegalKind } from '@/components/lan/LegalScreen';
import { playReceivedSound, playSentSound } from '@/lib/sounds';

type Tab = 'chats' | 'files' | 'you';

const ImageViewer = lazy(() => import('@/components/lan/ImageViewer'));
/** Bundled message tones (res/raw/tone_*.wav, original synthesized audio) plus the phone's default. */
const SOUND_LABELS: Record<string, string> = { default: 'Phone default', pebble: 'Pebble', bloom: 'Bloom', chirp: 'Chirp', marimba: 'Marimba', bubble: 'Bubble' };
/** Alerts can be sent once per 30 s per person; the engine enforces the same window. */
const NUDGE_MS = 30_000;
/** Sheet and dialog titles: Inter 600, tight, sentence case (ChatGPT scale). */
const SERIF = { fontFamily: 'var(--font-sans), system-ui, sans-serif', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--ink)', textTransform: 'none', lineHeight: 1.1 } as const;
/** Bubbles from the same person within this window sit together with tight spacing. */
const GROUP_MS = 3 * 60_000;
/** How many messages a chat draws at first, and how many more each time you reach the top. */
const WINDOW = 80;

export function LanApp() {
  useChatBg(); // decodes the chosen background while the chat list shows
  return <AstryxRoot><LanAppInner /></AstryxRoot>;
}

function LanAppInner() {
  const lan = useLan();
  // Warm the sheet code once the first screen is up, so the first tap never waits (and startup never pays for it).
  useEffect(() => {
    const idle = window.setTimeout(warmSheets, 1200);
    return () => window.clearTimeout(idle);
  }, []);
  const [tab, setTab] = useState<Tab>('chats');
  const [openId, setOpenId] = useState<string | null>(null);
  // A message to scroll to once its chat opens (search results, starred list).
  const [jump, setJump] = useState<string | null>(null);
  // Shared in from another app, or forwarded from a chat: who should get it.
  const [sendTo, setSendTo] = useState<LanShare | null>(null);
  const openAt = useCallback((peerId: string, msgId?: string) => { setTab('chats'); setOpenId(peerId); setJump(msgId || null); }, []);
  const [legal, setLegal] = useState<LegalKind | null>(null);
  const [intro, setIntro] = useState(true);
  const [setupName, setSetupName] = useState('');
  const [askPerm, setAskPerm] = useState(false);
  const [needLan, setNeedLan] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const lanRef = useRef(lan);
  lanRef.current = lan;
  const [settings, setSettings] = useState<LanSettings | null>(null);
  const deletedBatch = useRef<{ ids: string[]; at: number }>({ ids: [], at: 0 });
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
  const takeShare = useCallback((share: LanShare) => {
    if (!share.quick) { setSendTo(share); return; }
    void lanRef.current.clearShare();
    void lanRef.current.quickShare().then(next => {
      if (next && next !== 'empty') setSendTo(next);
      else if (next === 'empty') toast('Copy some text or pick a picture to share');
    });
  }, []);
  useEffect(() => { if (lan.started) void lanRef.current.pendingShare().then(share => { if (share) takeShare(share); }); }, [lan.started, takeShare]);
  function closeSendTo() { setSendTo(null); void lan.clearShare(); }

  useEffect(() => {
    return lan.subscribe(event => {
      if (event.type === 'share' && event.share) { setOpenId(null); takeShare(event.share); return; }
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

  /** Saves another copy of a received file to Downloads or the gallery; every tap makes a new one. */
  function saveFile(id: string, quiet = false) {
    const job = lan.saveToDevice(id);
    void job.then(where => { if (!quiet) toast(`Saved to ${where}`); }).catch(err => toast.error(err instanceof Error ? err.message : 'Could not save the file'));
    return job;
  }

  function openFile(id: string) {
    void lan.openFile(id).catch(err => toast.error(err instanceof Error ? err.message : 'Could not open the file'));
  }

  const [roomOpen, setRoomOpen] = useState(false);
  const [newRoom, setNewRoom] = useState(false);
  const room = lan.rooms.current || null;
  const showRoom = roomOpen && !!room && !openId;
  useEffect(() => { if (!lan.roomClosed) return; toast(closedText(lan.roomClosed)); setRoomOpen(false); lan.setRoomClosed(''); }, [lan.roomClosed]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (lan.roomError && !showRoom) { toast.error(lan.roomError); lan.setRoomError(''); } }, [lan.roomError, showRoom]); // eslint-disable-line react-hooks/exhaustive-deps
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
        <div key={openPeer ? `chat:${openPeer.id}` : showRoom ? 'room' : `tab:${tab}`} className={`flex min-h-0 flex-1 flex-col ${openPeer || showRoom ? 'nx-screen-push' : 'nx-screen-fade'}`}>
        {showRoom && room ? (
          <RoomView room={room} messages={lan.roomMessages[room.id] || []} myId={lan.me?.id || ''} error={lan.roomError}
            onBack={() => { setRoomOpen(false); lan.setRoomError(''); }}
            onSend={async text => { const ok = await lan.roomSend(text); if (ok) playSentSound(); return ok; }}
            onFile={() => void lan.roomSendFile()}
            onLeave={() => void lan.roomLeave().then(ok => { if (ok) { setRoomOpen(false); toast('You left the room'); } })}
            onEnd={() => void lan.roomEnd().then(ok => { if (ok) { setRoomOpen(false); toast('Room ended'); } })}
            onOpenFile={openFile} />
        ) : openPeer ? (
          <ChatView
            traceOn={lan.trace.mode !== 'off'}
            peer={openPeer}
            messages={lan.messages[openPeer.id] || []}
            typing={isTyping(lan.typing[openPeer.id], now) || lan.demo === 'typing'}
            transfers={Object.values(lan.transfers).filter(item => item.peerId === openPeer.id)}
            waiting={lan.waiting.filter(item => item.peerId === openPeer.id)}
            now={now}
            onBack={() => setOpenId(null)}
            jumpId={jump}
            onReadClip={lan.readClip}
            onForward={setSendTo}
            onJumped={() => setJump(null)}
            onSend={(text, reply) => { playSentSound(); void lan.sendChat(openPeer.id, text, reply).catch(() => undefined); }} // the bubble itself turns into a red Not delivered
            onTyping={on => void lan.sendTyping(openPeer.id, on).catch(() => undefined)}
            onFile={(file, ms) => { void lan.sendFile(openPeer.id, file, ms).catch(err => toast.error(err instanceof Error ? err.message : 'Send failed')); }}
            onCancel={id => lan.cancelTransfer(id)}
            onPause={lan.nativeFiles ? lan.pauseTransfer : undefined}
            onResume={lan.nativeFiles ? lan.resumeTransfer : undefined}
            onRetry={id => void lan.retryMessage(openPeer.id, id).catch(() => undefined)}
            onReact={(id, emoji) => void lan.sendReact(openPeer.id, id, emoji).catch(err => toast.error(err instanceof Error ? err.message : 'Could not react'))}
            onOpenFile={openFile}
            onEdit={(id, text) => void lan.editMessage(openPeer.id, id, text).catch(err => toast.error(err instanceof Error ? err.message : 'Could not edit the message'))}
            onSaveFile={saveFile}
            onShareFile={id => void lan.share({ id }).catch(err => toast.error(err instanceof Error ? err.message : 'Could not share'))}
            onDropFile={id => void lan.dropStart({ id })}
            myId={lan.me?.id || ''}
            onNudge={() => void sendNudge(openPeer)}
            nudgeWait={Math.max(0, Math.ceil(((nudgedAt[openPeer.id] || 0) + NUDGE_MS - now) / 1000))}
            peerAlerts={!settings?.alertsOff.includes(openPeer.id)}
            onPeerAlerts={on => void togglePeerAlerts(openPeer.id, on)}
            onBlock={() => { const name = openPeer.name; void lan.block(openPeer.id).then(() => { setOpenId(null); toast(`Blocked ${name}`); }).catch(() => toast.error('Could not block')); }}
            onPick={lan.nativeFiles ? kind => void lan.pickFile(openPeer.id, kind).catch(err => toast.error(err instanceof Error ? err.message : 'Could not open the picker')) : undefined}
            onDelete={(id, everyone) => {
              lan.deleteMessage(openPeer.id, id, everyone);
              // One toast for a batch (multi-select); Undo brings back every message in it.
              const batch = deletedBatch.current;
              if (Date.now() - batch.at > 1500) batch.ids = [];
              batch.ids.push(id);
              batch.at = Date.now();
              const ids = [...batch.ids];
              toast(ids.length > 1 ? `${ids.length} messages deleted` : 'Message deleted', { id: 'deleted', duration: UNDO_MS - 500, action: { label: 'Undo', onClick: () => ids.forEach(item => lan.undoDelete(item)) } });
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
            peers={lan.peers}
            messages={lan.messages}
            onJump={openAt}
            trace={lan.trace}
            onTrace={mode => void lan.setTrace(mode)}
            hotspot={lan.hotspot}
            onHotspot={on => void lan.setHotspotOn(on)}
            loadDataSaved={lan.loadDataSaved}
            resetDataSaved={lan.resetDataSaved}
            blocked={lan.blockedIds.map(id => { const person = [...lan.blockedPeers, ...lan.peers].find(item => item.id === id); return { id, name: person?.name || `Phone ${id.slice(0, 4).toUpperCase()}`, avatar: person?.avatar }; })}
            onUnblock={id => void lan.unblock(id).then(() => toast('Unblocked')).catch(() => toast.error('Could not unblock'))}
            loadStorage={lan.storage}
            onClearCache={() => lan.clearCache().then(() => { toast('Cache cleared'); }).catch(err => { toast.error(err instanceof Error ? err.message : 'Could not clear the cache'); })}
            onErase={() => lan.eraseLocal().then(() => toast('Deleted on this phone')).catch(err => toast.error(err instanceof Error ? err.message : 'Could not delete'))}
          />
        ) : tab === 'files' ? (
          <FilesView messages={lan.messages} peers={lan.peers} transfers={Object.values(lan.transfers)} now={now} onCancel={id => lan.cancelTransfer(id)} onPause={lan.nativeFiles ? lan.pauseTransfer : undefined} onResume={lan.nativeFiles ? lan.resumeTransfer : undefined} onOpen={(id, msgId) => openAt(id, msgId)} onOpenFile={openFile} onSaveFile={saveFile}
            onDelete={(peerId, id, everyone) => { lan.deleteMessage(peerId, id, everyone); toast('Deleted', { id: 'deleted', duration: UNDO_MS - 500, action: { label: 'Undo', onClick: () => lan.undoDelete(id) } }); }}
            onShare={target => void lan.share(target).catch(err => toast.error(err instanceof Error ? err.message : 'Could not share'))}
            onDrop={(id, pick) => void (pick === 'folder' ? lan.dropPickFolderAndStart() : pick ? lan.dropPickAndStart() : lan.dropStart({ id }))} />
        ) : (
          <ChatList
            ready={lan.ready}
            onlineCount={onlineCount}
            peers={lan.peers}
            messages={lan.messages}
            typing={lan.typing}
            now={now}
            onOpen={openAt}
            askPerm={(askPerm || needLan) && !lan.demo}
            needLan={needLan}
            onAllow={allowPerms}
            muted={settings?.muted || []}
            onMute={(id, on) => {
              setSettings(prev => prev ? { ...prev, muted: on ? [...(prev.muted || []).filter(x => x !== id), id] : (prev.muted || []).filter(x => x !== id) } : prev);
              void lan.setMute(id, on).then(() => (on ? toast('Muted', { description: 'No sound or pop-up for new messages. Alerts still come through.' }) : toast('Unmuted'))).catch(() => toast.error('Could not change mute'));
            }}
            onClear={id => void lan.clearChat(id).then(() => toast('Chat deleted')).catch(() => toast.error('Could not delete the chat'))}
            rooms={lan.isNative() ? (
              <RoomsSection rooms={lan.rooms} latest={room ? (lan.roomMessages[room.id] || []).slice(-1)[0] : undefined}
                onOpen={() => setRoomOpen(true)} onCreate={() => setNewRoom(true)}
                onJoin={r => void lan.roomJoin(r.id).then(ok => { if (ok) setRoomOpen(true); })} />
            ) : undefined}
          />
        )}
        </div>
        {!openPeer && !showRoom && !legal && !intro && (
          <nav className="nx-tabbar relative grid grid-cols-3 border-t" style={{ background: 'var(--surface)', borderColor: 'var(--line)', paddingBottom: 'var(--safe-bottom)' }}>
            <TabButton active={tab === 'chats'} label="Chats" onClick={() => setTab('chats')} badge={totalUnread(lan.messages)} />
            <TabButton active={tab === 'files'} label="Files" onClick={() => setTab('files')} />
            <TabButton active={tab === 'you'} label="Profile" onClick={() => setTab('you')} />
          </nav>
        )}
      </div>
      {legal && <Suspense fallback={null}><LegalScreen kind={legal} onBack={() => setLegal(null)} /></Suspense>}
      <AlertSheet
        call={calling}
        peer={lan.peers.find(peer => peer.id === calling?.peerId)}
        onDismiss={() => { if (calling) void lan.dismissAlert(calling.peerId).catch(() => undefined); setCalling(null); }}
        onReply={() => { if (!calling) return; void lan.dismissAlert(calling.peerId).catch(() => undefined); setLegal(null); setTab('chats'); setOpenId(calling.peerId); setCalling(null); }}
      />
      <GuestDropSheet drop={lan.drop} onStop={() => void lan.dropClose()} />
      <CreateRoomSheet open={newRoom} onClose={() => setNewRoom(false)} onCreate={async name => { const ok = await lan.roomCreate(name); if (ok) setRoomOpen(true); return ok; }} />
      <SendTo share={sendTo} peers={lan.peers} messages={lan.messages} transfers={lan.transfers} onClose={closeSendTo}
        onSend={async peerIds => {
          if (!sendTo) return [];
          try {
            const ids = await lan.sendToMany(peerIds, sendTo);
            if (!sendTo.items.length) { toast(peerIds.length > 1 ? `Sent to ${peerIds.length} people` : 'Sent'); void lan.clearShare(); }
            return ids;
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Could not send');
            return [];
          }
        }} />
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
        ? (
          <h1 className="nx-wordmark flex items-center gap-2.5 text-[28px] leading-[34px]" style={{ color: 'var(--ink)' }}>
            <NexusLogo size={32} className="shrink-0 translate-y-[1px]" />NexusGo
          </h1>
        )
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
  ready, onlineCount, peers, messages, typing, now, onOpen, askPerm, onAllow, needLan, muted, onMute, onClear, rooms,
}: {
  rooms?: React.ReactNode;
  ready: boolean;
  onlineCount: number;
  peers: LanPeer[];
  messages: Record<string, LanMessage[]>;
  typing: Record<string, number>;
  now: number;
  onOpen: (id: string, msgId?: string) => void;
  askPerm: boolean;
  needLan?: boolean;
  onAllow: () => void;
  muted: string[];
  onMute: (id: string, on: boolean) => void;
  onClear: (id: string) => void;
}) {
  useEffect(() => { if (peers.length) performance.mark('nx-chats'); }, [peers.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [pins, setPins] = useState<string[]>([]);
  useEffect(() => { try { setPins(JSON.parse(localStorage.getItem(PIN_KEY) || '[]')); } catch { /* storage blocked */ } }, []);
  const [menuPeer, setMenuPeer] = useState<LanPeer | null>(null);
  const [confirmClear, setConfirmClear] = useState<LanPeer | null>(null);
  const onHold = useCallback((peer: LanPeer) => setMenuPeer(peer), []);
  const openRef = useRef(onOpen);
  openRef.current = onOpen;
  const openChat = useCallback((id: string) => openRef.current(id), []);
  const togglePin = (id: string) => {
    setPins(prev => {
      const next = prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id].slice(-6);
      try { localStorage.setItem(PIN_KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
      return next;
    });
  };
  const pinTip = useTip('pin', peers.length > 0);
  const unreadTotal = peers.filter(peer => unreadOf(messages[peer.id]) > 0).length;
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Two letters or more: chats match by name here, and messages show grouped below.
    const shown = peers
      .filter(peer => !q || peer.name.toLowerCase().includes(q) || (q.length < 2 && !!matchOf(messages[peer.id], q)))
      .filter(peer => filter === 'all' || unreadOf(messages[peer.id]) > 0);
    return sortChats(shown, id => lastOf(messages[id])?.ts || peers.find(peer => peer.id === id)?.seen || 0, pins);
  }, [peers, messages, query, filter, pins]);
  const found = useMemo(() => (filter === 'all' ? searchAll(messages, query).filter(group => peers.some(peer => peer.id === group.peerId)) : []), [messages, query, filter, peers]);

  return (
    <div className="flex-1 overflow-y-auto">
      <LargeTitle title="NexusGo" trailing={<WifiPill ready={ready} count={onlineCount} />} />
      <div className="px-5 pt-6">
        <SearchField value={query} onChange={setQuery} label="Search chats and messages" placeholder="Search chats and messages" />
        <FilterPills label="Show" value={filter} onChange={value => setFilter(value)} className="mt-4"
          items={[{ value: 'all', label: 'All', icon: 'chatbubbles' }, { value: 'unread', label: 'Unread', icon: 'mail-open', badge: unreadTotal }]} />
        {askPerm && (
          <div className="nexus-rise mt-4 flex items-center gap-3 rounded-[20px] px-4 py-3" style={{ background: 'var(--fill)' }}>
            <span className="flex-1 text-[16px] font-normal leading-snug">{needLan ? 'Allow Nearby devices so NexusGo can find people on this Wi‑Fi.' : 'Allow notifications so you know when someone writes.'}</span>
            <button type="button" onClick={onAllow} className="nx-btn nx-btn-primary nx-btn-sm shrink-0">Allow</button>
          </div>
        )}
        {!query && filter === 'all' && rooms}
      </div>
      <Sheet open={!!menuPeer} onClose={() => setMenuPeer(null)} label={menuPeer ? menuPeer.name : 'Chat'}>
        {menuPeer && (
          <>
            <div className="flex items-center gap-3 pb-1 pt-2">
              <Avatar seed={menuPeer.id} name={menuPeer.name} choice={menuPeer.avatar} size={48} online={isOnline(menuPeer)} />
              <p className="text-[20px]" style={SERIF}>{menuPeer.name}</p>
            </div>
            <SheetGroup>
              <SheetAction icon="pin" label={pins.includes(menuPeer.id) ? 'Unpin' : 'Pin to top'} onClick={() => { togglePin(menuPeer.id); setMenuPeer(null); }} />
              <SheetAction icon={muted.includes(menuPeer.id) ? 'notifications' : 'notifications-off'} label={muted.includes(menuPeer.id) ? 'Unmute' : 'Mute'} onClick={() => { onMute(menuPeer.id, !muted.includes(menuPeer.id)); setMenuPeer(null); }} />
              <SheetAction icon="chatbubble" label="Open chat" onClick={() => { const id = menuPeer.id; setMenuPeer(null); onOpen(id); }} />
              <SheetAction icon="trash" label="Delete chat" danger last onClick={() => { const target = menuPeer; setMenuPeer(null); setConfirmClear(target); }} />
            </SheetGroup>
          </>
        )}
      </Sheet>
      <Sheet open={!!confirmClear} onClose={() => setConfirmClear(null)} label="Delete chat">
        <p className="pt-2 text-[20px]" style={SERIF}>Delete chat with {confirmClear?.name}?</p>
        <p className="pb-1 pt-3 text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>All messages with {confirmClear?.name} leave this phone. Their phone keeps its copy. Files saved to Downloads stay.</p>
        <div className="mt-5 grid gap-2">
          <button type="button" onClick={() => { if (confirmClear) onClear(confirmClear.id); setConfirmClear(null); }} className="nx-btn nx-btn-danger w-full">Delete chat</button>
          <button type="button" onClick={() => setConfirmClear(null)} className="nx-btn nx-btn-secondary w-full">Cancel</button>
        </div>
      </Sheet>
      <CoachMark open={pinTip.show && !menuPeer} onDone={pinTip.done} title="Pin, mute or delete"
        body="Hold a chat to pin the people you talk to most, mute a chat or delete it."
        art={<PinArt peers={peers} />} />
      <div className="mb-4 mt-3">
        {peers.length === 0 ? (
          <div className="nexus-rise px-5 pb-8 pt-[12vh]">
            <p className="nx-serif text-[20px]">No one here yet</p>
            <p className="mt-3 max-w-[300px] text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>Open NexusGo on another phone on this Wi‑Fi. They appear here. No sign-up, no numbers.</p>
          </div>
        ) : rows.length === 0 && found.length === 0 ? (
          <div className="nexus-rise px-5 pt-12">
            <p className="text-[17px] font-semibold">{filter === 'unread' ? 'Nothing unread' : `No results for “${query.trim()}”`}</p>
            <p className="mt-2 text-[14px]" style={{ color: 'var(--ink-soft)' }}>{filter === 'unread' ? 'You are up to date.' : 'Try a name or another word.'}</p>
          </div>
        ) : rows.map(peer => {
          const q = query.trim().toLowerCase();
          const last = lastOf(messages[peer.id]);
          const hit = q && !peer.name.toLowerCase().includes(q) ? matchOf(messages[peer.id], q) : undefined;
          return (
            <ChatRow key={peer.id} peer={peer} last={last} unread={unreadOf(messages[peer.id])} online={isOnline(peer)}
              typingNow={isTyping(typing[peer.id], now)} hit={hit} query={hit ? query.trim() : ''} when={last ? when(last.ts, now) : ''}
              muted={muted.includes(peer.id)} pinned={pins.includes(peer.id)} onHold={onHold} onOpen={openChat} />
          );
        })}
        {found.length > 0 && (
          <div className="nexus-fade pb-2" aria-label="Messages">
            <p className="nx-micro px-5 pb-1 pt-5" style={{ color: 'var(--ink-faint)' }}>Messages</p>
            {found.map(group => {
              const peer = peers.find(item => item.id === group.peerId)!;
              return (
                <div key={group.peerId} className="pt-2">
                  <p className="flex items-center gap-2 px-5 pb-1 text-[14px] font-semibold">
                    <span className="truncate">{peer.name}</span>
                    {group.total > group.hits.length && <span className="font-normal" style={{ color: 'var(--ink-faint)' }}>{group.total}</span>}
                  </p>
                  {group.hits.map(hit => (
                    <button key={hit.id} type="button" onClick={() => onOpen(peer.id, hit.id)}
                      className="flex min-h-[48px] w-full items-center gap-3 px-5 py-1.5 text-left active:bg-[var(--fill)]">
                      {hit.file && <Icon name={fileKind(hit.file) === 'media' ? 'image' : 'document'} size={16} style={{ color: 'var(--ink-faint)' }} />}
                      <span className="min-w-0 flex-1 truncate text-[15px]" style={{ color: 'var(--ink-soft)' }}>
                        {hit.mine && <span style={{ color: 'var(--ink-faint)' }}>You: </span>}
                        <Highlight text={hit.file?.name && !hit.text ? hit.file.name : hit.text || ''} query={query.trim()} />
                      </span>
                      <span className="nx-micro shrink-0 tabular-nums" style={{ color: 'var(--ink-faint)' }}>{when(hit.ts, now)}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

type ChatRowProps = {
  peer: LanPeer; last: LanMessage | undefined; unread: number; online: boolean; typingNow: boolean; hit?: LanMessage; query: string;
  when: string; muted: boolean; pinned: boolean; onHold: (peer: LanPeer) => void; onOpen: (id: string) => void;
};

/** One chat row. Memoised: a message in one chat no longer re-renders every other row. */
const ChatRow = memo(function ChatRow({ peer, last, unread, online, typingNow, hit, query, when: whenText, muted: isMuted, pinned, onHold, onOpen }: ChatRowProps) {
  const press = useLongPress<LanPeer>(onHold);
  const line = previewLine(last);
  return (
    <button type="button" {...press(peer)} onClick={() => press.clicked() && onOpen(peer.id)} data-chat={peer.id}
              className="flex w-full items-center gap-3.5 px-5 py-2.5 text-left active:bg-[var(--fill)]">
              <Avatar seed={peer.id} name={peer.name} choice={peer.avatar} size={52} online={online} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="nx-name truncate leading-tight">{peer.name}</span>
                    {isMuted && <Icon name="notifications-off" size={14} style={{ color: 'var(--ink-faint)' }} label="Muted" />}
                  </span>
                  <span className="text-[12px] shrink-0" style={{ color: unread ? 'var(--badge)' : 'var(--ink-faint)', fontWeight: unread ? 600 : 400 }}>{whenText}</span>
                </span>
                <span className="mt-1 flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-1 text-[14px]" style={{ color: typingNow ? 'var(--ink)' : 'var(--ink-soft)' }}>
                    {typingNow ? <span style={{ color: 'var(--online)' }}>Typing…</span> : hit ? <span className="truncate"><Highlight text={hit.text || hit.file?.name || ''} query={query} /></span> : (
                      <>
                        {last?.mine && !last.deleted && listStatus(last) && (
                          <span className="shrink-0" style={{ color: 'var(--danger)' }}>{listStatus(last)} ·</span>
                        )}
                        {line.icon && <Icon name={PREVIEW_ICON[line.icon]} size={16} style={{ flexShrink: 0 }} />}
                        <span className={`truncate ${last?.deleted ? 'italic' : ''}`}>{last ? (last.mine && !last.deleted && !last.file && !listStatus(last) ? `You: ${line.text}` : line.text) : previewOf(last, online, peer)}</span>
                      </>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {pinned && <Icon name="pin" size={14} style={{ color: 'var(--ink-faint)', transform: 'rotate(45deg)' }} label="Pinned" />}
                    {unread > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[12px] font-semibold tabular-nums" style={{ background: isMuted ? 'var(--mute-fill)' : 'var(--badge)', color: '#ffffff' }}>{unread > 99 ? '99+' : unread}</span>}
                  </span>
                </span>
              </span>
            </button>
  );
});

const PREVIEW_ICON: Record<'mic' | 'image' | 'video' | 'file' | 'ban', IconName> = { mic: 'mic', image: 'image', video: 'videocam', file: 'document', ban: 'ban' };

/** Filter chips: two or more pills side by side, black when on, soft grey when off, each with an icon. */
function FilterPills<T extends string>({ label, value, onChange, items, className = '' }: {
  label: string; value: T; onChange: (value: T) => void; className?: string;
  items: { value: T; label: string; icon: IconName; badge?: number }[];
}) {
  return (
    <div role="tablist" aria-label={label} className={`-mx-5 flex gap-2 overflow-x-auto px-5 ${className}`} style={{ scrollbarWidth: 'none' }}>
      {items.map(item => {
        const on = item.value === value;
        return (
          <button key={item.value} type="button" role="tab" aria-selected={on} onClick={() => onChange(item.value)}
            className="nexus-press nx-hit-y flex h-9 shrink-0 items-center gap-2 rounded-full pl-3 pr-3.5 text-[14px] font-medium"
            style={{ background: on ? 'var(--ink)' : 'var(--fill)', color: on ? 'var(--on-ink)' : 'var(--ink)', transition: 'background-color 200ms var(--ease), color 200ms var(--ease)' }}>
            <Icon name={item.icon} size={16} />
            <span>{item.label}</span>
            {!!item.badge && (
              <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[11px] font-semibold tabular-nums"
                style={{ background: on ? 'var(--on-ink)' : 'var(--badge)', color: on ? 'var(--ink)' : '#ffffff', transition: 'background-color 200ms var(--ease), color 200ms var(--ease)' }}>
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

const PIN_KEY = 'nexus.pinned.v1';
/** How far a bubble travels before letting go starts a reply. */
const SWIPE_REPLY = 56;
const CLIP_KEY = 'nexus.clip.offered';
/** "Paste link: example.com/menu…" or "Paste “Dinner at 8…”" on one line. */
function clipLabel(text: string) {
  const one = text.replace(/\s+/g, ' ').trim();
  const link = /^https?:\/\/\S+$/i.test(one) ? one.replace(/^https?:\/\/(www\.)?/i, '') : '';
  if (link) return `Paste link: ${link.length > 36 ? `${link.slice(0, 36)}…` : link}`;
  return `Paste “${one.length > 40 ? `${one.slice(0, 40)}…` : one}”`;
}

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
        <span className="absolute -bottom-3 right-2 flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[13px]" style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}>❤️</span>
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
  peer, messages, typing, transfers, waiting, now, onBack, onSend, onTyping, onFile, onCancel, onPause, onResume, onDelete, onRetry, onReact, onOpenFile, onEdit, onSaveFile, onShareFile, onDropFile, onPick, myId, onBlock, jumpId, onJumped, onReadClip, onForward,
  onNudge, nudgeWait, peerAlerts, onPeerAlerts, traceOn,
}: {
  traceOn?: boolean;
  onEdit: (id: string, text: string) => void;
  onSaveFile: (id: string, quiet?: boolean) => Promise<unknown> | void;
  onShareFile: (id: string) => void;
  onDropFile?: (id: string) => void;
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
  onPause?: (id: string) => void;
  onResume?: (id: string) => void;
  onDelete: (id: string, everyone: boolean) => void;
  onRetry: (id: string) => void;
  onReact: (id: string, emoji: string) => void;
  onOpenFile: (id: string) => void;
  onPick?: (kind: 'any' | 'media') => void;
  myId: string;
  onBlock: () => void;
  jumpId?: string | null;
  onJumped?: () => void;
  onReadClip?: (since?: number) => Promise<{ stamp?: number; text?: string }>;
  onForward?: (share: LanShare) => void;
}) {
  const [peerMenu, setPeerMenu] = useState<'menu' | 'confirm' | 'bg' | null>(null);
  const [attach, setAttach] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const reportHref = `mailto:${CONTACT}?subject=${encodeURIComponent('NexusGo report')}&body=${encodeURIComponent(`Reported device id: ${peer.id}\nReported name: ${peer.name}\nMy device id: ${myId}\n\nWhat happened:\n`)}`;
  const [text, setText] = useState('');
  const [menu, setMenuState] = useState<{ msg: LanMessage; rect: DOMRect } | null>(null);
  const [info, setInfo] = useState<LanMessage | null>(null);
  const [replyTo, setReplyTo] = useState<LanMessage | null>(null);
  /** The message whose text is being changed in the composer. */
  const [editing, setEditing] = useState<LanMessage | null>(null);
  const [viewer, setViewer] = useState<LanMessage | null>(null);
  const bg = useChatBg(peer.id);
  const [confirmDelete, setConfirmDelete] = useState<LanMessage[] | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { setRecent(loadRecent()); }, []);
  const [pickFor, setPickFor] = useState<LanMessage | null>(null);
  const pickerUsed = useRef(false);
  if (pickFor) pickerUsed.current = true;
  const [whoFor, setWhoFor] = useState<LanMessage | null>(null);
  const [selected, setSelected] = useState<string[] | null>(null);
  const chipHold = useLongPress<LanMessage>(msg => setWhoFor(msg));
  const inputRef = useRef<HTMLInputElement>(null);
  /** Opens the tapback overlay for the bubble under the finger. */
  const setMenu = (msg: LanMessage | null) => {
    if (!msg) { setMenuState(null); return; }
    if (selected) return;
    if (msg.deleted) { setConfirmDelete([msg]); return; }
    const node = scroller.current?.querySelector<HTMLElement>(`[data-bubble="${CSS.escape(msg.id)}"]`);
    const rect = node?.getBoundingClientRect();
    if (rect) setMenuState({ msg, rect });
  };
  function jumpTo(id: string) {
    const reveal = () => {
      const node = scroller.current?.querySelector<HTMLElement>(`[data-msg="${CSS.escape(id)}"]`);
      if (!node) { toast('That message is no longer here'); return; }
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Pictures above may still be decoding and push it away; settle it once more without animation.
      window.setTimeout(() => {
        const box = scroller.current?.getBoundingClientRect();
        const at = node.getBoundingClientRect();
        if (box && (at.top < box.top + 40 || at.bottom > box.bottom - 40)) node.scrollIntoView({ block: 'center' });
      }, 520);
      node.animate([{ opacity: 1, transform: 'none' }, { opacity: 0.45, transform: 'scale(1.03)' }, { opacity: 1, transform: 'none' }, { opacity: 0.45, transform: 'scale(1.03)' }, { opacity: 1, transform: 'none' }], { duration: 1100, easing: 'ease-in-out', delay: 250 });
    };
    const index = shown.findIndex(item => item.id === id);
    if (index >= 0 && index < offset) { setLimit(shown.length - index + 10); requestAnimationFrame(() => requestAnimationFrame(reveal)); return; }
    reveal();
  }
  useEffect(() => {
    if (!jumpId) return;
    const timer = window.setTimeout(() => { jumpTo(jumpId); onJumped?.(); }, 280); // after the push transition
    return () => window.clearTimeout(timer);
  }, [jumpId]); // eslint-disable-line react-hooks/exhaustive-deps
  const stars = useStars();
  // Clipboard quick-send: asked only while this chat is open and the composer is empty, offered once per copied item.
  const [clip, setClip] = useState<{ stamp: number; text: string } | null>(null);
  function checkClip() {
    if (!onReadClip || text || editing) return;
    let since = -1;
    try { since = Number(localStorage.getItem(CLIP_KEY) || -1); } catch { /* storage blocked */ }
    void onReadClip(since).then(got => { if (got.text && got.stamp !== since) setClip({ stamp: got.stamp || 0, text: got.text }); });
  }
  function doneClip() {
    if (clip) { try { localStorage.setItem(CLIP_KEY, String(clip.stamp)); } catch { /* storage blocked */ } }
    setClip(null);
  }
  useEffect(() => {
    const timer = window.setTimeout(checkClip, 400);
    const onVisible = () => { if (document.visibilityState === 'visible') checkClip(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [voice, setVoice] = useState<{ restore?: VoiceClip } | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [unseen, setUnseen] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const typeTimer = useRef(0);
  const hold = useRef(0);
  const held = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  // Swipe right on a bubble to reply. Moves only transform/opacity, straight on the node, no re-renders.
  const swipe = useRef<{ el: HTMLElement; icon: HTMLElement | null; dx: number; on: boolean } | null>(null);
  function swipeEnd(msg: LanMessage) {
    const s = swipe.current;
    swipe.current = null;
    if (!s || !s.on) return;
    held.current = true; // the click that follows a swipe is not a tap
    s.el.style.transition = 'transform 180ms cubic-bezier(.2,.8,.2,1)';
    s.el.style.transform = '';
    if (s.icon) { s.icon.style.transition = 'opacity 180ms'; s.icon.style.opacity = '0'; }
    if (s.dx >= SWIPE_REPLY && !selected && !msg.deleted) {
      navigator.vibrate?.(10);
      setReplyTo(msg);
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }
  const lastCount = useRef(messages.length);
  const linked = peer.linked;
  const online = isOnline(peer);
  const q = query.trim().toLowerCase();
  const shown = useMemo(() => q ? messages.filter(msg => (msg.text || msg.file?.name || '').toLowerCase().includes(q)) : messages, [messages, q]);
  const statusId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const msg = messages[i];
      if (msg.kind === 'system') continue;
      return msg.mine && !msg.deleted ? msg.id : null;
    }
    return null;
  }, [messages]);
  // Long chats render the newest messages first; older ones load as you scroll up (keeps typing and scrolling light).
  const [limit, setLimit] = useState(WINDOW);
  const offset = q ? 0 : Math.max(0, shown.length - limit);
  const visible = offset ? shown.slice(offset) : shown;
  // Latest handlers for the memoised rows; refreshed every render so a row never calls a stale closure.
  const rowActions = useRef<RowActions>(null as unknown as RowActions);
  rowActions.current = { held, start, swipe, hold, chipHold, setMenu, swipeEnd, tapBubble, jumpTo, setViewer, onOpenFile, toggleReaction, onRetry, toggleSelect };
  const anchor = useRef<{ height: number; top: number } | null>(null);
  function showEarlier() {
    const node = scroller.current;
    if (node) anchor.current = { height: node.scrollHeight, top: node.scrollTop };
    setLimit(value => value + WINDOW);
  }
  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node || !anchor.current) return;
    node.scrollTop = anchor.current.top + (node.scrollHeight - anchor.current.height);
    anchor.current = null;
  }, [limit]);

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

  // Layout is read at most once per frame, never once per scroll event.
  const scrollFrame = useRef(0);
  function onScroll() {
    if (scrollFrame.current) return;
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = 0;
      const node = scroller.current;
      if (!node) return;
      const top = node.scrollTop;
      const bottom = node.scrollHeight - top - node.clientHeight < 80;
      if (top < 240 && offset > 0 && !anchor.current) showEarlier();
      setAtBottom(bottom);
      if (bottom) setUnseen(0);
    });
  }
  useEffect(() => () => cancelAnimationFrame(scrollFrame.current), []);

  function changeText(value: string) {
    setText(value);
    onTyping(!!value);
    window.clearTimeout(typeTimer.current);
    typeTimer.current = window.setTimeout(() => onTyping(false), 1500);
  }

  function myReaction(msg: LanMessage) { return msg.reactions?.find(item => item.mine)?.emoji || ''; }
  function toggleReaction(msg: LanMessage, emoji: string) {
    const next = myReaction(msg) === emoji ? '' : emoji;
    if (next) { const list = pushRecent(recent, next); setRecent(list); saveRecent(list); }
    onReact(msg.id, next);
  }
  function toggleSelect(id: string) {
    setSelected(prev => {
      if (!prev) return prev;
      const next = prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id];
      return next.length ? next : null;
    });
  }

  // One tap does nothing except retry a failed send; reactions and delete live on long-press only.
  function tapBubble(msg: LanMessage) {
    if (held.current) { held.current = false; return; }
    if (selected) { toggleSelect(msg.id); return; }
    if (msg.receipt === 'failed' && msg.text) onRetry(msg.id);
  }

  function pick(kind: 'any' | 'media') {
    setAttach(false);
    if (onPick) onPick(kind);
    else (kind === 'media' ? photoRef : fileRef).current?.click();
  }

  function startEdit(msg: LanMessage) {
    setReplyTo(null);
    setEditing(msg);
    setText(msg.text || '');
    window.setTimeout(() => { inputRef.current?.focus(); const end = (msg.text || '').length; inputRef.current?.setSelectionRange(end, end); }, 60);
  }

  function cancelEdit() { setEditing(null); setText(''); onTyping(false); }

  function submit() {
    const value = text.trim();
    if (!value) return;
    if (editing) {
      const target = editing;
      setEditing(null);
      setText('');
      onTyping(false);
      if (value !== target.text) onEdit(target.id, value);
      return;
    }
    setText('');
    onTyping(false);
    const reply = replyTo ? { id: replyTo.id, text: snippetOf(replyTo), from: replyTo.mine ? myId : peer.id } : undefined;
    setReplyTo(null);
    onSend(value, reply);
  }

  const reactTip = useTip('react', shown.some(item => !item.mine && item.kind !== 'system'));
  const status = typing ? 'Typing…' : linked ? 'Online' : online ? 'Connecting…' : `Offline · ${ago(peer.seen, now).toLowerCase()}`;
  const hasText = !!text.trim();

  const picked = selected ? messages.filter(msg => selected.includes(msg.id)) : [];
  return (
    <>
      {selected ? (
        <header className="relative z-10 flex items-center gap-2 border-b px-[10px] pb-2" style={{ paddingTop: 'calc(var(--safe-top) + 8px)', minHeight: 'calc(var(--safe-top) + 78px)', background: 'var(--surface)', borderColor: 'var(--line)' }}>
          <button type="button" aria-label="Cancel selection" onClick={() => setSelected(null)} className="nexus-press flex h-11 w-11 items-center justify-center" style={{ color: 'var(--ink)' }}><Icon name="close" size={24} /></button>
          <span className="flex-1 text-[17px] font-semibold" aria-live="polite">{selected.length} selected</span>
          <button type="button" aria-label="Delete selected" onClick={() => setConfirmDelete(picked)} className="nexus-press flex h-11 w-11 items-center justify-center rounded-full" style={{ color: 'var(--danger)' }}><Icon name="trash" size={22} /></button>
        </header>
      ) : (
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
          {traceOn && (
            <span className="mt-1 flex items-center gap-1 text-[11px] leading-none" style={{ color: 'var(--ink-faint)' }} aria-label="Leaves no trace is on">
              <Icon name="time" size={11} />Leaves no trace
            </span>
          )}
        </button>
        <div className="flex items-center justify-self-end">
          <button type="button" aria-label="More" onClick={() => setPeerMenu('menu')}
            className="nexus-press relative flex h-11 w-11 items-center justify-center" style={{ color: 'var(--ink)' }}>
            <Icon name="ellipsis-horizontal" size={24} />
          </button>
        </div>
      </header>
      )}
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
          <SheetAction icon="images" label="Chat background" onClick={() => setPeerMenu('bg')} />
          <ToggleRow icon="notifications" label={`Alerts from ${peer.name}`} on={peerAlerts} onChange={onPeerAlerts} flush />
          <SheetAction icon="ban" label={`Block ${peer.name}`} danger onClick={() => setPeerMenu('confirm')} />
          <SheetAction icon="flag" label={`Report ${peer.name}`} danger last onClick={() => { setPeerMenu(null); window.location.href = reportHref; }} />
        </SheetGroup>
      </Sheet>
      <Sheet open={peerMenu === 'bg'} onClose={() => setPeerMenu(null)} label="Chat background">
        <p className="pt-2 text-[20px]" style={SERIF}>Chat background</p>
        <p className="pt-1 text-[14px]" style={{ color: 'var(--ink-soft)' }}>Only for your chat with {peer.name}.</p>
        <ChatBgPicker value={bg.id} onPick={id => bg.setChat(peer.id, id)} />
        {bg.override && <button type="button" onClick={() => bg.setChat(peer.id, null)} className="nx-btn nx-btn-secondary mt-4 w-full">Use my default</button>}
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
      <div className="relative min-h-0 flex-1">
      <ChatBg id={bg.id} />
      <div ref={scroller} onScroll={onScroll} className="absolute inset-0 overflow-y-auto overflow-x-hidden px-5 pb-4 pt-2">
        {offset > 0 && (
          <div className="flex justify-center pb-2 pt-1">
            <button type="button" onClick={showEarlier} className="nx-btn nx-btn-secondary nx-btn-sm">Earlier messages</button>
          </div>
        )}
        {visible.map((msg, index) => {
          // iMessage-style: only my latest message, while it is the newest in the chat, carries a status line; a failed one always does.
          const previous = shown[offset + index - 1];
          const following = shown[offset + index + 1];
          const day = !previous || new Date(previous.ts).toDateString() !== new Date(msg.ts).toDateString();
          if (msg.kind === 'system') {
            const dayPill = day ? <DayPill ts={msg.ts} /> : null;
            return <div key={msg.id}>{dayPill}<p className="nx-micro my-3 text-center" style={{ color: 'var(--faint)' }}>{msg.text}</p></div>;
          }
          const joinsPrev = !!previous && !day && previous.kind !== 'system' && previous.mine === msg.mine && msg.ts - previous.ts < GROUP_MS;
          const joinsNext = !!following && following.kind !== 'system' && following.mine === msg.mine && following.ts - msg.ts < GROUP_MS
            && new Date(following.ts).toDateString() === new Date(msg.ts).toDateString();
          return (
            <MessageRow key={msg.id} msg={msg} day={day} joinsPrev={joinsPrev} joinsNext={joinsNext} starred={stars.has(msg.id)}
              hidden={menu?.msg.id === msg.id} selecting={!!selected} isSel={!!selected?.includes(msg.id)} isStatus={msg.id === statusId}
              peerName={peer.name} myId={myId} a={rowActions} />
          );
        })}
        {typing && !q && (
          <p className="nexus-rise nx-micro mt-3" style={{ color: 'var(--ink-faint)' }} aria-live="polite">{peer.name} is typing…</p>
        )}
        {transfers.map(transfer => (
          <div key={transfer.id} className={`mt-2.5 flex ${transfer.mine ? 'justify-end' : 'justify-start'}`}>
            <TransferCard transfer={transfer} now={now} onCancel={() => onCancel(transfer.id)} onPause={onPause && (() => onPause(transfer.id))} onResume={onResume && (() => onResume(transfer.id))} />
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
      </div>
      {!atBottom && (
        <button type="button" aria-label="Scroll to newest" onClick={() => toBottom(true)}
          className="nexus-pop fixed right-5 z-20 flex h-11 w-11 items-center justify-center rounded-full"
          style={{ bottom: 'calc(var(--safe-bottom) + 80px)', background: 'var(--fill)', color: 'var(--ink)' }}>
          <Icon name="chevron-down" size={20} />
          {unseen > 0 && <span className="absolute -top-2 -right-2 flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[12px] font-medium" style={{ background: 'var(--badge)', color: '#fff' }}>{unseen}</span>}
        </button>
      )}
      <CoachMark open={reactTip.show && !menu && !peerMenu && !attach} onDone={reactTip.done} title="Hold to react"
        body="Press and hold a message to react, reply, copy or delete it."
        art={<ReactArt />} />
      {viewer?.file && (
        <Suspense fallback={null}>
          <ImageViewer src={imageSrc(viewer.file) || ''} name={viewer.file.name} canSave={!viewer.mine && canOpenFile(viewer.file)}
            onSave={() => Promise.resolve(onSaveFile(viewer.id, true))} onOpen={canOpenFile(viewer.file) ? () => onOpenFile(viewer.id) : undefined} onClose={() => setViewer(null)} />
        </Suspense>
      )}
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
          onEdit={menu.msg.mine && !menu.msg.deleted && menu.msg.kind !== 'file' && menu.msg.text ? () => { startEdit(menu.msg); setMenu(null); } : undefined}
          onSave={!menu.msg.mine && menu.msg.file && canOpenFile(menu.msg.file) ? () => { onSaveFile(menu.msg.id); setMenu(null); } : undefined}
          onInfo={() => { setInfo(menu.msg); setMenu(null); }}
          onOpen={menu.msg.file && canOpenFile(menu.msg.file) ? () => { onOpenFile(menu.msg.id); setMenu(null); } : undefined}
          onShare={menu.msg.file && canOpenFile(menu.msg.file) ? () => { onShareFile(menu.msg.id); setMenu(null); } : undefined}
          onDrop={onDropFile && menu.msg.file && canOpenFile(menu.msg.file) ? () => { onDropFile(menu.msg.id); setMenu(null); } : undefined}
          onStar={!menu.msg.deleted ? () => { const on = !stars.has(menu.msg.id); stars.toggle(peer.id, menu.msg.id); setMenu(null); toast(on ? 'Starred' : 'Unstarred', { description: on ? 'Find it in Profile, Starred.' : undefined, id: 'starred', duration: 1600, className: 'nx-toast-passive' }); } : undefined}
          starred={stars.has(menu.msg.id)}
          onForward={onForward && !menu.msg.deleted && (menu.msg.file ? !!menu.msg.file.uri && !menu.msg.file.mime.startsWith('audio/') : !!menu.msg.text) ? () => {
            const m = menu.msg;
            setMenu(null);
            onForward(m.file ? { items: [{ name: m.file.name, size: m.file.size ?? -1, mime: m.file.mime }], uris: [m.file.uri!], at: Date.now() } : { text: m.text, items: [], at: Date.now() });
          } : undefined}
          onRetry={menu.msg.receipt === 'failed' && menu.msg.text ? () => { onRetry(menu.msg.id); setMenu(null); } : undefined}
          onDelete={() => { const target = menu.msg; setMenu(null); setConfirmDelete([target]); }}
          quick={quickReactions(recent)}
          onMore={() => { const target = menu.msg; setMenu(null); setPickFor(target); }}
          onSelect={() => { const target = menu.msg; setMenu(null); setSelected([target.id]); }}
          peerName={peer.name}
        />
      )}
      <Sheet open={!!confirmDelete} onClose={() => setConfirmDelete(null)} label="Delete message">
        {confirmDelete && (() => {
          const list = confirmDelete;
          const everyone = list.every(item => deleteOptions(item).includes('everyone'));
          const many = list.length > 1;
          const run = (wide: boolean) => { for (const item of list) onDelete(item.id, wide); setConfirmDelete(null); setSelected(null); };
          return (
            <>
              <p className="pt-2 text-[20px]" style={SERIF}>{many ? `Delete ${list.length} messages?` : 'Delete message?'}</p>
              <p className="pt-2 text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
                {everyone ? `Delete for everyone removes ${many ? 'them' : 'it'} from ${peer.name}'s phone too.` : `${many ? 'They are' : 'It is'} removed from this phone only. ${peer.name} keeps ${many ? 'theirs' : 'theirs'}.`}
              </p>
              <div className="mt-5 grid gap-2">
                {everyone && <button type="button" onClick={() => run(true)} className="nx-btn nx-btn-danger w-full">Delete for everyone</button>}
                <button type="button" onClick={() => run(false)} className={`nx-btn w-full ${everyone ? 'nx-btn-secondary nx-danger' : 'nx-btn-danger'}`}>Delete for me</button>
                <button type="button" onClick={() => setConfirmDelete(null)} className="nx-btn nx-btn-secondary w-full">Cancel</button>
              </div>
            </>
          );
        })()}
      </Sheet>
      {(pickFor || pickerUsed.current) && (
        <Suspense fallback={null}>
          <EmojiPicker open={!!pickFor} recent={recent} onClose={() => setPickFor(null)}
            onPick={emoji => { const target = pickFor; setPickFor(null); if (target) toggleReaction(target, emoji); }} />
        </Suspense>
      )}
      <Sheet open={!!whoFor} onClose={() => setWhoFor(null)} label="Reactions">
        {whoFor && (() => {
          const live = messages.find(item => item.id === whoFor.id) || whoFor;
          const list = live.reactions || [];
          return (
            <>
              <p className="pt-2 text-[20px]" style={SERIF}>Reactions</p>
              <SheetGroup>
                {list.length === 0 && <p className="py-4 text-[14px]" style={{ color: 'var(--ink-soft)' }}>No reactions yet.</p>}
                {list.map((item, index) => (
                  <div key={`${item.emoji}${item.mine}`} className={`flex min-h-[56px] items-center gap-3 ${index < list.length - 1 ? 'border-b' : ''}`} style={{ borderColor: 'var(--line)' }}>
                    {item.mine ? <Avatar seed={myId} name="You" choice={undefined} size={36} /> : <Avatar seed={peer.id} name={peer.name} choice={peer.avatar} size={36} />}
                    <span className="flex-1">
                      <span className="block text-[16px] font-medium">{item.mine ? 'You' : peer.name}</span>
                      {item.mine && <span className="block text-[13px]" style={{ color: 'var(--ink-soft)' }}>Tap to remove</span>}
                    </span>
                    {item.mine
                      ? <button type="button" aria-label={`Remove your ${item.emoji}`} onClick={() => { onReact(live.id, ''); setWhoFor(null); }} className="text-[26px] leading-none">{item.emoji}</button>
                      : <span className="text-[26px] leading-none">{item.emoji}</span>}
                  </div>
                ))}
              </SheetGroup>
            </>
          );
        })()}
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
      {editing && (
        <div className="nexus-rise flex items-center gap-2 border-t pl-5 pr-2 py-2" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}>
          <Icon name="pencil" size={20} style={{ color: 'var(--ink)' }} />
          <div className="min-w-0 flex-1 border-l pl-2.5" style={{ borderColor: 'var(--ink)' }}>
            <p className="nx-micro">Editing message</p>
            <p className="mt-0.5 truncate text-[14px]" style={{ color: 'var(--ink-soft)' }}>{editing.text}</p>
          </div>
          <button type="button" aria-label="Cancel editing" onClick={cancelEdit} className="nexus-press flex h-11 w-11 items-center justify-center" style={{ color: 'var(--ink)' }}><Icon name="close" size={20} /></button>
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
      {clip && !text && !editing && !voice && (
        <div className="nexus-rise flex items-center gap-1 border-t pl-3 pr-1" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}>
          <button type="button" onClick={() => { const t = clip.text; doneClip(); onSend(t, replyTo ? { id: replyTo.id, text: snippetOf(replyTo), from: replyTo.mine ? myId : peer.id } : undefined); setReplyTo(null); }}
            className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 px-2 text-left text-[14px] active:opacity-60" style={{ color: 'var(--ink-soft)' }}>
            <Icon name="clipboard" size={16} />
            <span className="min-w-0 flex-1 truncate">{clipLabel(clip.text)}</span>
          </button>
          <button type="button" aria-label="Dismiss clipboard" onClick={doneClip} className="nexus-press flex h-11 w-11 shrink-0 items-center justify-center" style={{ color: 'var(--ink-faint)' }}><Icon name="close" size={16} /></button>
        </div>
      )}
      <form className="relative flex items-end gap-2 border-t px-[10px] pt-2" style={{ paddingBottom: 'calc(var(--safe-bottom) + 8px)', background: 'var(--surface)', borderColor: 'var(--line)' }} onSubmit={event => { event.preventDefault(); submit(); }}>
        <input ref={fileRef} type="file" className="hidden" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onFile(file); }} />
        <input ref={photoRef} type="file" accept="image/*,video/*" className="hidden" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onFile(file); }} />
        {voice ? (
          <VoiceRecorder key={voice.restore ? 'restore' : 'new'} restore={voice.restore}
            onSend={clip => { setVoice(null); onFile(new File([clip.blob], 'Voice message', { type: clip.blob.type }), clip.ms); }}
            onDiscard={clip => {
              setVoice(null);
              if (clip && clip.ms > 1000) toast('Voice note deleted', { duration: 5000, action: { label: 'Undo', onClick: () => setVoice({ restore: clip }) } });
            }}
            onError={message => toast.error(message)} />
        ) : (
          <>
            <button type="button" aria-label="Attach a file" onClick={() => setAttach(true)} className="nexus-press flex h-11 w-11 shrink-0 items-center justify-center" style={{ color: 'var(--ink)' }}><Icon name="add" size={24} /></button>
            <input ref={inputRef} value={text} onChange={event => changeText(event.target.value)} onFocus={() => { if (!clip) checkClip(); }} placeholder="Message" aria-label="Message" enterKeyHint="send"
              className="nx-hand-ph h-11 min-w-0 flex-1 rounded-full px-4 text-[16px] outline-none" style={{ background: 'var(--fill)' }} />
            {hasText
              ? <button type="submit" aria-label="Send" className="nexus-pop flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--ink)', color: 'var(--on-ink)' }}><Icon name="arrow-up" size={22} /></button>
              : <button type="button" aria-label="Record a voice note" onClick={() => setVoice({})} className="nexus-press flex h-11 w-11 shrink-0 items-center justify-center" style={{ color: 'var(--ink)' }}><Icon name="mic" size={22} /></button>}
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

function Meta({ msg, lifted, starred }: { msg: LanMessage; lifted?: boolean; starred?: boolean }) {
  return (
    <span className={`nx-micro inline-flex items-center gap-1 px-0.5 leading-none tabular-nums ${lifted ? 'mt-4' : 'mt-1.5'}`} style={{ color: 'var(--ink-faint)' }}>
      {starred && <Icon name="star" size={11} label="Starred" />}
      {msg.edited && !msg.deleted && <span>Edited ·</span>}
      {clock(msg.ts)}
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

type FileTab = 'media' | 'files' | 'links' | 'voice';
type Who = 'all' | 'sent' | 'received';

const FILE_EMPTY: Record<FileTab, { icon: IconName; title: string; body: string }> = {
  media: { icon: 'images', title: 'No photos or videos', body: 'Photos and videos you send or receive show up here.' },
  files: { icon: 'document', title: 'No files', body: 'Documents, PDFs and other files from your chats show up here.' },
  links: { icon: 'link', title: 'No links', body: 'Links shared in your chats are collected here.' },
  voice: { icon: 'mic', title: 'No voice messages', body: 'Voice messages you send or receive show up here.' },
};

function FilesView({
  messages, peers, transfers, now, onCancel, onPause, onResume, onOpen, onOpenFile, onSaveFile, onDelete, onShare, onDrop,
}: {
  messages: Record<string, LanMessage[]>;
  peers: LanPeer[];
  transfers: LanTransfer[];
  now: number;
  onCancel: (id: string) => void;
  onPause?: (id: string) => void;
  onResume?: (id: string) => void;
  onOpen: (id: string, msgId?: string) => void;
  onOpenFile: (id: string) => void;
  onSaveFile: (id: string) => void;
  onDelete: (peerId: string, id: string, everyone: boolean) => void;
  onShare: (target: { id?: string; text?: string }) => void;
  onDrop?: (id: string, pick?: 'file' | 'folder') => void;
}) {
  const [tab, setTab] = useState<FileTab>('media');
  const [qrChoice, setQrChoice] = useState(false);
  const [who, setWho] = useState<Who>('all');
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState<{ msg: LanMessage; url?: string } | null>(null);
  // A confirmation toast from the last menu must not sit over the next one.
  useEffect(() => { if (menu) toast.dismiss('starred'); }, [menu]);
  const press = useLongPress<{ msg: LanMessage; url?: string }>(item => setMenu(item));
  const nameOf = (id: string) => peers.find(person => person.id === id)?.name || 'someone';
  const all = useMemo(() => Object.values(messages).flat().filter(item => !item.deleted).sort((a, b) => b.ts - a.ts), [messages]);
  const files = all.filter(item => item.file);
  const byKind = (k: 'media' | 'voice' | 'file') => files.filter(item => fileKind(item.file!) === k)
    .filter(item => matchesFilter({ mine: item.mine, name: item.file!.name, text: nameOf(item.peerId) }, who, query));
  const media = byKind('media');
  const docs = byKind('file');
  const voice = byKind('voice');
  const links = extractLinks(all).filter(link => matchesFilter({ mine: link.mine, text: `${link.title} ${link.url} ${nameOf(link.peerId)}`, domain: link.domain }, who, query));
  const count = { media: media.length, files: docs.length, links: links.length, voice: voice.length }[tab];
  const open = (item: LanMessage) => (item.file && canOpenFile(item.file) ? onOpenFile(item.id) : onOpen(item.peerId, item.id));
  const byline = (item: { mine: boolean; peerId: string; ts: number }) => `${item.mine ? 'You' : nameOf(item.peerId)} · ${when(item.ts, now)}`;

  return (
    <div className="flex-1 overflow-y-auto">
      <LargeTitle title="Files" trailing={onDrop ? <RoundButton icon="qr" label="Share by QR" onClick={() => setQrChoice(true)} /> : undefined} />
      <Sheet open={qrChoice} onClose={() => setQrChoice(false)} label="Share by QR">
        <p className="pt-2 text-[17px] font-semibold">Share by QR</p>
        <p className="pt-1 text-[13px]" style={{ color: 'var(--ink-soft)' }}>Anyone on the same Wi-Fi can download it in a browser. No app needed.</p>
        <SheetGroup>
          <SheetAction icon="document" label="Share a file by QR" onClick={() => { setQrChoice(false); onDrop?.('', 'file'); }} />
          <SheetAction icon="folder-open" label="Share folder by QR" last onClick={() => { setQrChoice(false); onDrop?.('', 'folder'); }} />
        </SheetGroup>
      </Sheet>
      <div className="px-5 pt-5">
        <SearchField value={query} onChange={setQuery} label="Search files and links" placeholder="Search files and links" />
        <FilterPills label="Kind" value={tab} onChange={setTab} className="mt-4"
          items={[{ value: 'media', label: 'Media', icon: 'images' }, { value: 'files', label: 'Files', icon: 'document' }, { value: 'links', label: 'Links', icon: 'link' }, { value: 'voice', label: 'Voice', icon: 'mic' }]} />
        <div className="mt-4 flex items-center justify-between">
          <span className="text-[13px] font-medium" style={{ color: 'var(--ink-soft)' }}>{count} {count === 1 ? 'item' : 'items'}</span>
          <div role="radiogroup" aria-label="Sender" className="flex rounded-full p-0.5" style={{ background: 'var(--fill)' }}>
            {(['all', 'sent', 'received'] as Who[]).map(value => (
              <button key={value} type="button" role="radio" aria-checked={who === value} onClick={() => setWho(value)}
                className="nx-hit-y h-7 min-w-[44px] rounded-full px-3 text-[13px] font-medium"
                style={{ background: who === value ? 'var(--surface)' : 'transparent', boxShadow: who === value ? '0 1px 3px rgba(0,0,0,0.12)' : undefined, color: 'var(--ink)', transition: 'background-color 200ms var(--ease)' }}>
                {value === 'all' ? 'All' : value === 'sent' ? 'Sent by me' : 'Received'}
              </button>
            ))}
          </div>
        </div>
      </div>
      {transfers.length > 0 && <div className="space-y-2 px-5 pt-3">{transfers.map(transfer => <TransferCard key={transfer.id} transfer={transfer} now={now} onCancel={() => onCancel(transfer.id)} onPause={onPause && (() => onPause(transfer.id))} onResume={onResume && (() => onResume(transfer.id))} wide />)}</div>}

      {count === 0 ? (
        <div className="nexus-rise flex flex-col items-center px-8 pb-8 pt-[10vh] text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full" style={{ background: 'var(--fill)' }}><Icon name={FILE_EMPTY[tab].icon} size={24} /></span>
          <p className="mt-4 text-[17px] font-semibold">{query.trim() || who !== 'all' ? 'Nothing matches' : FILE_EMPTY[tab].title}</p>
          <p className="mt-2 max-w-[280px] text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>{query.trim() || who !== 'all' ? 'Try another word or show all senders.' : FILE_EMPTY[tab].body}</p>
        </div>
      ) : tab === 'media' ? (
        <div className="grid grid-cols-3 gap-1.5 px-5 pt-3" style={{ transform: 'translateZ(0)' }}>{/* own layer: stops a WebView raster ghost under SVG thumbnails */}
          {media.map(item => {
            const src = imageSrc(item.file!);
            const video = item.file!.mime.startsWith('video/');
            return (
              <button key={item.id} type="button" {...press({ msg: item })} onClick={() => press.clicked() && open(item)} aria-label={`${video ? 'Video' : 'Photo'} from ${item.mine ? 'you' : nameOf(item.peerId)}`}
                className="relative aspect-square overflow-hidden rounded-[12px] active:opacity-80" style={{ background: 'var(--fill)' }}>
                {src ? <img src={src} alt="" decoding="async" loading="lazy" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center"><Icon name={video ? 'videocam' : 'image'} size={24} /></span>}
                {video && <span className="absolute bottom-1.5 left-1.5 flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-semibold text-white" style={{ background: 'rgba(0,0,0,0.55)' }}><Icon name="play" size={16} />{item.file!.ms ? clockOf(item.file!.ms) : 'Video'}</span>}
              </button>
            );
          })}
        </div>
      ) : tab === 'files' ? (
        <div className="pt-2">
          {docs.map(item => (
            <button key={item.id} type="button" {...press({ msg: item })} onClick={() => press.clicked() && open(item)} className="flex w-full items-center gap-3.5 px-5 py-3 text-left active:bg-[var(--fill)]">
              <FileTile file={item.file!} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px] font-medium">{item.file!.name}</span>
                <span className="mt-0.5 block truncate text-[13px]" style={{ color: 'var(--ink-soft)' }}>{formatSize(item.file!.size || 0)} · {byline(item)}</span>
              </span>
            </button>
          ))}
        </div>
      ) : tab === 'links' ? (
        <div className="pt-2">
          {links.map(link => {
            const msg = all.find(item => item.id === link.id)!;
            return (
              <button key={`${link.id}${link.url}`} type="button" {...press({ msg, url: link.url })} onClick={() => press.clicked() && window.open(link.url, '_blank', 'noopener')}
                className="flex w-full items-center gap-3.5 px-5 py-3 text-left active:bg-[var(--fill)]">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] text-[18px] font-semibold uppercase" style={{ background: 'var(--fill)' }} aria-hidden>{link.domain.charAt(0)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-medium">{link.title}</span>
                  <span className="mt-0.5 block truncate text-[13px]" style={{ color: 'var(--link)' }}>{link.domain}</span>
                  <span className="block truncate text-[12px]" style={{ color: 'var(--ink-soft)' }}>{byline(link)}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2 px-5 pt-3">
          {voice.map(item => (
            <div key={item.id} {...press({ msg: item })} className="rounded-[20px] px-3.5 py-2.5" style={{ background: 'var(--fill)' }}>
              <p className="pb-1.5 text-[13px]" style={{ color: 'var(--ink-soft)' }}>{byline(item)}</p>
              <VoiceNote file={item.file!} mine={false} />
            </div>
          ))}
        </div>
      )}
      <div className="h-8" />
      <Sheet open={!!menu} onClose={() => setMenu(null)} label="File actions">
        {menu && (
          <>
            <p className="truncate pt-2 text-[17px] font-semibold">{menu.url ? menu.url.replace(/^https?:\/\//, '') : menu.msg.file?.name || 'Message'}</p>
            <p className="pt-1 text-[13px]" style={{ color: 'var(--ink-soft)' }}>{byline(menu.msg)}</p>
            <SheetGroup>
              {menu.url
                ? <SheetAction icon="open" label="Open link" onClick={() => { window.open(menu.url, '_blank', 'noopener'); setMenu(null); }} />
                : <SheetAction icon="open" label="Open" onClick={() => { open(menu.msg); setMenu(null); }} />}
              <SheetAction icon="chatbubble" label="Show in chat" onClick={() => { onOpen(menu.msg.peerId, menu.msg.id); setMenu(null); }} />
              <SheetAction icon="share" label="Share" onClick={() => { onShare(menu.url ? { text: menu.url } : { id: menu.msg.id }); setMenu(null); }} />
              {onDrop && !menu.url && menu.msg.file && canOpenFile(menu.msg.file) && <SheetAction icon="qr" label="Share by QR" onClick={() => { onDrop(menu.msg.id); setMenu(null); }} />}
              {!menu.url && !menu.msg.mine && menu.msg.file && canOpenFile(menu.msg.file) && <SheetAction icon="download" label="Save to device" onClick={() => { onSaveFile(menu.msg.id); setMenu(null); }} />}
              {menu.msg.mine && <SheetAction icon="trash" label="Delete for everyone" danger onClick={() => { onDelete(menu.msg.peerId, menu.msg.id, true); setMenu(null); }} />}
              <SheetAction icon="trash" label="Delete for me" danger last onClick={() => { onDelete(menu.msg.peerId, menu.msg.id, false); setMenu(null); }} />
            </SheetGroup>
          </>
        )}
      </Sheet>
    </div>
  );
}

function clockOf(ms: number) { const t = Math.round(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="nx-label px-5 pb-3 pt-7" style={{ color: 'var(--ink-faint)' }}>{children}</p>;
}

type RowActions = {
  held: React.MutableRefObject<boolean>;
  start: React.MutableRefObject<{ x: number; y: number } | null>;
  swipe: React.MutableRefObject<{ el: HTMLElement; icon: HTMLElement | null; dx: number; on: boolean } | null>;
  hold: React.MutableRefObject<number>;
  chipHold: ReturnType<typeof useLongPress<LanMessage>>;
  setMenu: (msg: LanMessage) => void;
  swipeEnd: (msg: LanMessage) => void;
  tapBubble: (msg: LanMessage) => void;
  jumpTo: (id: string) => void;
  setViewer: (msg: LanMessage) => void;
  onOpenFile: (id: string) => void;
  toggleReaction: (msg: LanMessage, emoji: string) => void;
  onRetry: (id: string) => void;
  toggleSelect: (id: string) => void;
};

/** One chat message. Memoised: typing, new transfers or a scroll no longer re-render every bubble.
 *  Handlers come through a ref that is refreshed on every parent render, so memoising never serves a stale closure. */
const MessageRow = memo(function MessageRow({ msg, day, joinsPrev, joinsNext, starred, hidden, selecting, isSel, isStatus, peerName, myId, a }: {
  msg: LanMessage; day: boolean; joinsPrev: boolean; joinsNext: boolean; starred: boolean; hidden: boolean; selecting: boolean; isSel: boolean;
  isStatus: boolean; peerName: string; myId: string; a: React.MutableRefObject<RowActions>;
}) {
  const { held, start, swipe, hold, chipHold } = a.current;
  const setMenu = (m: LanMessage) => a.current.setMenu(m);
  const swipeEnd = (m: LanMessage) => a.current.swipeEnd(m);
  const tapBubble = (m: LanMessage) => a.current.tapBubble(m);
  const jumpTo = (id: string) => a.current.jumpTo(id);
  const setViewer = (m: LanMessage) => a.current.setViewer(m);
  const onOpenFile = (id: string) => a.current.onOpenFile(id);
  const toggleReaction = (m: LanMessage, emoji: string) => a.current.toggleReaction(m, emoji);
  const onRetry = (id: string) => a.current.onRetry(id);
  const toggleSelect = (id: string) => a.current.toggleSelect(id);
  const dayPill = day ? <DayPill ts={msg.ts} /> : null;
  const tail = !joinsNext;
      const isImage = !!msg.file && msg.file.mime.startsWith('image/') && !!(msg.file.thumb || msg.file.href);
    const isMedia = !!msg.file;
    const jumbo = !msg.file && isEmojiOnly(msg.text || '');
    // Mine: black with white text. Theirs: soft grey, no line. Round, tighter where bubbles join.
    const solid = msg.mine && !msg.deleted && (!isMedia || !!msg.file?.mime.startsWith('audio/'));
    const bg = msg.deleted || jumbo ? 'transparent' : solid ? 'var(--mine)' : 'var(--theirs)';
    const ink = solid && !msg.deleted ? 'var(--mine-ink)' : 'var(--ink)';
    const edge = msg.deleted ? '1px solid var(--line)' : 'none';
    const R = 20, r = 6;
    const radius = msg.mine
      ? `${R}px ${joinsPrev ? r : R}px ${joinsNext ? r : R}px ${R}px`
      : `${joinsPrev ? r : R}px ${R}px ${R}px ${joinsNext ? r : R}px`;
    const showStar = starred && !msg.deleted;
    const showMeta = tail || showStar || (!!msg.edited && !msg.deleted);
    const reactions = msg.reactions?.length && !msg.deleted ? groupReactionList(msg.reactions) : [];
    return (
      <div key={msg.id} className="relative" onClick={selecting ? () => toggleSelect(msg.id) : undefined}>
        {dayPill}
        {selecting && (
          <span className="absolute left-0 z-10 flex h-6 w-6 items-center justify-center rounded-full" aria-hidden
            style={{ bottom: showMeta ? 22 : 4, background: isSel ? 'var(--ink)' : 'var(--surface)', border: isSel ? 'none' : '1.5px solid var(--mute-fill)', color: 'var(--on-ink)' }}>
            {isSel && <Icon name="checkmark" size={16} />}
          </span>
        )}
        <div className={`flex flex-col ${msg.mine ? 'items-end pl-14' : 'items-start pr-14'} ${selecting && !msg.mine ? 'pl-9' : ''} ${joinsPrev ? 'mt-[3px]' : 'mt-3'} ${reactions.length ? 'pb-4' : ''}`}
          style={{ background: isSel ? 'rgba(11,107,222,0.06)' : undefined, borderRadius: 12 }}>
          <div className="relative max-w-full" data-bubble={msg.id} style={{ visibility: hidden ? 'hidden' : undefined }}>
            <span data-swipe-icon aria-hidden className="pointer-events-none absolute top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full"
              style={{ left: -44, opacity: 0, background: 'var(--fill)', color: 'var(--ink)' }}><Icon name="arrow-undo" size={16} /></span>
            <button
              type="button"
              data-msg={msg.id}
              onContextMenu={event => { event.preventDefault(); setMenu(msg); }}
              onPointerDown={event => {
                held.current = false;
                start.current = { x: event.clientX, y: event.clientY };
                const box = event.currentTarget.parentElement as HTMLElement;
                swipe.current = { el: box, icon: box.querySelector<HTMLElement>('[data-swipe-icon]'), dx: 0, on: false };
                window.clearTimeout(hold.current);
                hold.current = window.setTimeout(() => { held.current = true; navigator.vibrate?.(12); setMenu(msg); }, 420);
              }}
              onPointerMove={event => {
                const s = start.current;
                if (s && Math.hypot(event.clientX - s.x, event.clientY - s.y) > 10) window.clearTimeout(hold.current);
                const w = swipe.current;
                if (!s || !w || selecting) return;
                const dx = event.clientX - s.x;
                const dy = event.clientY - s.y;
                if (!w.on && dx > 12 && dx > Math.abs(dy) * 1.5) { w.on = true; w.el.style.transition = 'none'; if (w.icon) w.icon.style.transition = 'none'; }
                if (!w.on) return;
                const d = Math.max(0, Math.min(dx, 96));
                const eased = d < SWIPE_REPLY ? d : SWIPE_REPLY + (d - SWIPE_REPLY) * 0.35;
                if (w.dx < SWIPE_REPLY && d >= SWIPE_REPLY) navigator.vibrate?.(6);
                w.dx = d;
                w.el.style.transform = `translate3d(${eased}px,0,0)`;
                if (w.icon) w.icon.style.opacity = String(Math.min(1, d / SWIPE_REPLY));
              }}
              onPointerUp={() => { window.clearTimeout(hold.current); swipeEnd(msg); }}
              onPointerCancel={() => { window.clearTimeout(hold.current); swipeEnd(msg); }}
              onClick={() => tapBubble(msg)}
              className={`relative block touch-pan-y select-none overflow-hidden text-left leading-[1.45] transition-opacity duration-150 active:opacity-70 ${isImage ? 'p-0' : jumbo ? 'overflow-visible px-0.5 py-0 text-[44px] leading-[1.15]' : 'px-4 py-2.5 text-[16px]'}`}
              style={{ background: isImage ? 'transparent' : bg, color: ink, border: edge, borderRadius: jumbo ? 0 : radius }}
            >
              {msg.reply && (
                <span role="link" tabIndex={0} onClick={event => { event.stopPropagation(); jumpTo(msg.reply!.id); }}
                  className="mb-1.5 block max-w-[260px] py-0.5 pl-2.5 text-[16px] font-normal leading-snug"
                  style={{ borderLeft: `2px solid ${solid ? 'var(--mine-soft)' : 'var(--ink)'}`, borderRadius: 2 }}>
                  <span className="nx-micro block" style={{ color: solid ? 'var(--mine-ink)' : 'var(--ink)' }}>{msg.reply.from === myId ? 'You' : peerName}</span>
                  <span className="line-clamp-2 block" style={{ opacity: 0.8 }}>{msg.reply.text}</span>
                </span>
              )}
              {msg.deleted
                ? <span className="flex items-center gap-1.5 text-[15px] italic" style={{ color: '#8F8F8F' }}><Icon name="ban" size={16} />{msg.mine ? 'You deleted this message' : 'Message deleted'}</span>
                : msg.file
                ? (msg.file.mime.startsWith('audio/')
                  ? <VoiceNote file={msg.file} mine={msg.mine} />
                  : <FileBody file={msg.file} mine={msg.mine} solid={solid} onOpen={() => (msg.file && msg.file.mime.startsWith('image/') && imageSrc(msg.file) ? setViewer(msg) : onOpenFile(msg.id))} />)
                : <span className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]"><LinkText text={msg.text || ''} mine={msg.mine} /></span>}
              {!msg.file && previewToShow(msg) && <LinkCard preview={previewToShow(msg)!} solid={solid} />}
            </button>
            
            {reactions.length > 0 && (
              <div className={`absolute -bottom-4 flex gap-1 ${msg.mine ? 'right-3' : 'left-3'}`} role="group" aria-label="Reactions">
                {reactions.map(item => (
                  <button key={item.emoji} type="button" {...chipHold(msg)}
                    onClick={event => { event.stopPropagation(); if (chipHold.clicked() && !selecting) toggleReaction(msg, item.emoji); }}
                    aria-label={`${item.emoji} ${item.who.map(w => (w === 'you' ? 'You' : peerName)).join(' and ')}${item.mine ? ', tap to remove yours' : ''}`} aria-pressed={item.mine}
                    className="nexus-pop nx-hit-y flex h-[26px] min-w-[36px] items-center justify-center gap-1 rounded-full px-2 text-[14px] leading-none"
                    style={{ background: item.mine ? 'var(--chip-mine)' : 'var(--surface)', boxShadow: '0 0 0 2px var(--chat-bg, #fff)', border: `1px solid ${item.mine ? 'rgba(11,107,222,0.35)' : 'var(--line)'}` }}>
                    <span>{item.emoji}</span>
                    {item.count > 1 && <span className="text-[12px] font-semibold tabular-nums" style={{ color: item.mine ? 'var(--link)' : 'var(--ink)' }}>{item.count}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
          {showMeta && <Meta msg={msg} starred={showStar} lifted={reactions.length > 0} />}
          {(isStatus || (msg.mine && msg.receipt === 'failed')) && <Status msg={msg} onRetry={msg.text ? () => onRetry(msg.id) : undefined} />}
        </div>
      </div>
    );
});

function TransferCard({ transfer, now, onCancel, onPause, onResume, wide }: { transfer: LanTransfer; now: number; onCancel: () => void; onPause?: () => void; onResume?: () => void; wide?: boolean }) {
  const pct = transfer.size ? Math.min(100, (transfer.sent / transfer.size) * 100) : 0;
  const paused = !!transfer.paused;
  const speed = paused ? 0 : transfer.speed || 0;
  const left = speed > 0 && transfer.size > transfer.sent ? (transfer.size - transfer.sent) / speed : 0;
  return (
    <div className={`${wide ? 'w-full' : 'w-[78%]'} rounded-[20px] p-3`} style={{ background: 'var(--fill)' }} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${transfer.mine ? 'Sending' : 'Receiving'} ${transfer.name}`}>
      <div className="flex items-center gap-3">
        <span className="relative flex h-11 w-11 shrink-0 items-center justify-center">
          <svg viewBox="0 0 44 44" className="absolute inset-0" aria-hidden>
            <circle cx="22" cy="22" r="19" fill="var(--surface)" stroke="var(--line)" strokeWidth="1" />
            <circle cx="22" cy="22" r="19" fill="none" stroke="var(--ink)" strokeWidth="1.5" strokeLinecap="butt" strokeDasharray={`${(pct / 100) * 119.4} 119.4`} transform="rotate(-90 22 22)" style={{ transition: 'stroke-dasharray 0.3s' }} />
          </svg>
          <Icon name={transfer.mine ? 'arrow-up' : 'download'} size={18} style={{ color: 'var(--ink)', position: 'relative' }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px]">{transfer.name}</span>
          <span className="nx-micro mt-1 block tabular-nums" style={{ color: 'var(--faint)' }}>{paused ? 'Paused · ' : ''}{formatSize(transfer.sent)} of {formatSize(transfer.size)}{speed > 0 ? ` · ${formatSize(speed)}/s` : ''}{left ? ` · ${formatVoice(left * 1000)} left` : ''}</span>
        </span>
        {(paused ? onResume : onPause) && (
          <button type="button" onClick={paused ? onResume : onPause} aria-label={paused ? 'Resume transfer' : 'Pause transfer'} className="nexus-press -my-1 flex h-11 w-11 items-center justify-center" style={{ color: 'var(--ink)' }}><Icon name={paused ? 'play' : 'pause'} size={18} /></button>
        )}
        <button type="button" onClick={onCancel} aria-label="Cancel transfer" className="nexus-press -my-1 flex h-11 w-11 items-center justify-center" style={{ color: 'var(--ink)' }}><Icon name="close" size={18} /></button>
      </div>
    </div>
  );
}

/* ── You ────────────────────────────────────────────────────────────────── */

const TRACE_CHOICES: [TraceMode, string][] = [['1h', 'After 1 hour'], ['24h', 'After 24 hours'], ['close', 'When the app closes']];
function traceLabel(mode: TraceMode) {
  return mode === '1h' ? '1 hour' : mode === '24h' ? '24 hours' : mode === 'close' ? 'On app close' : 'Off';
}

function ProfileView({
  me, onRename, onOpen, onErase, settings, onSound, onPreviewSound, onAlerts, onAvatar, blocked, onUnblock, loadStorage, onClearCache, peers, messages, onJump, trace, onTrace, hotspot, onHotspot, loadDataSaved, resetDataSaved,
}: {
  loadDataSaved?: () => Promise<DataSavedState | null>;
  resetDataSaved?: () => Promise<DataSavedState | null>;
  onAvatar: (key: string) => Promise<void>;
  settings: LanSettings | null;
  onSound: (sound: string) => void;
  onPreviewSound: (sound: string) => void;
  onAlerts: (on: boolean) => void;
  me: { id: string; name: string; about?: string; avatar?: string } | null;
  onRename: (name: string) => Promise<void>;
  onOpen: (kind: LegalKind) => void;
  onErase: () => void;
  blocked: { id: string; name: string; avatar?: string }[];
  onUnblock: (id: string) => void;
  loadStorage: () => Promise<LanStorage | null>;
  onClearCache: () => Promise<void>;
  peers: LanPeer[];
  messages: Record<string, LanMessage[]>;
  onJump: (peerId: string, msgId: string) => void;
  trace: { mode: TraceMode; debugMs: number };
  onTrace: (mode: TraceMode) => void;
  hotspot: HotspotState;
  onHotspot: (on: boolean) => void;
}) {
  const [name, setName] = useState(me?.name || '');
  const [confirm, setConfirm] = useState(false);
  const [sheet, setSheet] = useState<'sound' | 'name' | 'avatar' | 'blocked' | 'storage' | 'bg' | 'starred' | 'trace' | 'hotspot' | null>(null);
  const chatBg = useChatBg();
  const [store, setStore] = useState<LanStorage | null>(null);
  const [version, setVersion] = useState('');
  useEffect(() => { setName(me?.name || ''); }, [me?.name]);
  useEffect(() => { void loadStorage().then(setStore); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    void import('@capacitor/app').then(({ App }) => App.getInfo()).then(info => setVersion(`${info.version} (${info.build})`)).catch(() => setVersion('2.0.0'));
  }, []);
  const dirty = !!name.trim() && name.trim() !== me?.name;
  const used = store ? store.history + store.received + store.cache : 0;
  const muted = settings?.muted?.length || 0;
  const alertsOff = settings?.alertsOff.length || 0;
  const deviceId = (me?.id || '').replace(/(.{4})(?=.)/g, '$1 ').toUpperCase();
  const peerName = (id: string) => peers.find(peer => peer.id === id)?.name;
  const { stars } = useStars();
  const starred = useMemo(() => stars
    .map(star => ({ star, msg: messages[star.peerId]?.find(item => item.id === star.id) }))
    .filter((row): row is { star: typeof row.star; msg: LanMessage } => !!row.msg && !row.msg.deleted), [stars, messages]);
  return (
    <div className="flex-1 overflow-y-auto pb-12" style={{ background: 'var(--bg)' }}>
      <LargeTitle title="Profile" />
      <div className="flex flex-col items-center px-5 pt-8 text-center">
        <button type="button" onClick={() => setSheet('avatar')} aria-label="Change avatar" className="nexus-press relative">
          <Avatar seed={me?.id || 'nexus'} name={me?.name} choice={me?.avatar} size={104} />
          <span className="absolute bottom-0.5 right-0.5 flex h-8 w-8 items-center justify-center rounded-full" style={{ background: 'var(--ink)', color: 'var(--on-ink)', boxShadow: '0 0 0 3px var(--bg)' }}><Icon name="pencil" size={16} /></span>
        </button>
        <button type="button" onClick={() => { setName(me?.name || ''); setSheet('name'); }} aria-label="Edit your name" className="mt-3 flex min-h-[44px] items-center gap-1.5 px-3 active:opacity-70">
          <span className="max-w-[260px] truncate text-[24px]" style={SERIF}>{me?.name || '—'}</span>
          <Icon name="pencil" size={16} style={{ color: 'var(--ink-faint)' }} />
        </button>
        <button type="button" onClick={() => { void navigator.clipboard?.writeText(me?.id || '').then(() => toast('Device ID copied')).catch(() => undefined); }} className="flex min-h-[44px] items-center px-3 text-[13px] tabular-nums active:opacity-60" style={{ color: 'var(--ink-soft)' }}>
          This phone · {deviceId || '—'}
        </button>
      </div>

      {loadDataSaved && resetDataSaved && <DataSavedCard load={loadDataSaved} reset={resetDataSaved} />}
      <Card label="Chat">
        <CardRow icon="star" label="Starred" value={starred.length ? String(starred.length) : 'None'} onClick={() => setSheet('starred')} />
        <CardRow icon="images" label="Chat background" value={BACKGROUNDS.find(b => b.id === chatBg.global)?.label} onClick={() => setSheet('bg')} last />
      </Card>
      <Card label="Notifications and sound">
        <CardRow icon="musical-notes" label="Message sound" value={settings ? SOUND_LABELS[settings.sound] || settings.sound : 'Phone app only'} onClick={() => settings ? setSheet('sound') : toast('Sounds are set in the phone app')} />
        <CardRow icon="notifications-off" label="Muted chats" value={muted ? String(muted) : 'None'} onClick={() => toast(muted ? 'Hold a chat in Chats to unmute it' : 'Hold a chat in Chats to mute it')} last />
      </Card>
      <Card label="Alerts">
        <CardToggle icon="notifications" label="Allow alerts" on={settings?.alerts ?? true} onChange={onAlerts} disabled={!settings} />
        <CardRow icon="people" label="Alerts off for" value={alertsOff ? (settings!.alertsOff.map(peerName).filter(Boolean).join(', ') || String(alertsOff)) : 'No one'} onClick={() => toast('Turn alerts off for someone in their chat menu')} last />
      </Card>
      <Card label="Privacy">
        <CardRow icon="time" label="Leaves no trace" value={traceLabel(trace.mode)} onClick={() => setSheet('trace')} />
        <CardRow icon="wifi" label="Hotspot mode" value={hotspot.state === 'on' ? 'On' : hotspot.state === 'starting' ? 'Starting…' : 'Off'} onClick={() => setSheet('hotspot')} />
        <CardRow icon="ban" label="Blocked" value={blocked.length ? String(blocked.length) : 'None'} onClick={() => setSheet('blocked')} last />
      </Card>
      <Card label="Storage">
        <CardRow icon="storage" label="Space used" value={store ? formatSize(used) : '—'} onClick={() => setSheet('storage')} />
        <CardAction label="Clear cache" disabled={!store || store.cache === 0} onClick={() => void onClearCache().then(() => loadStorage().then(setStore))} last />
      </Card>
      <Card label="About">
        <CardRow icon="shield-checkmark" label="Privacy" onClick={() => onOpen('privacy')} />
        <CardRow icon="document-text" label="Terms" onClick={() => onOpen('terms')} />
        <CardRow icon="information-circle" label="Your data" onClick={() => onOpen('data')} />
        <div className="flex min-h-[52px] items-center justify-between px-4"><span className="text-[16px]">Version</span><span className="text-[14px] tabular-nums" style={{ color: 'var(--ink-soft)' }}>{version || '—'}</span></div>
      </Card>
      <div className="mx-5 mt-8 overflow-hidden rounded-[20px]" style={{ background: 'var(--card-alt)' }}>
        <button type="button" onClick={() => setConfirm(true)} className="flex min-h-[52px] w-full items-center justify-center gap-2 text-[16px] font-medium active:bg-[var(--fill)]" style={{ color: 'var(--danger)' }}>
          <Icon name="trash" size={20} />Delete all my data
        </button>
      </div>
      <p className="px-8 pt-3 text-center text-[12px]" style={{ color: 'var(--ink-soft)' }}>Everything stays on this phone. Nothing is stored online.</p>

      <AvatarSheet open={sheet === 'avatar'} me={me} onClose={() => setSheet(null)} onSave={key => { setSheet(null); void onAvatar(key); }} />
      <Sheet open={sheet === 'name'} onClose={() => setSheet(null)} label="Your name">
        <p className="pt-2 text-[20px]" style={SERIF}>Your name</p>
        <input value={name} maxLength={24} autoFocus onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && dirty) { void onRename(name.trim()); setSheet(null); } }} aria-label="Name"
          className="mt-5 h-12 w-full rounded-full px-5 text-[17px] outline-none" style={{ background: 'var(--fill)' }} />
        <button type="button" disabled={!dirty} onClick={() => { void onRename(name.trim()); setSheet(null); }} className="nx-btn nx-btn-primary mt-8 w-full">Save</button>
      </Sheet>
      <Sheet open={sheet === 'bg'} onClose={() => setSheet(null)} label="Chat background">
        <p className="pt-2 text-[20px]" style={SERIF}>Chat background</p>
        <p className="pt-1 text-[14px]" style={{ color: 'var(--ink-soft)' }}>For all your chats. Pick another one for a single chat from its menu.</p>
        <ChatBgPicker value={chatBg.global} onPick={(id: BgId) => chatBg.setGlobal(id)} />
      </Sheet>
      <Sheet open={sheet === 'sound'} onClose={() => setSheet(null)} label="Message sound">
        <p className="pt-2 text-[20px]" style={SERIF}>Message sound</p>
        <SheetGroup>
          {(settings?.sounds || Object.keys(SOUND_LABELS)).map((sound, index, list) => (
            <button key={sound} type="button" role="radio" aria-checked={settings?.sound === sound} onClick={() => { onSound(sound); onPreviewSound(sound); }}
              className={`nx-row-label flex min-h-[52px] w-full items-center gap-3 px-0 text-left active:bg-[var(--fill)] ${index < list.length - 1 ? 'border-b' : ''}`} style={{ borderColor: 'var(--line)', fontWeight: settings?.sound === sound ? 600 : 400, color: 'var(--ink)' }}>
              <span className="flex-1">{SOUND_LABELS[sound] || sound}</span>
              {settings?.sound === sound && <Icon name="checkmark" size={20} />}
            </button>
          ))}
        </SheetGroup>
      </Sheet>
      <HotspotSheet open={sheet === 'hotspot'} hotspot={hotspot} onClose={() => setSheet(null)} onToggle={on => void onHotspot(on)} />
      <Sheet open={sheet === 'trace'} onClose={() => setSheet(null)} label="Leaves no trace">
        <p className="pt-2 text-[20px]" style={SERIF}>Leaves no trace</p>
        <p className="pt-2 text-[14px] leading-snug" style={{ color: 'var(--ink-soft)' }}>Messages and files older than the time you pick are deleted on both phones, including the app’s copies of files. Copies you saved yourself with “Save to device” stay.</p>
        <div className="mt-3">
          <CardToggle icon="time" label="Leaves no trace" on={trace.mode !== 'off'} onChange={on => void onTrace(on ? (trace.mode === 'off' ? '24h' : trace.mode) : 'off')} />
        </div>
        {trace.mode !== 'off' && (
          <SheetGroup>
            {TRACE_CHOICES.map(([mode, label], index) => (
              <button key={mode} type="button" role="radio" aria-checked={trace.mode === mode} onClick={() => void onTrace(mode)}
                className={`nx-row-label flex min-h-[52px] w-full items-center gap-3 px-0 text-left active:bg-[var(--fill)] ${index < TRACE_CHOICES.length - 1 ? 'border-b' : ''}`} style={{ borderColor: 'var(--line)', fontWeight: trace.mode === mode ? 600 : 400, color: 'var(--ink)' }}>
                <span className="flex-1">{label}</span>
                {trace.mode === mode && <Icon name="checkmark" size={20} />}
              </button>
            ))}
          </SheetGroup>
        )}
      </Sheet>
      <Sheet open={sheet === 'starred'} onClose={() => setSheet(null)} label="Starred">
        <p className="pt-2 text-[20px]" style={SERIF}>Starred</p>
        <p className="pt-2 text-[14px]" style={{ color: 'var(--ink-soft)' }}>Hold a message and tap Star to keep it here. Only you see your stars.</p>
        <SheetGroup>
          {starred.length === 0 && <p className="py-5 text-[14px]" style={{ color: 'var(--ink-soft)' }}>Nothing starred yet.</p>}
          {starred.map(({ star, msg }, index) => (
            <button key={star.id} type="button" onClick={() => { setSheet(null); onJump(star.peerId, star.id); }}
              className={`flex min-h-[60px] w-full flex-col justify-center gap-0.5 py-2 text-left active:bg-[var(--fill)] ${index < starred.length - 1 ? 'border-b' : ''}`} style={{ borderColor: 'var(--line)' }}>
              <span className="nx-micro" style={{ color: 'var(--ink-faint)' }}>{msg.mine ? 'You' : peerName(star.peerId) || 'Someone'} · {clock(msg.ts)}</span>
              <span className="line-clamp-2 text-[16px]">{snippetOf(msg)}</span>
            </button>
          ))}
        </SheetGroup>
      </Sheet>
      <Sheet open={sheet === 'blocked'} onClose={() => setSheet(null)} label="Blocked">
        <p className="pt-2 text-[20px]" style={SERIF}>Blocked</p>
        <p className="pt-2 text-[14px]" style={{ color: 'var(--ink-soft)' }}>Blocked people can't see you or message you. They are not told.</p>
        <SheetGroup>
          {blocked.length === 0 && <p className="py-5 text-[14px]" style={{ color: 'var(--ink-soft)' }}>No one is blocked.</p>}
          {blocked.map((person, index) => (
            <div key={person.id} className={`flex min-h-[60px] items-center gap-3 ${index < blocked.length - 1 ? 'border-b' : ''}`} style={{ borderColor: 'var(--line)' }}>
              <Avatar seed={person.id} name={person.name} choice={person.avatar} size={40} />
              <span className="min-w-0 flex-1 truncate text-[16px] font-medium">{person.name}</span>
              <button type="button" onClick={() => onUnblock(person.id)} className="nx-btn nx-btn-secondary nx-btn-sm">Unblock</button>
            </div>
          ))}
        </SheetGroup>
      </Sheet>
      <Sheet open={sheet === 'storage'} onClose={() => setSheet(null)} label="Storage">
        <p className="pt-2 text-[20px]" style={SERIF}>Storage</p>
        <p className="pt-1 text-[14px]" style={{ color: 'var(--ink-soft)' }}>{store ? `${formatSize(used)} on this phone` : '—'}</p>
        {store && used > 0 && (
          <div className="mt-4 flex h-2.5 overflow-hidden rounded-full" style={{ background: 'var(--fill)' }} aria-hidden>
            <span style={{ width: `${(store.received / used) * 100}%`, background: 'var(--ink)' }} />
            <span style={{ width: `${(store.history / used) * 100}%`, background: '#8F8F8F' }} />
            <span style={{ width: `${(store.cache / used) * 100}%`, background: 'var(--chart-3)' }} />
          </div>
        )}
        <SheetGroup>
          {store && ([['Files, received and sent', store.received, 'var(--ink)'], ['Chats and voice notes', store.history, '#8F8F8F'], ['Cache', store.cache, 'var(--chart-3)']] as [string, number, string][]).map(([label, bytes, color], index) => (
            <div key={label} className={`flex min-h-[52px] items-center gap-3 ${index < 2 ? 'border-b' : ''}`} style={{ borderColor: 'var(--line)' }}>
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
              <span className="flex-1 text-[16px]">{label}</span>
              <span className="text-[14px] tabular-nums" style={{ color: 'var(--ink-soft)' }}>{formatSize(bytes)}</span>
            </div>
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

/** Profile card: a soft rounded group of rows with a small label above. */
function Card({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="mt-7 px-5">
      <p className="pb-2 pl-1 text-[13px] font-medium" style={{ color: 'var(--ink-soft)' }}>{label}</p>
      <div className="overflow-hidden rounded-[20px]" style={{ background: 'var(--card-alt)' }}>{children}</div>
    </section>
  );
}

function CardRow({ icon, label, value, onClick, last }: { icon: IconName; label: string; value?: string; onClick: () => void; last?: boolean }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-[52px] w-full items-center gap-3 pl-4 text-left active:bg-[var(--fill)]">
      <Icon name={icon} size={20} />
      <span className={`flex min-h-[52px] min-w-0 flex-1 items-center justify-between gap-3 pr-3 ${last ? '' : 'border-b'}`} style={{ borderColor: 'var(--line-soft)' }}>
        <span className="text-[16px]">{label}</span>
        <span className="flex min-w-0 items-center gap-1">
          {value && <span className="truncate text-[14px]" style={{ color: 'var(--ink-soft)' }}>{value}</span>}
          <Icon name="chevron-forward" size={16} style={{ color: 'var(--chev)', flexShrink: 0 }} />
        </span>
      </span>
    </button>
  );
}

function CardToggle({ icon, label, on, onChange, disabled }: { icon: IconName; label: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="flex min-h-[52px] w-full items-center gap-3 pl-4 text-left disabled:opacity-50">
      <Icon name={icon} size={20} />
      <span className="flex min-h-[52px] flex-1 items-center justify-between border-b pr-4" style={{ borderColor: 'var(--line-soft)' }}>
        <span className="text-[16px]">{label}</span>
        <span className="relative h-[28px] w-[48px] shrink-0 rounded-full transition-colors duration-200" style={{ background: on ? 'var(--ink)' : 'var(--switch-off)' }}>
          <span className="absolute top-[3px] h-[22px] w-[22px] rounded-full transition-transform duration-200" style={{ left: 3, transform: on ? 'translateX(20px)' : 'none', background: on ? 'var(--on-ink)' : '#fff' }} />
        </span>
      </span>
    </button>
  );
}

function CardAction({ label, onClick, disabled, last }: { label: string; onClick: () => void; disabled?: boolean; last?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`flex min-h-[52px] w-full items-center px-4 text-left text-[16px] font-medium active:bg-[var(--fill)] disabled:opacity-40 ${last ? '' : 'border-b'}`} style={{ color: 'var(--link)', borderColor: 'var(--line-soft)' }}>
      {label}
    </button>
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
            className="nexus-press nx-hit h-9 w-9 rounded-full" style={{ background: AVATAR_COLORS[color], boxShadow: pick.color === color ? '0 0 0 2px var(--surface), 0 0 0 4px var(--ink)' : 'inset 0 0 0 1px rgba(0,0,0,0.04)' }} />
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
          <span className="absolute top-[3px] h-[22px] w-[22px] rounded-full transition-transform duration-200" style={{ left: 3, transform: on ? 'translateX(20px)' : 'none', background: on ? 'var(--on-ink)' : '#fff' }} />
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
  const status = msg.receipt === 'read' ? (msg.readAt ? `Seen ${clock(msg.readAt)}` : 'Seen') : msg.receipt === 'delivered' ? 'Delivered' : msg.receipt === 'queued' ? 'Sending…' : msg.receipt === 'failed' ? 'Not delivered' : 'Sent';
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

/** Message text with URLs in link blue (lighter on black bubbles); tapping one opens it. */
const URL_RE = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;
function LinkText({ text, mine }: { text: string; mine: boolean }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((part, index) => {
        if (index % 2 === 0) return part;
        const clean = part.replace(/[.,!?;:)\]]+$/, '');
        const tail = part.slice(clean.length);
        const href = clean.startsWith('http') ? clean : `https://${clean}`;
        return (
          <span key={index}>
            <span role="link" tabIndex={0} onClick={event => { event.stopPropagation(); window.open(href, '_blank', 'noopener'); }}
              style={{ color: mine ? 'var(--mine-link)' : 'var(--link)' }}>{clean}</span>{tail}
          </span>
        );
      })}
    </>
  );
}

/** Link card under a text bubble. Everything in it came with the message, so it shows with no internet. */
function LinkCard({ preview, solid }: { preview: LinkPreviewData; solid: boolean }) {
  return (
    <span role="link" tabIndex={0} aria-label={`Open ${preview.title || preview.site}`}
      onClick={event => { event.stopPropagation(); window.open(preview.url, '_blank', 'noopener'); }}
      className="mt-2 block max-w-[260px] overflow-hidden rounded-[12px]"
      style={{ background: solid ? 'rgba(255,255,255,0.12)' : 'var(--surface)' }}>
      {preview.thumb && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`data:image/jpeg;base64,${preview.thumb}`} alt="" className="block h-[136px] w-full object-cover" draggable={false} />
      )}
      <span className="block px-3 py-2">
        <span className="nx-micro block truncate" style={{ opacity: 0.7 }}>{preview.site}</span>
        {preview.title && <span className="line-clamp-2 text-[15px] font-medium leading-snug">{preview.title}</span>}
        {preview.desc && <span className="mt-0.5 line-clamp-2 text-[13px] leading-snug" style={{ opacity: 0.7 }}>{preview.desc}</span>}
      </span>
    </span>
  );
}

function fileIcon(mime: string): IconName {
  if (mime.startsWith('audio/')) return 'mic';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'play';
  return 'document';
}

function FileTile({ file }: { file: NonNullable<LanMessage['file']> }) {
  const src = imageSrc(file);
  if (src) return <img src={src} alt="" decoding="async" loading="lazy" width={44} height={44} className="h-11 w-11 shrink-0 rounded-[12px] object-cover" />;
  return (
    <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]" style={{ background: 'var(--fill)', color: 'var(--ink)' }}>
      <Icon name={fileIcon(file.mime)} size={20} />
    </span>
  );
}

/** A file can be opened when this phone holds it: a received copy, a kept copy of one I sent, or the picked file this session. */
function canOpenFile(file: NonNullable<LanMessage['file']>) { return !!(file.uri || file.href); }

function FileBody({ file, mine, solid, onOpen }: { file: NonNullable<LanMessage['file']>; mine: boolean; solid: boolean; onOpen: () => void }) {
  const src = imageSrc(file);
  const canOpen = canOpenFile(file);
  const detail = file.skipped ? `${formatSize(file.size || 0)} · Already on device`
    : !mine && file.saved ? `${formatSize(file.size || 0)} · in ${file.saved}` : formatSize(file.size || 0);
  if (src) {
    return (
      <span className="relative block" onClick={event => { if (canOpen) { event.stopPropagation(); onOpen(); } }}>
        <img src={src} alt={file.name} decoding="async" loading="lazy" className="block max-h-72 min-h-[120px] w-full min-w-[190px] max-w-[260px] object-cover" style={{ background: 'var(--fill)' }} />
        {file.skipped && <span className="nx-micro absolute bottom-2 left-2 rounded-full px-2 py-0.5" style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }}>Already on device</span>}
      </span>
    );
  }
  return (
    <span className="flex min-w-[220px] items-center gap-3 py-1" onClick={event => { if (canOpen) { event.stopPropagation(); onOpen(); } }}>
      <FileTile file={file} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px]">{file.name}</span>
        <span className="nx-micro mt-1 block truncate" style={{ color: solid ? 'var(--mine-soft)' : 'var(--ink-soft)' }}>{detail}</span>
        {canOpen && <span className="nx-link mt-1.5 inline-block" style={{ color: solid ? 'var(--mine-ink)' : 'var(--ink)' }}>Open</span>}
      </span>
    </span>
  );
}

/** Status under my latest message, like iMessage: Sending…, Sent, Delivered, Seen 11:15 AM, or a red Not delivered that retries. */
function statusText(msg: LanMessage) {
  switch (msg.receipt) {
    case 'queued': return 'Sending…';
    case 'failed': return 'Not delivered';
    case 'delivered': return 'Delivered';
    case 'read': return msg.readAt ? `Seen ${clock(msg.readAt)}` : 'Seen';
    default: return 'Sent';
  }
}

/** The short word before the chat-list preview when the last message is mine. */
function listStatus(msg: LanMessage) {
  if (msg.receipt === 'failed') return 'Not delivered';
  return '';
}

function Status({ msg, onRetry }: { msg: LanMessage; onRetry?: () => void }) {
  const text = statusText(msg);
  if (msg.receipt === 'failed') {
    return (
      <button type="button" onClick={onRetry} disabled={!onRetry} aria-live="polite"
        aria-label={onRetry ? 'Not delivered. Tap to retry' : 'Not delivered'}
        className="nx-hit-y nx-status mt-1 px-0.5 text-[12px] leading-none" style={{ color: 'var(--danger)' }}>
        {text}
      </button>
    );
  }
  // Keyed on the text, so each change fades in instead of snapping.
  return <span key={text} aria-live="polite" className="nx-status mt-1 px-0.5 text-[12px] leading-none tabular-nums" style={{ color: 'var(--ink-faint)' }}>{text}</span>;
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
function kindMark(mime: string, name = '') {
  if (mime.startsWith('audio/')) return 'AUD';
  if (mime.startsWith('image/')) return 'IMG';
  if (mime.startsWith('video/')) return 'VID';
  const ext = name.includes('.') ? name.split('.').pop()!.slice(0, 4).toUpperCase() : '';
  return ext || 'FILE';
}
