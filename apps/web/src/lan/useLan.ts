'use client';

import { readPreview, type LinkPreviewData } from './preview';
import type { DataSavedState } from './datasaved';
import { addRoomMessage, emptyRooms, readRooms, type RoomMessage, type RoomsState } from './rooms';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PluginListenerHandle } from '@capacitor/core';
import { demoPack } from '@/lan/demo';
import { applyDelete, withReaction } from '@/lan/model';
import type { DropState } from '@/components/lan/GuestDrop';
import type { HotspotState } from '@/components/lan/HotspotSheet';

export interface LanMe {
  id: string; name: string; about?: string; avatar?: string; host: string; port: number; rev?: number;
}
export interface LanPeer {
  id: string; name: string; host: string; port: number; linked: boolean; online?: boolean;
  about?: string; avatar?: string; seen?: number; rev?: number;
}
export interface LanShare { quick?: boolean; text?: string; items: { name: string; size: number; mime: string }[]; at?: number; uris?: string[] }

export type TraceMode = 'off' | '1h' | '24h' | 'close';

export interface LanEvent {
  type: string;
  share?: LanShare;
  me?: LanMe;
  peers?: LanPeer[];
  messages?: LanEvent[];
  peerId?: string;
  id?: string;
  text?: string;
  ts?: number;
  mine?: boolean;
  name?: string;
  mime?: string;
  data?: unknown;
  kind?: string;
  size?: number;
  sent?: number;
  href?: string;
  saved?: string;
  uri?: string;
  emoji?: string;
  state?: string;
  ms?: number;
  thumb?: string;
  on?: boolean;
  seen?: boolean;
  receipt?: LanMessage['receipt'];
  reactions?: { emoji: string; mine: boolean }[];
  reply?: LanReply;
  /** Deleted for everyone: shown as a light "Message deleted" placeholder. */
  deleted?: boolean;
  everyone?: boolean;
  /** Text edited after sending; shown as a small "Edited" label next to the time. */
  edited?: boolean;
  editedAt?: number;
  readAt?: number;
  /** Smart sync: the other phone already had these bytes, so nothing was transferred. */
  skipped?: boolean;
  sha?: string;
  preview?: unknown;
}

export interface LanFile {
  name: string; mime: string; size?: number; ms?: number; href?: string; saved?: string; uri?: string; data?: string; thumb?: string; skipped?: boolean;
}
/** A quoted message. from is the quoted author's device id. */
export interface LanReply { id: string; text: string; from: string }
export interface LanSettings { sound: string; sounds: string[]; alerts: boolean; alertsOff: string[]; muted?: string[]; blocked?: string[] }
export interface LanStorage { history: number; received: number; cache: number; sent?: number }
export interface LanMessage {
  id: string;
  peerId: string;
  mine: boolean;
  ts: number;
  text?: string;
  kind?: 'chat' | 'file' | 'system';
  receipt?: 'queued' | 'sent' | 'delivered' | 'read' | 'failed';
  seen?: boolean;
  file?: LanFile;
  reactions?: { emoji: string; mine: boolean }[];
  reply?: LanReply;
  /** Deleted for everyone: shown as a light "Message deleted" placeholder. */
  deleted?: boolean;
  everyone?: boolean;
  /** Text edited after sending; shown as a small "Edited" label next to the time. */
  edited?: boolean;
  editedAt?: number;
  readAt?: number;
  /** Link card fetched by the sender. */
  preview?: LinkPreviewData;
}
export interface LanTransfer {
  id: string; peerId: string; name: string; sent: number; size: number; t0: number; mine: boolean;
  /** Smoothed bytes per second, and when/where it was last sampled. */
  speed?: number; at?: number; from?: number;
  /** Paused by either phone; resumes from the bytes already received. */
  paused?: boolean;
  pausedAt?: number;
}

const UI_URL = 'ws://127.0.0.1:49720';
/** 256 KB per bridge call keeps a 1 GB file to about 4,000 round trips. */
const CHUNK = 256 * 1024;
export const UNDO_MS = 5000;

type QueuedFile = { peerId: string; file: File; ms?: number; id?: string; tries?: number };

const EXT_MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', avif: 'image/avif',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', wav: 'audio/wav', aac: 'audio/aac',
  pdf: 'application/pdf', zip: 'application/zip', apk: 'application/vnd.android.package-archive', txt: 'text/plain',
};
function mimeOf(file: File) {
  if (file.type) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return EXT_MIME[ext] || 'application/octet-stream';
}
const CACHE_KEY = 'nexus.lan.cache.v1';
const BLOCK_KEY = 'nexus.blocked.v1';

