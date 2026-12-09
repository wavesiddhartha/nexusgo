'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon } from '@/components/lan/Icon';
import type { LanFile } from '@/lan/useLan';

/* Voice notes: the recorder that replaces the composer, and the bubble that plays one back. */

export interface VoiceClip { blob: Blob; ms: number; levels: number[] }

const BAR = 3; // bar width, px
const GAP = 2;
const SAMPLE_MS = 70; // one waveform bar per 70 ms while recording

export function formatVoice(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Squeeze any number of levels (0..1) into n bars, keeping peaks so speech stays readable. */
export function resample(levels: number[], n: number) {
  if (!levels.length) return Array.from({ length: n }, () => 0.08);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * levels.length) / n);
    const b = Math.max(a + 1, Math.floor(((i + 1) * levels.length) / n));
    let peak = 0;
    for (let j = a; j < b && j < levels.length; j++) peak = Math.max(peak, levels[j]);
    out.push(peak);
  }
  const max = Math.max(0.2, ...out);
  return out.map(v => Math.max(0.08, v / max));
}

function Bars({ levels, progress = 1, color, dim, height = 28 }: { levels: number[]; progress?: number; color: string; dim: string; height?: number }) {
  return (
    <span className="flex min-w-0 flex-1 items-center overflow-hidden" style={{ height, gap: GAP }} aria-hidden>
      {levels.map((v, i) => (
        <span key={i} className="shrink-0 rounded-full" style={{ width: BAR, height: Math.max(3, Math.round(v * height)), background: (i + 0.5) / levels.length <= progress ? color : dim }} />
      ))}
    </span>
  );
}

/** Tap or drag across a waveform to jump to that point. */
function useScrub(onSeek: (fraction: number) => void) {
  const dragging = useRef(false);
  const at = (event: ReactPointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    onSeek(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)));
  };
  return {
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => { event.stopPropagation(); dragging.current = true; event.currentTarget.setPointerCapture(event.pointerId); at(event); },
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => { if (dragging.current) at(event); },
    onPointerUp: () => { dragging.current = false; },
    onPointerCancel: () => { dragging.current = false; },
  };
}

/**
 * Recording bar: red trash · [pulsing red dot, timer, live waveform] · stop-to-preview · send.
 * After stop: red trash · [play, scrubbable waveform, time] · send.
 * `restore` reopens a discarded clip in preview (Undo).
 */
