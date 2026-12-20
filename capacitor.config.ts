import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.segnini.guaygo",
  appName: "GuayGo",
  webDir: "dist/public",
  // CAP_LOCAL_TEST=1 only for testing against a local http server from an emulator.
  ...(process.env.CAP_LOCAL_TEST ? { server: { androidScheme: "http", cleartext: true } } : {}),
  android: { allowMixedContent: false },
  ios: { contentInset: "never" },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: "#1d4ed8",
      showSpinner: false,
      androidScaleType: "CENTER_CROP",
    },
    SocialLogin: { providers: { google: true, apple: true, facebook: false, twitter: false }, logLevel: 1 },
    Keyboard: { resize: "body", resizeOnFullScreen: true },
  },
};

export default config;
