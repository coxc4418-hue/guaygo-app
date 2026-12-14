import { useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  Play, Pause, SkipBack, SkipForward, RotateCcw, RotateCw, Repeat, Heart, MessageCircle, Share2,
  X, ChevronUp, Mic2, Music2, SendHorizontal, Trash2, Flag, Headphones, Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { MUSIC_GENRES } from "@shared/game";
import { usePlayer } from "@/lib/player";
import { useLive, useUser, avatarOf } from "@/lib/live";
import { useTrackComments } from "@/lib/hooks";
import { toggleTrackLike, addTrackComment, deleteTrackComment, deleteTrack } from "@/lib/actions";
import { coverGradient, fallbackPeaks, formatTime } from "@/lib/audio";
import { haptic } from "@/lib/native";
import { cn, ago, errMsg } from "@/lib/utils";
import { Avatar, Pill, Sheet } from "./ui";
import { ShareTrackSheet } from "./ShareTrackSheet";
import { ReportSheet } from "./ReportSheet";
import type { Track } from "@/lib/types";

export function genreMeta(genreId?: string) {
  return MUSIC_GENRES.find((g) => g.id === genreId) ?? { id: "otro", label: "Música", emoji: "🎵" };
}

/** Reusable vibrant cover art with optional playing equalizer overlay. */
export function TrackCover({
  track,
  size = 56,
  playing = false,
  spinning = false,
  className,
}: {
  track: Pick<Track, "id" | "title" | "coverUrl" | "genre" | "isOriginal">;
  size?: number;
  playing?: boolean;
  spinning?: boolean;
  className?: string;
}) {
  const g = genreMeta(track.genre);
  return (
    <div
      className={cn("relative shrink-0 overflow-hidden shadow-card select-none grid place-items-center", spinning ? "rounded-full" : "rounded-2xl", className)}
      style={{ width: size, height: size, background: track.coverUrl ? undefined : coverGradient(track.id + track.title) }}
    >
      {track.coverUrl ? (
        <img
          src={track.coverUrl}
          alt={track.title}
          className={cn("size-full object-cover", spinning && playing && "animate-[spin_10s_linear_infinite]")}
        />
      ) : (
        <div className={cn("size-full grid place-items-center text-white relative", spinning && playing && "animate-[spin_10s_linear_infinite]")}>
          <span className="absolute inset-1.5 rounded-full border border-white/20" />
          <span style={{ fontSize: Math.max(16, Math.round(size * 0.42)) }}>{track.isOriginal ? "🎤" : g.emoji}</span>
        </div>
      )}
      {playing && !spinning && (
        <div className="absolute inset-0 bg-ink/40 backdrop-blur-[1px] flex items-end justify-center gap-[3px] pb-2.5">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="w-[3.5px] h-5 rounded-full bg-sun-400 origin-bottom"
              style={{ animation: `eq ${0.55 + i * 0.14}s ease-in-out infinite`, animationDelay: `${i * 0.1}s` }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Interactive 44-bar waveform progress bar. */
export function Waveform({
  peaks,
  progress,
  onSeek,
  compact = false,
}: {
  peaks: number[];
  progress: number;
  onSeek?: (ratio: number) => void;
  compact?: boolean;
}) {
  const clamped = Math.max(0, Math.min(1, progress));
  return (
    <div
      className={cn("flex items-end gap-[2.5px] select-none", compact ? "h-7" : "h-16 cursor-pointer")}
      onClick={(e) => {
        if (!onSeek) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        onSeek(ratio);
      }}
      role={onSeek ? "slider" : undefined}
      aria-label={onSeek ? "Progreso de la canción" : undefined}
      aria-valuenow={onSeek ? Math.round(clamped * 100) : undefined}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {peaks.map((h, i) => {
        const barRatio = (i + 0.5) / peaks.length;
        const active = barRatio <= clamped;
        return (
          <span
            key={i}
            className={cn(
              "flex-1 rounded-full transition-colors duration-150",
              active
                ? "bg-gradient-to-t from-brand-600 to-sun-400"
                : compact ? "bg-brand-100" : "bg-brand-100/90 hover:bg-brand-200",
            )}
            style={{ height: `${Math.max(16, h)}%` }}
          />
        );
      })}
    </div>
  );
}

/** Persistent global mini-player + expandable full-screen Now Playing sheet. */
export function MusicPlayerHost() {
  const { current, queue, playing, loading, time, duration, loop, expanded, error, togglePlay, next, prev, seek, skip, toggleLoop, setExpanded, stop } = usePlayer();
  const [loc] = useLocation();
  const [shareOpen, setShareOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  if (!current) return null;

  const progress = duration > 0 ? Math.min(1, time / duration) : 0;
  const inChat = loc.startsWith("/chat/");

  return (
    <>
      {!expanded && (
        <div
          className={cn(
            "fixed z-40 transition-all animate-[fade-up_0.25s_ease-out]",
            inChat
              ? "left-3 right-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:left-auto md:right-5 md:bottom-5 md:w-[22rem]"
              : "left-3 right-3 bottom-[calc(5.15rem+env(safe-area-inset-bottom))] md:left-auto md:right-5 md:bottom-5 md:w-[23rem]",
          )}
        >
          <div className="bg-white/95 backdrop-blur-xl rounded-[1.5rem] shadow-[0_12px_34px_-10px_rgb(15_27_77/0.28)] border border-white overflow-hidden">
            <div className="flex items-center gap-3 p-2.5 pr-2">
              <button onClick={() => setExpanded(true)} className="tap flex items-center gap-3 flex-1 min-w-0 text-left">
                <TrackCover track={current} size={46} playing={playing} spinning />
                <div className="min-w-0 flex-1">
                  <p className="font-display font-bold text-sm truncate flex items-center gap-1">
                    {current.title}
                    {current.isOriginal && <span className="text-[11px] shrink-0">🎤</span>}
                  </p>
                  <p className="text-xs text-muted truncate">
                    {loading ? "Cargando audio…" : error ? error : `${current.artist} · ${formatTime(time)} / ${formatTime(duration || current.durationSec)}`}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => { haptic.tap(); togglePlay(); }}
                  className="tap size-10 rounded-full bg-brand-600 text-white grid place-items-center shadow-float"
                  aria-label={playing ? "Pausar" : "Reproducir"}
                >
                  {loading ? <Loader2 className="size-4 animate-spin" /> : playing ? <Pause className="size-4" /> : <Play className="size-4 ml-0.5" />}
                </button>
                {queue.length > 1 && (
                  <button onClick={next} className="tap size-9 rounded-full text-brand-700 hover:bg-brand-50 grid place-items-center" aria-label="Siguiente">
                    <SkipForward className="size-4" />
                  </button>
                )}
                <button onClick={() => setExpanded(true)} className="tap size-9 rounded-full text-muted hover:bg-brand-50 grid place-items-center" aria-label="Abrir reproductor">
                  <ChevronUp className="size-5" />
                </button>
                <button onClick={stop} className="tap size-8 rounded-full text-muted hover:bg-red-50 hover:text-red-500 grid place-items-center" aria-label="Cerrar reproductor">
                  <X className="size-4" />
                </button>
              </div>
            </div>
            <div className="h-[3px] w-full bg-brand-50">
              <div className="h-full bg-gradient-to-r from-brand-500 to-sun-400 transition-[width] duration-150" style={{ width: `${progress * 100}%` }} />
            </div>
          </div>
        </div>
      )}

      <Sheet
        open={expanded}
        onClose={() => setExpanded(false)}
        title={
          <span className="flex items-center gap-2 text-base">
            <Music2 className="size-5 text-brand-600" /> Reproduciendo
          </span>
        }
        full
      >
        <ExpandedPlayerBody
          track={current}
          queueLen={queue.length}
          playing={playing}
          loading={loading}
          time={time}
          duration={duration || current.durationSec || 0}
          loop={loop}
          error={error}
          onTogglePlay={togglePlay}
          onNext={next}
          onPrev={prev}
          onSeek={seek}
          onSkip={skip}
          onToggleLoop={toggleLoop}
          onShare={() => setShareOpen(true)}
          onReport={() => setReportOpen(true)}
          onClose={() => setExpanded(false)}
        />
      </Sheet>

      <ShareTrackSheet track={shareOpen ? current : null} onClose={() => setShareOpen(false)} />
      <ReportSheet open={reportOpen} onClose={() => setReportOpen(false)} targetType="track" targetId={current.id} />
    </>
  );
}

function ExpandedPlayerBody({
  track,
  queueLen,
  playing,
  loading,
  time,
  duration,
  loop,
  error,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onSkip,
  onToggleLoop,
  onShare,
  onReport,
  onClose,
}: {
  track: Track;
  queueLen: number;
  playing: boolean;
  loading: boolean;
  time: number;
  duration: number;
  loop: boolean;
  error: string | null;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (s: number) => void;
  onSkip: (d: number) => void;
  onToggleLoop: () => void;
  onShare: () => void;
  onReport: () => void;
  onClose: () => void;
}) {
  const uid = useLive((s) => s.uid);
  const isAdmin = useLive((s) => s.isAdmin);
  const uploader = useUser(track.uploadedBy);
  const { comments, authors } = useTrackComments(track.id);
  const [commentText, setCommentText] = useState("");
  const [sendingComment, setSendingComment] = useState(false);

  const peaks = useMemo(
    () => (track.peaks && track.peaks.length >= 16 ? track.peaks : fallbackPeaks(track.id + track.title)),
    [track.id, track.title, track.peaks],
  );
  const likes = track.likes ?? [];
  const liked = !!uid && likes.includes(uid);
  const likeCount = track.likeCount ?? likes.length;
  const g = genreMeta(track.genre);
  const canDelete = isAdmin || (!!uid && track.uploadedBy === uid);
  const progress = duration > 0 ? time / duration : 0;

  async function onLike() {
    haptic.tap();
    try {
      await toggleTrackLike(track.id);
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  async function onSendComment() {
    if (!commentText.trim()) return;
    setSendingComment(true);
    try {
      await addTrackComment(track, commentText);
      setCommentText("");
      haptic.tap();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSendingComment(false);
    }
  }

  async function onRemoveTrack() {
    if (!confirm(`¿Eliminar "${track.title}" de GuayGo Música?`)) return;
    try {
      await deleteTrack(track);
      toast.success("Canción eliminada");
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  return (
    <div className="space-y-5 pb-4">
      {/* Cover hero */}
      <div className="flex flex-col items-center text-center pt-1">
        <div className="relative">
          <div className={cn("absolute -inset-3 rounded-[2.25rem] bg-gradient-to-tr from-brand-500/30 via-sun-400/30 to-brand-600/30 blur-xl transition-opacity", playing ? "opacity-100" : "opacity-40")} />
          <TrackCover track={track} size={208} className="relative rounded-[2rem] ring-4 ring-white shadow-2xl" />
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1.5 mt-4">
          {track.isOriginal && (
            <Pill className="bg-sun-300/40 text-sun-600">
              <Mic2 className="size-3.5" /> Tema propio
            </Pill>
          )}
          <Pill className="bg-brand-50 text-brand-700">{g.emoji} {g.label}</Pill>
          <Pill className="bg-slate-100 text-muted">
            <Headphones className="size-3" /> {track.plays ?? 0}
          </Pill>
        </div>

        <h2 className="font-display font-extrabold text-2xl mt-2.5 leading-tight px-2">{track.title}</h2>
        <p className="text-muted font-semibold">{track.artist}</p>

        {uploader && (
          <Link
            href={uploader.id === uid ? "/perfil" : `/u/${uploader.id}`}
            onClick={onClose}
            className="tap inline-flex items-center gap-2 mt-2.5 px-3 py-1.5 rounded-full bg-white shadow-card text-xs font-semibold text-ink"
          >
            <Avatar src={avatarOf(uploader)} name={uploader.username} size={22} />
            <span>Subido por {uploader.id === uid ? "ti" : uploader.username}</span>
          </Link>
        )}

        {track.description && (
          <p className="text-sm text-muted mt-3 bg-white rounded-2xl px-4 py-2.5 shadow-card max-w-sm whitespace-pre-wrap">
            {track.description}
          </p>
        )}
      </div>

      {/* Interactive Waveform */}
      <div className="card p-4 space-y-2">
        <Waveform peaks={peaks} progress={progress} onSeek={(r) => onSeek(r * duration)} />
        <div className="flex items-center justify-between text-xs font-mono text-muted">
          <span>{formatTime(time)}</span>
          <span>{error ? <span className="text-red-500 font-sans">{error}</span> : formatTime(duration)}</span>
        </div>

        {/* Main transport controls */}
        <div className="flex items-center justify-between pt-2">
          <button
            onClick={onToggleLoop}
            className={cn("tap size-10 rounded-full grid place-items-center", loop ? "bg-brand-50 text-brand-600" : "text-muted")}
            aria-label="Repetir"
          >
            <Repeat className="size-5" />
          </button>
          <button onClick={() => onSkip(-10)} className="tap size-10 rounded-full text-ink hover:bg-brand-50 grid place-items-center" aria-label="Retroceder 10 segundos">
            <RotateCcw className="size-5" />
          </button>
          <button onClick={onPrev} disabled={queueLen <= 1 && time < 3} className="tap size-11 rounded-full text-ink hover:bg-brand-50 grid place-items-center disabled:opacity-40" aria-label="Anterior">
            <SkipBack className="size-6 fill-current" />
          </button>
          <button
            onClick={() => { haptic.tap(); onTogglePlay(); }}
            className="tap size-16 rounded-full bg-gradient-to-b from-brand-500 to-brand-700 text-white shadow-float grid place-items-center"
            aria-label={playing ? "Pausar" : "Reproducir"}
          >
            {loading ? <Loader2 className="size-7 animate-spin" /> : playing ? <Pause className="size-7 fill-current" /> : <Play className="size-7 fill-current ml-1" />}
          </button>
          <button onClick={onNext} disabled={queueLen <= 1} className="tap size-11 rounded-full text-ink hover:bg-brand-50 grid place-items-center disabled:opacity-40" aria-label="Siguiente">
            <SkipForward className="size-6 fill-current" />
          </button>
          <button onClick={() => onSkip(10)} className="tap size-10 rounded-full text-ink hover:bg-brand-50 grid place-items-center" aria-label="Avanzar 10 segundos">
            <RotateCw className="size-5" />
          </button>
          <button onClick={onShare} className="tap size-10 rounded-full text-brand-600 hover:bg-brand-50 grid place-items-center" aria-label="Compartir">
            <Share2 className="size-5" />
          </button>
        </div>
      </div>

      {/* Social action row */}
      <div className="grid grid-cols-3 gap-2">
        <button
          onClick={onLike}
          className={cn(
            "tap card py-3 px-2 flex items-center justify-center gap-1.5 text-sm font-bold transition",
            liked ? "bg-rose-50 text-rose-600" : "text-ink",
          )}
        >
          <Heart className={cn("size-4", liked && "fill-rose-500 text-rose-500")} /> {likeCount}
        </button>
        <button
          onClick={onShare}
          className="tap card py-3 px-2 flex items-center justify-center gap-1.5 text-sm font-bold text-brand-700"
        >
          <Share2 className="size-4" /> Compartir
        </button>
        {canDelete ? (
          <button onClick={onRemoveTrack} className="tap card py-3 px-2 flex items-center justify-center gap-1.5 text-sm font-bold text-red-600">
            <Trash2 className="size-4" /> Eliminar
          </button>
        ) : (
          <button onClick={onReport} className="tap card py-3 px-2 flex items-center justify-center gap-1.5 text-sm font-bold text-muted">
            <Flag className="size-4" /> Reportar
          </button>
        )}
      </div>

      {/* Live comments section */}
      <div className="card p-4 space-y-3">
        <p className="font-display font-bold flex items-center gap-2">
          <MessageCircle className="size-4 text-brand-600" /> Comentarios ({comments.length})
        </p>

        <div className="flex items-center gap-2">
          <input
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") onSendComment(); }}
            maxLength={300}
            placeholder="Deja un comentario al artista…"
            className="flex-1 h-11 px-4 rounded-2xl bg-canvas border border-line outline-none focus:border-brand-400 text-sm"
          />
          <button
            onClick={onSendComment}
            disabled={sendingComment || !commentText.trim()}
            className="tap size-11 rounded-2xl bg-brand-600 text-white grid place-items-center disabled:opacity-40 shrink-0"
            aria-label="Comentar"
          >
            <SendHorizontal className="size-4" />
          </button>
        </div>

        {comments.length === 0 ? (
          <p className="text-xs text-muted text-center py-3">Sé el primero en opinar sobre este tema 🔥</p>
        ) : (
          <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
            {comments.map((c) => {
              const author = authors[c.userId];
              const canDel = isAdmin || c.userId === uid || track.uploadedBy === uid;
              return (
                <div key={c.id} className="flex items-start gap-2.5">
                  <Link href={c.userId === uid ? "/perfil" : `/u/${c.userId}`} onClick={onClose}>
                    <Avatar src={avatarOf(author)} name={author?.username} size={32} />
                  </Link>
                  <div className="flex-1 min-w-0 bg-canvas rounded-2xl px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-xs truncate">{c.userId === uid ? "Tú" : author?.username ?? "Usuario"}</span>
                      <span className="text-[10px] text-muted shrink-0">{ago(c.at)}</span>
                    </div>
                    <p className="text-sm leading-snug mt-0.5 break-words">{c.text}</p>
                  </div>
                  {canDel && (
                    <button
                      onClick={() => deleteTrackComment(track.id, c.id).catch((e) => toast.error(errMsg(e)))}
                      className="text-muted hover:text-red-500 p-1.5"
                      aria-label="Borrar comentario"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