export function VoiceRecorder({ restore, onSend, onDiscard, onError }: {
  restore?: VoiceClip | null;
  onSend: (clip: VoiceClip) => void;
  onDiscard: (clip: VoiceClip | null) => void;
  onError: (message: string) => void;
}) {
  const [phase, setPhase] = useState<'starting' | 'recording' | 'preview'>(restore ? 'preview' : 'starting');
  const [elapsed, setElapsed] = useState(restore?.ms || 0);
  const [live, setLive] = useState<number[]>([]);
  const [clip, setClip] = useState<VoiceClip | null>(restore || null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const levels = useRef<number[]>([]);
  const after = useRef<'preview' | 'send' | 'discard' | 'drop'>('preview');
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string>('');
  const wave = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(40);

  // How many bars fit in the pill, so the live wave scrolls in from the right.
  useEffect(() => {
    const node = wave.current;
    if (!node) return;
    const measure = () => setFit(Math.max(12, Math.floor((node.clientWidth + GAP) / (BAR + GAP))));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, [phase]);

  useEffect(() => {
    if (restore) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let raf = 0;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false });
        if (cancelled) { stream.getTracks().forEach(track => track.stop()); return; }
        const types = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
        const mime = types.find(item => MediaRecorder.isTypeSupported(item)) || '';
        const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        const chunks: Blob[] = [];
        const started = performance.now();
        rec.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        rec.onstop = () => {
          stream?.getTracks().forEach(track => track.stop());
          cancelAnimationFrame(raf);
          void ctx?.close().catch(() => undefined);
          const ms = performance.now() - started;
          const blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/mp4' });
          const done: VoiceClip | null = blob.size > 0 ? { blob, ms, levels: levels.current.slice() } : null;
          if (after.current === 'send' && done) onSend(done);
          else if (after.current === 'drop') { /* left the chat mid-recording */ }
          else if (after.current === 'discard' || !done) onDiscard(done);
          else { setClip(done); setElapsed(ms); setPhase('preview'); }
        };
        // Live level: RMS of the time-domain signal, eased so bars don't flicker.
        ctx = new AudioContext();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser);
        const buf = new Uint8Array(analyser.fftSize);
        let last = 0;
        let smooth = 0;
        const tick = (t: number) => {
          raf = requestAnimationFrame(tick);
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
          const rms = Math.sqrt(sum / buf.length);
          smooth = Math.max(rms, smooth * 0.82);
          if (t - last >= SAMPLE_MS) {
            last = t;
            levels.current.push(Math.min(1, smooth * 4.5));
            setLive(levels.current.slice(-160));
            setElapsed(performance.now() - started);
          }
        };
        raf = requestAnimationFrame(tick);
        rec.start(250);
        recorder.current = rec;
        setPhase('recording');
      } catch (err) {
        onError(err instanceof Error && err.name === 'NotAllowedError' ? 'Allow the microphone to record' : 'Microphone is unavailable');
        onDiscard(null);
      }
    })();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      if (recorder.current && recorder.current.state !== 'inactive') { after.current = 'drop'; recorder.current.stop(); }
      stream?.getTracks().forEach(track => track.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!clip) return;
    url.current = URL.createObjectURL(clip.blob);
    const node = new Audio(url.current);
    node.ontimeupdate = () => setPos(node.duration && Number.isFinite(node.duration) ? node.currentTime / node.duration : node.currentTime * 1000 / clip.ms);
    node.onended = () => { setPlaying(false); setPos(0); };
    audio.current = node;
    return () => { node.pause(); URL.revokeObjectURL(url.current); audio.current = null; };
  }, [clip]);

  const scrub = useScrub(fraction => {
    const node = audio.current;
    if (!node || !clip) return;
    const total = Number.isFinite(node.duration) && node.duration ? node.duration : clip.ms / 1000;
    node.currentTime = fraction * total;
    setPos(fraction);
  });

  const stop = (next: 'preview' | 'send' | 'discard') => {
    after.current = next;
    if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
    else if (next === 'send' && clip) onSend(clip);
    else if (next === 'discard') onDiscard(clip);
  };
  const toggle = () => {
    const node = audio.current;
    if (!node) return;
    if (node.paused) { void node.play(); setPlaying(true); } else { node.pause(); setPlaying(false); }
  };

  const shown = phase === 'preview' && clip ? resample(clip.levels, fit) : [...Array(Math.max(0, fit - live.length)).fill(0), ...live.slice(-fit)];
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2" role="group" aria-label={phase === 'preview' ? 'Voice note preview' : 'Recording voice note'}>
      <button type="button" aria-label="Delete voice note" onClick={() => stop('discard')} className="nexus-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: 'var(--danger)' }}>
        <Icon name="trash" size={22} />
      </button>
      <div className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full pl-3 pr-4" style={{ background: 'var(--fill)' }}>
        {phase === 'preview'
          ? <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle} className="nexus-press -ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--ink)', color: 'var(--on-ink)' }}>
              <Icon name={playing ? 'pause' : 'play'} size={14} style={playing ? undefined : { marginLeft: 2 }} />
            </button>
          : <span className="nx-rec-dot ml-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: 'var(--danger)' }} aria-hidden />}
        <span className="w-[38px] shrink-0 text-[15px] font-medium tabular-nums" style={{ color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }} aria-live="off">
          {formatVoice(phase === 'preview' && clip && pos > 0 ? pos * clip.ms : elapsed)}
        </span>
        <div ref={wave} className="flex min-w-0 flex-1 touch-none items-center justify-end overflow-hidden" {...(phase === 'preview' ? scrub : {})}>
          <Bars levels={shown} progress={phase === 'preview' ? pos : 1} color="var(--ink)" dim={phase === 'preview' ? 'var(--mute-fill)' : 'var(--ink)'} height={24} />
        </div>
      </div>
      {phase !== 'preview' && (
        <button type="button" aria-label="Stop and preview" onClick={() => stop('preview')} disabled={phase !== 'recording'} className="nexus-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: 'var(--ink)' }}>
          <Icon name="pause" size={22} />
        </button>
      )}
      <button type="button" aria-label="Send voice note" onClick={() => stop('send')} disabled={phase === 'starting'} className="nexus-pop flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-40" style={{ background: 'var(--ink)', color: 'var(--on-ink)' }}>
        <Icon name="arrow-up" size={22} />
      </button>
    </div>
  );
}

/* ── Bubble ─────────────────────────────────────────────────────────── */

const waveCache = new Map<string, number[]>();

