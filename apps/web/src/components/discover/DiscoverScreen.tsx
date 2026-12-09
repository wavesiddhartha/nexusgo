'use client';

import { useNexusStore, selectPeerList } from '@/store/nexus.store';
import { cn } from '@/lib/utils';
import type { RemotePeer } from '@/lib/webrtc-manager';

function statusLabel(peer: RemotePeer): string {
  if (peer.connected) return 'Connected';
  const state = peer.connectionState;
  if (state === 'connecting' || state === 'new') return 'Connecting';
  return 'Nearby';
}

export function DiscoverScreen() {
  const peers = useNexusStore(selectPeerList);
  const wsConnected = useNexusStore(s => s.wsConnected);
  const myName = useNexusStore(s => s.myName);
  const setActivePeer = useNexusStore(s => s.setActivePeer);
  const setScreen = useNexusStore(s => s.setScreen);
  const connectToPeer = useNexusStore(s => s.connectToPeer);
  const startCall = useNexusStore(s => s.startCall);

  const ordered = [...peers].sort((a, b) => Number(b.connected) - Number(a.connected) || a.name.localeCompare(b.name));

  const openChat = (peer: RemotePeer) => {
    if (!peer.connected) connectToPeer(peer.id);
    setActivePeer(peer.id);
    setScreen('chat');
  };

  const call = async (peer: RemotePeer, kind: 'voice' | 'video') => {
    setActivePeer(peer.id);
    setScreen('chat');
    try { await startCall(peer.id, kind); } catch { /* chat screen surfaces the error */ }
  };

  return (
    <div className="flex flex-col h-full bg-white">
      <div className="px-5 pt-3 pb-4 shrink-0">
        <h1 className="text-[28px] font-semibold tracking-tight text-black leading-none">Nearby</h1>
        <p className="text-[14px] text-[#6a6a64] mt-2 leading-snug">
          {wsConnected
            ? ordered.length === 0
              ? `${myName || 'You'} — waiting for another device.`
              : 'Tap a name to message. Calls work after it says Connected.'
            : 'Reconnecting to Nexus.'}
        </p>
      </div>

      <div className="flex-1 overflow-y-auto scroll-touch">
        {ordered.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center px-8 text-center">
            <div className="w-[72px] h-[72px] rounded-full bg-[#080808] text-white flex items-center justify-center text-[22px] font-semibold">
              {(myName || 'N').slice(0, 1).toUpperCase()}
            </div>
            <p className="text-[16px] font-medium text-black mt-4">{myName || 'You'}</p>
            <p className="text-[14px] text-[#6a6a64] mt-1 max-w-[240px] leading-relaxed">
              {wsConnected ? 'Nobody else is on Nexus right now.' : 'Reconnecting.'}
            </p>
          </div>
        ) : (
          <ul>
            {ordered.map(peer => (
              <li key={peer.id} className="flex items-center gap-1 px-3 border-b border-[#f2f2f0]">
                <button
                  type="button"
                  onClick={() => openChat(peer)}
                  className="flex-1 flex items-center gap-3 py-3 text-left min-w-0"
                >
                  <div className={cn(
                    'w-12 h-12 rounded-full flex items-center justify-center text-[15px] font-semibold shrink-0',
                    peer.connected ? 'bg-[#080808] text-white' : 'bg-[#f2f2f0] text-[#3a3a38]'
                  )}>
                    {peer.initials}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[16px] font-medium text-black truncate">{peer.name === '…' ? 'Connecting' : peer.name}</div>
                    <div className="text-[13px] text-[#6a6a64] mt-0.5">{statusLabel(peer)}</div>
                  </div>
                </button>
                {peer.connected && (
                  <div className="flex shrink-0">
                    <button type="button" aria-label={`Voice call ${peer.name}`} onClick={() => call(peer, 'voice')} className="w-11 h-11 rounded-full flex items-center justify-center active:bg-[#f4f4f2]">
                      <PhoneIcon />
                    </button>
                    <button type="button" aria-label={`Video call ${peer.name}`} onClick={() => call(peer, 'video')} className="w-11 h-11 rounded-full flex items-center justify-center active:bg-[#f4f4f2]">
                      <VideoIcon />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function PhoneIcon() {
  return (
    <svg className="w-[18px] h-[18px] stroke-[#080808]" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 3.6 1h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 8.6a16 16 0 0 0 6 6l.96-.96a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
    </svg>
  );
}

function VideoIcon() {
  return (
    <svg className="w-[18px] h-[18px] stroke-[#080808]" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <polygon points="23 7 16 12 23 17 23 7" />
      <rect x="1" y="5" width="15" height="14" rx="2" />
    </svg>
  );
}
