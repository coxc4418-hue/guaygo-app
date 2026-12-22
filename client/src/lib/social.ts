import { platform, isNative } from "./platform";

export type Provider = "google" | "apple";

const env = import.meta.env;
const googleWeb = (env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined)?.trim();
const googleIos = (env.VITE_GOOGLE_IOS_CLIENT_ID as string | undefined)?.trim();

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
    if (googleWeb) {
      cfg.google =
        platform === "ios"
          ? { webClientId: googleWeb, iOSClientId: googleIos, iOSServerClientId: googleWeb, mode: "online" }
          : { webClientId: googleWeb, mode: "online" };
    }
    if (platform === "ios") cfg.apple = { redirectUrl: "" };
    await SocialLogin.initialize(cfg);
    initialized = true;
  }
  return SocialLogin;
}

function formatNativeError(err: any): Error {
  const raw = String(err?.message || err || "");
  if (/USER_CANCELLED|cancel/i.test(raw)) return new Error("Inicio de sesión cancelado");
  if (/NoCredential|no credential|matching credential/i.test(raw)) {
    return new Error("No se encontró una cuenta de Google activa en el teléfono. Agrega tu cuenta en Ajustes > Google e inténtalo de nuevo.");
  }
  if (/Developer console|28444|OAuth is not configured|reauth failed/i.test(raw)) {
    return new Error("No se pudo verificar el acceso con Google en este dispositivo. Intenta de nuevo o entra con correo y contraseña.");
  }
  return new Error(raw || "No se pudo iniciar sesión con Google");
}

/** Native sign-in sheet; returns the ID token that Firebase Auth verifies. */
export async function nativeSignIn(provider: Provider, nonce?: string): Promise<{ idToken: string; name?: string }> {
  const SocialLogin = await plugin();

  if (provider === "apple") {
    const res: any = await SocialLogin.login({
      provider: "apple",
      options: { scopes: ["email", "name"], nonce },
    } as any);
    const r = res?.result ?? {};
    if (!r.idToken) throw new Error("No se pudo iniciar sesión con Apple");
    const name = r.profile?.name || [r.profile?.givenName, r.profile?.familyName].filter(Boolean).join(" ") || undefined;
    return { idToken: r.idToken, name };
  }

  let res: any;
  try {
    res = await SocialLogin.login({
      provider: "google",
      options: { style: "standard", filterByAuthorizedAccounts: false, autoSelectEnabled: false },
    } as any);
  } catch (err: any) {
    const raw = String(err?.message || err || "");
    if (/USER_CANCELLED|cancel/i.test(raw)) throw formatNativeError(err);
    // Fallback to bottom sheet UI on devices where standard Credential Manager dialog returns NoCredential
    if (/NoCredential|no credential|matching credential/i.test(raw)) {
      try {
        res = await SocialLogin.login({
          provider: "google",
          options: { style: "bottom", filterByAuthorizedAccounts: false, autoSelectEnabled: false },
        } as any);
      } catch (err2) {
        throw formatNativeError(err2);
      }
    } else {
      throw formatNativeError(err);
    }
  }

  const r = res?.result ?? {};
  if (!r.idToken) throw new Error("No se pudo obtener el token de Google");
  const name = r.profile?.name || [r.profile?.givenName, r.profile?.familyName].filter(Boolean).join(" ") || undefined;
  return { idToken: r.idToken, name };
}

export const socialLabel: Record<Provider, string> = { google: "Google", apple: "Apple" };
