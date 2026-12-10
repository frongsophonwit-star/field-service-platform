// ไฟล์ตั้งค่าห่อเว็บแอป scaner-obd2-main เป็นแอปมือถือสำหรับอู่ซ่อมรถและสแกนหัวฉีด
export interface CapacitorObd2Config {
  appId: string;
  appName: string;
  webDir: string;
  server: {
    androidScheme: 'https';
  };
  android: {
    allowMixedContent: boolean;
  };
}

const config: CapacitorObd2Config = {
  appId: 'com.techflow.motodiag',
  appName: 'MotoDiag ECU',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
