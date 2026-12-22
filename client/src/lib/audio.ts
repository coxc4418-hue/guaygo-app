// Client-side audio processing, waveform extraction, chunking and playback resolver
// so songs live cleanly inside Firebase's free Spark plan (Firestore chunks).
import { collection, getDocs } from "firebase/firestore";
import { db } from "./firebase";
import { MAX_TRACK_BYTES, TRACK_CHUNK_BYTES } from "@shared/game";

const WAVEFORM_BARS = 44;

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const s = Math.floor(seconds);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

/** Deterministic organic waveform when peaks were not precomputed (e.g. URL tracks). */
export function fallbackPeaks(seed: string, bars = WAVEFORM_BARS): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    h ^= i + 1;
    h = Math.imul(h, 16777619);
    const wave = Math.sin((i / bars) * Math.PI) * 0.45 + 0.55;
    const rnd = ((h >>> 0) % 100) / 100;
    out.push(Math.round(18 + (wave * 0.6 + rnd * 0.4) * 78));
  }
  return out;
}

const COVER_GRADIENTS = [
  "linear-gradient(135deg, #2f5bf5 0%, #18309c 55%, #0f1b4d 100%)",
  "linear-gradient(135deg, #2f5bf5 0%, #5f84fb 45%, #ffc629 100%)",
  "linear-gradient(135deg, #1838c4 0%, #7c3aed 55%, #ec4899 100%)",
  "linear-gradient(135deg, #0f1b4d 0%, #1d47e6 55%, #38bdf8 100%)",
  "linear-gradient(135deg, #f5b100 0%, #2f5bf5 60%, #0f1b4d 100%)",
  "linear-gradient(135deg, #1d47e6 0%, #059669 65%, #0f1b4d 100%)",
];

export function coverGradient(seed: string): string {
  let sum = 0;
  for (let i = 0; i < seed.length; i++) sum = (sum * 31 + seed.charCodeAt(i)) >>> 0;
  return COVER_GRADIENTS[sum % COVER_GRADIENTS.length];
}

function durationFromElement(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const a = new Audio();
    const done = (v: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(v) && v > 0 ? Math.round(v) : 30);
    };
    a.preload = "metadata";
    a.onloadedmetadata = () => {
      if (a.duration === Infinity) {
        a.currentTime = 1e6;
        a.ontimeupdate = () => {
          a.ontimeupdate = null;
          done(a.duration);
        };
      } else {
        done(a.duration);
      }
    };
    a.onerror = () => done(30);
    a.src = url;
  });
}

/** Extracts real duration (seconds) and 44 normalized waveform peaks (14..100). */
export async function analyzeAudio(blob: Blob, seed = "track"): Promise<{ durationSec: number; peaks: number[] }> {
  const buf = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (AudioCtx) {
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(buf.slice(0));
      const ch = decoded.getChannelData(0);
      const step = Math.max(1, Math.floor(ch.length / WAVEFORM_BARS));
      const raw: number[] = [];
      let max = 0.001;
      for (let i = 0; i < WAVEFORM_BARS; i++) {
        const start = i * step;
        const end = Math.min(ch.length, start + step);
        let sum = 0;
        const stride = Math.max(1, Math.floor((end - start) / 400));
        let count = 0;
        for (let j = start; j < end; j += stride) {
          sum += Math.abs(ch[j]);
          count++;
        }
        const avg = count ? sum / count : 0;
        raw.push(avg);
        if (avg > max) max = avg;
      }
      const peaks = raw.map((v) => Math.max(14, Math.min(100, Math.round((v / max) * 96))));
      const durationSec = Math.max(1, Math.min(900, Math.round(decoded.duration)));
      return { durationSec, peaks };
    } catch {
      // Fallback for codecs WebAudio cannot decode on some mobile WebViews
    } finally {
      ctx.close().catch(() => {});
    }
  }
  const durationSec = Math.max(1, Math.min(900, await durationFromElement(blob)));
  return { durationSec, peaks: fallbackPeaks(seed) };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Splits an audio Blob into Firestore-safe base64 chunks (≤ 10 MB total). */
export async function sliceAudioToChunks(blob: Blob): Promise<{ chunks: string[]; mimeType: string }> {
  if (blob.size <= 0) throw new Error("El archivo de audio está vacío");
  if (blob.size > MAX_TRACK_BYTES) {
    throw new Error(`El archivo pesa ${(blob.size / (1024 * 1024)).toFixed(1)} MB. El máximo permitido es 10 MB.`);
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += TRACK_CHUNK_BYTES) {
    chunks.push(bytesToBase64(bytes.subarray(offset, offset + TRACK_CHUNK_BYTES)));
  }
  const mimeType = (blob.type || "audio/mpeg").split(";")[0].slice(0, 60);
  return { chunks, mimeType };
}

// ---------------------------------------------------------------- playback resolver + cache
const urlCache = new Map<string, string>();
const inFlight = new Map<string, Promise<string>>();

