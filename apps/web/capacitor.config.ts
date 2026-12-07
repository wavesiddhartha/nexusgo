import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'me.nexusgo.app',
  appName: 'NexusGo',
  webDir: 'out',
  backgroundColor: '#FFFFFF',
  ios: {
    contentInset: 'never',
    backgroundColor: '#ffffff',
    preferredContentMode: 'mobile',
  },
  plugins: {
    // Light only: dark status and navigation icons on the warm off-white background.
    SystemBars: {
      style: 'LIGHT',
    },
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 600,
      backgroundColor: '#FFFFFF',
      showSpinner: false,
      launchFadeOutDuration: 180,
    },
  },
};

export default config;
