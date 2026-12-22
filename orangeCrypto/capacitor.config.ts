const config = {
  appId: 'com.orangecrypto.app',
  appName: '오렌지 트립토',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_orange_crypto',
      iconColor: '#F97316',
    },
  },
};

export default config;
