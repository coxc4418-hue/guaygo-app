import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { useLocation } from "wouter";
import { X, Check, ThumbsDown, Music2, Flag, Volume2, VolumeX, Clock } from "lucide-react";
import { toast } from "sonner";
import { useStories } from "@/lib/selectors";
import { vote, loadPhoto } from "@/lib/actions";
import { resolveTrackAudio, claimAudioFocus, releaseAudioFocus, destroyAudio, seekAndPlay } from "@/lib/audio";
import { haptic } from "@/lib/native";
import { cn, ago, errMsg } from "@/lib/utils";
import { STORY_SECONDS } from "@shared/game";
import { Avatar } from "./ui";
import { ReportSheet } from "./ReportSheet";
import type { StoryUser } from "@/lib/types";

type ViewerState = { userId: string | null; open: (userId: string) => void; close: () => void };
export const useStoryViewer = create<ViewerState>((set) => ({
  userId: null,
  open: (userId) => set({ userId }),
  close: () => set({ userId: null }),
}));

const photoCache = new Map<string, string>();
const HOLD_THRESHOLD_MS = 230;

export function StoryViewerHost() {
  const userId = useStoryViewer((s) => s.userId);
  const data = useStories();
  if (!userId || !data.users.length) return null;
  return <Viewer key={userId} users={data.users} startUserId={userId} needed={data.votesNeeded} />;
}

