'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { parseConnectId } from '@/lib/utils';

interface Props {
  onClose: () => void;
  onResult: (peerId: string) => void;
}

export function ScanSheet({ onClose, onResult }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState('');

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;

    const stop = () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
      stream = null;
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' } },
        });
        if (stopped) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const Detector = (window as unknown as {
          BarcodeDetector?: new (opts: { formats: string[] }) => {
            detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]>;
          };
        }).BarcodeDetector;

        if (!Detector) {
          setError('Camera scan needs a newer iPhone. Paste the code below.');
          return;
        }

        const detector = new Detector({ formats: ['qr_code'] });
        const tick = async () => {
          if (stopped) return;
          try {
            const codes = await detector.detect(video);
            for (const code of codes) {
              const id = parseConnectId(code.rawValue);
              if (id) {
                stop();
                onResultRef.current(id);
                return;
              }
            }
          } catch {
            /* frame not ready */
          }
          timer = window.setTimeout(tick, 280);
        };
        timer = window.setTimeout(tick, 400);
      } catch {
        setError('Camera is off. Allow camera access, or paste the code below.');
      }
    })();

    return stop;
  }, []);

  const submitManual = () => {
    const id = parseConnectId(manual);
    if (!id) {
      toast.error('Paste a Nexus code or invite link');
      return;
    }
    onResult(id);
  };

  return (
    <motion.div
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        role="dialog"
        aria-label="Scan to pair"
        className="bg-white w-full max-w-lg rounded-t-[24px] px-5 pt-4 shadow-2xl"
        style={{ paddingBottom: 'calc(20px + var(--safe-bottom))' }}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', damping: 28, stiffness: 260 }}
        onClick={e => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-[#e4e4e0] rounded-full mx-auto mb-4" />
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[16px] font-semibold text-black">Scan to pair</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[13px] text-[#5a5a55] px-2 py-1"
          >
            Close
          </button>
        </div>

        <div className="relative overflow-hidden rounded-[18px] bg-black aspect-square">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-8 border border-white/80 rounded-[16px] pointer-events-none" />
          {error && (
            <div className="absolute inset-0 flex items-end p-4 bg-black/55">
              <p className="text-[12px] text-white leading-relaxed">{error}</p>
            </div>
          )}
        </div>

        <p className="text-[12px] text-[#8a8a84] text-center mt-3 mb-3">
          Point at their Nexus code. Same Wi-Fi, no account.
        </p>

        <div className="flex gap-2">
          <input
            value={manual}
            onChange={e => setManual(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') submitManual(); }}
            placeholder="Or paste a code"
            aria-label="Pairing code"
            className="flex-1 px-4 py-3 border border-[#e4e4e0] rounded-[14px] text-[13px] font-mono bg-white text-black placeholder-[#c0c0bc]"
            style={{ outline: 'none' }}
          />
          <button
            type="button"
            onClick={submitManual}
            className="px-4 py-3 bg-[#080808] text-white rounded-[14px] text-[13px] font-medium active:opacity-80"
          >
            Pair
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
