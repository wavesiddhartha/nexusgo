'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { initials } from '@nexus/shared';
import { toast } from 'sonner';
import { useLan, type LanPeer } from '@/lan/useLan';
import { IntroSheet } from '@/components/lan/IntroSheet';
import { InAppLegal } from '@/components/lan/InAppLegal';
import { APP_VERSION, CONTACT, dataSections, privacySections, termsSections, type LegalSection } from '@/legal/copy';

type LegalKind = 'privacy' | 'terms' | 'data';

const LEGAL: Record<LegalKind, { title: string; sections: LegalSection[] }> = {
  privacy: { title: 'Privacy policy', sections: privacySections },
  terms: { title: 'Terms', sections: termsSections },
  data: { title: 'Data on this phone', sections: dataSections },
};

type Tab = 'devices' | 'settings';
const REACTIONS = ['❤️', '👍', '👎', '😂', '😮', '😢', '🙏', '🔥', '🎉', '💯', '👏', '😍', '🤔', '😭', '🥳', '💀'];

type CallPhase = 'incoming' | 'calling' | 'live' | 'failed';

interface CallState {
  peerId: string;
  name: string;
  phase: CallPhase;
  detail: string;
}

export function LanApp() {
  const lan = useLan();
  const [tab, setTab] = useState<Tab>('devices');
  const [openId, setOpenId] = useState<string | null>(null);
  const [legal, setLegal] = useState<LegalKind | null>(null);
  const [intro, setIntro] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const [call, setCall] = useState<CallState | null>(null);
  const callRef = useRef<CallState | null>(null);
  callRef.current = call;
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const pendingRef = useRef<unknown[]>([]);
  const iceRef = useRef<RTCIceCandidateInit[]>([]);
  const remoteReady = useRef(false);
  const remoteAudio = useRef<HTMLAudioElement>(null);
  const lanRef = useRef(lan);
  lanRef.current = lan;

  const openPeer = lan.peers.find(peer => peer.id === openId) || null;

  useEffect(() => {
    void lanRef.current.watch(openId).catch(() => undefined);
  }, [openId]);

  useEffect(() => {
    let seen = false;
    try { seen = localStorage.getItem('nexus.intro') === '1'; } catch { seen = true; }
    setIntro(!seen);
    if (seen) void lanRef.current.requestNotifications().catch(() => undefined);
  }, []);

  function acceptIntro() {
    try { localStorage.setItem('nexus.intro', '1'); } catch { /* storage blocked */ }
    setIntro(false);
    void lanRef.current.requestNotifications().catch(() => undefined);
  }

  useEffect(() => {
    const stop = lan.subscribe(event => {
      if (event.type === 'signal' && event.data) {
        if (!pcRef.current) pendingRef.current.push(event.data);
        else void applySignal(event.data);
        return;
      }
      if (event.type !== 'call' || event.mine) return;
      if (event.phase === 'invite' && event.peerId) {
        setCall({
          peerId: event.peerId,
          name: event.name || 'Someone',
          phase: 'incoming',
          detail: '',
        });
      }
      if (event.phase === 'decline' || event.phase === 'hangup') {
        stopMedia('Call ended');
      }
    });
    return () => { stop(); };
    // subscribe is stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lan.subscribe]);

  function stopMedia(detail?: string) {
    pcRef.current?.close();
    pcRef.current = null;
    localRef.current?.getTracks().forEach(track => track.stop());
    localRef.current = null;
    pendingRef.current = [];
    iceRef.current = [];
    remoteReady.current = false;
    if (detail && callRef.current) {
      setCall({ ...callRef.current, phase: 'failed', detail });
      return;
    }
    setCall(null);
  }

  async function applySignal(data: unknown) {
    const pc = pcRef.current;
    if (!pc || !data || typeof data !== 'object') return;
    const packet = data as { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
    try {
      if (packet.sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(packet.sdp));
        remoteReady.current = true;
        if (packet.sdp.type === 'offer') {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          const current = callRef.current;
          if (current) await lanRef.current.sendSignal(current.peerId, { sdp: pc.localDescription });
        }
        const queuedIce = iceRef.current.splice(0);
        for (const candidate of queuedIce) await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } else if (packet.candidate) {
        if (!remoteReady.current) iceRef.current.push(packet.candidate);
        else await pc.addIceCandidate(new RTCIceCandidate(packet.candidate));
      }
    } catch (err) {
      setCall(prev => prev ? { ...prev, phase: 'failed', detail: err instanceof Error ? err.message : 'Call failed' } : prev);
    }
  }

  async function beginPeer(peerId: string, offer: boolean) {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    pcRef.current = pc;
    remoteReady.current = false;
    iceRef.current = [];
    pc.onicecandidate = event => {
      if (event.candidate) {
        void lanRef.current.sendSignal(peerId, { candidate: event.candidate.toJSON() });
      }
    };
    pc.ontrack = event => {
      const [stream] = event.streams;
      if (remoteAudio.current) {
        remoteAudio.current.srcObject = stream;
        void remoteAudio.current.play().catch(() => undefined);
      }
    };
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        setCall(prev => prev ? { ...prev, phase: 'live', detail: '' } : prev);
      }
      if (pc.iceConnectionState === 'failed') {
        setCall(prev => prev ? { ...prev, phase: 'failed', detail: 'The call reached them, but audio could not start on this network.' } : prev);
      }
    };
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      video: false,
    });
    localRef.current = stream;
    stream.getTracks().forEach(track => pc.addTrack(track, stream));
    const queued = pendingRef.current.splice(0);
    for (const item of queued) await applySignal(item);
    if (offer) {
      const desc = await pc.createOffer();
      await pc.setLocalDescription(desc);
      await lanRef.current.sendSignal(peerId, { sdp: pc.localDescription });
    }
  }

  async function placeCall(peer: LanPeer) {
    setCall({ peerId: peer.id, name: peer.name, phase: 'calling', detail: '' });
    try {
      await lan.sendCall(peer.id, 'invite');
      await beginPeer(peer.id, true);
    } catch (err) {
      stopMedia();
      const message = err instanceof Error ? err.message : 'Call could not start';
      setCall({ peerId: peer.id, name: peer.name, phase: 'failed', detail: message });
    }
  }

  async function answerCall() {
    if (!call) return;
    setCall({ ...call, phase: 'calling', detail: '' });
    try {
      await beginPeer(call.peerId, false);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Microphone is unavailable';
      setCall({ ...call, phase: 'failed', detail: message });
    }
  }

  function declineCall() {
    if (call) void lan.sendCall(call.peerId, 'decline').catch(() => undefined);
    stopMedia();
  }

  function hangup() {
    if (call) void lan.sendCall(call.peerId, 'hangup').catch(() => undefined);
    stopMedia();
  }

  const statusLine = !lan.ready
    ? 'Reconnecting'
    : lan.peers.length === 0
      ? 'Only this phone'
      : lan.peers.length === 1
        ? '1 on this Wi-Fi'
        : `${lan.peers.length} on this Wi-Fi`;

  const covered = intro || !!legal;

  return (
    <div className="flex h-[100dvh] flex-col bg-white text-[#080808]">
      <div className="flex min-h-0 flex-1 flex-col" inert={covered || undefined} aria-hidden={covered || undefined}>
      <audio ref={remoteAudio} autoPlay playsInline className="hidden" />
      {openPeer ? (
        <ChatView
          peer={openPeer}
          messages={lan.messages[openPeer.id] || []}
          onBack={() => setOpenId(null)}
          onSend={text => lan.sendChat(openPeer.id, text).catch(err => toast.error(err instanceof Error ? err.message : 'Send failed'))}
          onFile={(file, ms) => {
            setSending(file.name);
            lan.sendFile(openPeer.id, file, (sent, size) => {
              setSending(`${file.name} · ${Math.round((sent / Math.max(size, 1)) * 100)}%`);
            }, ms).catch(err => toast.error(err instanceof Error ? err.message : 'Send failed')).finally(() => setSending(null));
          }}
          sending={sending}
          receiving={lan.incomingFile && lan.incomingFile.peerId === openPeer.id ? lan.incomingFile : null}
          onCall={() => void placeCall(openPeer)}
          onReact={(id, emoji) => lan.sendReact(openPeer.id, id, emoji).catch(err => toast.error(err instanceof Error ? err.message : 'Could not react'))}
          onSeen={id => lan.sendReceipt(openPeer.id, id).catch(() => undefined)}
        />
      ) : legal ? null : tab === 'settings' ? (
        <SettingsView
          me={lan.me}
          onAbout={about => lan.sendAbout(about).catch(err => toast.error(err instanceof Error ? err.message : 'Could not save'))}
          onOpen={setLegal}
          onErase={() => lan.eraseLocal().catch(err => toast.error(err instanceof Error ? err.message : 'Could not erase'))}
        />
      ) : (
        <DeviceList
          statusLine={statusLine}
          peers={lan.peers}
          messages={lan.messages}
          onOpen={setOpenId}
        />
      )}

      {!openPeer && !legal && !intro && (
        <nav className="grid grid-cols-2 border-t border-[#efefef] bg-white" style={{ paddingBottom: 'var(--safe-bottom)' }}>
          <TabButton active={tab === 'devices'} label="Devices" onClick={() => setTab('devices')}>
            <DevicesIcon active={tab === 'devices'} />
          </TabButton>
          <TabButton active={tab === 'settings'} label="Settings" onClick={() => setTab('settings')}>
            <PersonIcon active={tab === 'settings'} />
          </TabButton>
        </nav>
      )}
      </div>

      {legal && (
        <InAppLegal
          title={LEGAL[legal].title}
          kicker={legal === 'data' ? 'Stays on this phone' : undefined}
          sections={LEGAL[legal].sections}
          onBack={() => setLegal(null)}
        />
      )}

      {call && (
        <div className="fixed inset-0 z-[80] flex flex-col items-center justify-between bg-white px-8" style={{ paddingTop: 'calc(var(--safe-top) + 72px)', paddingBottom: 'calc(var(--safe-bottom) + 36px)' }}>
          <div className="flex flex-col items-center text-center">
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#080808] text-[28px] font-semibold tracking-tight text-white">
              {initials(call.name)}
            </div>
            <h2 className="mt-6 text-[32px] font-semibold tracking-[-0.03em]">{call.name}</h2>
            <p className="mt-2 text-[15px] text-[#737373]">
              {call.phase === 'incoming' && 'Incoming voice call'}
              {call.phase === 'calling' && 'Calling'}
              {call.phase === 'live' && 'Voice connected'}
              {call.phase === 'failed' && (call.detail || 'Call failed')}
            </p>
          </div>
          <div className="flex items-center gap-4">
            {call.phase === 'incoming' && (
              <button onClick={() => void answerCall()} aria-label="Answer" className="flex h-16 w-16 items-center justify-center rounded-full bg-[#080808] text-white">
                <PhoneIcon />
              </button>
            )}
            <button onClick={call.phase === 'incoming' ? declineCall : hangup} aria-label={call.phase === 'live' || call.phase === 'calling' ? 'End' : 'Close'} className="flex h-16 w-16 items-center justify-center rounded-full border border-[#080808]">
              <CloseIcon />
            </button>
          </div>
        </div>
      )}

      {intro && !legal && (
        <IntroSheet onContinue={acceptIntro} onPrivacy={() => setLegal('privacy')} />
      )}
    </div>
  );
}

