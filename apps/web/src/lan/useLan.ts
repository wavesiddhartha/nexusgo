'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PluginListenerHandle } from '@capacitor/core';
import { demoPack } from '@/lan/demo';

export interface LanMe {
  id: string; name: string; about?: string; host: string; port: number; rev?: number;
}
export interface LanPeer {
  id: string; name: string; host: string; port: number; linked: boolean; online?: boolean;
  about?: string; seen?: number; rev?: number;
}
export interface LanEvent {
  type: string;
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
  emoji?: string;
  state?: string;
  ms?: number;
  thumb?: string;
  on?: boolean;
  seen?: boolean;
  receipt?: LanMessage['receipt'];
  reactions?: { emoji: string; mine: boolean }[];
}

export interface LanFile {
  name: string; mime: string; size?: number; ms?: number; href?: string; saved?: string; data?: string; thumb?: string;
}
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
}
export interface LanTransfer {
  id: string; peerId: string; name: string; sent: number; size: number; t0: number; mine: boolean;
}

const UI_URL = 'ws://127.0.0.1:49720';
const CACHE_KEY = 'nexus.lan.cache.v1';

type NativeLan = {
  getState(): Promise<{ me: LanMe; peers: LanPeer[]; history?: LanEvent[] }>;
  rename(opts: { name: string }): Promise<void>;
  sendChat(opts: { peerId: string; text: string }): Promise<void>;
  watching(opts: { peerId: string }): Promise<void>;
  markSeen(opts: { peerId: string }): Promise<void>;
  typing(opts: { peerId: string; on: boolean }): Promise<void>;
  fileBegin(opts: { peerId: string; id: string; name: string; mime: string; size: number; ms?: number }): Promise<void>;
  filePart(opts: { peerId: string; id: string; data: string }): Promise<void>;
  fileEnd(opts: { peerId: string; id: string; name: string; mime: string; size: number; ms?: number; thumb?: string; data?: string }): Promise<void>;
  fileCancel(opts: { peerId: string; id: string }): Promise<void>;
  pair(opts: { id: string; name: string; host: string; port: number }): Promise<void>;
  react(opts: { peerId: string; id: string; emoji: string }): Promise<void>;
  profile(opts: { about: string }): Promise<void>;
  receipt(opts: { peerId: string; id: string }): Promise<void>;
  requestNotifications(): Promise<void>;
  erase(): Promise<void>;
  deleteMessage(opts: { peerId: string; id: string }): Promise<void>;
  addListener(event: 'lan', cb: (ev: LanEvent) => void): Promise<PluginListenerHandle>;
};

