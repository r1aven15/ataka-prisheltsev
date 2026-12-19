import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ru.ataka.prisheltsev',
  appName: 'АТАКА ПРИШЕЛЬЦЕВ',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#03070a'
  },
  server: {
    androidScheme: 'https'
  }
};

export default config;
