import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.assignify.app',
  appName: 'Assignify',
  webDir: 'dist',
  // Capacitor's debug log prints every plugin call, including assignment titles
  loggingBehavior: 'none',
  server: {
    androidScheme: 'https'
  },
  plugins: {
    // Dark icons, because the app has a light background
    SystemBars: {
      style: 'LIGHT'
    }
  }
};

export default config;