export function useLan() {
  const [me, setMe] = useState<LanMe | null>(null);
  const [peers, setPeers] = useState<LanPeer[]>([]);
  const [messages, setMessages] = useState<Record<string, LanMessage[]>>({});
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [demo, setDemo] = useState<string | null>(null);
  const [transfers, setTransfers] = useState<Record<string, LanTransfer>>({});
  const [typing, setTyping] = useState<Record<string, number>>({});
  const [waiting, setWaiting] = useState<{ peerId: string; name: string }[]>([]);
  const desktop = useRef<WebSocket | null>(null);
  const native = useRef(false);
  const nativeApi = useRef<NativeLan | null>(null);
  const watchingRef = useRef('');
  const listeners = useRef(new Set<(ev: LanEvent) => void>());
  const localUrls = useRef<Record<string, string>>({});
  const pendingReceipts = useRef<Record<string, LanMessage['receipt']>>({});
  const offsetWaiters = useRef(new Map<string, (n: number) => void>());
  const cancelled = useRef(new Set<string>());
  const fileQueue = useRef<{ peerId: string; file: File; ms?: number }[]>([]);
  const peersRef = useRef(peers);
  const messagesRef = useRef(messages);
  const demoRef = useRef<string | null>(null);
  const trash = useRef<Record<string, { msg: LanMessage; timer: number }>>({});
  peersRef.current = peers;
  messagesRef.current = messages;
  demoRef.current = demo;

  const apply = useCallback((ev: LanEvent) => {
    if (ev.type === 'history' && ev.messages) {
      for (const item of ev.messages) apply(item);
      return;
    }
    if (ev.type === 'state' && ev.me && ev.peers) {
      setMe(ev.me);
      setPeers(ev.peers);
      setReady(true);
      return;
    }
    if (ev.type === 'delete' && ev.id) {
      setMessages(prev => {
        const next = { ...prev };
        const ids = ev.peerId ? [ev.peerId] : Object.keys(next);
        for (const key of ids) next[key] = (next[key] || []).filter(item => item.id !== ev.id);
        return next;
      });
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
    if (ev.type === 'file-cancelled' && ev.id) {
      setTransfers(prev => {
        const next = { ...prev };
        delete next[ev.id!];
        return next;
      });
      return;
    }
    if (ev.type === 'file-progress' && ev.peerId) {
      const id = ev.id || `down-${ev.peerId}`;
      setTransfers(prev => ({
        ...prev,
        [id]: {
          id,
          peerId: ev.peerId!,
          name: ev.name || prev[id]?.name || 'file',
          sent: ev.sent || 0,
          size: ev.size || prev[id]?.size || 0,
          t0: prev[id]?.t0 || Date.now(),
          mine: !!ev.mine,
        },
      }));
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
        file: ev.type === 'file' ? {
          name: ev.name || 'file',
          mime: ev.mime || 'application/octet-stream',
          size: ev.size,
          ms: ev.ms,
          href: ev.href || localUrls.current[ev.id] || undefined,
          saved: ev.saved,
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
            ? { ...item, receipt: betterReceipt(item.receipt, state) }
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
      const Native = registerPlugin<NativeLan>('NexusLan');
      nativeApi.current = Native;
      handle = await Native.addListener('lan', apply);
      const state = await Native.getState();
      if (stop) return true;
      apply({ type: 'state', me: state.me, peers: state.peers });
      if (state.history?.length) apply({ type: 'history', messages: state.history });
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
    for (const item of due) void pumpFile(item.peerId, item.file, item.ms);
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
      else if (payload.type === 'chat') await Native.sendChat({ peerId: String(payload.peerId), text: String(payload.text) });
      else if (payload.type === 'typing') await Native.typing({ peerId: String(payload.peerId), on: !!payload.on });
      else if (payload.type === 'file-begin') await Native.fileBegin({
        peerId: String(payload.peerId), id: String(payload.id), name: String(payload.name),
        mime: String(payload.mime || 'application/octet-stream'), size: Number(payload.size || 0), ms: Number(payload.ms || 0),
      });
      else if (payload.type === 'file-part') await Native.filePart({
        peerId: String(payload.peerId), id: String(payload.id), data: String(payload.data || ''),
      });
      else if (payload.type === 'file-end') await Native.fileEnd({
        peerId: String(payload.peerId), id: String(payload.id), name: String(payload.name),
        mime: String(payload.mime || 'application/octet-stream'), size: Number(payload.size || 0),
        ms: Number(payload.ms || 0), thumb: payload.thumb ? String(payload.thumb) : undefined,
        data: payload.audio ? String(payload.audio) : undefined,
      });
      else if (payload.type === 'file-cancel') await Native.fileCancel({ peerId: String(payload.peerId), id: String(payload.id) });
      else if (payload.type === 'react') await Native.react({ peerId: String(payload.peerId), id: String(payload.id), emoji: String(payload.emoji || '') });
      else if (payload.type === 'profile') await Native.profile({ about: String(payload.about || '') });
      else if (payload.type === 'receipt') await Native.receipt({ peerId: String(payload.peerId), id: String(payload.id) });
      else if (payload.type === 'delete') await Native.deleteMessage({ peerId: String(payload.peerId), id: String(payload.id) });
      return;
    }
    if (payload.type === 'watching') watchingRef.current = String(payload.peerId || '');
    const ws = desktop.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) throw new Error('This computer is not on NexusGo yet');
    ws.send(JSON.stringify(payload));
  }, []);

  async function pumpFile(peerId: string, file: File, ms?: number) {
    const id = Math.random().toString(16).slice(2, 14);
    localUrls.current[id] = URL.createObjectURL(file);
    const mime = file.type || 'application/octet-stream';
    const t0 = Date.now();
    setTransfers(prev => ({ ...prev, [id]: { id, peerId, name: file.name, sent: 0, size: file.size, t0, mine: true } }));
    const offsetPromise = new Promise<number>(resolve => {
      const timer = window.setTimeout(() => { offsetWaiters.current.delete(id); resolve(0); }, 1200);
      offsetWaiters.current.set(id, n => { window.clearTimeout(timer); offsetWaiters.current.delete(id); resolve(n); });
    });
    try {
      await sendRaw({ type: 'file-begin', peerId, id, name: file.name, mime, size: file.size, ms: ms || 0 });
      let sent = await offsetPromise;
      if (sent > file.size) sent = 0;
      const chunk = 96 * 1024;
      while (sent < file.size) {
        if (cancelled.current.has(id)) {
          cancelled.current.delete(id);
          await sendRaw({ type: 'file-cancel', peerId, id });
          setTransfers(prev => { const next = { ...prev }; delete next[id]; return next; });
          return;
        }
        const slice = file.slice(sent, Math.min(file.size, sent + chunk));
        const data = await blobToBase64(slice);
        sent += slice.size;
        await sendRaw({ type: 'file-part', peerId, id, data });
        setTransfers(prev => ({ ...prev, [id]: { id, peerId, name: file.name, sent, size: file.size, t0, mine: true } }));
      }
      const thumb = mime.startsWith('image/') ? await imageThumb(file) : undefined;
      const audio = mime.startsWith('audio/') && file.size < 1_500_000 ? await blobToBase64(file) : undefined;
      await sendRaw({ type: 'file-end', peerId, id, name: file.name, mime, size: file.size, ms: ms || 0, thumb, audio });
    } catch (err) {
      setTransfers(prev => { const next = { ...prev }; delete next[id]; return next; });
      throw err;
    }
  }

  const sendFile = async (peerId: string, file: File, ms?: number) => {
    const peer = peersRef.current.find(item => item.id === peerId);
    if (!peer?.linked) {
      fileQueue.current.push({ peerId, file, ms });
      setWaiting(fileQueue.current.map(item => ({ peerId: item.peerId, name: item.file.name })));
      return;
    }
    await pumpFile(peerId, file, ms);
  };

  const cancelTransfer = (id: string) => {
    cancelled.current.add(id);
    const transfer = transfers[id];
    if (transfer) void sendRaw({ type: 'file-cancel', peerId: transfer.peerId, id }).catch(() => undefined);
    setTransfers(prev => { const next = { ...prev }; delete next[id]; return next; });
  };

  const markReadLocal = (peerId: string) => {
    setMessages(prev => ({
      ...prev,
      [peerId]: (prev[peerId] || []).map(item => item.mine || item.seen ? item : { ...item, seen: true }),
    }));
  };

  const rename = (name: string) => sendRaw({ type: 'rename', name });
  const sendChat = async (peerId: string, text: string) => {
    try {
      await sendRaw({ type: 'chat', peerId, text });
    } catch (err) {
      const id = `fail-${Date.now().toString(16)}`;
      setMessages(prev => append(prev, {
        id, peerId, mine: true, ts: Date.now(), text, kind: 'chat', receipt: 'failed', seen: true,
      }));
      throw err;
    }
  };
  const retryMessage = async (peerId: string, id: string) => {
    const msg = (messagesRef.current[peerId] || []).find(item => item.id === id);
    if (!msg?.text) return;
    setMessages(prev => ({ ...prev, [peerId]: (prev[peerId] || []).filter(item => item.id !== id) }));
    await sendChat(peerId, msg.text);
  };
  const sendTyping = (peerId: string, on: boolean) => sendRaw({ type: 'typing', peerId, on });
  const watch = (peerId: string | null) => {
    if (peerId) markReadLocal(peerId);
    return sendRaw({ type: 'watching', peerId: peerId || '' });
  };
  const sendReact = (peerId: string, id: string, emoji: string) => sendRaw({ type: 'react', peerId, id, emoji });
  const sendAbout = (about: string) => sendRaw({ type: 'profile', about });
  const sendReceipt = (peerId: string, id: string) => sendRaw({ type: 'receipt', peerId, id });
  const deleteMessage = (peerId: string, id: string, everyone: boolean) => {
    const msg = (messagesRef.current[peerId] || []).find(item => item.id === id);
    if (!msg) return;
    setMessages(prev => ({ ...prev, [peerId]: (prev[peerId] || []).filter(item => item.id !== id) }));
    const timer = window.setTimeout(() => {
      delete trash.current[id];
      if (everyone) void sendRaw({ type: 'delete', peerId, id }).catch(() => undefined);
    }, 4000);
    trash.current[id] = { msg, timer };
  };
  const undoDelete = (id: string) => {
    const item = trash.current[id];
    if (!item) return;
    window.clearTimeout(item.timer);
    delete trash.current[id];
    setMessages(prev => append(prev, item.msg));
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
  const eraseLocal = async () => {
    if (native.current && nativeApi.current) await nativeApi.current.erase();
    else if (!demoRef.current) await sendRaw({ type: 'profile', about: '' });
    setMessages({});
    setWaiting([]);
    fileQueue.current = [];
    setMe(prev => (prev ? { ...prev, about: '' } : prev));
    try { localStorage.removeItem(CACHE_KEY); } catch { /* ignore */ }
  };

  return {
    me, peers, messages, ready, started, demo, transfers, typing, waiting,
    rename, sendChat, retryMessage, sendTyping, sendFile, cancelTransfer, sendReact, sendAbout, sendReceipt, deleteMessage, undoDelete,
    requestNotifications, eraseLocal, subscribe, watch,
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

function withReaction(message: LanMessage, emoji: string, mine: boolean): LanMessage {
  const rest = (message.reactions || []).filter(item => item.mine !== mine);
  return { ...message, reactions: emoji ? [...rest, { emoji, mine }] : rest };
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
