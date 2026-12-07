import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'me.nexusgo.app',
  appName: 'NexusGo',
  webDir: 'out',
  backgroundColor: '#f7f6f3',
  ios: {
    contentInset: 'never',
    backgroundColor: '#ffffff',
    preferredContentMode: 'mobile',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 600,
      backgroundColor: '#f7f6f3',
      showSpinner: false,
      launchFadeOutDuration: 180,
    },
  },
};

export default config;
