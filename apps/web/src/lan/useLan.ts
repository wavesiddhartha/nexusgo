'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PluginListenerHandle } from '@capacitor/core';

export interface LanMe {
  id: string; name: string; mail?: string; about?: string; story?: string; storyTs?: number; host: string; port: number;
}
export interface LanPeer {
  id: string; name: string; host: string; port: number; linked: boolean; about?: string; story?: string; storyTs?: number;
}
export interface LanEvent {
  type: string;
  me?: LanMe;
  peers?: LanPeer[];
  peerId?: string;
  id?: string;
  text?: string;
  ts?: number;
  mine?: boolean;
  name?: string;
  mime?: string;
  data?: unknown;
  kind?: string;
  phase?: string;
  message?: string;
  size?: number;
  sent?: number;
  href?: string;
  saved?: string;
  emoji?: string;
  state?: string;
  ms?: number;
  about?: string;
}

export interface LanMessage {
  id: string;
  peerId: string;
  mine: boolean;
  ts: number;
  text?: string;
  receipt?: 'sent' | 'delivered' | 'read';
  file?: { name: string; mime: string; size?: number; ms?: number; href?: string; saved?: string; data?: string };
  reactions?: { emoji: string; mine: boolean }[];
}

const UI_URL = 'ws://127.0.0.1:49720';

type NativeLan = {
  getState(): Promise<{ me: LanMe; peers: LanPeer[] }>;
  rename(opts: { name: string }): Promise<void>;
  sendChat(opts: { peerId: string; text: string }): Promise<void>;
  watching(opts: { peerId: string }): Promise<void>;
  fileBegin(opts: { peerId: string; id: string; name: string; mime: string; size: number; ms?: number }): Promise<void>;
  filePart(opts: { peerId: string; id: string; n: number; data: string }): Promise<void>;
  fileEnd(opts: { peerId: string; id: string; name: string; mime: string; size: number; ms?: number }): Promise<void>;
  pair(opts: { id: string; name: string; host: string; port: number }): Promise<void>;
  signal(opts: { peerId: string; data: unknown }): Promise<void>;
  call(opts: { peerId: string; kind: string; phase: string }): Promise<void>;
  react(opts: { peerId: string; id: string; emoji: string }): Promise<void>;
  profile(opts: { about: string }): Promise<void>;
  story(opts: { text: string }): Promise<void>;
  receipt(opts: { peerId: string; id: string }): Promise<void>;
  requestNotifications(): Promise<void>;
  erase(): Promise<void>;
  addListener(event: 'lan', cb: (ev: LanEvent) => void): Promise<PluginListenerHandle>;
};

export function pairLink(me: LanMe | null): string {
  if (!me) return '';
  const q = new URLSearchParams({ id: me.id, name: me.name, host: me.host, port: String(me.port) });
  return `nexus://pair?${q}`;
}

export function parsePair(raw: string): { id: string; name: string; host: string; port: number } | null {
  try {
    const url = new URL(raw.trim());
    const id = url.searchParams.get('id') || '';
    const host = url.searchParams.get('host') || '';
    const port = Number(url.searchParams.get('port') || '');
    const name = url.searchParams.get('name') || 'Device';
    if (!id || !host || !port) return null;
    return { id, name, host, port };
  } catch {
    return null;
  }
}

