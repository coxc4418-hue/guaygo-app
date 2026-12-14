import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { Camera, Music2, Play, Pause, Send, RotateCcw, MapPin, Check, Users } from "lucide-react";
import { toast } from "sonner";
import { submitMission } from "@/lib/actions";
import { resolveTrackAudio } from "@/lib/audio";
import { usePlayer } from "@/lib/player";
import { takePhoto, haptic } from "@/lib/native";
import { useTracks } from "@/lib/hooks";
import { cn, errMsg } from "@/lib/utils";
import { Button, Sheet, Pill } from "./ui";
import type { Mission } from "@/lib/types";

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
  const [playing, setPlaying] = useState(false);
  const [sending, setSending] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const tracks = useTracks();
  const track = tracks.find((t) => t.id === trackId);

  useEffect(() => () => { audio.current?.pause(); if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function shoot() {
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

  async function togglePlay() {
    if (!track) return;
    if (playing) { audio.current?.pause(); setPlaying(false); return; }
    usePlayer.getState().pause();
    try {
      const src = await resolveTrackAudio(track);
      const a = audio.current && audio.current.src === src ? audio.current : new Audio(src);
      a.currentTime = start;
      a.ontimeupdate = () => { if (a.currentTime >= start + CLIP) { a.pause(); setPlaying(false); } };
      a.onended = () => setPlaying(false);
      await a.play();
      audio.current = a;
      setPlaying(true);
    } catch {
      toast.error("No se pudo reproducir el fragmento");
    }
  }

  async function send() {
    if (!photo) return;
    setSending(true);
    audio.current?.pause();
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

  const maxStart = Math.max(0, (track?.durationSec || 0) - CLIP);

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
                <button onClick={() => { setTrackId(null); audio.current?.pause(); setPlaying(false); }}
                  className={cn("tap shrink-0 h-11 px-4 rounded-2xl text-sm font-semibold border-2", !trackId ? "border-brand-500 bg-brand-50 text-brand-700" : "border-transparent bg-white")}>
                  Sin música
                </button>
                {tracks.map((t) => (
                  <button key={t.id} onClick={() => { audio.current?.pause(); setPlaying(false); setTrackId(t.id); setStart(0); }}
                    className={cn("tap shrink-0 h-11 px-4 rounded-2xl text-sm font-semibold border-2 flex items-center gap-2", trackId === t.id ? "border-brand-500 bg-brand-50 text-brand-700" : "border-transparent bg-white")}>
                    🎵 {t.title} <span className="text-muted font-normal">· {t.artist}</span>
                  </button>
                ))}
              </div>
              {track && (
                <div className="card p-3 mt-2 flex items-center gap-3">
                  <button onClick={togglePlay} className="tap size-11 rounded-full bg-brand-600 text-white grid place-items-center shrink-0">
                    {playing ? <Pause className="size-5" /> : <Play className="size-5 ml-0.5" />}
                  </button>
                  <div className="flex-1">
                    <p className="text-xs text-muted">Fragmento de {CLIP}s desde {fmt(start)}</p>
                    <input type="range" min={0} max={maxStart} step={1} value={start} disabled={maxStart === 0}
                      onChange={(e) => { setStart(Number(e.target.value)); if (audio.current) { audio.current.pause(); setPlaying(false); } }}
                      className="w-full accent-brand-600" />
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
