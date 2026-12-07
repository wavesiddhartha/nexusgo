'use client';

import { useEffect } from 'react';
import { LanApp } from '@/components/lan/LanApp';

export default function Page() {
  useEffect(() => {
    (async () => {
      try {
        const { Capacitor } = await import('@capacitor/core');
        if (!Capacitor.isNativePlatform()) return;
        const { SplashScreen } = await import('@capacitor/splash-screen');
        await SplashScreen.hide().catch(() => undefined);
      } catch {
        /* browser */
      }
    })();
  }, []);

  return <LanApp />;
}
