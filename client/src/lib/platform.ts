import { Capacitor } from "@capacitor/core";

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform() as "web" | "android" | "ios";

/** Images are data URLs; music lives in the app bundle / hosting under /music. */
export function media(url?: string | null) {
  return url || "";
}

/** Public link for sharing (always the web domain). */
export function webUrl(path: string) {
  const base = isNative ? import.meta.env.VITE_PUBLIC_URL || "https://guaygo-app.web.app" : window.location.origin;
  return base.replace(/\/$/, "") + path;
}