/** Real waveform from the audio itself, decoded once and cached; a steady fallback if it can't be read. */
function useWaveform(src: string, seed: string, n: number) {
  const fallback = () => {
    let h = 2166136261;
    for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return Array.from({ length: n }, (_, i) => { h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return 0.25 + 0.75 * Math.abs(Math.sin(i * 0.55 + (h % 100) / 30)) * ((h % 1000) / 1000 * 0.5 + 0.5); });
  };
  const [levels, setLevels] = useState<number[]>(() => waveCache.get(src) || fallback());
  useEffect(() => {
    if (!src) return;
    const hit = waveCache.get(src);
    if (hit) { setLevels(hit); return; }
    let alive = true;
    (async () => {
      try {
        const data = await (await fetch(src)).arrayBuffer();
        const ctx = new OfflineAudioContext(1, 1, 8000);
        const audio = await ctx.decodeAudioData(data);
        const ch = audio.getChannelData(0);
        const step = Math.max(1, Math.floor(ch.length / (n * 4)));
        const raw: number[] = [];
        for (let i = 0; i < ch.length; i += step) {
          let sum = 0; const end = Math.min(ch.length, i + step);
          for (let j = i; j < end; j++) sum += ch[j] * ch[j];
          raw.push(Math.sqrt(sum / (end - i)));
        }
        const out = resample(raw, n);
        waveCache.set(src, out);
        if (alive) setLevels(out);
      } catch { /* keep the fallback */ }
    })();
    return () => { alive = false; };
  }, [src, n]);
  return levels;
}

const SPEEDS = [1, 1.5, 2] as const;

/** Voice note in a bubble: round play button, scrubbable waveform, time, and a 1× / 1.5× / 2× chip. */
export function VoiceNote({ file, mine }: { file: LanFile; mine: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const src = file.href || (file.data ? `data:${file.mime};base64,${file.data}` : '');
  const levels = useWaveform(src, `${file.name}${file.size || 0}${file.ms || 0}`, 30);
  const [measured, setMeasured] = useState(0);
  // Clips sent as plain audio files carry no length; use the audio's own once its metadata loads.
  const total = file.ms || measured;
  const ink = mine ? 'var(--mine-ink)' : 'var(--ink)';
  const dim = mine ? 'var(--mine-dim)' : 'var(--theirs-dim)';
  const scrub = useScrub(fraction => {
    const node = audio.current;
    if (!node) return;
    const length = Number.isFinite(node.duration) && node.duration ? node.duration : total / 1000;
    node.currentTime = fraction * length;
    setPos(fraction);
  });
  useEffect(() => { if (audio.current) audio.current.playbackRate = speed; }, [speed]);
  const toggle = () => {
    const node = audio.current;
    if (!node) return;
    if (node.paused) { node.playbackRate = speed; void node.play(); setPlaying(true); } else { node.pause(); setPlaying(false); }
  };
  return (
    <span className="flex w-[232px] items-center gap-2.5 py-0.5" onClick={event => event.stopPropagation()}>
      {src && <audio ref={audio} src={src} preload="metadata"
        onEnded={() => { setPlaying(false); setPos(0); }}
        onLoadedMetadata={event => { const d = event.currentTarget.duration; if (Number.isFinite(d) && d > 0) setMeasured(Math.round(d * 1000)); }}
        onTimeUpdate={event => { const node = event.currentTarget; const length = Number.isFinite(node.duration) && node.duration ? node.duration : total / 1000; if (length) setPos(node.currentTime / length); }} />}
      <span role="button" tabIndex={0} aria-label={playing ? 'Pause voice note' : 'Play voice note'} onClick={toggle}
        className="nexus-press nx-hit flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
        style={{ background: mine ? 'var(--mine-ink)' : 'var(--ink)', color: mine ? 'var(--mine)' : 'var(--on-ink)', opacity: src ? 1 : 0.4 }}>
        <Icon name={playing ? 'pause' : 'play'} size={15} style={playing ? undefined : { marginLeft: 2 }} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex touch-none items-center" role="slider" aria-label="Position" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pos * 100)} {...scrub}>
          <Bars levels={levels} progress={pos} color={ink} dim={dim} height={22} />
        </span>
        <span className="flex items-center justify-between">
          <span className="text-[12px] font-medium" style={{ color: mine ? 'var(--mine-soft)' : 'var(--ink-soft)', fontVariantNumeric: 'tabular-nums' }}>
            {formatVoice(playing || pos > 0 ? pos * total : total)}
          </span>
        </span>
      </span>
      <span role="button" tabIndex={0} aria-label={`Playback speed ${speed}x`} onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}
        className="nexus-press nx-hit flex h-6 min-w-[38px] shrink-0 items-center justify-center rounded-full px-2 text-[12px] font-semibold"
        style={{ background: mine ? 'var(--mine-chip)' : 'var(--theirs-chip)', color: ink, fontVariantNumeric: 'tabular-nums' }}>
        {speed}×
      </span>
    </span>
  );
}
