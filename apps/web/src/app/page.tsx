'use client';

import { useEffect } from 'react';
import { LanApp } from '@/components/lan/LanApp';

export default function Page() {
  useEffect(() => {
    (async () => {
      try {
        const { Capacitor } = await import('@capacitor/core');
        if (!Capacitor.isNativePlatform()) return;
        const { StatusBar, Style } = await import('@capacitor/status-bar');
        const { SplashScreen } = await import('@capacitor/splash-screen');
        await StatusBar.setStyle({ style: Style.Light }).catch(() => undefined);
        await StatusBar.setBackgroundColor({ color: '#ffffff' }).catch(() => undefined);
        await SplashScreen.hide().catch(() => undefined);
      } catch {
        /* browser */
      }
    })();
  }, []);

  return <LanApp />;
}