function DeviceList({
  statusLine, peers, messages, onOpen,
}: {
  statusLine: string;
  peers: LanPeer[];
  messages: Record<string, { text?: string; ts: number; file?: { name: string; mime: string } }[]>;
  onOpen: (id: string) => void;
}) {
  return (
    <>
      <header className="px-6 pb-4" style={{ paddingTop: 'calc(var(--safe-top) + 20px)' }}>
        <h1 className="text-[34px] font-semibold leading-none tracking-[-0.04em]">Devices</h1>
        <p className="mt-2 text-[14px] text-[#737373]">{statusLine}</p>
      </header>
      <div className="flex-1 overflow-y-auto">
        {peers.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-10 pb-16 text-center">
            <Mark />
            <p className="mt-6 text-[17px] font-medium tracking-[-0.02em]">No one else yet</p>
            <p className="mt-2 max-w-[260px] text-[15px] leading-relaxed text-[#737373]">
              Open Nexus on another phone or computer on this Wi-Fi. It appears here on its own.
            </p>
          </div>
        ) : (
          peers.map(peer => {
            const last = messages[peer.id]?.at(-1);
            const preview = last?.file
              ? (last.file.mime.startsWith('audio/') ? 'Voice message' : last.file.name)
              : (last?.text || peer.about || (peer.linked ? 'Connected' : 'On this Wi-Fi'));
            return (
              <button key={peer.id} onClick={() => onOpen(peer.id)} className="flex w-full items-center gap-3.5 px-6 py-3.5 text-left active:bg-[#f7f7f7]">
                <span className="relative flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-[#080808] text-[16px] font-semibold tracking-tight text-white">
                  {initials(peer.name)}
                  <span className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white ${peer.linked ? 'bg-[#080808]' : 'bg-[#d4d4d4]'}`} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-[16px] font-semibold tracking-[-0.02em]">{peer.name}</span>
                    {last && <span className="shrink-0 text-[12px] text-[#a3a3a3]">{formatTime(last.ts)}</span>}
                  </span>
                  <span className="mt-0.5 block truncate text-[14px] text-[#737373]">{preview}</span>
                </span>
              </button>
            );
          })
        )}
      </div>
    </>
  );
}

function ChatView({
  peer, messages, onBack, onSend, onFile, onCall, onReact, onSeen, sending, receiving,
}: {
  peer: LanPeer;
  messages: { id: string; mine: boolean; ts: number; text?: string; receipt?: 'sent' | 'delivered' | 'read'; reactions?: { emoji: string; mine: boolean }[]; file?: { name: string; mime: string; size?: number; ms?: number; href?: string; saved?: string; data?: string } }[];
  onBack: () => void;
  onSend: (text: string) => void;
  onFile: (file: File, ms?: number) => void;
  onCall: () => void;
  onReact: (id: string, emoji: string) => void;
  onSeen: (id: string) => void;
  sending: string | null;
  receiving: { name: string; sent: number; size: number } | null;
}) {
  const [text, setText] = useState('');
  const [picker, setPicker] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const hold = useRef(0);
  const seen = useRef(new Set<string>());
  const rec = useRef<MediaRecorder | null>(null);
  const recTimer = useRef(0);
  const discard = useRef(false);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  useEffect(() => {
    for (const msg of messages) {
      if (!msg.mine && !seen.current.has(msg.id)) {
        seen.current.add(msg.id);
        onSeen(msg.id);
      }
    }
  }, [messages, onSeen]);

  async function startVoice() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
        video: false,
      });
      const types = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];
      const mime = types.find(item => MediaRecorder.isTypeSupported(item)) || '';
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      const started = Date.now();
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        window.clearInterval(recTimer.current);
        const blob = new Blob(chunks, { type: recorder.mimeType || mime || 'audio/webm' });
        const ms = Date.now() - started;
        if (!discard.current && blob.size > 0) onFile(new File([blob], 'Voice message', { type: blob.type }), ms);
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

  function stopVoice() {
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop();
  }

  function cancelVoice() {
    discard.current = true;
    stopVoice();
  }

  return (
    <>
      <header className="flex items-center gap-1 border-b border-[#efefef] px-2 py-2" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
        <button onClick={onBack} aria-label="Back" className="flex h-11 w-11 items-center justify-center"><BackIcon /></button>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#080808] text-[12px] font-semibold text-white">{initials(peer.name)}</span>
        <div className="min-w-0 flex-1 pl-2">
          <div className="truncate text-[16px] font-semibold tracking-[-0.02em]" title={peer.name}>{peer.name}</div>
          <div className="text-[12px] text-[#737373]">{peer.linked ? 'Connected' : 'On this Wi-Fi'}</div>
        </div>
        <button onClick={onCall} aria-label="Voice call" className="flex h-11 w-11 items-center justify-center"><PhoneIcon /></button>
      </header>
      <div className="flex-1 overflow-y-auto px-4 py-5">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center px-8 text-center">
            <p className="text-[15px] font-medium">No messages yet</p>
            <p className="mt-1.5 max-w-[240px] text-[13px] leading-relaxed text-[#737373]">Hold a message to react. Files of any size go straight across.</p>
          </div>
        )}
        {messages.map(msg => (
          <div key={msg.id} className={`relative flex ${picker === msg.id ? 'mb-36' : 'mb-4'} ${msg.mine ? 'justify-end' : 'justify-start'}`}>
            {picker === msg.id && (
              <div className={`absolute top-full z-10 mt-2 flex w-[232px] flex-wrap rounded-[18px] border border-[#efefef] bg-white p-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.08)] ${msg.mine ? 'right-0' : 'left-0'}`}>
                {REACTIONS.map(emoji => (
                  <button
                    key={emoji}
                    type="button"
                    className="flex h-9 w-9 items-center justify-center text-[20px]"
                    onClick={() => {
                      const mine = msg.reactions?.find(item => item.mine)?.emoji;
                      onReact(msg.id, mine === emoji ? '' : emoji);
                      setPicker(null);
                    }}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
            <div
              className={`max-w-[78%] select-none rounded-[20px] px-3.5 py-2.5 text-[15.5px] leading-snug ${msg.mine ? 'rounded-br-md bg-[#080808] text-white' : 'rounded-bl-md bg-[#f4f4f4] text-[#080808]'}`}
              style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
              onContextMenu={event => event.preventDefault()}
              onPointerDown={event => {
                const target = event.target as HTMLElement;
                if (!target.closest('button')) event.preventDefault();
                window.getSelection()?.removeAllRanges();
                window.clearTimeout(hold.current);
                hold.current = window.setTimeout(() => setPicker(msg.id), 380);
              }}
              onPointerUp={() => window.clearTimeout(hold.current)}
              onPointerLeave={() => window.clearTimeout(hold.current)}
              onPointerCancel={() => window.clearTimeout(hold.current)}
            >
              {msg.file ? (
                msg.file.mime.startsWith('audio/') ? (
                  <VoiceNote file={msg.file} mine={msg.mine} />
                ) : (
                  <button onClick={() => downloadFile(msg.file!)} className="block text-left">
                    <span className="block underline">{msg.file.name}</span>
                    <span className={`mt-0.5 block text-[12px] ${msg.mine ? 'text-white/70' : 'text-[#666]'}`}>
                      {msg.file.saved ? `Saved to ${msg.file.saved}` : 'Download'}
                      {msg.file.size ? ` · ${formatSize(msg.file.size)}` : ''}
                    </span>
                  </button>
                )
              ) : msg.text}
              <span className={`mt-1 flex items-center justify-end gap-1 text-[11px] ${msg.mine ? 'text-white/70' : 'text-[#888]'}`}>
                {formatTime(msg.ts)}
                {msg.mine && <Ticks state={msg.receipt || 'sent'} />}
              </span>
            </div>
            {!!msg.reactions?.length && (
              <div className={`absolute -bottom-2 flex gap-1 ${msg.mine ? 'right-2' : 'left-2'}`}>
                {msg.reactions.map(item => (
                  <button
                    key={item.mine ? 'mine' : 'theirs'}
                    type="button"
                    className="rounded-full border border-[#efefef] bg-white px-1.5 text-[13px] leading-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                    onClick={() => item.mine && onReact(msg.id, '')}
                  >
                    {item.emoji}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {(sending || receiving) && (
        <p className="px-5 pb-1 text-[12px] text-[#737373]">
          {sending ? `Sending ${sending}` : `Receiving ${receiving!.name}${receiving!.size ? ` · ${Math.round((receiving!.sent / receiving!.size) * 100)}%` : ''}`}
        </p>
      )}
      <form
        className="flex items-center gap-2 px-3 py-2"
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 10px)' }}
        onSubmit={event => {
          event.preventDefault();
          const value = text.trim();
          if (!value) return;
          setText('');
          onSend(value);
        }}
      >
        <input ref={fileRef} type="file" className="hidden" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          onFile(file);
        }} />
        {recording ? (
          <>
            <button type="button" onClick={cancelVoice} className="px-2 text-[14px] text-[#737373]">Cancel</button>
            <div className="flex h-12 flex-1 items-center gap-2.5 rounded-full bg-[#f4f4f4] px-4 text-[15px]">
              <span className="h-2 w-2 rounded-full bg-[#080808]" />
              <span className="tabular-nums">{formatVoice(elapsed)}</span>
            </div>
            <button type="button" onClick={stopVoice} aria-label="Send voice message" className="flex h-12 w-12 items-center justify-center rounded-full bg-[#080808] text-white">
              <SendIcon />
            </button>
          </>
        ) : (
          <>
            <button type="button" aria-label="Send a file" onClick={() => fileRef.current?.click()} className="flex h-12 w-11 items-center justify-center text-[#080808]">
              <ClipIcon />
            </button>
            <input
              value={text}
              onChange={event => setText(event.target.value)}
              placeholder="Message"
              className="h-12 flex-1 rounded-full bg-[#f4f4f4] px-4 text-[16px] placeholder:text-[#a3a3a3]"
            />
            {text.trim() ? (
              <button type="submit" aria-label="Send" className="flex h-12 w-12 items-center justify-center rounded-full bg-[#080808] text-white">
                <SendIcon />
              </button>
            ) : (
              <button type="button" aria-label="Voice message" onClick={() => void startVoice()} className="flex h-12 w-12 items-center justify-center rounded-full bg-[#080808] text-white">
                <MicIcon />
              </button>
            )}
          </>
        )}
      </form>
    </>
  );
}

function SettingsView({
  me, onAbout, onOpen, onErase,
}: {
  me: { id: string; name: string; about?: string; host: string; port: number } | null;
  onAbout: (about: string) => void;
  onOpen: (kind: LegalKind) => void;
  onErase: () => void;
}) {
  const saved = me?.about ?? '';
  const [about, setAbout] = useState(saved);
  const [confirmErase, setConfirmErase] = useState(false);
  useEffect(() => { setAbout(saved); }, [saved]);

  return (
    <div className="flex-1 overflow-y-auto px-6 pb-16" style={{ paddingTop: 'calc(var(--safe-top) + 20px)' }}>
      <h1 className="text-[34px] font-semibold leading-none tracking-[-0.04em]">Settings</h1>
      <div className="mt-8 flex items-center gap-4">
        <span className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-[#080808] text-[22px] font-semibold tracking-tight text-white">
          {me ? initials(me.name) : ''}
        </span>
        <div className="min-w-0">
          <div className="truncate text-[22px] font-semibold tracking-[-0.03em]">{me?.name || '—'}</div>
          <div className="mt-1 text-[14px] text-[#737373]">{me?.host || 'Reconnecting'}</div>
        </div>
      </div>
      <label className="mt-8 block text-[13px] font-medium text-[#737373]" htmlFor="profile-line">Profile</label>
      <input
        id="profile-line"
        value={about}
        maxLength={80}
        onChange={event => setAbout(event.target.value)}
        onBlur={() => { if (about.trim() !== saved) onAbout(about.trim()); }}
        placeholder="A line under your name"
        className="mt-2 h-12 w-full rounded-2xl bg-[#f4f4f4] px-4 text-[16px] placeholder:text-[#a3a3a3]"
      />
      <p className="mt-2 px-1 text-[13px] text-[#737373]">Name stays with this phone.</p>

      <div className="mt-8 border-t border-[#efefef]">
        <SettingsRow label="Privacy policy" onClick={() => onOpen('privacy')} />
        <SettingsRow label="Terms" onClick={() => onOpen('terms')} />
        <SettingsRow label="Data on this phone" onClick={() => onOpen('data')} />
      </div>

      {confirmErase ? (
        <div className="mt-8">
          <p className="text-[15px] leading-relaxed text-[#262626]">
            This clears the profile line and messages still open in Nexus. The name stays. Files already in Downloads stay.
          </p>
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() => { setConfirmErase(false); onErase(); }}
              className="h-11 rounded-full bg-[#080808] px-5 text-[15px] font-medium text-white"
            >
              Erase
            </button>
            <button type="button" onClick={() => setConfirmErase(false)} className="h-11 px-3 text-[15px] text-[#525252]">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirmErase(true)} className="mt-8 text-[15px] underline underline-offset-4">
          Erase on this phone
        </button>
      )}

      <p className="mt-12 text-[13px] text-[#737373]">
        Nexus {APP_VERSION}
        <span className="px-2 text-[#d4d4d4]">·</span>
        <a href={`mailto:${CONTACT}`} className="underline underline-offset-4">{CONTACT}</a>
      </p>
    </div>
  );
}

function SettingsRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center justify-between border-b border-[#efefef] py-4 text-left text-[16px] tracking-[-0.01em]">
      {label}
      <span aria-hidden className="text-[#a3a3a3]">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </span>
    </button>
  );
}

function TabButton({ active, label, onClick, children }: { active: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium tracking-wide ${active ? 'text-[#080808]' : 'text-[#b0b0b0]'}`}>
      {children}
      {label}
    </button>
  );
}

function Mark() {
  return (
    <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden>
      <circle cx="22" cy="28" r="12" fill="#080808" />
      <circle cx="36" cy="28" r="12" fill="none" stroke="#080808" strokeWidth="2.5" />
    </svg>
  );
}

function downloadFile(file: { name: string; mime: string; href?: string; saved?: string; data?: string }) {
  if (file.saved) {
    toast.success(`${file.name} is in ${file.saved}`);
    return;
  }
  const href = file.href || (file.data ? `data:${file.mime};base64,${file.data}` : '');
  if (!href) return;
  const a = document.createElement('a');
  a.href = href;
  a.download = file.name;
  a.click();
}

function formatTime(ts: number): string {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function formatVoice(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function Ticks({ state }: { state: 'sent' | 'delivered' | 'read' }) {
  const strong = state === 'read';
  if (state === 'sent') {
    return (
      <svg width="14" height="10" viewBox="0 0 14 10" aria-label="Sent">
        <path d="M1 5.2l3.2 3.2L12.5 1" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    );
  }
  return (
    <svg width="18" height="10" viewBox="0 0 18 10" aria-label={strong ? 'Read' : 'Delivered'} className={strong ? 'text-white' : ''}>
      <path d="M1 5.2l3.2 3.2L9.5 2" fill="none" stroke="currentColor" strokeWidth={strong ? 1.8 : 1.4} />
      <path d="M6 5.2l3.2 3.2L16.5 1" fill="none" stroke="currentColor" strokeWidth={strong ? 1.8 : 1.4} />
    </svg>
  );
}

function VoiceNote({ file, mine }: { file: { mime: string; ms?: number; href?: string; data?: string }; mine: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const src = file.href || (file.data ? `data:${file.mime};base64,${file.data}` : '');
  if (!src) return <span>Voice message{file.ms ? ` · ${formatVoice(file.ms)}` : ''}</span>;
  return (
    <button
      type="button"
      className="flex items-center gap-2"
      onClick={() => {
        const node = audio.current;
        if (!node) return;
        if (node.paused) { void node.play(); setPlaying(true); }
        else { node.pause(); setPlaying(false); }
      }}
    >
      <audio ref={audio} src={src} preload="metadata" onEnded={() => setPlaying(false)} />
      <span className={`flex h-8 w-8 items-center justify-center rounded-full ${mine ? 'bg-white text-[#080808]' : 'bg-[#080808] text-white'}`}>
        {playing ? <PauseIcon /> : <PlayIcon />}
      </span>
      <span className="text-[13px]">{formatVoice(file.ms || 0)}</span>
    </button>
  );
}

function Icon({ children, size = 22 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}
function DevicesIcon({ active }: { active?: boolean }) {
  return (
    <Icon>
      <rect x="3.5" y="4.5" width="17" height="11" rx="2" fill={active ? 'currentColor' : 'none'} stroke={active ? 'none' : 'currentColor'} />
      {active && <rect x="5.2" y="6.2" width="13.6" height="7.6" rx="1" fill="white" />}
      <path d="M8 19.5h8" />
      <path d="M12 15.5v4" />
    </Icon>
  );
}
function PersonIcon({ active }: { active?: boolean }) {
  return (
    <Icon>
      <circle cx="12" cy="8" r="3.1" fill={active ? 'currentColor' : 'none'} />
      <path d="M5.2 19.2c1.3-3.1 3.6-4.6 6.8-4.6s5.5 1.5 6.8 4.6" fill={active ? 'currentColor' : 'none'} />
    </Icon>
  );
}
function BackIcon() {
  return <Icon><path d="M14.5 5.5L8 12l6.5 6.5" /></Icon>;
}
function PhoneIcon() {
  return <Icon><path d="M8.2 4.8h2.1l1 3.6-1.8 1.1a11 11 0 0 0 5 5l1.1-1.8 3.6 1v2.1a1.8 1.8 0 0 1-2 1.8A14.2 14.2 0 0 1 6.4 6.8a1.8 1.8 0 0 1 1.8-2z" /></Icon>;
}
function CloseIcon() {
  return <Icon><path d="M7 7l10 10M17 7L7 17" /></Icon>;
}
function ClipIcon() {
  return <Icon><path d="M8.2 12.2V7.8a3.8 3.8 0 0 1 7.6 0v7.6a2.8 2.8 0 0 1-5.6 0V9.2" /></Icon>;
}
function MicIcon() {
  return <Icon size={18}><rect x="9" y="3" width="6" height="10" rx="3" /><path d="M6.5 11a5.5 5.5 0 0 0 11 0" /><path d="M12 16.5V20" /></Icon>;
}
function SendIcon() {
  return <Icon size={18}><path d="M12 19V6" /><path d="M6.5 11.5L12 6l5.5 5.5" /></Icon>;
}
function PlayIcon() {
  return <Icon size={14}><path d="M9 7.5v9l8-4.5-8-4.5z" fill="currentColor" stroke="none" /></Icon>;
}
function PauseIcon() {
  return <Icon size={14}><path d="M8 7h2.2v10H8zM13.8 7H16v10h-2.2z" fill="currentColor" stroke="none" /></Icon>;
}
