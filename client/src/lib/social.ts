import { platform, isNative } from "./platform";

export type Provider = "google" | "apple";

const env = import.meta.env;
const googleWeb = env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined;
const googleIos = env.VITE_GOOGLE_IOS_CLIENT_ID as string | undefined;

/** Buttons for this device. Apple is offered on iPhone (App Store rule when Google is offered). */
export function availableProviders(): Provider[] {
  if (!isNative) return ["google"];
  const out: Provider[] = [];
  if (googleWeb && (platform !== "ios" || googleIos)) out.push("google");
  if (platform === "ios") out.push("apple");
  return out;
}

let initialized = false;
async function plugin() {
  const { SocialLogin } = await import("@capgo/capacitor-social-login");
  if (!initialized) {
    const cfg: any = {};
    if (googleWeb) cfg.google = { webClientId: googleWeb, iOSClientId: googleIos, iOSServerClientId: googleWeb, mode: "online" };
    if (platform === "ios") cfg.apple = { redirectUrl: "" };
    await SocialLogin.initialize(cfg);
    initialized = true;
  }
  return SocialLogin;
}

/** Native sign-in sheet; returns the ID token that Firebase Auth verifies. */
export async function nativeSignIn(provider: Provider, nonce?: string): Promise<{ idToken: string; name?: string }> {
  const SocialLogin = await plugin();
  const res: any = await SocialLogin.login({
    provider,
    options: provider === "apple" ? { scopes: ["email", "name"], nonce } : {},
  } as any);
  const r = res?.result ?? {};
  if (!r.idToken) throw new Error("No se pudo iniciar sesión");
  const name = r.profile?.name || [r.profile?.givenName, r.profile?.familyName].filter(Boolean).join(" ") || undefined;
  return { idToken: r.idToken, name };
}

export const socialLabel: Record<Provider, string> = { google: "Google", apple: "Apple" };