export function getCachedTrackAudio(trackId: string): string | undefined {
  return urlCache.get(trackId);
}

/** Resolves any Track (URL or Firestore chunks) into a playable audio src URL. */
export async function resolveTrackAudio(track: {
  id: string;
  url?: string;
  source?: "chunks" | "url";
  mimeType?: string | null;
}): Promise<string> {
  if (track.source !== "chunks" && track.url) return track.url;
  const cached = urlCache.get(track.id);
  if (cached) return cached;
  const existing = inFlight.get(track.id);
  if (existing) return existing;

  const job = (async () => {
    const snap = await getDocs(collection(db, "tracks", track.id, "chunks"));
    if (snap.empty) throw new Error("El audio de esta canción no está disponible");
    const ordered = snap.docs
      .map((d) => ({ i: Number(d.data().i ?? 0), data: String(d.data().data ?? "") }))
      .sort((a, b) => a.i - b.i);
    const parts = ordered.map((c) => base64ToBytes(c.data));
    const total = parts.reduce((acc, p) => acc + p.length, 0);
    const merged = new Uint8Array(total);
    let pos = 0;
    for (const p of parts) {
      merged.set(p, pos);
      pos += p.length;
    }
    const blob = new Blob([merged], { type: track.mimeType || "audio/mpeg" });
    const objectUrl = URL.createObjectURL(blob);
    urlCache.set(track.id, objectUrl);
    return objectUrl;
  })();

  inFlight.set(track.id, job);
  try {
    return await job;
  } finally {
    inFlight.delete(track.id);
  }
}

export function clearTrackAudioCache(trackId: string) {
  const u = urlCache.get(trackId);
  if (u) {
    URL.revokeObjectURL(u);
    urlCache.delete(trackId);
  }
}

// ---------------------------------------------------------------- global audio focus & safe playback
type AudioOwner = "player" | "mission" | "story" | "upload";
const focusStoppers = new Map<AudioOwner, () => void>();

/** Ensures only ONE audio source plays anywhere in the app at any instant. */
export function claimAudioFocus(owner: AudioOwner, stopSelf: () => void) {
  for (const [k, stop] of focusStoppers) {
    if (k !== owner) {
      try { stop(); } catch { /* ignore */ }
    }
  }
  focusStoppers.set(owner, stopSelf);
}

export function releaseAudioFocus(owner: AudioOwner) {
  focusStoppers.delete(owner);
}

export function stopAllAudio(except?: AudioOwner) {
  for (const [k, stop] of focusStoppers) {
    if (k !== except) {
      try { stop(); } catch { /* ignore */ }
    }
  }
}

/** Fully stops and releases an HTMLAudioElement so mobile WebViews never leak zombie playback. */
export function destroyAudio(a: HTMLAudioElement | null | undefined) {
  if (!a) return;
  try {
    a.ontimeupdate = null;
    a.onended = null;
    a.onloadedmetadata = null;
    a.oncanplay = null;
    a.onerror = null;
    a.pause();
    a.removeAttribute("src");
    a.load();
  } catch {
    /* ignore */
  }
}

/**
 * Loads `src` into `a`, waits for metadata before seeking to `startSec`
 * (fixes Android WebView / Safari ignoring `currentTime` before `loadedmetadata`),
 * and starts playback only if `isAlive()` is still true.
 */
export async function seekAndPlay(
  a: HTMLAudioElement,
  src: string,
  startSec: number,
  isAlive: () => boolean,
  onDuration?: (dur: number) => void,
): Promise<void> {
  const safeStart = Math.max(0, Number.isFinite(startSec) ? startSec : 0);
  a.preload = "auto";
  a.src = src;

  await new Promise<void>((resolve, reject) => {
    if (!isAlive()) return resolve();
    if (a.readyState >= 1) return resolve();
    const cleanup = () => {
      a.removeEventListener("loadedmetadata", onReady);
      a.removeEventListener("canplay", onReady);
      a.removeEventListener("error", onErr);
      clearTimeout(timer);
    };
    const onReady = () => { cleanup(); resolve(); };
    const onErr = () => { cleanup(); reject(new Error("No se pudo cargar el audio")); };
    const timer = setTimeout(() => { cleanup(); resolve(); }, 6000);
    a.addEventListener("loadedmetadata", onReady, { once: true });
    a.addEventListener("canplay", onReady, { once: true });
    a.addEventListener("error", onErr, { once: true });
    try { a.load(); } catch { /* ignore */ }
  });

  if (!isAlive()) {
    destroyAudio(a);
    return;
  }

  const dur = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : 0;
  if (dur > 0 && onDuration) onDuration(dur);
  const clamped = dur > 0 ? Math.min(safeStart, Math.max(0, dur - 0.5)) : safeStart;
  if (clamped > 0) {
    try { a.currentTime = clamped; } catch { /* ignore */ }
  }
  if (!isAlive()) {
    destroyAudio(a);
    return;
  }
  await a.play();
  if (!isAlive()) {
    destroyAudio(a);
  }
}
