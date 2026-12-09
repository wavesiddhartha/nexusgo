'use client';

import { useNexusStore, selectConnected, selectUnread1to1 } from '@/store/nexus.store';
import { DiscoverScreen } from '@/components/discover/DiscoverScreen';
import { PeersScreen }    from '@/components/peers/PeersScreen';
import { ChatScreen }     from '@/components/chat/ChatScreen';
import { GroupsScreen }   from '@/components/groups/GroupsScreen';
import { ProfileScreen }  from '@/components/profile/ProfileScreen';
import { CallOverlay }    from '@/components/calls/CallOverlay';
import { cn } from '@/lib/utils';
import type { Screen } from '@/store/nexus.store';
import { AnimatePresence, motion } from 'framer-motion';
import { formatBytes } from '@nexus/shared';

// ── Nav icons ─────────────────────────────────────────────────────────────────
const NavIcon = ({ type, active }: { type: Screen; active: boolean }) => {
  const cls = cn('w-[19px] h-[19px] transition-colors duration-200', active ? 'stroke-[#080808]' : 'stroke-[#b8b8b0]');
  const base = { fill: 'none', strokeWidth: '1.4', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, viewBox: '0 0 24 24', className: cls };
  switch (type) {
    case 'discover': return <svg {...base}><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><line x1="12" y1="2" x2="12" y2="4"/><line x1="12" y1="20" x2="12" y2="22"/><line x1="2" y1="12" x2="4" y2="12"/><line x1="20" y1="12" x2="22" y2="12"/></svg>;
    case 'peers':    return <svg {...base}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>;
    case 'chat':     return <svg {...base}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>;
    case 'groups':   return <svg {...base}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 11V6a2 2 0 0 0-2-2h-3"/><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07"/></svg>;
    case 'profile':  return <svg {...base}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>;
    default:         return null;
  }
};

