import { useCallback, useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { Camera, Music2, Play, Pause, Send, RotateCcw, MapPin, Check, Users, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { submitMission } from "@/lib/actions";
import { resolveTrackAudio, claimAudioFocus, releaseAudioFocus, destroyAudio, seekAndPlay } from "@/lib/audio";
import { takePhoto, haptic } from "@/lib/native";
import { useTracks } from "@/lib/hooks";
import { cn, errMsg } from "@/lib/utils";
import { Button, Sheet, Pill } from "./ui";
import type { Mission, Track } from "@/lib/types";

type FlowState = { mission: Mission | null; open: (m: Mission) => void; close: () => void };
export const useMissionFlow = create<FlowState>((set) => ({
  mission: null,
  open: (mission) => set({ mission }),
  close: () => set({ mission: null }),
}));

const CLIP = 20;

export function MissionFlowHost() {
  const mission = useMissionFlow((s) => s.mission);
  const close = useMissionFlow((s) => s.close);
  return (
    <Sheet open={!!mission} onClose={close} title={mission?.kind === "daily" ? "Misión" : "Misión especial ⭐"}>
      {mission && <Flow key={mission.id} mission={mission} onDone={close} />}
    </Sheet>
  );
}

function Flow({ mission, onDone }: { mission: Mission; onDone: () => void }) {
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [trackId, setTrackId] = useState<string | null>(null);
  const [start, setStart] = useState(0);
  const [realDuration, setRealDuration] = useState<number>(0);
  const [playPos, setPlayPos] = useState<number>(0);
  const [playing, setPlaying] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [sending, setSending] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playSeqRef = useRef(0);
  const wasPlayingBeforeScrub = useRef(false);
  const tracks = useTracks();
  const track = tracks.find((t) => t.id === trackId);

  const stopAudio = useCallback(() => {
    playSeqRef.current++;
    if (audioRef.current) {
      destroyAudio(audioRef.current);
      audioRef.current = null;
    }
    releaseAudioFocus("mission");
    setPlaying(false);
    setLoadingAudio(false);
  }, []);

  // Stop audio strictly on unmount
  useEffect(() => () => stopAudio(), [stopAudio]);

  // Revoke previous object URL when photo changes or unmounts
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  // If the selected track disappears from the library, clear it cleanly
  useEffect(() => {
    if (trackId && !track) {
      stopAudio();
      setTrackId(null);
      setStart(0);
      setRealDuration(0);
    }
  }, [trackId, track, stopAudio]);

  async function shoot() {
    stopAudio();
    try {
      const blob = await takePhoto("camera");
      if (!blob) return;
      setPhoto(blob);
      setPreview(URL.createObjectURL(blob));
      haptic.tap();
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  const playSegment = useCallback(async (target: Track, fromSec: number) => {
    // Hard-stop any existing preview and invalidate any in-flight track resolution
    playSeqRef.current++;
    const seq = playSeqRef.current;
    if (audioRef.current) {
      destroyAudio(audioRef.current);
      audioRef.current = null;
    }
    claimAudioFocus("mission", stopAudio);
    setPlaying(false);
    setLoadingAudio(true);
    setPlayPos(fromSec);

    try {
      const src = await resolveTrackAudio(target);
      if (seq !== playSeqRef.current) return;

      const a = new Audio();
      audioRef.current = a;
      a.ontimeupdate = () => {
        if (seq !== playSeqRef.current) {
          destroyAudio(a);
          return;
        }
        const cur = a.currentTime || 0;
        setPlayPos(cur);
        if (cur >= fromSec + CLIP) {
          a.pause();
          try { a.currentTime = fromSec; } catch { /* ignore */ }
          setPlaying(false);
          setPlayPos(fromSec);
        }
      };
      a.onended = () => {
        if (seq !== playSeqRef.current) return;
        setPlaying(false);
        setPlayPos(fromSec);
      };

      await seekAndPlay(
        a,
        src,
        fromSec,
        () => seq === playSeqRef.current,
        (dur) => {
          if (seq === playSeqRef.current && dur > 0) setRealDuration(Math.floor(dur));
        },
      );

      if (seq === playSeqRef.current) {
        setLoadingAudio(false);
        setPlaying(true);
      }
    } catch {
      if (seq === playSeqRef.current) {
        if (audioRef.current) {
          destroyAudio(audioRef.current);
          audioRef.current = null;
        }
        setLoadingAudio(false);
        setPlaying(false);
        toast.error("No se pudo reproducir el fragmento");
      }
    }
  }, [stopAudio]);

  function togglePlay() {
    if (!track) return;
    if (playing || loadingAudio) {
      stopAudio();
      return;
    }
    void playSegment(track, start);
  }

  function selectTrack(nextTrack: Track | null) {
    stopAudio();
    if (!nextTrack) {
      setTrackId(null);
      setStart(0);
      setPlayPos(0);
      setRealDuration(0);
      return;
    }
    setTrackId(nextTrack.id);
    setStart(0);
    setPlayPos(0);
    setRealDuration(nextTrack.durationSec || 0);
    // Automatically preview the newly selected track without ever overlapping the previous one
    void playSegment(nextTrack, 0);
  }

  function onScrubStart() {
    wasPlayingBeforeScrub.current = playing || loadingAudio;
    stopAudio();
  }

  function onScrubChange(val: number) {
    setStart(val);
    setPlayPos(val);
    if (playing || loadingAudio) {
      wasPlayingBeforeScrub.current = true;
      stopAudio();
    }
  }

  function onScrubEnd(val: number) {
    if (!track) return;
    if (wasPlayingBeforeScrub.current) {
      wasPlayingBeforeScrub.current = false;
      void playSegment(track, val);
    }
  }

  async function send() {
    if (!photo) return;
    setSending(true);
    stopAudio();
    try {
      await submitMission(mission, photo, { caption, track: track ?? null, trackStart: start });
      haptic.success();
      toast.success("¡Foto enviada! Tu liga la va a validar 🙌");
      onDone();
    } catch (e) {
      haptic.error();
      toast.error(errMsg(e));
    } finally {
      setSending(false);
    }
  }

  const totalDur = Math.max(realDuration, track?.durationSec || 0);
  const maxStart = Math.max(0, Math.floor(totalDur) - CLIP);
  const safeStart = Math.min(start, maxStart);
  const clipEnd = totalDur > 0 ? Math.min(Math.floor(totalDur), safeStart + CLIP) : safeStart + CLIP;

  return (
    <div className="pb-2">
      <div className="card p-4 flex items-center gap-4">
        <div className="size-16 rounded-2xl bg-brand-50 grid place-items-center text-4xl shrink-0">{mission.emoji}</div>
        <div className="min-w-0">
          <p className="font-display font-bold text-lg leading-tight">{mission.title}</p>
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            <Pill className="bg-sun-300/40 text-sun-600">⭐ {mission.points} pts</Pill>
            {mission.venueName && <Pill className="bg-brand-50 text-brand-700"><MapPin className="size-3" /> {mission.venueName}</Pill>}
            {!mission.exclusive && <Pill className="bg-emerald-50 text-emerald-700"><Users className="size-3" /> Todos pueden hacerla</Pill>}
          </div>
        </div>
      </div>
      {mission.description && <p className="text-muted text-sm mt-3 px-1">{mission.description}</p>}

      {!preview ? (
        <>
          <ul className="mt-4 space-y-2 text-sm text-muted px-1">
            <li className="flex gap-2"><Check className="size-4 text-brand-600 shrink-0 mt-0.5" /> Toma la foto en el momento con la cámara.</li>
            <li className="flex gap-2"><Check className="size-4 text-brand-600 shrink-0 mt-0.5" /> Tu liga la valida: {mission.exclusive ? "el primero que la complete se lleva la misión." : "todos pueden completarla."}</li>
            <li className="flex gap-2"><Check className="size-4 text-brand-600 shrink-0 mt-0.5" /> Si la aprueban, ganas los puntos.</li>
          </ul>
          <Button size="lg" className="w-full mt-5" icon={<Camera className="size-5" />} onClick={shoot}>Tomar foto</Button>
        </>
      ) : (
        <>
          <div className="relative mt-4 rounded-3xl overflow-hidden bg-black aspect-[4/5]">
            <img src={preview} alt="" className="size-full object-contain" />
            <button onClick={shoot} className="tap absolute top-3 right-3 h-10 px-3 rounded-xl bg-black/50 text-white text-sm font-semibold flex items-center gap-1.5 backdrop-blur">
              <RotateCcw className="size-4" /> Repetir
            </button>
          </div>
          <input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={140} placeholder="Escribe algo (opcional)…"
            className="mt-3 w-full h-12 px-4 rounded-2xl bg-white border border-line outline-none focus:border-brand-400" />

          {tracks.length > 0 && (
            <div className="mt-4">
              <p className="font-semibold mb-2 flex items-center gap-2"><Music2 className="size-4 text-brand-600" /> Agrega música (opcional)</p>
              <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 pb-1">
                <button type="button" onClick={() => selectTrack(null)}
                  className={cn("tap shrink-0 h-11 px-4 rounded-2xl text-sm font-semibold border-2", !trackId ? "border-brand-500 bg-brand-50 text-brand-700" : "border-transparent bg-white")}>
                  Sin música
                </button>
                {tracks.map((t) => (
                  <button key={t.id} type="button" onClick={() => selectTrack(t)}
                    className={cn("tap shrink-0 h-11 px-4 rounded-2xl text-sm font-semibold border-2 flex items-center gap-2", trackId === t.id ? "border-brand-500 bg-brand-50 text-brand-700" : "border-transparent bg-white")}>
                    🎵 {t.title} <span className="text-muted font-normal">· {t.artist}</span>
                  </button>
                ))}
              </div>
              {track && (
                <div className="card p-3 mt-2 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="tap size-11 rounded-full bg-brand-600 text-white grid place-items-center shrink-0"
                    aria-label={playing ? "Pausar fragmento" : "Reproducir fragmento"}
                  >
                    {loadingAudio ? <Loader2 className="size-5 animate-spin" /> : playing ? <Pause className="size-5" /> : <Play className="size-5 ml-0.5" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between text-xs text-muted">
                      <span>Fragmento: <b className="text-ink">{fmt(safeStart)} – {fmt(clipEnd)}</b></span>
                      {playing && <span className="text-brand-600 font-semibold font-mono">{fmt(playPos)}</span>}
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={maxStart}
                      step={1}
                      value={safeStart}
                      disabled={maxStart === 0}
                      onPointerDown={onScrubStart}
                      onChange={(e) => onScrubChange(Number(e.target.value))}
                      onPointerUp={(e) => onScrubEnd(Number((e.target as HTMLInputElement).value))}
                      onKeyUp={(e) => onScrubEnd(Number((e.target as HTMLInputElement).value))}
                      className="w-full accent-brand-600 mt-1"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <Button size="lg" className="w-full mt-5" icon={<Send className="size-5" />} loading={sending} onClick={send}>Enviar a validación</Button>
        </>
      )}
    </div>
  );
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
