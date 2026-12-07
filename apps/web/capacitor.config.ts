import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'me.nexusgo.app',
  appName: 'Nexus',
  webDir: 'out',
  backgroundColor: '#ffffff',
  ios: {
    contentInset: 'never',
    backgroundColor: '#ffffff',
    preferredContentMode: 'mobile',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 600,
      backgroundColor: '#ffffff',
      showSpinner: false,
      launchFadeOutDuration: 180,
    },
  },
};

export default config;
