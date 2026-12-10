// ไฟล์ตั้งค่าห่อเว็บแอป staff-main เป็นแอปมือถือ Android APK / iOS ด้วย Capacitor
export interface CapacitorAppConfig {
  appId: string;
  appName: string;
  webDir: string;
  server: {
    androidScheme: 'https';
    cleartext: boolean;
  };
  plugins: {
    PushNotifications: {
      presentationOptions: string[];
    };
  };
}

const config: CapacitorAppConfig = {
  appId: 'com.techflow.service',
  appName: 'TechFlow Service',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  plugins: {
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