function Viewer({ users, startUserId, needed }: { users: StoryUser[]; startUserId: string; needed: number }) {
  const close = useStoryViewer((s) => s.close);
  const [, navigate] = useLocation();
  // Keep the order fixed while open so votes don't reshuffle the list
  const order = useMemo(() => users.map((u) => u.userId), [startUserId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ui, setUi] = useState(() => Math.max(0, order.indexOf(startUserId)));
  const user = users.find((u) => u.userId === order[ui]);
  const firstUnseen = (u?: StoryUser) => Math.max(0, u?.stories.findIndex((s) => s.status === "pending" && s.myVote === null && !u.isMe) ?? 0);
  const [si, setSi] = useState(() => firstUnseen(user));
  const safeSi = user ? Math.max(0, Math.min(si, user.stories.length - 1)) : 0;
  const story = user?.stories[safeSi];
  const [full, setFull] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [docHidden, setDocHidden] = useState(() => typeof document !== "undefined" && document.hidden);
  const [muted, setMuted] = useState(false);
  const [voting, setVoting] = useState(false);
  const [reporting, setReporting] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioSeqRef = useRef(0);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const progressRef = useRef(0);
  const currentStoryIdRef = useRef<string | null>(null);
  const holdStartRef = useRef<number | null>(null);
  const voteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopStoryAudio = useCallback(() => {
    audioSeqRef.current++;
    if (audioRef.current) {
      destroyAudio(audioRef.current);
      audioRef.current = null;
    }
    releaseAudioFocus("story");
  }, []);

  const clearVoteTimer = useCallback(() => {
    if (voteTimerRef.current) {
      clearTimeout(voteTimerRef.current);
      voteTimerRef.current = null;
    }
  }, []);

  const next = useCallback(() => {
    clearVoteTimer();
    if (!user) {
      // Find next existing user in order, or close
      for (let idx = ui + 1; idx < order.length; idx++) {
        const nu = users.find((u) => u.userId === order[idx]);
        if (nu && nu.stories.length > 0) {
          setUi(idx);
          setSi(firstUnseen(nu));
          return;
        }
      }
      return close();
    }
    if (safeSi < user.stories.length - 1) {
      setSi(safeSi + 1);
      return;
    }
    for (let idx = ui + 1; idx < order.length; idx++) {
      const nu = users.find((u) => u.userId === order[idx]);
      if (nu && nu.stories.length > 0) {
        setUi(idx);
        setSi(firstUnseen(nu));
        return;
      }
    }
    close();
  }, [safeSi, ui, user, users, order, close, clearVoteTimer]);

  const prev = useCallback(() => {
    clearVoteTimer();
    if (safeSi > 0) {
      setSi(safeSi - 1);
      return;
    }
    for (let idx = ui - 1; idx >= 0; idx--) {
      const pu = users.find((u) => u.userId === order[idx]);
      if (pu && pu.stories.length > 0) {
        setUi(idx);
        setSi(pu.stories.length - 1);
        return;
      }
    }
    // Already at the very first story: restart its progress cleanly
    progressRef.current = 0;
    setProgress(0);
    if (audioRef.current && story?.track) {
      try { audioRef.current.currentTime = story.track.start || 0; } catch { /* ignore */ }
    }
  }, [safeSi, ui, users, order, story?.track, clearVoteTimer]);

  const nextRef = useRef(next);
  nextRef.current = next;
  const prevRef = useRef(prev);
  prevRef.current = prev;

  // If the current user disappeared (e.g. story deleted/expired), advance or close cleanly
  useEffect(() => {
    if (!user || !story) {
      nextRef.current();
    }
  }, [user, story]);

  // Body scroll lock & visibility listener (mounted ONCE, never 60fps!)
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onVis = () => setDocHidden(document.hidden);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") nextRef.current();
      else if (e.key === "ArrowLeft") prevRef.current();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("keydown", onKey);
      clearVoteTimer();
      stopStoryAudio();
    };
  }, [close, clearVoteTimer, stopStoryAudio]);

  // Full-size photo loader (thumbnail shows meanwhile)
  useEffect(() => {
    if (!story) return;
    const cached = photoCache.get(story.id);
    setFull(cached ?? null);
    if (cached) return;
    let alive = true;
    loadPhoto(story.leagueId, story.id)
      .then((p) => {
        if (p) {
          photoCache.set(story.id, p);
          if (alive) setFull(p);
        }
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [story?.id, story?.leagueId]);

  // Progress timer: synchronously reset progressRef when story changes so it NEVER skips Story 2!
  const effectivePaused = paused || reporting || voting || docHidden;
  useEffect(() => {
    if (!story) return;
    if (currentStoryIdRef.current !== story.id) {
      currentStoryIdRef.current = story.id;
      progressRef.current = 0;
      setProgress(0);
    }
    if (effectivePaused) return;
    const durationMs = STORY_SECONDS * 1000;
    const started = performance.now() - progressRef.current * durationMs;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.max(0, (t - started) / durationMs);
      if (p >= 1) {
        progressRef.current = 1;
        setProgress(1);
        nextRef.current();
        return;
      }
      progressRef.current = p;
      setProgress(p);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [story?.id, effectivePaused]);

  // Story music playback: exclusive focus, async cancellation token, safe seek after metadata
  useEffect(() => {
    stopStoryAudio();
    if (!story?.track) return;
    const seq = ++audioSeqRef.current;
    claimAudioFocus("story", stopStoryAudio);
    const startSec = story.track.start || 0;

    resolveTrackAudio(story.track)
      .then(async (src) => {
        if (seq !== audioSeqRef.current) return;
        const a = new Audio();
        a.muted = mutedRef.current;
        a.loop = false;
        audioRef.current = a;
        await seekAndPlay(a, src, startSec, () => seq === audioSeqRef.current);
        if (seq === audioSeqRef.current && (paused || reporting || docHidden)) {
          a.pause();
        }
      })
      .catch(() => {});

    return () => {
      stopStoryAudio();
    };
  }, [story?.id, stopStoryAudio]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync mute & pause state to active story audio
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    a.muted = muted;
    if (paused || reporting || docHidden) {
      a.pause();
    } else if (a.paused && a.src) {
      a.play().catch(() => {});
    }
  }, [muted, paused, reporting, docHidden]);

  if (!user || !story) return null;
  const canVote = !user.isMe && story.status === "pending" && story.myVote === null && !story.expired;

  async function cast(isValid: boolean) {
    if (!story || voting) return;
    setVoting(true);
    haptic.tap();
    try {
      const r = await vote(story, isValid);
      if (r.status === "valid") toast.success(`¡Foto validada! ${user!.username} gana ${r.points} pts`);
      else if (r.status === "invalid") toast("Foto rechazada por la liga");
      haptic.success();
      clearVoteTimer();
      voteTimerRef.current = setTimeout(() => nextRef.current(), 450);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setVoting(false);
    }
  }

  function onZoneDown() {
    holdStartRef.current = performance.now();
    setPaused(true);
  }

  function onZoneUp(dir: "prev" | "next") {
    const startedAt = holdStartRef.current;
    holdStartRef.current = null;
    setPaused(false);
    if (startedAt !== null && performance.now() - startedAt < HOLD_THRESHOLD_MS) {
      if (dir === "prev") prev();
      else next();
    }
  }

  function onZoneCancel() {
    holdStartRef.current = null;
    setPaused(false);
  }

  const chip = story.expired
    ? { label: "Expirada", cls: "bg-slate-500 text-white" }
    : {
        pending: { label: `Validando · ${story.yes}/${needed} votos`, cls: "bg-sun-400 text-ink" },
        valid: { label: "Validada ✓", cls: "bg-emerald-500 text-white" },
        invalid: { label: "Rechazada", cls: "bg-red-500 text-white" },
      }[story.status];

  return createPortal(
    <div className="fixed inset-0 z-[70] bg-black flex items-center justify-center select-none">
      <div className="relative w-full h-full md:max-w-[440px] md:h-[92vh] md:rounded-3xl overflow-hidden bg-black">
        <img key={story.id} src={full ?? story.thumb} alt={story.title} className={cn("absolute inset-0 size-full object-contain transition", !full && "blur-sm scale-105")} draggable={false} />
        <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/70 to-transparent pointer-events-none" />
        <div className="absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none" />

        <button
          type="button"
          aria-label="Anterior"
          className="absolute left-0 top-24 bottom-48 w-1/3 touch-manipulation"
          onPointerDown={onZoneDown}
          onPointerUp={() => onZoneUp("prev")}
          onPointerCancel={onZoneCancel}
          onPointerLeave={onZoneCancel}
        />
        <button
          type="button"
          aria-label="Siguiente"
          className="absolute right-0 top-24 bottom-48 w-2/3 touch-manipulation"
          onPointerDown={onZoneDown}
          onPointerUp={() => onZoneUp("next")}
          onPointerCancel={onZoneCancel}
          onPointerLeave={onZoneCancel}
        />

        <div className="absolute inset-x-0 top-0 pt-[max(0.75rem,env(safe-area-inset-top))] px-3">
          <div className="flex gap-1">
            {user.stories.map((s, i) => (
              <div key={s.id} className="h-[3px] flex-1 rounded-full bg-white/30 overflow-hidden">
                <div className="h-full bg-white" style={{ width: `${i < safeSi ? 100 : i === safeSi ? progress * 100 : 0}%` }} />
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2.5 mt-3">
            <button type="button" className="flex items-center gap-2.5 min-w-0" onClick={() => { close(); navigate(user.isMe ? "/perfil" : `/u/${user.userId}`); }}>
              <Avatar src={user.avatarUrl} name={user.username} size={38} />
              <div className="text-left min-w-0">
                <p className="text-white font-semibold text-sm truncate">{user.isMe ? "Tú" : user.username}</p>
                <p className="text-white/70 text-xs">{ago(story.createdAt)}</p>
              </div>
            </button>
            <div className="ml-auto flex items-center gap-1">
              {story.track && <button type="button" onClick={() => setMuted((m) => !m)} className="size-10 grid place-items-center text-white" aria-label={muted ? "Activar sonido" : "Silenciar"}>{muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}</button>}
              {!user.isMe && <button type="button" onClick={() => setReporting(true)} className="size-10 grid place-items-center text-white/90" aria-label="Reportar"><Flag className="size-5" /></button>}
              <button type="button" onClick={close} className="size-10 grid place-items-center text-white" aria-label="Cerrar"><X className="size-6" /></button>
            </div>
          </div>
        </div>

        <div className="absolute inset-x-0 bottom-0 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {story.track && (
            <div className="inline-flex items-center gap-2 bg-white/15 backdrop-blur px-3 py-1.5 rounded-full text-white text-xs mb-3 max-w-full">
              <Music2 className="size-3.5 shrink-0 animate-pulse" />
              <span className="truncate">{story.track.title} · {story.track.artist}</span>
            </div>
          )}
          <span className={cn("inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full mb-2 ml-2", chip.cls)}>
            {story.status === "pending" && !story.expired && <Clock className="size-3.5" />}{chip.label}
          </span>
          <p className="text-white/80 text-xs font-semibold uppercase tracking-wider">Misión · {story.points} pts</p>
          <p className="text-white font-display font-bold text-2xl leading-tight mt-1">{story.emoji} {story.title}</p>
          {story.caption && <p className="text-white/90 mt-1.5">{story.caption}</p>}

          {canVote ? (
            <div className="mt-4">
              <p className="text-white/80 text-sm mb-2">¿La foto cumple la misión?</p>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" disabled={voting} onClick={() => cast(false)} className="tap h-14 rounded-2xl bg-white/15 backdrop-blur text-white font-bold flex items-center justify-center gap-2 border border-white/25">
                  <ThumbsDown className="size-5" /> Falsa
                </button>
                <button type="button" disabled={voting} onClick={() => cast(true)} className="tap h-14 rounded-2xl bg-emerald-500 text-white font-bold flex items-center justify-center gap-2 shadow-lg">
                  <Check className="size-5" strokeWidth={3} /> Verdadera
                </button>
              </div>
            </div>
          ) : story.myVote !== null && !user.isMe ? (
            <p className="mt-3 text-white/80 text-sm">Votaste: <b className="text-white">{story.myVote ? "Verdadera ✓" : "Falsa ✗"}</b></p>
          ) : null}
        </div>
      </div>
      <ReportSheet open={reporting} onClose={() => setReporting(false)} targetType="completion" targetId={`${story.leagueId}/${story.id}`} />
    </div>,
    document.body,
  );
}
