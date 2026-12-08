import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'me.nexusgo.app',
  appName: 'NexusGo',
  webDir: 'out',
  backgroundColor: '#F6F3EC',
  ios: {
    contentInset: 'never',
    backgroundColor: '#F6F3EC',
    preferredContentMode: 'mobile',
  },
  plugins: {
    // Light only: dark status and navigation icons on the warm off-white background.
    SystemBars: {
      style: 'LIGHT',
    },
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 2000, // safety net only: the app hides the splash itself after first paint
      backgroundColor: '#F6F3EC',
      showSpinner: false,
      launchFadeOutDuration: 180,
    },
  },
};

export default config;