type NativeLan = {
  getState(): Promise<{ me: LanMe; peers: LanPeer[]; history?: LanEvent[]; paused?: LanEvent[] }>;
  rename(opts: { name: string }): Promise<void>;
  sendChat(opts: { peerId: string; text: string; id?: string; reply?: LanReply }): Promise<void>;
  settings(): Promise<LanSettings>;
  setSound(opts: { sound: string }): Promise<void>;
  previewSound(opts: { sound: string }): Promise<void>;
  setAlerts(opts: { on: boolean }): Promise<void>;
  setPeerAlerts(opts: { peerId: string; on: boolean }): Promise<void>;
  nudge(opts: { peerId: string }): Promise<void>;
  dismissAlert(opts: { peerId: string }): Promise<void>;
  pickFile(opts: { peerId: string; kind: 'any' | 'media' }): Promise<{ cancelled?: boolean; id?: string; name?: string; size?: number; mime?: string }>;
  watching(opts: { peerId: string }): Promise<void>;
  markSeen(opts: { peerId: string }): Promise<void>;
  typing(opts: { peerId: string; on: boolean }): Promise<void>;
  fileBegin(opts: { peerId: string; id: string; name: string; mime: string; size: number; ms?: number }): Promise<void>;
  filePart(opts: { peerId: string; id: string; data: string; at: number }): Promise<void>;
  fileEnd(opts: { peerId: string; id: string; name: string; mime: string; size: number; ms?: number; thumb?: string; data?: string }): Promise<void>;
  fileCancel(opts: { peerId: string; id: string }): Promise<void>;
  pauseTransfer(opts: { peerId: string; id: string }): Promise<void>;
  resumeTransfer(opts: { peerId: string; id: string }): Promise<void>;
  pair(opts: { id: string; name: string; host: string; port: number }): Promise<void>;
  react(opts: { peerId: string; id: string; emoji: string }): Promise<void>;
  profile(opts: { about?: string; avatar?: string }): Promise<void>;
  receipt(opts: { peerId: string; id: string }): Promise<void>;
  requestNotifications(): Promise<void>;
  erase(): Promise<void>;
  block(opts: { peerId: string }): Promise<void>;
  localNetwork(): Promise<{ granted: boolean }>;
  clip(opts: { since?: number }): Promise<{ stamp?: number; text?: string }>;
  pendingShare(): Promise<{ share?: LanShare }>;
  sendShared(opts: { peerIds: string[]; uris?: string[] }): Promise<{ sent: { peerId: string; id: string; name: string; size: number; mime: string }[] }>;
  clearShare(): Promise<void>;
  traceGet(): Promise<{ mode: TraceMode; debugMs: number }>;
  traceSet(opts: { mode: TraceMode; debugMs?: number }): Promise<{ mode: TraceMode; debugMs: number }>;
  dropStart(opts: { id?: string; ttlMs?: number; folder?: boolean }): Promise<DropState>;
  dropPick(): Promise<{ cancelled?: boolean; name?: string; size?: number; mime?: string }>;
  dropPickFolder(): Promise<{ cancelled?: boolean; folder?: boolean }>;
  dropStop(): Promise<void>;
  dropStatus(): Promise<DropState>;
  hotspotStart(): Promise<HotspotState>;
  hotspotStop(): Promise<HotspotState>;
  hotspotStatus(): Promise<HotspotState>;
  roomsList(): Promise<RoomsState>;
  dataSaved(): Promise<DataSavedState>;
  quickPick(): Promise<{ cancelled?: boolean; share?: LanShare }>;
  dataSavedReset(): Promise<DataSavedState>;
  roomCreate(opts: { name: string }): Promise<RoomsState>;
  roomJoin(opts: { id: string }): Promise<RoomsState>;
  roomLeave(): Promise<RoomsState>;
  roomEnd(): Promise<RoomsState>;
  roomSend(opts: { text: string }): Promise<RoomMessage>;
  roomPickFile(): Promise<RoomMessage & { cancelled?: boolean }>;
  roomSendUri(opts: { uri: string }): Promise<RoomMessage>;
  deleteMessage(opts: { peerId: string; id: string; everyone: boolean }): Promise<void>;
  clearChat(opts: { peerId: string }): Promise<void>;
  unblock(opts: { peerId: string }): Promise<void>;
  setMute(opts: { peerId: string; on: boolean }): Promise<void>;
  storage(): Promise<LanStorage>;
  clearCache(): Promise<void>;
  share(opts: { id?: string; text?: string }): Promise<void>;
  openFile(opts: { id: string }): Promise<void>;
  editMessage(opts: { peerId: string; id: string; text: string }): Promise<void>;
  saveToDevice(opts: { id: string }): Promise<{ where: 'Photos' | 'Downloads'; name: string }>;
  addListener(event: 'lan', cb: (ev: LanEvent) => void): Promise<PluginListenerHandle>;
};

