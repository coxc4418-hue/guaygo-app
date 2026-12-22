import { useEffect, useRef, useState } from "react";
import { Upload, Mic, Square, Link2, ImagePlus, Play, Pause, Sparkles, Music2, Trash2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { MUSIC_GENRES, MAX_TRACK_BYTES } from "@shared/game";
import { uploadTrack } from "@/lib/actions";
import { analyzeAudio, formatTime, claimAudioFocus, releaseAudioFocus, destroyAudio } from "@/lib/audio";
import { useLive } from "@/lib/live";
import { takePhoto, haptic } from "@/lib/native";
import { cn, errMsg } from "@/lib/utils";
import { Button, Input, Pill, Segmented, Sheet, Switch, Textarea } from "./ui";

type Mode = "file" | "record" | "url";

export function UploadTrackSheet({
  open,
  onClose,
  onUploaded,
}: {
  open: boolean;
  onClose: () => void;
  onUploaded?: (trackId: string) => void;
}) {
  const me = useLive((s) => s.me);
  const league = useLive((s) => s.league);

  const [mode, setMode] = useState<Mode>("file");
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState(me?.username ?? "");
  const [genre, setGenre] = useState<string>("urbano");
  const [description, setDescription] = useState("");
  const [isOriginal, setIsOriginal] = useState(true);
  const [notifyLeague, setNotifyLeague] = useState(true);

  const [coverBlob, setCoverBlob] = useState<Blob | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);

  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioName, setAudioName] = useState<string>("");
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState<number>(0);
  const [peaks, setPeaks] = useState<number[]>([]);

  const [externalUrl, setExternalUrl] = useState("");
  const [externalDur, setExternalDur] = useState(180);

  // Preview audio playback
  const previewAudio = useRef<HTMLAudioElement | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);

  // Voice / studio demo recorder
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);

  // Upload progress
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; label: string } | null>(null);

  useEffect(() => {
    if (open && !artist && me?.username) setArtist(me.username);
  }, [open, artist, me?.username]);

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setRecordSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [recording]);

  function stopPreview() {
    if (previewAudio.current) {
      destroyAudio(previewAudio.current);
      previewAudio.current = null;
    }
    releaseAudioFocus("upload");
    setPreviewPlaying(false);
  }

  // Cleanup when modal closes or unmounts
  useEffect(() => {
    if (open) return;
    stopPreview();
    stopRecorderMedia();
  }, [open]);

  useEffect(() => () => {
    stopPreview();
    stopRecorderMedia();
  }, []);

  useEffect(() => () => {
    if (coverPreview) URL.revokeObjectURL(coverPreview);
  }, [coverPreview]);

  useEffect(() => () => {
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
  }, [audioPreviewUrl]);

  function stopRecorderMedia() {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try { recorderRef.current.stop(); } catch { /* ignore */ }
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRecording(false);
  }

  function resetAudio() {
    stopPreview();
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioBlob(null);
    setAudioName("");
    setAudioPreviewUrl(null);
    setDurationSec(0);
    setPeaks([]);
  }

  async function pickCover() {
    try {
      const blob = await takePhoto("any");
      if (!blob) return;
      if (coverPreview) URL.revokeObjectURL(coverPreview);
      setCoverBlob(blob);
      setCoverPreview(URL.createObjectURL(blob));
      haptic.tap();
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  async function handleFileSelect(file: File | undefined | null) {
    if (!file) return;
    if (file.size > MAX_TRACK_BYTES) {
      toast.error(`El archivo pesa ${(file.size / (1024 * 1024)).toFixed(1)} MB. Máximo permitido: 10 MB.`);
      return;
    }
    if (file.type && !file.type.startsWith("audio/") && !/\.(mp3|m4a|aac|ogg|wav|webm|opus)$/i.test(file.name)) {
      toast.error("Selecciona un archivo de audio (MP3, M4A, WAV, OGG o WebM)");
      return;
    }
    resetAudio();
    const url = URL.createObjectURL(file);
    setAudioBlob(file);
    setAudioName(file.name);
    setAudioPreviewUrl(url);
    if (!title.trim()) {
      const inferred = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 80);
      if (inferred.length >= 2) setTitle(inferred);
    }
    try {
      const info = await analyzeAudio(file, file.name);
      setDurationSec(info.durationSec);
      setPeaks(info.peaks);
    } catch {
      setDurationSec(60);
    }
    haptic.tap();
  }

  async function startRecording() {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("Tu navegador no soporta grabación directa. Sube un archivo de audio en su lugar.");
      return;
    }
    resetAudio();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const preferred = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((m) =>
        MediaRecorder.isTypeSupported(m),
      );
      const rec = new MediaRecorder(stream, preferred ? { mimeType: preferred, audioBitsPerSecond: 96_000 } : undefined);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => { if (ev.data.size > 0) chunksRef.current.push(ev.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const mime = rec.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mime });
        if (blob.size < 200) return;
        const url = URL.createObjectURL(blob);
        setAudioBlob(blob);
        setAudioName("Demo grabado en vivo");
        setAudioPreviewUrl(url);
        try {
          const info = await analyzeAudio(blob, "demo-" + Date.now());
          setDurationSec(info.durationSec);
          setPeaks(info.peaks);
        } catch {
          setDurationSec(Math.max(1, recordSec));
        }
      };
      rec.start(250);
      recorderRef.current = rec;
      setRecordSec(0);
      setRecording(true);
      haptic.tap();
    } catch {
      toast.error("No pudimos acceder al micrófono. Revisa los permisos.");
    }
  }

  function stopRecording() {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setRecording(false);
    haptic.success();
  }

  function togglePreview() {
    if (!audioPreviewUrl) return;
    if (previewPlaying) {
      stopPreview();
      return;
    }
    stopPreview();
    claimAudioFocus("upload", stopPreview);
    const a = new Audio(audioPreviewUrl);
    a.onended = () => setPreviewPlaying(false);
    previewAudio.current = a;
    a.play().catch(() => setPreviewPlaying(false));
    setPreviewPlaying(true);
  }

  async function publish() {
    if (title.trim().length < 2) { toast.error("Escribe el título de la canción"); return; }
    if (!artist.trim()) { toast.error("Escribe el nombre del artista"); return; }
    if (mode !== "url" && !audioBlob) {
      toast.error(mode === "record" ? "Graba tu demo antes de publicar" : "Elige un archivo de audio primero");
      return;
    }
    if (mode === "url" && !externalUrl.trim().startsWith("https://") && !externalUrl.trim().startsWith("/music/")) {
      toast.error("Ingresa un enlace https:// directo al archivo de audio");
      return;
    }

    previewAudio.current?.pause();
    setPreviewPlaying(false);
    setBusy(true);
    setProgress({ pct: 5, label: "Iniciando subida…" });
    try {
      const id = await uploadTrack(
        {
          title,
          artist,
          genre,
          description,
          isOriginal,
          coverBlob,
          file: mode === "url" ? null : audioBlob,
          externalUrl: mode === "url" ? externalUrl : undefined,
          durationSec: mode === "url" ? externalDur : durationSec,
          notifyLeague: !!league && notifyLeague,
        },
        (pct, label) => setProgress({ pct, label }),
      );
      haptic.success();
      toast.success(isOriginal ? "🎤 ¡Tu tema ya suena en GuayGo Música!" : "🎵 ¡Canción agregada a la biblioteca!");
      // Reset form
      setTitle("");
      setDescription("");
      setExternalUrl("");
      if (coverPreview) URL.revokeObjectURL(coverPreview);
      setCoverBlob(null);
      setCoverPreview(null);
      resetAudio();
      onUploaded?.(id);
      onClose();
    } catch (e) {
      haptic.error();
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  const canSubmit = !busy && !recording && title.trim().length >= 2 && artist.trim().length >= 1 && (mode === "url" ? externalUrl.trim().length >= 8 : !!audioBlob);

  return (
    <Sheet open={open} onClose={() => { if (!busy) onClose(); }} title="Subir a GuayGo Música" full>
      <div className="space-y-4 pb-4">
        <Segmented<Mode>
          value={mode}
          onChange={(m) => { if (recording) stopRecording(); setMode(m); }}
          options={[
            { value: "file", label: <><Upload className="size-4" /> Archivo</> },
            { value: "record", label: <><Mic className="size-4" /> Grabar</> },
            { value: "url", label: <><Link2 className="size-4" /> Enlace</> },
          ]}
        />

        {/* Audio source box */}
        {mode === "file" && (
          <div className="card p-4">
            {!audioBlob ? (
              <label className="tap flex flex-col items-center justify-center gap-2 py-6 px-4 rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50/60 cursor-pointer text-center">
                <span className="size-14 rounded-2xl bg-brand-600 text-white grid place-items-center shadow-float">
                  <Upload className="size-6" />
                </span>
                <p className="font-display font-bold text-base">Elige tu canción</p>
                <p className="text-xs text-muted">MP3, M4A, AAC, OGG o WAV · Máximo 10 MB</p>
                <input
                  type="file"
                  accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.webm"
                  className="hidden"
                  onChange={(e) => handleFileSelect(e.target.files?.[0])}
                />
              </label>
            ) : (
              <AudioPreviewCard
                name={audioName}
                sizeBytes={audioBlob.size}
                durationSec={durationSec}
                peaks={peaks}
                playing={previewPlaying}
                onToggle={togglePreview}
                onRemove={resetAudio}
              />
            )}
          </div>
        )}

        {mode === "record" && (
          <div className="card p-5 text-center space-y-3">
            {!audioBlob ? (
              <>
                <p className="font-display font-bold text-base">
                  {recording ? "Grabando tu demo…" : "Graba un freestyle, coro o demo"}
                </p>
                <p className="text-xs text-muted">
                  {recording ? "Toca detener cuando termines para escucharlo" : "Usa el micrófono de tu teléfono o PC directo desde aquí"}
                </p>
                <div className="flex flex-col items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={recording ? stopRecording : startRecording}
                    className={cn(
                      "tap size-20 rounded-full grid place-items-center text-white shadow-float transition",
                      recording ? "bg-red-500 animate-pulse" : "bg-gradient-to-b from-brand-500 to-brand-700",
                    )}
                    aria-label={recording ? "Detener grabación" : "Iniciar grabación"}
                  >
                    {recording ? <Square className="size-8 fill-white" /> : <Mic className="size-9" />}
                  </button>
                  <p className={cn("font-mono font-bold text-lg", recording ? "text-red-500" : "text-muted")}>
                    {formatTime(recordSec)}
                  </p>
                </div>
              </>
            ) : (
              <AudioPreviewCard
                name="Demo grabado en vivo 🎙️"
                sizeBytes={audioBlob.size}
                durationSec={durationSec}
                peaks={peaks}
                playing={previewPlaying}
                onToggle={togglePreview}
                onRemove={resetAudio}
              />
            )}
          </div>
        )}

        {mode === "url" && (
          <div className="card p-4 space-y-3">
            <p className="text-xs text-muted">Pega un enlace directo a un archivo de audio (<code>.mp3</code>, <code>.m4a</code>, <code>.ogg</code>).</p>
            <Input
              icon={<Link2 className="size-5" />}
              placeholder="https://.../mi-cancion.mp3"
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
            />
            <label className="block text-xs font-semibold text-muted">
              Duración aproximada (segundos)
              <input
                type="number"
                min={5}
                max={900}
                value={externalDur}
                onChange={(e) => setExternalDur(Number(e.target.value))}
                className="mt-1 w-full h-11 px-3 rounded-xl bg-white border border-line text-ink"
              />
            </label>
          </div>
        )}

        {/* Cover + title/artist */}
        <div className="card p-4 space-y-3">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={pickCover}
              className="tap relative size-20 rounded-2xl bg-gradient-to-br from-brand-500 to-brand-800 text-white grid place-items-center overflow-hidden shrink-0 shadow-card"
              aria-label="Elegir portada"
            >
              {coverPreview ? (
                <img src={coverPreview} alt="Portada" className="size-full object-cover" />
              ) : (
                <div className="flex flex-col items-center gap-1">
                  <ImagePlus className="size-6" />
                  <span className="text-[10px] font-semibold">Portada</span>
                </div>
              )}
            </button>
            <div className="flex-1 min-w-0 space-y-2">
              <Input
                placeholder="Título de la canción"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={80}
                className="h-11"
              />
              <Input
                placeholder="Artista / Cantante"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                maxLength={60}
                className="h-11"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1 border-t border-line">
            <div className="min-w-0">
              <p className="font-semibold text-sm flex items-center gap-1.5">
                <Sparkles className="size-4 text-sun-500 shrink-0" /> ¿Es tema propio / original?
              </p>
              <p className="text-xs text-muted">Actívalo si tú o tu grupo son los cantantes — te destaca con insignia 🎤</p>
            </div>
            <Switch checked={isOriginal} onChange={setIsOriginal} />
          </div>
        </div>

        {/* Genre chips */}
        <div>
          <p className="text-sm font-semibold mb-2 px-1">Género musical</p>
          <div className="flex flex-wrap gap-2">
            {MUSIC_GENRES.map((g) => (
              <button
                type="button"
                key={g.id}
                onClick={() => setGenre(g.id)}
                className={cn(
                  "tap h-9 px-3.5 rounded-full text-xs font-semibold border transition flex items-center gap-1",
                  genre === g.id
                    ? "bg-brand-600 text-white border-brand-600 shadow-sm"
                    : "bg-white text-ink border-line hover:border-brand-300",
                )}
              >
                <span>{g.emoji}</span> {g.label}
              </button>
            ))}
          </div>
        </div>

        {/* Optional story / lyrics note */}
        <div>
          <p className="text-sm font-semibold mb-1.5 px-1">Historia, dedicatoria o letra (opcional)</p>
          <Textarea
            rows={2}
            maxLength={300}
            placeholder="Ej. Nuevo tema grabado anoche con los panas 🔥 ¡Díganme qué tal les suena!"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <p className="text-[11px] text-muted text-right mt-0.5">{description.length}/300</p>
        </div>

        {league && (
          <div className="card p-3.5 flex items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-sm">Avisar a mi liga ({league.name})</p>
              <p className="text-xs text-muted">Tus compañeros recibirán una notificación para escucharla</p>
            </div>
            <Switch checked={notifyLeague} onChange={setNotifyLeague} />
          </div>
        )}

        {progress && (
          <div className="card p-3.5 space-y-2 border border-brand-200 bg-brand-50/60">
            <div className="flex items-center justify-between text-xs font-semibold text-brand-700">
              <span className="flex items-center gap-1.5"><Music2 className="size-4 animate-bounce" /> {progress.label}</span>
              <span>{progress.pct}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-white overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-sun-400 transition-all duration-300" style={{ width: `${progress.pct}%` }} />
            </div>
          </div>
        )}

        <Button size="lg" variant="sun" className="w-full" loading={busy} disabled={!canSubmit} onClick={publish} icon={<CheckCircle2 className="size-5" />}>
          {isOriginal ? "Publicar mi tema 🎤" : "Compartir en la biblioteca 🎵"}
        </Button>
      </div>
    </Sheet>
  );
}

function AudioPreviewCard({
  name,
  sizeBytes,
  durationSec,
  peaks,
  playing,
  onToggle,
  onRemove,
}: {
  name: string;
  sizeBytes: number;
  durationSec: number;
  peaks: number[];
  playing: boolean;
  onToggle: () => void;
  onRemove: () => void;
}) {
  const bars = peaks.length ? peaks : Array.from({ length: 32 }, (_, i) => 25 + ((i * 17) % 65));
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onToggle} className="tap size-12 rounded-2xl bg-brand-600 text-white grid place-items-center shrink-0 shadow-float">
          {playing ? <Pause className="size-5" /> : <Play className="size-5 ml-0.5" />}
        </button>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm truncate">{name}</p>
          <div className="flex items-center gap-1.5 mt-0.5">
            <Pill className="bg-brand-50 text-brand-700 py-0.5">{formatTime(durationSec)}</Pill>
            <Pill className="bg-slate-100 text-muted py-0.5">{(sizeBytes / (1024 * 1024)).toFixed(2)} MB</Pill>
          </div>
        </div>
        <button type="button" onClick={onRemove} className="tap size-10 rounded-xl bg-red-50 text-red-500 grid place-items-center" aria-label="Quitar audio">
          <Trash2 className="size-4" />
        </button>
      </div>
      <div className="flex items-end gap-[2px] h-10 px-1">
        {bars.map((h, i) => (
          <span
            key={i}
            className={cn("flex-1 rounded-full transition-all", playing ? "bg-brand-500" : "bg-brand-200")}
            style={{ height: `${Math.max(18, h)}%` }}
          />
        ))}
      </div>
    </div>
  );
}
