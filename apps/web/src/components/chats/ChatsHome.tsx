'use client';

import { useMemo, useState, useCallback } from 'react';
import { AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { useNexusStore, selectPeerList } from '@/store/nexus.store';
import { ScanSheet } from '@/components/ui/ScanSheet';
import { formatTime } from '@nexus/shared';
import { cn } from '@/lib/utils';
import type { LocalMessage } from '@/lib/webrtc-manager';

function previewOf(message: LocalMessage): string {
  if (message.voice) return 'Voice message';
  if (message.batch) return `${message.batch.totalFiles} files`;
  if (message.file) {
    if (message.file.mime?.startsWith('image/')) return 'Photo';
    if (message.file.mime?.startsWith('video/')) return 'Video';
    return message.file.name;
  }
  return message.text ?? '';
}

function rowTime(ts: number): string {
  if (!ts) return '';
  const date = new Date(ts);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return formatTime(date);
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

interface Props {
  onOpen: (peerId: string) => void;
}

export function ChatsHome({ onOpen }: Props) {
  const peers = useNexusStore(selectPeerList);
  const threads = useNexusStore(s => s.threads);
  const unread = useNexusStore(s => s.unread);
  const myId = useNexusStore(s => s.myId);
  const wsConnected = useNexusStore(s => s.wsConnected);
  const connectToPeer = useNexusStore(s => s.connectToPeer);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [scanning, setScanning] = useState(false);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return peers
      .map(peer => {
        const thread = threads[peer.id] ?? [];
        const last = thread[thread.length - 1];
        return {
          id: peer.id,
          name: peer.name && peer.name !== '…' ? peer.name : 'Connecting…',
          initials: peer.initials && peer.initials !== '?' ? peer.initials : '·',
          connected: peer.connected,
          preview: last
            ? previewOf(last)
            : peer.connected
              ? 'Connected'
              : 'Nearby',
          ts: last?.ts ?? 0,
          unread: unread[peer.id] ?? 0,
          hasThread: thread.length > 0,
        };
      })
      .filter(row => !q || row.name.toLowerCase().includes(q))
      .filter(row => filter === 'all' || row.unread > 0)
      .sort((a, b) => {
        if (a.hasThread !== b.hasThread) return a.hasThread ? -1 : 1;
        return b.ts - a.ts;
      });
  }, [peers, threads, unread, query, filter]);

  const openRow = (id: string, connected: boolean) => {
    if (!connected) connectToPeer(id);
    onOpen(id);
  };

  const pair = useCallback((id: string) => {
    if (myId && id === myId) {
      toast.error('That code is this device');
      return;
    }
    connectToPeer(id);
    setScanning(false);
    onOpen(id);
    toast('Pairing…');
  }, [myId, connectToPeer, onOpen]);

  const talked = rows.filter(row => row.hasThread);
  const nearby = rows.filter(row => !row.hasThread);

  return (
    <div className="flex flex-col h-full bg-white">
      <div className="px-4 pt-3 pb-2 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-[28px] font-semibold tracking-tight text-black leading-none">Chats</h1>
            <p className="text-[13px] text-[#6a6a64] mt-1.5">
              {wsConnected
                ? peers.length === 0
                  ? 'You are the only one here'
                  : `${peers.length} ${peers.length === 1 ? 'person' : 'people'} nearby`
                : 'Reconnecting'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setScanning(true)}
            aria-label="Scan to pair"
            className="w-11 h-11 rounded-full bg-[#080808] text-white flex items-center justify-center active:scale-95"
          >
            <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
              <path d="M4 7V5a1 1 0 0 1 1-1h2" />
              <path d="M17 4h2a1 1 0 0 1 1 1v2" />
              <path d="M20 17v2a1 1 0 0 1-1 1h-2" />
              <path d="M7 20H5a1 1 0 0 1-1-1v-2" />
              <line x1="4" y1="12" x2="20" y2="12" />
            </svg>
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2 bg-[#f4f4f2] rounded-full px-3.5 h-11">
          <svg className="w-4 h-4 stroke-[#9a9a94] shrink-0" fill="none" strokeWidth="1.8" viewBox="0 0 24 24">
            <circle cx="11" cy="11" r="7" />
            <line x1="16.5" y1="16.5" x2="21" y2="21" />
          </svg>
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search"
            aria-label="Search chats"
            className="flex-1 bg-transparent text-[15px] text-black placeholder-[#b0b0aa]"
            style={{ outline: 'none' }}
          />
        </div>

        <div className="flex gap-2 mt-3">
          {(['all', 'unread'] as const).map(key => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
              className={cn(
                'px-3.5 h-8 rounded-full text-[13px] font-medium',
                filter === key ? 'bg-[#080808] text-white' : 'bg-[#f4f4f2] text-[#3a3a38]'
              )}
            >
              {key === 'all' ? 'All' : 'Unread'}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto scroll-touch">
        {rows.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center px-8 text-center">
            <div className="w-16 h-16 rounded-full border border-[#e4e4e0] flex items-center justify-center mb-4">
              <div className="w-3.5 h-3.5 rounded-full bg-[#080808]" />
            </div>
            <h2 className="text-[17px] font-semibold text-black">
              {query || filter === 'unread' ? 'Nothing here' : 'No one nearby yet'}
            </h2>
            <p className="text-[14px] text-[#6a6a64] mt-1.5 leading-relaxed max-w-[260px]">
              Open Nexus on the other device, or scan their code.
            </p>
            <button
              type="button"
              onClick={() => setScanning(true)}
              className="mt-5 h-11 px-5 rounded-full bg-[#080808] text-white text-[14px] font-medium active:opacity-80"
            >
              Scan to pair
            </button>
          </div>
        ) : (
          <div>
            {talked.length > 0 && <Section label="Messages" rows={talked} onOpen={openRow} />}
            {nearby.length > 0 && <Section label="Nearby" rows={nearby} onOpen={openRow} />}
          </div>
        )}
      </div>

      <AnimatePresence>
        {scanning && (
          <ScanSheet onClose={() => setScanning(false)} onResult={pair} />
        )}
      </AnimatePresence>
    </div>
  );
}

function Section({
  label,
  rows,
  onOpen,
}: {
  label: string;
  rows: {
    id: string;
    name: string;
    initials: string;
    connected: boolean;
    preview: string;
    ts: number;
    unread: number;
  }[];
  onOpen: (id: string, connected: boolean) => void;
}) {
  return (
    <section>
      <h2 className="px-4 pt-3 pb-1 text-[11px] font-medium tracking-wide uppercase text-[#a0a09a]">
        {label}
      </h2>
      {rows.map(row => (
        <button
          key={row.id}
          type="button"
          onClick={() => onOpen(row.id, row.connected)}
          className="w-full flex items-center gap-3 px-4 py-3 text-left active:bg-[#f6f6f4]"
        >
          <div className="relative shrink-0">
            <div className={cn(
              'w-12 h-12 rounded-full flex items-center justify-center text-[14px] font-medium',
              row.connected ? 'bg-[#080808] text-white' : 'bg-[#f0f0ee] text-[#5a5a55]'
            )}>
              {row.initials}
            </div>
            {row.connected && (
              <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-white flex items-center justify-center">
                <span className="w-2 h-2 rounded-full bg-[#080808]" />
              </span>
            )}
          </div>
          <div className="flex-1 min-w-0 border-b border-[#f2f2f0] pb-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[16px] font-medium text-black truncate">{row.name}</span>
              {row.ts > 0 && (
                <span className="text-[11px] text-[#a0a09a] shrink-0">{rowTime(row.ts)}</span>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 mt-0.5">
              <span className="text-[13px] text-[#8a8a84] truncate">{row.preview}</span>
              {row.unread > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#080808] text-white text-[11px] font-medium flex items-center justify-center shrink-0">
                  {row.unread > 99 ? '99+' : row.unread}
                </span>
              )}
            </div>
          </div>
        </button>
      ))}
    </section>
  );
}