export function useLan() {
  const [me, setMe] = useState<LanMe | null>(null);
  const [peers, setPeers] = useState<LanPeer[]>([]);
  const [messages, setMessages] = useState<Record<string, LanMessage[]>>({});
  const [stories, setStories] = useState<Record<string, { name: string; text: string; ts: number }>>({});
  const [ready, setReady] = useState(false);
  const [incomingCall, setIncomingCall] = useState<{ peerId: string; name: string; kind: string } | null>(null);
  const [incomingFile, setIncomingFile] = useState<{ peerId: string; name: string; sent: number; size: number } | null>(null);
  const desktop = useRef<WebSocket | null>(null);
  const native = useRef(false);
  const nativeApi = useRef<NativeLan | null>(null);
  const watchingRef = useRef('');
  const listeners = useRef(new Set<(ev: LanEvent) => void>());
  const localUrls = useRef<Record<string, string>>({});
  const pendingReceipts = useRef<Record<string, 'delivered' | 'read'>>({});

  const apply = useCallback((ev: LanEvent) => {
    if (ev.type === 'state' && ev.me && ev.peers) {
      setMe(ev.me);
      setPeers(ev.peers);
      setStories(prev => {
        const next = { ...prev };
        const mine = ev.me!;
        if (mine.story && mine.storyTs) next[mine.id] = { name: mine.name, text: mine.story, ts: mine.storyTs };
        for (const peer of ev.peers || []) {
          if (peer.story && peer.storyTs) next[peer.id] = { name: peer.name, text: peer.story, ts: peer.storyTs };
        }
        return next;
      });
      setReady(true);
      return;
    }
    if (ev.type === 'file-progress' && ev.peerId && !ev.mine) {
      setIncomingFile({ peerId: ev.peerId, name: ev.name || 'file', sent: ev.sent || 0, size: ev.size || 0 });
      return;
    }
    if ((ev.type === 'chat' || ev.type === 'file') && ev.peerId && ev.id) {
      if (ev.type === 'file') setIncomingFile(null);
      const msg: LanMessage = {
        id: ev.id,
        peerId: ev.peerId,
        mine: !!ev.mine,
        ts: ev.ts || Date.now(),
        text: ev.text,
        receipt: ev.mine ? (pendingReceipts.current[ev.id] || 'sent') : undefined,
        file: ev.type === 'file'
          ? {
              name: ev.name || 'file',
              mime: ev.mime || 'application/octet-stream',
              size: ev.size,
              ms: ev.ms,
              href: ev.href || localUrls.current[ev.id!] || undefined,
              saved: ev.saved,
              data: typeof ev.data === 'string' ? ev.data : undefined,
            }
          : undefined,
      };
      setMessages(prev => {
        const list = prev[ev.peerId!] || [];
        if (list.some(item => item.id === msg.id)) return prev;
        return { ...prev, [ev.peerId!]: [...list, msg] };
      });
      const away = typeof document !== 'undefined' && (document.hidden || watchingRef.current !== ev.peerId);
      if (!native.current && !ev.mine && away) {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          const body = ev.type === 'file'
            ? (String(ev.mime || '').startsWith('audio/') ? 'Voice message' : `Sent ${ev.name || 'a file'}`)
            : (ev.text || '');
          try { new Notification(ev.name || 'Nexus', { body }); } catch { /* browser blocked it */ }
        }
      }
      listeners.current.forEach(fn => fn(ev));
      return;
    }
    if (ev.type === 'react' && ev.peerId && ev.id) {
      const emoji = ev.emoji || '';
      const mine = !!ev.mine;
      setMessages(prev => {
        const list = prev[ev.peerId!] || [];
        return {
          ...prev,
          [ev.peerId!]: list.map(item => item.id === ev.id ? withReaction(item, emoji, mine) : item),
        };
      });
      listeners.current.forEach(fn => fn(ev));
      return;
    }
    if (ev.type === 'receipt' && ev.peerId && ev.id && ev.state) {
      const state = ev.state === 'read' || ev.state === 'delivered' ? ev.state : 'delivered';
      setMessages(prev => {
        const list = prev[ev.peerId!] || [];
        if (!list.some(item => item.id === ev.id)) {
          const next = betterReceipt(pendingReceipts.current[ev.id!], state);
          if (next === 'delivered' || next === 'read') pendingReceipts.current[ev.id!] = next;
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
    if (ev.type === 'story' && ev.peerId && ev.text) {
      setStories(prev => ({
        ...prev,
        [ev.peerId!]: { name: ev.name || 'Device', text: ev.text || '', ts: ev.ts || Date.now() },
      }));
      listeners.current.forEach(fn => fn(ev));
      return;
    }
    if (ev.type === 'call' && ev.phase === 'invite' && ev.peerId) {
      setIncomingCall({ peerId: ev.peerId, name: ev.name || 'Someone', kind: ev.kind || 'voice' });
    }
    listeners.current.forEach(fn => fn(ev));
  }, []);

  const subscribe = useCallback((fn: (ev: LanEvent) => void) => {
    listeners.current.add(fn);
    return () => listeners.current.delete(fn);
  }, []);

  useEffect(() => {
    let stop = false;
    let handle: PluginListenerHandle | undefined;
    let timer = 0;

    const bootNative = async () => {
      const { Capacitor, registerPlugin } = await import('@capacitor/core');
      if (!Capacitor.isNativePlatform()) return false;
      native.current = true;
      const Native = registerPlugin<NativeLan>('NexusLan');
      nativeApi.current = Native;
      handle = await Native.addListener('lan', apply);
      const state = await Native.getState();
      if (!stop) apply({ type: 'state', me: state.me, peers: state.peers });
      return true;
    };

    const bootDesktop = () => {
      const open = () => {
        if (stop) return;
        const ws = new WebSocket(UI_URL);
        desktop.current = ws;
        ws.onmessage = (ev) => {
          try { apply(JSON.parse(ev.data)); } catch { /* ignore */ }
        };
        ws.onclose = () => {
          setReady(false);
          timer = window.setTimeout(open, 1000);
        };
      };
      open();
    };

    bootNative().then(ok => { if (!ok && !stop) bootDesktop(); }).catch(() => bootDesktop());
    return () => {
      stop = true;
      window.clearTimeout(timer);
      handle?.remove();
      desktop.current?.close();
    };
  }, [apply]);

  const sendRaw = useCallback(async (payload: Record<string, unknown>) => {
    if (native.current) {
      const Native = nativeApi.current;
      if (!Native) throw new Error('Nexus is still opening');
      if (payload.type === 'watching') {
        watchingRef.current = String(payload.peerId || '');
        await Native.watching({ peerId: watchingRef.current });
        return;
      }
      if (payload.type === 'rename') await Native.rename({ name: String(payload.name) });
      else if (payload.type === 'chat') await Native.sendChat({ peerId: String(payload.peerId), text: String(payload.text) });
      else if (payload.type === 'file-begin') await Native.fileBegin({
        peerId: String(payload.peerId), id: String(payload.id), name: String(payload.name),
        mime: String(payload.mime || 'application/octet-stream'), size: Number(payload.size || 0),
        ms: Number(payload.ms || 0),
      });
      else if (payload.type === 'file-part') await Native.filePart({
        peerId: String(payload.peerId), id: String(payload.id), n: Number(payload.n || 0), data: String(payload.data || ''),
      });
      else if (payload.type === 'file-end') await Native.fileEnd({
        peerId: String(payload.peerId), id: String(payload.id), name: String(payload.name),
        mime: String(payload.mime || 'application/octet-stream'), size: Number(payload.size || 0),
        ms: Number(payload.ms || 0),
      });
      else if (payload.type === 'pair') await Native.pair({
        id: String(payload.id), name: String(payload.name), host: String(payload.host), port: Number(payload.port),
      });
      else if (payload.type === 'signal') await Native.signal({ peerId: String(payload.peerId), data: payload.data });
      else if (payload.type === 'call') await Native.call({
        peerId: String(payload.peerId), kind: 'voice', phase: String(payload.phase),
      });
      else if (payload.type === 'react') await Native.react({
        peerId: String(payload.peerId), id: String(payload.id), emoji: String(payload.emoji || ''),
      });
      else if (payload.type === 'profile') await Native.profile({ about: String(payload.about || '') });
      else if (payload.type === 'story') await Native.story({ text: String(payload.text || '') });
      else if (payload.type === 'receipt') await Native.receipt({ peerId: String(payload.peerId), id: String(payload.id) });
      return;
    }
    if (payload.type === 'watching') watchingRef.current = String(payload.peerId || '');
    const ws = desktop.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) throw new Error('This computer is not on Nexus yet');
    ws.send(JSON.stringify(payload));
  }, []);

  const rename = (name: string) => sendRaw({ type: 'rename', name });
  const sendChat = (peerId: string, text: string) => sendRaw({ type: 'chat', peerId, text });
  const watch = (peerId: string | null) => sendRaw({ type: 'watching', peerId: peerId || '' });
  const sendFile = async (peerId: string, file: File, onProgress?: (sent: number, size: number) => void, ms?: number) => {
    const id = Math.random().toString(16).slice(2, 14);
    localUrls.current[id] = URL.createObjectURL(file);
    const mime = file.type || 'application/octet-stream';
    await sendRaw({ type: 'file-begin', peerId, id, name: file.name, mime, size: file.size, ms: ms || 0 });
    const chunk = 192 * 1024;
    let sent = 0;
    let n = 0;
    while (sent < file.size) {
      const slice = file.slice(sent, Math.min(file.size, sent + chunk));
      const data = await blobToBase64(slice);
      sent += slice.size;
      await sendRaw({ type: 'file-part', peerId, id, n, data, name: file.name, size: file.size, sent });
      n += 1;
      onProgress?.(sent, file.size);
    }
    await sendRaw({ type: 'file-end', peerId, id, name: file.name, mime, size: file.size, ms: ms || 0 });
  };
  const pair = (raw: string) => {
    const parsed = parsePair(raw);
    if (!parsed) throw new Error('That code is not a Nexus device');
    return sendRaw({ type: 'pair', ...parsed });
  };
  const sendSignal = (peerId: string, data: unknown) => sendRaw({ type: 'signal', peerId, data });
  const sendCall = (peerId: string, phase: string) => sendRaw({ type: 'call', peerId, kind: 'voice', phase });
  const sendReact = (peerId: string, id: string, emoji: string) => sendRaw({ type: 'react', peerId, id, emoji });
  const sendAbout = (about: string) => sendRaw({ type: 'profile', about });
  const sendStory = (text: string) => sendRaw({ type: 'story', text });
  const sendReceipt = (peerId: string, id: string) => sendRaw({ type: 'receipt', peerId, id });
  const requestNotifications = async () => {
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
    else await sendRaw({ type: 'profile', about: '' });
    setMessages({});
    setStories({});
    setMe(prev => (prev ? { ...prev, about: '' } : prev));
  };

  return {
    me, peers, messages, stories, ready, incomingCall, setIncomingCall, incomingFile,
    rename, sendChat, sendFile, pair, sendSignal, sendCall, sendReact, sendAbout, sendStory, sendReceipt,
    requestNotifications, eraseLocal, subscribe, watch,
  };
}

function betterReceipt(current: LanMessage['receipt'], next: 'delivered' | 'read'): LanMessage['receipt'] {
  const rank = { sent: 1, delivered: 2, read: 3 };
  const have = current ? rank[current] : 0;
  return rank[next] >= have ? next : current;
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
