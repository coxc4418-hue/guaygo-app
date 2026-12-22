// Global persistent music player store — keeps playing seamlessly across all screens.
import { create } from "zustand";
import { resolveTrackAudio, claimAudioFocus, releaseAudioFocus } from "./audio";
import { recordTrackPlay } from "./actions";
import type { Track } from "./types";

type PlayerState = {
  current: Track | null;
  queue: Track[];
  playing: boolean;
  loading: boolean;
  time: number;
  duration: number;
  loop: boolean;
  expanded: boolean;
  error: string | null;
  playTrack: (track: Track, queue?: Track[]) => Promise<void>;
  togglePlay: () => Promise<void>;
  pause: () => void;
  seek: (sec: number) => void;
  skip: (delta: number) => void;
  next: () => void;
  prev: () => void;
  toggleLoop: () => void;
  setExpanded: (v: boolean) => void;
  stop: () => void;
  syncTracks: (tracks: Track[]) => void;
};

let audioEl: HTMLAudioElement | null = null;
let loadSeq = 0;
const playedThisSession = new Set<string>();

function ensureAudio() {
  if (audioEl) return audioEl;
  const a = new Audio();
  a.preload = "auto";
  a.addEventListener("timeupdate", () => {
    usePlayer.setState({ time: a.currentTime || 0 });
  });
  a.addEventListener("loadedmetadata", () => {
    if (Number.isFinite(a.duration) && a.duration > 0) {
      usePlayer.setState({ duration: a.duration });
    }
  });
  a.addEventListener("play", () => usePlayer.setState({ playing: true, loading: false }));
  a.addEventListener("pause", () => usePlayer.setState({ playing: false }));
  a.addEventListener("ended", () => {
    const st = usePlayer.getState();
    if (st.loop) {
      a.currentTime = 0;
      a.play().catch(() => {});
      return;
    }
    if (st.queue.length > 1) {
      st.next();
    } else {
      usePlayer.setState({ playing: false, time: 0 });
    }
  });
  a.addEventListener("error", () => {
    usePlayer.setState({ loading: false, playing: false, error: "No se pudo reproducir el audio" });
  });
  audioEl = a;
  return a;
}

function updateMediaSession(track: Track | null) {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  if (!track) {
    navigator.mediaSession.metadata = null;
    return;
  }
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: "GuayGo Música",
      artwork: track.coverUrl ? [{ src: track.coverUrl, sizes: "256x256", type: "image/webp" }] : [],
    });
    navigator.mediaSession.setActionHandler("play", () => usePlayer.getState().togglePlay());
    navigator.mediaSession.setActionHandler("pause", () => usePlayer.getState().pause());
    navigator.mediaSession.setActionHandler("nexttrack", () => usePlayer.getState().next());
    navigator.mediaSession.setActionHandler("previoustrack", () => usePlayer.getState().prev());
  } catch {
    // MediaSession not supported in some WebViews
  }
}

export const usePlayer = create<PlayerState>((set, get) => ({
  current: null,
  queue: [],
  playing: false,
  loading: false,
  time: 0,
  duration: 0,
  loop: false,
  expanded: false,
  error: null,

  async playTrack(track, queue) {
    const a = ensureAudio();
    const cur = get().current;
    const nextQueue = queue && queue.length ? queue : get().queue.some((t) => t.id === track.id) ? get().queue : [track];

    // If tapping the currently loaded track, just toggle play/pause
    if (cur?.id === track.id && a.src && !get().error) {
      set({ queue: nextQueue });
      if (a.paused) {
        claimAudioFocus("player", () => get().pause());
        await a.play().catch(() => {});
      } else {
        a.pause();
      }
      return;
    }

    const seq = ++loadSeq;
    claimAudioFocus("player", () => get().pause());
    a.pause();
    set({
      current: track,
      queue: nextQueue,
      loading: true,
      playing: false,
      time: 0,
      duration: track.durationSec || 0,
      error: null,
    });
    updateMediaSession(track);

    try {
      const src = await resolveTrackAudio(track);
      if (seq !== loadSeq) return;
      claimAudioFocus("player", () => get().pause());
      a.src = src;
      a.currentTime = 0;
      await a.play();
      if (seq !== loadSeq) {
        a.pause();
        return;
      }
      if (!playedThisSession.has(track.id)) {
        playedThisSession.add(track.id);
        recordTrackPlay(track.id).catch(() => {});
      }
    } catch (e: any) {
      if (seq !== loadSeq) return;
      set({ loading: false, playing: false, error: e?.message || "No se pudo reproducir el tema" });
    }
  },

  async togglePlay() {
    const st = get();
    if (!st.current) return;
    const a = ensureAudio();
    if (!a.src || st.error) return st.playTrack(st.current, st.queue);
    if (a.paused) {
      claimAudioFocus("player", () => get().pause());
      await a.play().catch(() => {});
    } else {
      a.pause();
    }
  },

  pause() {
    loadSeq++;
    audioEl?.pause();
    set({ playing: false, loading: false });
  },

  seek(sec) {
    const a = ensureAudio();
    const dur = get().duration || (Number.isFinite(a.duration) ? a.duration : 0);
    const clamped = Math.max(0, Math.min(dur || sec, sec));
    if (a.readyState >= 1) {
      try { a.currentTime = clamped; } catch { /* ignore */ }
    }
    set({ time: clamped });
  },

  skip(delta) {
    get().seek(get().time + delta);
  },

  next() {
    const { current, queue } = get();
    if (!current || queue.length <= 1) return;
    const idx = queue.findIndex((t) => t.id === current.id);
    const target = queue[(idx + 1) % queue.length];
    if (target) get().playTrack(target, queue);
  },

  prev() {
    const { current, queue, time } = get();
    if (!current) return;
    if (time > 3) {
      get().seek(0);
      return;
    }
    if (queue.length <= 1) {
      get().seek(0);
      return;
    }
    const idx = queue.findIndex((t) => t.id === current.id);
    const target = queue[(idx - 1 + queue.length) % queue.length];
    if (target) get().playTrack(target, queue);
  },

  toggleLoop() {
    set((s) => ({ loop: !s.loop }));
  },

  setExpanded(v) {
    set({ expanded: v });
  },

  stop() {
    loadSeq++;
    releaseAudioFocus("player");
    if (audioEl) {
      audioEl.pause();
      audioEl.removeAttribute("src");
      audioEl.load();
    }
    updateMediaSession(null);
    set({ current: null, playing: false, loading: false, time: 0, duration: 0, expanded: false, error: null });
  },

  syncTracks(tracks) {
    const cur = get().current;
    if (!cur) return;
    const fresh = tracks.find((t) => t.id === cur.id);
    if (!fresh) {
      get().stop();
      return;
    }
    set((s) => ({
      current: fresh,
      queue: s.queue.map((q) => tracks.find((t) => t.id === q.id) ?? q).filter((q) => tracks.some((t) => t.id === q.id)),
    }));
  },
}));
