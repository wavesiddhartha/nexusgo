import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'me.nexusgo.app',
  appName: 'NexusGo',
  webDir: 'out',
  backgroundColor: '#f4f1ea',
  ios: {
    contentInset: 'never',
    backgroundColor: '#ffffff',
    preferredContentMode: 'mobile',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 600,
      backgroundColor: '#f4f1ea',
      showSpinner: false,
      launchFadeOutDuration: 180,
    },
  },
};

export default config;
