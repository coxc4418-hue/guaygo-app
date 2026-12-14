import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { Share } from "@capacitor/share";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { StatusBar, Style } from "@capacitor/status-bar";
import { SplashScreen } from "@capacitor/splash-screen";
import { App } from "@capacitor/app";
import { isNative, platform } from "./platform";

// ---------------------------------------------------------------- photos
function pickWithInput(capture: boolean): Promise<Blob | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    if (capture) input.setAttribute("capture", "environment");
    input.onchange = () => resolve(input.files?.[0] ?? null);
    // resolves null if the user cancels (focus returns without a file)
    window.addEventListener("focus", () => setTimeout(() => { if (!input.files?.length) resolve(null); }, 800), { once: true });
    input.click();
  });
}

/**
 * Mission photos come from the camera (that is the game); avatars and chat
 * pictures may come from the gallery too.
 */
export async function takePhoto(mode: "camera" | "any" = "any"): Promise<Blob | null> {
  if (!isNative) {
    const f = await pickWithInput(mode === "camera");
    return f;
  }
  try {
    const photo = await Camera.getPhoto({
      resultType: CameraResultType.Uri,
      source: mode === "camera" ? CameraSource.Camera : CameraSource.Prompt,
      quality: 82,
      width: 1600,
      correctOrientation: true,
      saveToGallery: false,
      promptLabelHeader: "Foto",
      promptLabelPhoto: "Elegir de la galería",
      promptLabelPicture: "Tomar foto",
      promptLabelCancel: "Cancelar",
    });
    if (!photo.webPath) return null;
    return await (await fetch(photo.webPath)).blob();
  } catch (e: any) {
    if (/cancel/i.test(String(e?.message))) return null;
    throw new Error("No se pudo abrir la cámara. Revisa los permisos.");
  }
}

// ---------------------------------------------------------------- feedback
export const haptic = {
  tap: () => isNative && Haptics.impact({ style: ImpactStyle.Light }).catch(() => {}),
  success: () => isNative && Haptics.notification({ type: NotificationType.Success }).catch(() => {}),
  error: () => isNative && Haptics.notification({ type: NotificationType.Error }).catch(() => {}),
};

export async function share(opts: { title: string; text: string; url: string }) {
  if (isNative) return Share.share({ ...opts, dialogTitle: opts.title }).catch(() => {});
  if (navigator.share) return navigator.share(opts).catch(() => {});
  await navigator.clipboard?.writeText(`${opts.text} ${opts.url}`);
  return "copied";
}

// ---------------------------------------------------------------- badge
// No push notifications on the free plan (they need a server); kept as a hook for later.
export async function clearBadge() {}

// ---------------------------------------------------------------- app shell
export async function initNativeShell(goBack: () => boolean) {
  if (!isNative) return;
  await StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  if (platform === "android") {
    await StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
  }
  App.addListener("backButton", () => {
    if (!goBack()) App.minimizeApp();
  });
  setTimeout(() => SplashScreen.hide().catch(() => {}), 150);
}