export function useLan() {
  const [me, setMe] = useState<LanMe | null>(null);
  const [peers, setPeers] = useState<LanPeer[]>([]);
  const [blockedIds, setBlockedIds] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(BLOCK_KEY) || '[]') as string[]; } catch { return []; }
  });
  const [messages, setMessages] = useState<Record<string, LanMessage[]>>({});
  const [rooms, setRooms] = useState<RoomsState>(emptyRooms);
  const [roomMessages, setRoomMessages] = useState<Record<string, RoomMessage[]>>({});
  const [roomError, setRoomError] = useState('');
  const [roomClosed, setRoomClosed] = useState('');
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [demo, setDemo] = useState<string | null>(null);
  const [transfers, setTransfers] = useState<Record<string, LanTransfer>>({});
  const [typing, setTyping] = useState<Record<string, number>>({});
  const [waiting, setWaiting] = useState<{ peerId: string; name: string }[]>([]);
  const [nativeWaiting, setNativeWaiting] = useState<Record<string, { peerId: string; name: string }>>({});
  const [nativeFiles, setNativeFiles] = useState(false);
  const desktop = useRef<WebSocket | null>(null);
  const native = useRef(false);
  const nativeApi = useRef<NativeLan | null>(null);
  const watchingRef = useRef('');
  const listeners = useRef(new Set<(ev: LanEvent) => void>());
  const localUrls = useRef<Record<string, string>>({});
  const pendingReceipts = useRef<Record<string, LanMessage['receipt']>>({});
  const offsetWaiters = useRef(new Map<string, (n: number) => void>());
  const cancelled = useRef(new Set<string>());
  const fileQueue = useRef<QueuedFile[]>([]);
  const outgoing = useRef<Record<string, QueuedFile>>({});
  const nacks = useRef(new Map<string, number>());
  const peersRef = useRef(peers);
  const transfersRef = useRef(transfers);
  transfersRef.current = transfers;
  const messagesRef = useRef(messages);
  const demoRef = useRef<string | null>(null);
  const trash = useRef<Record<string, { msg: LanMessage; timer: number }>>({});
  peersRef.current = peers;
  messagesRef.current = messages;
  demoRef.current = demo;

  const apply = useCallback((ev: LanEvent) => {
    if (ev.type === 'history' && ev.messages) {
      // Leaves no trace sends the whole history again after a purge, so what is gone stays gone.
      if ((ev as LanEvent & { replace?: boolean }).replace) { setMessages({}); setRoomMessages({}); }
      for (const item of ev.messages) apply(item);
      return;
    }
    if (ev.type === 'seen-all' && ev.peerId) {
      // Marked as read from the notification.
      const peerId = ev.peerId;
      setMessages(prev => (prev[peerId] ? { ...prev, [peerId]: prev[peerId].map(m => (m.mine || m.seen ? m : { ...m, seen: true })) } : prev));
      return;
    }
    if (ev.type === 'rooms') {
      setRooms(readRooms(ev as unknown as RoomsState));
      return;
    }
    if (ev.type === 'room-msg') {
      const msg = ev as unknown as RoomMessage;
      setRoomMessages(prev => addRoomMessage(prev, msg));
      return;
    }
    if (ev.type === 'room-closed') {
      setRoomClosed((ev as unknown as { reason?: string }).reason || 'closed');
      return;
    }
    if (ev.type === 'hotspot') {
      setHotspot(ev as unknown as HotspotState);
      return;
    }
    if (ev.type === 'drop') {
      const d = ev as unknown as DropState;
      // Update the open sheet; if the user already closed it, stay closed.
      setDrop(prev => (prev ? { ...prev, ...d } : prev));
      return;
    }
    if (ev.type === 'state' && ev.me && ev.peers) {
      setMe(ev.me);
      setPeers(ev.peers);
      setReady(true);
      return;
    }
    if (ev.type === 'delete' && ev.id) {
      const everyone = !!ev.everyone;
      setMessages(prev => {
        const next = { ...prev };
        const ids = ev.peerId ? [ev.peerId] : Object.keys(next);
        for (const key of ids) next[key] = applyDelete(next[key] || [], ev.id!, everyone);
        return next;
      });
      return;
    }
    if (ev.type === 'clear' && ev.peerId) {
      setMessages(prev => ({ ...prev, [ev.peerId!]: [] }));
      return;
    }
    if (ev.type === 'typing' && ev.peerId) {
      setTyping(prev => ({ ...prev, [ev.peerId!]: ev.on === false ? 0 : Date.now() }));
      return;
    }
    if (ev.type === 'file-offset' && ev.id) {
      offsetWaiters.current.get(ev.id)?.(ev.sent || 0);
      return;
    }
    if (ev.type === 'file-waiting' && ev.id && ev.peerId) {
      setNativeWaiting(prev => {
        const next = { ...prev };
        if (ev.on) next[ev.id!] = { peerId: ev.peerId!, name: ev.name || 'file' };
        else delete next[ev.id!];
        return next;
      });
      return;
    }
    if (ev.type === 'file-failed' && ev.id) {
      setNativeWaiting(prev => { const next = { ...prev }; delete next[ev.id!]; return next; });
      setTransfers(prev => { const next = { ...prev }; delete next[ev.id!]; return next; });
      listeners.current.forEach(fn => fn(ev));
      return;
    }
    if (ev.type === 'file-nack' && ev.id) {
      nacks.current.set(ev.id, ev.sent || 0);
      listeners.current.forEach(fn => fn(ev));
      return;
    }
    if (ev.type === 'file-cancelled' && ev.id) {
      setTransfers(prev => {
        const next = { ...prev };
        delete next[ev.id!];
        return next;
      });
      return;
    }
    if (ev.type === 'file-paused' && ev.peerId && ev.id) {
      const id = ev.id;
      setTransfers(prev => {
        const old = prev[id];
        return { ...prev, [id]: { id, peerId: ev.peerId!, name: ev.name || old?.name || 'file', sent: ev.sent ?? old?.sent ?? 0, size: ev.size || old?.size || 0, t0: old?.t0 || Date.now(), mine: !!ev.mine, paused: true, pausedAt: Date.now() } };
      });
      return;
    }
    if (ev.type === 'file-progress' && ev.peerId) {
      const id = ev.id || `down-${ev.peerId}`;
      setTransfers(prev => {
        const old = prev[id];
        const now = Date.now();
        // Bytes still in flight when a pause lands must not flip the card back to moving.
        if (old?.paused && now - (old.pausedAt || 0) < 1500) return prev;
        const sent = ev.sent || 0;
        // Speed is measured between updates and smoothed, so a resumed file or a pause doesn't skew the estimate.
        let speed = old?.speed || 0;
        let at = old?.at ?? now;
        let from = old?.from ?? sent;
        if (old && now - at >= 400 && sent >= from) {
          const instant = ((sent - from) * 1000) / (now - at);
          speed = speed ? speed * 0.7 + instant * 0.3 : instant;
          at = now;
          from = sent;
        }
        return {
          ...prev,
          [id]: {
            id,
            peerId: ev.peerId!,
            name: ev.name || old?.name || 'file',
            sent,
            size: ev.size || old?.size || 0,
            t0: old?.t0 || now,
            mine: !!ev.mine,
            speed, at, from,
          },
        };
      });
      return;
    }
    if (ev.type === 'system' && ev.peerId && ev.id) {
      const msg: LanMessage = { id: ev.id, peerId: ev.peerId, mine: false, ts: ev.ts || Date.now(), text: ev.text, kind: 'system', seen: true };
      setMessages(prev => append(prev, msg));
      return;
    }
    if ((ev.type === 'chat' || ev.type === 'file') && ev.peerId && ev.id) {
      const thumb = typeof ev.thumb === 'string' ? ev.thumb : undefined;
      const msg: LanMessage = {
        id: ev.id,
        peerId: ev.peerId,
        mine: !!ev.mine,
        ts: ev.ts || Date.now(),
        text: ev.text,
        kind: ev.type === 'file' ? 'file' : 'chat',
        seen: ev.mine ? true : !!ev.seen,
        receipt: ev.mine ? (ev.receipt || pendingReceipts.current[ev.id] || 'sent') : undefined,
        reactions: ev.reactions,
        reply: ev.reply && typeof ev.reply === 'object' ? ev.reply : undefined,
        deleted: ev.deleted ? true : undefined,
        edited: ev.edited ? true : undefined,
        editedAt: ev.editedAt,
        readAt: ev.readAt,
        preview: ev.type === 'chat' ? readPreview(ev.preview) : undefined,
        file: ev.type === 'file' && !ev.deleted ? {
          name: ev.name || 'file',
          mime: ev.mime || 'application/octet-stream',
          size: ev.size,
          ms: ev.ms,
          href: ev.href || localUrls.current[ev.id] || undefined,
          saved: ev.saved,
          uri: ev.uri,
          skipped: ev.skipped || undefined,
          data: typeof ev.data === 'string' ? ev.data : undefined,
          thumb,
        } : undefined,
      };
      setMessages(prev => append(prev, msg));
      if (ev.type === 'file') {
        setTransfers(prev => {
          const next = { ...prev };
          delete next[ev.id!];
          return next;
        });
      }
      listeners.current.forEach(fn => fn(ev));
      return;
    }
    if (ev.type === 'preview' && ev.peerId && ev.id) {
      const preview = readPreview(ev.preview);
      if (!preview) return;
      setMessages(prev => ({
        ...prev,
        [ev.peerId!]: (prev[ev.peerId!] || []).map(item => item.id === ev.id ? { ...item, preview } : item),
      }));
      return;
    }
    if (ev.type === 'edit' && ev.peerId && ev.id) {
      setMessages(prev => ({
        ...prev,
        [ev.peerId!]: (prev[ev.peerId!] || []).map(item => item.id === ev.id && !item.deleted ? { ...item, text: ev.text, edited: true, editedAt: ev.editedAt } : item),
      }));
      return;
    }
    if (ev.type === 'react' && ev.peerId && ev.id) {
      const emoji = ev.emoji || '';
      const mine = !!ev.mine;
      setMessages(prev => ({
        ...prev,
        [ev.peerId!]: (prev[ev.peerId!] || []).map(item => item.id === ev.id ? withReaction(item, emoji, mine) : item),
      }));
      return;
    }
    if (ev.type === 'receipt' && ev.peerId && ev.id && ev.state) {
      const state = ev.state === 'read' || ev.state === 'delivered' || ev.state === 'sent' ? ev.state : 'delivered';
      setMessages(prev => {
        const list = prev[ev.peerId!] || [];
        if (!list.some(item => item.id === ev.id)) {
          pendingReceipts.current[ev.id!] = betterReceipt(pendingReceipts.current[ev.id!], state);
          return prev;
        }
        return {
          ...prev,
          [ev.peerId!]: list.map(item => item.id === ev.id && item.mine
            ? { ...item, receipt: betterReceipt(item.receipt, state), readAt: state === 'read' ? item.readAt || ev.readAt || Date.now() : item.readAt }
            : item),
        };
      });
      return;
    }
    listeners.current.forEach(fn => fn(ev));
  }, []);

  const subscribe = useCallback((fn: (ev: LanEvent) => void) => {
    listeners.current.add(fn);
    return () => { listeners.current.delete(fn); };
  }, []);

  useEffect(() => {
    let stop = false;
    let handle: PluginListenerHandle | undefined;
    let timer = 0;
    const scene = new URLSearchParams(window.location.search).get('demo');
    if (scene) {
      const pack = demoPack(scene);
      setDemo(scene);
      setMe(pack.me);
      setPeers(pack.peers);
      for (const ev of pack.events) apply(ev);
      if (pack.typing) setTyping({ [pack.typing]: Date.now() + 86_400_000 });
      if (pack.transfer) setTransfers({ [pack.transfer.id]: pack.transfer });
      setReady(true);
      setStarted(true);
      // Screenshot scene: an incoming Alert shortly after launch.
      if (scene === 'alert' && pack.peers[0]) {
        const first = pack.peers[0];
        const id = window.setTimeout(() => listeners.current.forEach(fn => fn({ type: 'nudge', peerId: first.id, name: first.name } as LanEvent)), 700);
        return () => window.clearTimeout(id);
      }
      return;
    }
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') as { me?: LanMe; peers?: LanPeer[]; messages?: Record<string, LanMessage[]> } | null;
      if (cached?.me) {
        setMe(cached.me);
        setPeers(cached.peers || []);
        setMessages(cached.messages || {});
      }
    } catch { /* ignore */ }

    const bootNative = async () => {
      const { Capacitor, registerPlugin } = await import('@capacitor/core');
      if (!Capacitor.isNativePlatform()) return false;
      native.current = true;
      setNativeFiles(true);
      const Native = registerPlugin<NativeLan>('NexusLan');
      nativeApi.current = Native;
      handle = await Native.addListener('lan', apply);
      const state = await Native.getState();
      if (stop) return true;
      apply({ type: 'state', me: state.me, peers: state.peers });
      if (state.history?.length) apply({ type: 'history', messages: state.history });
      // Sends paused before the app closed come back as paused cards.
      state.paused?.forEach(item => apply({ ...item, type: 'file-paused' }));
      return true;
    };
    const bootDesktop = () => {
      const open = () => {
        if (stop) return;
        const ws = new WebSocket(UI_URL);
        desktop.current = ws;
        ws.onmessage = (ev) => { try { apply(JSON.parse(ev.data)); } catch { /* ignore */ } };
        ws.onclose = () => { setReady(false); timer = window.setTimeout(open, 1000); };
      };
      open();
    };
    bootNative().then(ok => { if (!ok && !stop) bootDesktop(); }).catch(() => bootDesktop()).finally(() => { if (!stop) setStarted(true); });
    return () => {
      stop = true;
      window.clearTimeout(timer);
      handle?.remove();
      desktop.current?.close();
    };
  }, [apply]);

  useEffect(() => {
    if (demoRef.current) return;
    const slim: Record<string, LanMessage[]> = {};
    for (const [id, list] of Object.entries(messages)) {
      slim[id] = list.slice(-80).map(item => ({
        ...item,
        file: item.file ? { ...item.file, data: item.file.data && item.file.data.length < 12_000 ? item.file.data : undefined, thumb: item.file.thumb && item.file.thumb.length < 40_000 ? item.file.thumb : undefined } : undefined,
      }));
    }
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ me, peers, messages: slim })); } catch { /* quota */ }
  }, [me, peers, messages]);

  useEffect(() => {
    const readyPeers = new Set(peers.filter(peer => peer.linked).map(peer => peer.id));
    if (!readyPeers.size || !fileQueue.current.length) return;
    const due = fileQueue.current.filter(item => readyPeers.has(item.peerId));
    if (!due.length) return;
    fileQueue.current = fileQueue.current.filter(item => !readyPeers.has(item.peerId));
    setWaiting(fileQueue.current.map(item => ({ peerId: item.peerId, name: item.file.name })));
    for (const item of due) void pumpFile(item).catch(() => undefined);
    // pumpFile is stable enough for the queue flush; peers changing is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peers]);

  const sendRaw = useCallback(async (payload: Record<string, unknown>) => {
    if (demoRef.current) return;
    if (native.current) {
      const Native = nativeApi.current;
      if (!Native) throw new Error('NexusGo is still opening');
      if (payload.type === 'watching') {
        watchingRef.current = String(payload.peerId || '');
        await Native.watching({ peerId: watchingRef.current });
        await Native.markSeen({ peerId: watchingRef.current });
        return;
      }
      if (payload.type === 'rename') await Native.rename({ name: String(payload.name) });
      else if (payload.type === 'chat') await Native.sendChat({ peerId: String(payload.peerId), text: String(payload.text), id: payload.id ? String(payload.id) : undefined, ...(payload.reply ? { reply: payload.reply as LanReply } : {}) });
      else if (payload.type === 'typing') await Native.typing({ peerId: String(payload.peerId), on: !!payload.on });
      else if (payload.type === 'file-begin') await Native.fileBegin({
        peerId: String(payload.peerId), id: String(payload.id), name: String(payload.name),
        mime: String(payload.mime || 'application/octet-stream'), size: Number(payload.size || 0), ms: Number(payload.ms || 0),
      });
      else if (payload.type === 'file-part') await Native.filePart({
        peerId: String(payload.peerId), id: String(payload.id), data: String(payload.data || ''), at: Number(payload.at ?? -1),
      });
      else if (payload.type === 'file-end') await Native.fileEnd({
        peerId: String(payload.peerId), id: String(payload.id), name: String(payload.name),
        mime: String(payload.mime || 'application/octet-stream'), size: Number(payload.size || 0),
        ms: Number(payload.ms || 0), thumb: payload.thumb ? String(payload.thumb) : undefined,
        data: payload.audio ? String(payload.audio) : undefined,
      });
      else if (payload.type === 'file-cancel') await Native.fileCancel({ peerId: String(payload.peerId), id: String(payload.id) });
      else if (payload.type === 'react') await Native.react({ peerId: String(payload.peerId), id: String(payload.id), emoji: String(payload.emoji || '') });
      else if (payload.type === 'profile') await Native.profile({
        ...(payload.about !== undefined ? { about: String(payload.about) } : {}),
        ...(payload.avatar !== undefined ? { avatar: String(payload.avatar) } : {}),
      });
      else if (payload.type === 'receipt') await Native.receipt({ peerId: String(payload.peerId), id: String(payload.id) });
      else if (payload.type === 'edit') await Native.editMessage({ peerId: String(payload.peerId), id: String(payload.id), text: String(payload.text || '') });
      else if (payload.type === 'delete') await Native.deleteMessage({ peerId: String(payload.peerId), id: String(payload.id), everyone: !!payload.everyone });
      return;
    }
    if (payload.type === 'watching') watchingRef.current = String(payload.peerId || '');
    const ws = desktop.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) throw new Error('This computer is not on NexusGo yet');
    ws.send(JSON.stringify(payload));
  }, []);

  function queueFile(item: QueuedFile) {
    if (!fileQueue.current.some(entry => entry.id === item.id)) fileQueue.current.push(item);
    setWaiting(fileQueue.current.map(entry => ({ peerId: entry.peerId, name: entry.file.name })));
    // If the link is still up (for example the receiver asked to resume), try again shortly.
    window.setTimeout(() => {
      const peer = peersRef.current.find(entry => entry.id === item.peerId);
      if (!peer?.linked || !fileQueue.current.includes(item)) return;
      fileQueue.current = fileQueue.current.filter(entry => entry !== item);
      setWaiting(fileQueue.current.map(entry => ({ peerId: entry.peerId, name: entry.file.name })));
      void pumpFile(item).catch(() => undefined);
    }, 1500);
  }

  /** Sends one file. On a dropped link it waits for the peer and resumes from what the receiver already has. */
  async function pumpFile(item: QueuedFile) {
    const { peerId, file, ms } = item;
    const id = item.id || Math.random().toString(16).slice(2, 14);
    item.id = id;
    item.tries = (item.tries || 0) + 1;
    outgoing.current[id] = item;
    if (!localUrls.current[id]) localUrls.current[id] = URL.createObjectURL(file);
    const mime = mimeOf(file);
    const t0 = Date.now();
    nacks.current.delete(id);
    setTransfers(prev => ({ ...prev, [id]: { id, peerId, name: file.name, sent: 0, size: file.size, t0, mine: true } }));
    const offsetPromise = new Promise<number>((resolve, reject) => {
      const timer = window.setTimeout(() => { offsetWaiters.current.delete(id); reject(new Error('The other phone did not answer')); }, 10_000);
      offsetWaiters.current.set(id, n => { window.clearTimeout(timer); offsetWaiters.current.delete(id); resolve(n); });
    });
    try {
      await sendRaw({ type: 'file-begin', peerId, id, name: file.name, mime, size: file.size, ms: ms || 0 });
      let sent = await offsetPromise;
      if (sent > file.size || sent < 0) sent = 0;
      while (sent < file.size) {
        if (cancelled.current.has(id)) {
          cancelled.current.delete(id);
          delete outgoing.current[id];
          await sendRaw({ type: 'file-cancel', peerId, id });
          setTransfers(prev => { const next = { ...prev }; delete next[id]; return next; });
          return;
        }
        if (nacks.current.has(id)) throw new Error('Resuming');
        const slice = file.slice(sent, Math.min(file.size, sent + CHUNK));
        const data = await blobToBase64(slice);
        await sendRaw({ type: 'file-part', peerId, id, data, at: sent });
        sent += slice.size;
        setTransfers(prev => ({ ...prev, [id]: { id, peerId, name: file.name, sent, size: file.size, t0, mine: true } }));
      }
      const thumb = mime.startsWith('image/') ? await imageThumb(file) : undefined;
      const audio = mime.startsWith('audio/') && file.size < 1_500_000 ? await blobToBase64(file) : undefined;
      await sendRaw({ type: 'file-end', peerId, id, name: file.name, mime, size: file.size, ms: ms || 0, thumb, audio });
      item.tries = 0;
    } catch (err) {
      setTransfers(prev => { const next = { ...prev }; delete next[id]; return next; });
      if (cancelled.current.has(id)) { cancelled.current.delete(id); delete outgoing.current[id]; return; }
      if ((item.tries || 0) < 6) {
        // The link dropped. Keep the same id so the receiver's partial file is reused.
        queueFile(item);
        return;
      }
      delete outgoing.current[id];
      throw err;
    }
  }

  const sendFile = async (peerId: string, file: File, ms?: number) => {
    const peer = peersRef.current.find(item => item.id === peerId);
    const item: QueuedFile = { peerId, file, ms };
    if (!peer?.linked) {
      item.id = Math.random().toString(16).slice(2, 14);
      queueFile(item);
      return;
    }
    await pumpFile(item);
  };

  // A receiver that ends up short asks for the rest. Resume from its offset.
  useEffect(() => subscribe(ev => {
    if (ev.type !== 'file-nack' || !ev.id) return;
    const item = outgoing.current[ev.id];
    if (!item) return;
    const busy = Object.prototype.hasOwnProperty.call(transfersRef.current, ev.id);
    if (busy) return; // the running pump sees the nack and requeues itself
    const peer = peersRef.current.find(entry => entry.id === item.peerId);
    if (peer?.linked) void pumpFile(item).catch(() => undefined);
    else queueFile(item);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [subscribe]);

  const cancelTransfer = (id: string) => {
    cancelled.current.add(id);
    const transfer = transfers[id];
    if (transfer) void sendRaw({ type: 'file-cancel', peerId: transfer.peerId, id }).catch(() => undefined);
    setTransfers(prev => { const next = { ...prev }; delete next[id]; return next; });
  };

  /** Pause or resume a transfer either phone is sending. Native only; the receiver's partial file is kept. */
  const pauseTransfer = (id: string) => {
    const transfer = transfersRef.current[id];
    const Native = nativeApi.current;
    if (!transfer || !Native) return;
    setTransfers(prev => prev[id] ? { ...prev, [id]: { ...prev[id], paused: true, pausedAt: Date.now(), speed: 0 } } : prev);
    void Native.pauseTransfer({ peerId: transfer.peerId, id }).catch(() => undefined);
  };
  const resumeTransfer = (id: string) => {
    const transfer = transfersRef.current[id];
    const Native = nativeApi.current;
    if (!transfer || !Native) return;
    setTransfers(prev => prev[id] ? { ...prev, [id]: { ...prev[id], paused: false, pausedAt: 0, speed: 0, at: Date.now(), from: prev[id].sent } } : prev);
    void Native.resumeTransfer({ peerId: transfer.peerId, id }).catch(() => undefined);
  };

  const markReadLocal = (peerId: string) => {
    setMessages(prev => ({
      ...prev,
      [peerId]: (prev[peerId] || []).map(item => item.mine || item.seen ? item : { ...item, seen: true }),
    }));
  };

  const rename = (name: string) => sendRaw({ type: 'rename', name });
  /** Optimistic: the bubble shows at once with a clock, then ticks as the network answers. */
  const sendChat = async (peerId: string, text: string, reply?: LanReply) => {
    const id = `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    setMessages(prev => append(prev, { id, peerId, mine: true, ts: Date.now(), text, kind: 'chat', receipt: 'queued', seen: true, reply }));
    try {
      await sendRaw({ type: 'chat', peerId, text, id, ...(reply ? { reply } : {}) });
    } catch (err) {
      setMessages(prev => ({
        ...prev,
        [peerId]: (prev[peerId] || []).map(item => item.id === id ? { ...item, receipt: 'failed' } : item),
      }));
      throw err;
    }
  };
  /** Native picker plus native streaming: the bytes never cross the WebView bridge. */
  const pickFile = async (peerId: string, kind: 'any' | 'media') => {
    const Native = nativeApi.current;
    if (!native.current || !Native) throw new Error('Not available here');
    const picked = await Native.pickFile({ peerId, kind });
    if (picked.cancelled || !picked.id) return;
    setTransfers(prev => ({ ...prev, [picked.id!]: { id: picked.id!, peerId, name: picked.name || 'file', sent: 0, size: picked.size || 0, t0: Date.now(), mine: true } }));
  };
  const retryMessage = async (peerId: string, id: string) => {
    const msg = (messagesRef.current[peerId] || []).find(item => item.id === id);
    if (!msg?.text) return;
    setMessages(prev => ({ ...prev, [peerId]: (prev[peerId] || []).filter(item => item.id !== id) }));
    if (native.current && nativeApi.current) void nativeApi.current.deleteMessage({ peerId, id, everyone: false }).catch(() => undefined);
    await sendChat(peerId, msg.text);
  };
  /** Changes the text of one of my own messages in place; the other phone gets the edit (queued if it is away). */
  const editMessage = async (peerId: string, id: string, text: string) => {
    const clean = text.trim();
    const msg = (messagesRef.current[peerId] || []).find(item => item.id === id);
    if (!clean || !msg || !msg.mine || msg.deleted || msg.kind === 'file' || clean === msg.text) return;
    const previous = { text: msg.text, edited: msg.edited, editedAt: msg.editedAt };
    const apply = (patch: Partial<LanMessage>) => setMessages(prev => ({ ...prev, [peerId]: (prev[peerId] || []).map(item => item.id === id ? { ...item, ...patch } : item) }));
    apply({ text: clean, edited: true, editedAt: Date.now() });
    try {
      await sendRaw({ type: 'edit', peerId, id, text: clean });
    } catch (err) {
      apply(previous);
      throw err;
    }
  };
  /** Saves another copy of a received file to Downloads or the gallery, at full quality. */
  const saveToDevice = async (id: string): Promise<'Photos' | 'Downloads'> => {
    if (native.current && nativeApi.current) return (await nativeApi.current.saveToDevice({ id })).where;
    throw new Error('Saving needs the NexusGo app on your phone');
  };
  const sendTyping = (peerId: string, on: boolean) => sendRaw({ type: 'typing', peerId, on });
  const watch = (peerId: string | null) => {
    if (peerId) markReadLocal(peerId);
    return sendRaw({ type: 'watching', peerId: peerId || '' });
  };
  const sendReact = (peerId: string, id: string, emoji: string) => sendRaw({ type: 'react', peerId, id, emoji });
  const sendAbout = (about: string) => sendRaw({ type: 'profile', about });
  /** Saves the chosen face ("shape.mood.tone") and shares it with linked peers. */
  const sendAvatar = async (avatar: string) => {
    setMe(prev => (prev ? { ...prev, avatar } : prev));
    await sendRaw({ type: 'profile', avatar });
  };
  const sendReceipt = (peerId: string, id: string) => sendRaw({ type: 'receipt', peerId, id });
  const deleteMessage = (peerId: string, id: string, everyone: boolean) => {
    const msg = (messagesRef.current[peerId] || []).find(item => item.id === id);
    if (!msg) return;
    // A file still moving is cancelled first; a queued one never starts.
    if (transfersRef.current[id]) cancelTransfer(id);
    const wide = everyone && msg.mine && !msg.deleted;
    setMessages(prev => ({ ...prev, [peerId]: wide ? applyDelete(prev[peerId] || [], id, true) : (prev[peerId] || []).filter(item => item.id !== id) }));
    const timer = window.setTimeout(() => {
      delete trash.current[id];
      const url = localUrls.current[id];
      if (url) { URL.revokeObjectURL(url); delete localUrls.current[id]; }
      // "For me" is removed from this phone's saved history too, so it does not come back on restart.
      void sendRaw({ type: 'delete', peerId, id, everyone: everyone && msg.mine }).catch(() => undefined);
    }, UNDO_MS);
    trash.current[id] = { msg, timer };
  };
  const undoDelete = (id: string) => {
    const item = trash.current[id];
    if (!item) return;
    window.clearTimeout(item.timer);
    delete trash.current[id];
    setMessages(prev => {
      const list = prev[item.msg.peerId] || [];
      return list.some(entry => entry.id === id)
        ? { ...prev, [item.msg.peerId]: list.map(entry => (entry.id === id ? item.msg : entry)) }
        : append(prev, item.msg);
    });
  };
  const openFile = async (id: string) => {
    const href = localUrls.current[id];
    if (native.current && nativeApi.current) {
      try { await nativeApi.current.openFile({ id }); return; } catch (err) { if (!href) throw err; }
    }
    if (href) window.open(href, '_blank');
  };
  /** Android 17+: false until the user allows Nearby devices (local network). Elsewhere always true. */
  const localNetworkAllowed = async () => {
    if (demoRef.current) return true;
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return true;
    for (let i = 0; i < 25 && !nativeApi.current; i++) await new Promise(resolve => setTimeout(resolve, 200));
    if (!nativeApi.current) return true;
    try { return (await nativeApi.current.localNetwork()).granted; } catch { return true; }
  };
  /** The clipboard's text if it is new since `since`; native only, and only when asked from a chat. */
  const readClip = async (since?: number) => {
    if (demoRef.current || !native.current || !nativeApi.current) return {};
    try { return await nativeApi.current.clip({ since }); } catch { return {}; }
  };
  /** Quick share (tile or widget): the clipboard text if there is some, otherwise a picture the user picks. */
  const quickShare = async (): Promise<LanShare | null | 'empty'> => {
    const api = nativeApi.current;
    if (!api) return null;
    await new Promise(resolve => setTimeout(resolve, 250)); // the clipboard is readable once the window has focus
    const clip = await readClip();
    if (clip.text && clip.text.trim()) return { text: clip.text.trim(), items: [], at: Date.now() };
    try {
      const picked = await api.quickPick();
      return picked.share || 'empty';
    } catch { return 'empty'; }
  };
  /** Something shared into NexusGo from another app, if it is still waiting. */
  const pendingShare = async (): Promise<LanShare | null> => {
    if (demoRef.current || !native.current || !nativeApi.current) return null;
    try { return (await nativeApi.current.pendingShare()).share || null; } catch { return null; }
  };
  /**
   * Sends one thing to several phones at once: text goes as a message to each, files (shared in, or
   * forwarded by uri) start one transfer per phone so every phone gets its own progress.
   */
  const sendToMany = async (peerIds: string[], share: LanShare) => {
    const ids: { peerId: string; id: string }[] = [];
    if (share.text) for (const peerId of peerIds) await sendChat(peerId, share.text);
    if (share.items.length && native.current && nativeApi.current) {
      const { sent } = await nativeApi.current.sendShared({ peerIds, ...(share.uris ? { uris: share.uris } : {}) });
      setTransfers(prev => {
        const next = { ...prev };
        for (const item of sent) next[item.id] = { id: item.id, peerId: item.peerId, name: item.name || 'file', sent: 0, size: item.size || 0, t0: Date.now(), mine: true };
        return next;
      });
      ids.push(...sent.map(item => ({ peerId: item.peerId, id: item.id })));
    }
    return ids;
  };
  const clearShare = async () => { try { await nativeApi.current?.clearShare(); } catch { /* nothing waiting */ } };
  const [trace, setTraceState] = useState<{ mode: TraceMode; debugMs: number }>({ mode: 'off', debugMs: 0 });
  const [drop, setDrop] = useState<DropState | null>(null);
  const roomErr = (err: unknown, fallback: string) => setRoomError(err instanceof Error ? err.message.replace(/^"|"$/g, '') : fallback);
  const roomCall = useCallback(async (run: (api: NativeLan) => Promise<RoomsState>, fallback: string) => {
    const api = nativeApi.current;
    if (!api?.roomCreate) { setRoomError('Rooms need the Android app.'); return false; }
    setRoomError('');
    try { setRooms(readRooms(await run(api))); return true; } catch (err) { roomErr(err, fallback); return false; }
  }, []);
  const roomCreate = useCallback((name: string) => roomCall(api => api.roomCreate({ name }), 'Couldn’t start the room.'), [roomCall]);
  const roomJoin = useCallback((id: string) => { setRoomClosed(''); return roomCall(api => api.roomJoin({ id }), 'Couldn’t join that room.'); }, [roomCall]);
  const roomLeave = useCallback(() => roomCall(api => api.roomLeave(), 'Couldn’t leave the room.'), [roomCall]);
  const roomEnd = useCallback(() => roomCall(api => api.roomEnd(), 'Couldn’t end the room.'), [roomCall]);
  const roomSend = useCallback(async (text: string) => {
    const api = nativeApi.current;
    if (!api?.roomSend) return false;
    setRoomError('');
    try { const msg = await api.roomSend({ text }); setRoomMessages(prev => addRoomMessage(prev, msg)); return true; } catch (err) { roomErr(err, 'Couldn’t send to the room.'); return false; }
  }, []);
  const roomSendFile = useCallback(async () => {
    const api = nativeApi.current;
    if (!api?.roomPickFile) return;
    setRoomError('');
    try { const msg = await api.roomPickFile(); if (!msg.cancelled) setRoomMessages(prev => addRoomMessage(prev, msg)); } catch (err) { roomErr(err, 'Couldn’t send the file.'); }
  }, []);
  const loadDataSaved = useCallback(async (): Promise<DataSavedState | null> => {
    if (demoRef.current) return { month: '2026-12', monthSent: 1_200_000_000, monthReceived: 2_100_000_000, monthSkipped: 300_000_000, monthTotal: 3_600_000_000, allTime: 18_400_000_000, allSkipped: 900_000_000 };
    try { return (await nativeApi.current?.dataSaved?.()) || null; } catch { return null; }
  }, []);
  const resetDataSaved = useCallback(async (): Promise<DataSavedState | null> => {
    try { return (await nativeApi.current?.dataSavedReset?.()) || null; } catch { return null; }
  }, []);
  useEffect(() => {
    if (!started) return;
    nativeApi.current?.roomsList?.().then(r => setRooms(readRooms(r))).catch(() => undefined);
  }, [started]);
  const [hotspot, setHotspot] = useState<HotspotState>({ state: 'off' });
  useEffect(() => {
    const t = window.setTimeout(() => { nativeApi.current?.hotspotStatus?.().then(h => { if (h) setHotspot(h); }).catch(() => undefined); }, 900);
    return () => window.clearTimeout(t);
  }, []);
  const setHotspotOn = useCallback(async (on: boolean) => {
    const api = nativeApi.current;
    if (!api?.hotspotStart) { setHotspot({ state: 'failed', message: 'Hotspot mode needs the Android app.' }); return; }
    setHotspot(prev => ({ ...prev, state: on ? 'starting' : prev.state, message: '' }));
    try { setHotspot(await (on ? api.hotspotStart() : api.hotspotStop!())); } catch (err) { setHotspot({ state: 'failed', message: err instanceof Error ? err.message : 'Couldn’t change the hotspot.' }); }
  }, []);
  const dropStart = useCallback(async (opts: { id?: string }) => {
    if (!nativeApi.current?.dropStart) { setDrop({ active: false, error: 'Guest drop needs the Android app.' }); return; }
    try { setDrop(await nativeApi.current.dropStart(opts)); } catch (err) { setDrop({ active: false, error: err instanceof Error ? err.message.replace(/^"|"$/g, '') : 'Could not start the guest drop.' }); }
  }, []);
  const dropPickAndStart = useCallback(async () => {
    if (!nativeApi.current?.dropPick) { setDrop({ active: false, error: 'Guest drop needs the Android app.' }); return; }
    try {
      const picked = await nativeApi.current.dropPick();
      if (picked.cancelled) return;
      setDrop(await nativeApi.current.dropStart({}));
    } catch (err) { setDrop({ active: false, error: err instanceof Error ? err.message : 'Could not start the guest drop.' }); }
  }, []);
  const dropPickFolderAndStart = useCallback(async () => {
    if (!nativeApi.current?.dropPickFolder) { setDrop({ active: false, error: 'Guest drop needs the Android app.' }); return; }
    try {
      const picked = await nativeApi.current.dropPickFolder();
      if (picked.cancelled) return;
      setDrop(await nativeApi.current.dropStart({ folder: true }));
    } catch (err) { setDrop({ active: false, error: err instanceof Error ? err.message : 'Could not share that folder.' }); }
  }, []);
  const dropClose = useCallback(async () => {
    setDrop(null);
    try { await nativeApi.current?.dropStop?.(); } catch { /* already stopped */ }
  }, []);
  useEffect(() => {
    let stop = false;
    const load = () => { nativeApi.current?.traceGet().then(t => { if (!stop && t) setTraceState({ mode: t.mode, debugMs: t.debugMs || 0 }); }).catch(() => undefined); };
    const timer = window.setTimeout(load, 800);
    return () => { stop = true; window.clearTimeout(timer); };
  }, [started]);
  const setTrace = async (mode: TraceMode, debugMs = trace.debugMs) => {
    const Native = nativeApi.current;
    if (!Native) return;
    try { const t = await Native.traceSet({ mode, debugMs }); setTraceState({ mode: t.mode, debugMs: t.debugMs || 0 }); } catch { /* keep what we had */ }
  };
  const requestNotifications = async () => {
    if (demoRef.current) return;
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return;
    for (let i = 0; i < 25; i++) {
      if (nativeApi.current) {
        await nativeApi.current.requestNotifications();
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 120));
    }
  };
  /** Block: the peer disappears and nothing from them is shown or accepted (native drops it at the socket). */
  const block = async (peerId: string) => {
    if (native.current && nativeApi.current) await nativeApi.current.block({ peerId });
    setBlockedIds(prev => {
      const next = prev.includes(peerId) ? prev : [...prev, peerId];
      try { localStorage.setItem(BLOCK_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    setMessages(prev => { const next = { ...prev }; delete next[peerId]; return next; });
  };
  /* Sounds and alerts live natively so notifications use them even when the app is closed. */
  const settings = async (): Promise<LanSettings | null> => {
    if (!native.current || !nativeApi.current) return null;
    try { return await nativeApi.current.settings(); } catch { return null; }
  };
  const setSound = async (sound: string) => { if (native.current && nativeApi.current) await nativeApi.current.setSound({ sound }); };
  const previewSound = async (sound: string) => { if (native.current && nativeApi.current) await nativeApi.current.previewSound({ sound }); };
  const setAlerts = async (on: boolean) => { if (native.current && nativeApi.current) await nativeApi.current.setAlerts({ on }); };
  const setPeerAlerts = async (peerId: string, on: boolean) => { if (native.current && nativeApi.current) await nativeApi.current.setPeerAlerts({ peerId, on }); };
  const nudge = async (peerId: string) => {
    if (!native.current || !nativeApi.current) throw new Error('Alerts work in the phone app');
    await nativeApi.current.nudge({ peerId });
  };
  const dismissAlert = async (peerId: string) => { if (native.current && nativeApi.current) await nativeApi.current.dismissAlert({ peerId }); };
  /** Delete chat: all messages with this person leave this phone. */
  const clearChat = async (peerId: string) => {
    if (native.current && nativeApi.current) await nativeApi.current.clearChat({ peerId });
    setMessages(prev => ({ ...prev, [peerId]: [] }));
  };
  const unblock = async (peerId: string) => {
    if (native.current && nativeApi.current) await nativeApi.current.unblock({ peerId });
    setBlockedIds(prev => {
      const next = prev.filter(id => id !== peerId);
      try { localStorage.setItem(BLOCK_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };
  const setMute = async (peerId: string, on: boolean) => { if (native.current && nativeApi.current) await nativeApi.current.setMute({ peerId, on }); };
  const storage = async (): Promise<LanStorage | null> => {
    if (demoRef.current) return { history: 182_000, received: 64_300_000, cache: 3_400_000 };
    if (!native.current || !nativeApi.current) return null;
    try { const raw = await nativeApi.current.storage(); return { ...raw, received: raw.received + (raw.sent || 0) }; } catch { return null; }
  };
  const share = async (target: { id?: string; text?: string }) => {
    if (native.current && nativeApi.current) { await nativeApi.current.share(target); return; }
    if (target.text && navigator.share) await navigator.share({ text: target.text });
    else throw new Error('Sharing works in the phone app');
  };
  const clearCache = async () => { if (native.current && nativeApi.current) await nativeApi.current.clearCache(); };
  const eraseLocal = async () => {
    setBlockedIds([]);
    try { localStorage.removeItem(BLOCK_KEY); } catch { /* ignore */ }
    if (native.current && nativeApi.current) await nativeApi.current.erase();
    else if (!demoRef.current) await sendRaw({ type: 'profile', about: '' });
    setMessages({});
    setWaiting([]);
    fileQueue.current = [];
    setMe(prev => (prev ? { ...prev, about: '' } : prev));
    try { localStorage.removeItem(CACHE_KEY); } catch { /* ignore */ }
  };

  return {
    me, peers: peers.filter(peer => !blockedIds.includes(peer.id)), blockedPeers: peers.filter(peer => blockedIds.includes(peer.id)), blockedIds, messages, ready, started, demo, transfers, typing, nativeFiles,
    waiting: [...waiting, ...Object.values(nativeWaiting)],
    drop, setDrop, dropStart, dropPickAndStart, dropPickFolderAndStart, dropClose,
    hotspot, setHotspotOn,
    loadDataSaved, resetDataSaved,
    rooms, roomMessages, roomError, setRoomError, roomClosed, setRoomClosed, roomCreate, roomJoin, roomLeave, roomEnd, roomSend, roomSendFile,
    rename, sendChat, pickFile, retryMessage, sendTyping, sendFile, cancelTransfer, pauseTransfer, resumeTransfer, sendReact, sendAbout, sendAvatar, sendReceipt, deleteMessage, undoDelete, openFile, editMessage, saveToDevice, clearChat, unblock, setMute, storage, clearCache, share, trace, setTrace,
    requestNotifications, eraseLocal, subscribe, watch, block, localNetworkAllowed, readClip, pendingShare, quickShare, sendToMany, clearShare,
    settings, setSound, previewSound, setAlerts, setPeerAlerts, nudge, dismissAlert, isNative: () => native.current,
  };
}

function append(prev: Record<string, LanMessage[]>, msg: LanMessage) {
  const list = prev[msg.peerId] || [];
  if (list.some(item => item.id === msg.id)) {
    return {
      ...prev,
      [msg.peerId]: list.map(item => item.id === msg.id ? { ...item, ...msg, receipt: betterReceipt(item.receipt, msg.receipt), file: msg.file ? { ...item.file, ...msg.file } : item.file } : item),
    };
  }
  return { ...prev, [msg.peerId]: [...list, msg] };
}

function betterReceipt(current: LanMessage['receipt'], next: LanMessage['receipt']): LanMessage['receipt'] {
  const rank = { failed: -1, queued: 0, sent: 1, delivered: 2, read: 3 };
  const have = current ? rank[current] : -1;
  const want = next ? rank[next] : -1;
  return want >= have ? next : current;
}


function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result || '');
      resolve(value.slice(value.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function imageThumb(file: File): Promise<string | undefined> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 480 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const url = canvas.toDataURL('image/jpeg', 0.72);
    return url.slice(url.indexOf(',') + 1);
  } catch {
    return undefined;
  }
}
