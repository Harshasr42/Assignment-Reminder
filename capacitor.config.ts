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
    // Dark icons on the light theme and light ones on the dark theme
    SystemBars: {
      style: 'DEFAULT'
    }
  }
};

export default config;