export function AppShell() {
  const activeScreen = useNexusStore(s => s.activeScreen);
  const activePeerId = useNexusStore(s => s.activePeerId);
  const setScreen    = useNexusStore(s => s.setScreen);
  const peerCount    = useNexusStore(selectConnected);
  const chatUnread   = useNexusStore(selectUnread1to1);
  const activeCall   = useNexusStore(s => s.activeCall);
  const groupUnread  = useNexusStore(s => Object.values(s.groupUnread).reduce((a, b) => a + b, 0));
  const fileInvites  = useNexusStore(s => Object.values(s.fileInvites));
  const acceptFileInvite = useNexusStore(s => s.acceptFileInvite);
  const declineFileInvite = useNexusStore(s => s.declineFileInvite);

  const navItems: { key: Screen; label: string; count?: number; dot?: boolean }[] = [
    { key: 'chat',     label: 'Chats',   count: chatUnread },
    { key: 'discover', label: 'Nearby',  dot: peerCount > 0 },
    { key: 'groups',   label: 'Groups',  count: groupUnread },
    { key: 'profile',  label: 'You' },
  ];

  const screens: [Screen, React.ReactNode][] = [
    ['discover', <DiscoverScreen />],
    ['peers',    <PeersScreen />],
    ['chat',     <ChatScreen />],
    ['groups',   <GroupsScreen />],
    ['profile',  <ProfileScreen />],
  ];

  return (
    <div className="flex flex-col bg-white" style={{ height: '100dvh' }}>

      <div className="shrink-0 bg-white" style={{ height: 'var(--safe-top)' }} />

      {activeCall && activeScreen !== 'chat' && (
        <button
          type="button"
          onClick={() => setScreen('chat')}
          className="mx-4 mb-2 h-9 shrink-0 rounded-full border border-[#080808] text-[12px] font-medium text-black"
        >
          {activeCall.state === 'active' ? 'Return to call' : activeCall.state === 'ringing-in' ? 'Incoming call' : 'Calling…'}
        </button>
      )}

      {/* ── Screens ── */}
      <main className="flex-1 overflow-hidden relative">
        {screens.map(([key, el]) => (
          <div
            key={key}
            className={cn(
              'absolute inset-0 flex flex-col',
              activeScreen === key ? 'flex' : 'hidden'
            )}
          >
            {el}
          </div>
        ))}
      </main>

      {/* ── Bottom nav ── */}
      <nav
        className={cn(
          "flex items-center justify-around bg-white border-t border-[#f0f0ee] px-2 shrink-0 z-40",
          activeScreen === 'chat' && activePeerId && "hidden"
        )}
        style={
          activeScreen === 'chat' && activePeerId
            ? { height: 0, paddingBottom: 0, overflow: 'hidden' }
            : { height: 'calc(52px + var(--safe-bottom))', paddingBottom: 'var(--safe-bottom)' }
        }
      >
        {navItems.map(({ key, label, count = 0, dot }) => {
          const active = activeScreen === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setScreen(key)}
              aria-current={active ? 'page' : undefined}
              className="flex-1 flex flex-col items-center justify-center h-12 relative min-w-0"
              style={{ minHeight: 44 }}
            >
              <NavIcon type={key} active={active} />
              <span className={cn(
                'text-[10px] font-medium mt-1',
                active ? 'text-[#080808]' : 'text-[#b0b0aa]'
              )}>
                {label}
              </span>
              {count > 0 && (
                <span className="absolute top-1 right-[calc(50%-20px)] min-w-[16px] h-4 px-1 rounded-full bg-[#080808] text-white text-[9px] font-medium flex items-center justify-center">
                  {count > 9 ? '9+' : count}
                </span>
              )}
              {dot && count === 0 && !active && (
                <span className="absolute top-1.5 right-[calc(50%-14px)] w-1.5 h-1.5 rounded-full bg-[#080808]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* ── Global call overlay ── */}
      <CallOverlay />

      {/* ── Non-blocking File Invites Overlay ── */}
      <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[100] w-full max-w-sm px-4 pointer-events-none space-y-2">
        <AnimatePresence>
          {fileInvites.map(invite => (
            <motion.div
              key={invite.fileId}
              initial={{ opacity: 0, y: -20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.95 }}
              transition={{ type: 'spring', damping: 25, stiffness: 350 }}
              className="pointer-events-auto bg-white/95 backdrop-blur-md border border-[#f0f0ed] shadow-[0_10px_30px_rgba(8,8,8,0.12)] rounded-[20px] p-4 flex flex-col gap-3.5 select-none"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#080808]/5 flex items-center justify-center shrink-0">
                  {invite.isBatch ? (
                    <svg className="w-5 h-5 stroke-[#080808] fill-none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                      <rect x="3" y="3" width="7" height="7" rx="1.5" />
                      <rect x="14" y="3" width="7" height="7" rx="1.5" />
                      <rect x="14" y="14" width="7" height="7" rx="1.5" />
                      <rect x="3" y="14" width="7" height="7" rx="1.5" />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5 stroke-[#080808] fill-none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                    </svg>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[10px] font-mono font-bold text-[#b8b8b0] uppercase tracking-wider">Incoming file</div>
                  <div className="text-[13px] font-semibold text-black truncate mt-0.5">{invite.name}</div>
                  <div className="text-[11px] font-mono font-light text-[#8a8a84] mt-0.5">
                    From {invite.peerName} · {formatBytes(invite.size)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => declineFileInvite(invite.fileId)}
                  className="flex-1 py-2 rounded-xl border border-[#e4e4e0] text-[#8a8a84] hover:text-black hover:border-black active:scale-[0.98] text-[12px] font-medium transition-all"
                >
                  Decline
                </button>
                <button
                  onClick={() => acceptFileInvite(invite.fileId)}
                  className="flex-1 py-2 bg-[#080808] hover:bg-black text-white active:scale-[0.98] text-[12px] font-medium transition-all shadow-sm"
                >
                  Accept
                </button>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
