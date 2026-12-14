import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import {
  Music2, Plus, Play, Pause, Heart, MessageCircle, Share2, Search, Mic2, Flame, Headphones, Sparkles, X,
} from "lucide-react";
import { toast } from "sonner";
import { MUSIC_GENRES } from "@shared/game";
import { useLive, useUsers, avatarOf } from "@/lib/live";
import { usePlayer } from "@/lib/player";
import { toggleTrackLike } from "@/lib/actions";
import { fallbackPeaks, formatTime } from "@/lib/audio";
import { haptic } from "@/lib/native";
import { cn, errMsg } from "@/lib/utils";
import { Avatar, Button, Card, Empty, Input, Pill, Skeleton } from "@/components/ui";
import { TrackCover, Waveform, genreMeta } from "@/components/MusicPlayer";
import { UploadTrackSheet } from "@/components/UploadTrackSheet";
import { ShareTrackSheet } from "@/components/ShareTrackSheet";
import type { Track } from "@/lib/types";

type FilterTab = "all" | "originals" | "top" | "mine" | "favs";

export default function MusicPage() {
  const uid = useLive((s) => s.uid);
  const tracks = useLive((s) => s.tracks);
  const loaded = useLive((s) => s.tracksLoaded);
  const { current, playing, time, duration, playTrack, setExpanded } = usePlayer();

  const [tab, setTab] = useState<FilterTab>("all");
  const [genre, setGenre] = useState<string>("all");
  const [artistUid, setArtistUid] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [sharing, setSharing] = useState<Track | null>(null);

  const search = useSearch();
  const [, navigate] = useLocation();

  // Deep link: /musica?track=<id> opens & plays the shared track immediately
  useEffect(() => {
    const id = new URLSearchParams(search).get("track");
    if (!id || !loaded) return;
    const found = tracks.find((t) => t.id === id);
    if (found) {
      playTrack(found, tracks);
      setExpanded(true);
      navigate("/musica", { replace: true });
    }
  }, [search, loaded, tracks, playTrack, setExpanded, navigate]);

  const uploaderIds = useMemo(
    () => [...new Set(tracks.map((t) => t.uploadedBy).filter((x): x is string => !!x))],
    [tracks],
  );
  const uploaders = useUsers(uploaderIds);

  // Community artists carousel: users who uploaded at least one original song
  const artists = useMemo(() => {
    const counts = new Map<string, { originals: number; total: number; plays: number }>();
    for (const t of tracks) {
      if (!t.uploadedBy) continue;
      const prev = counts.get(t.uploadedBy) ?? { originals: 0, total: 0, plays: 0 };
      prev.total++;
      if (t.isOriginal) prev.originals++;
      prev.plays += t.plays ?? 0;
      counts.set(t.uploadedBy, prev);
    }
    return [...counts.entries()]
      .filter(([, c]) => c.originals > 0)
      .sort((a, b) => b[1].originals - a[1].originals || b[1].plays - a[1].plays)
      .map(([id, stats]) => ({ id, ...stats }));
  }, [tracks]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    let list = tracks.filter((t) => {
      if (tab === "originals" && !t.isOriginal) return false;
      if (tab === "mine" && t.uploadedBy !== uid) return false;
      if (tab === "favs" && !(uid && (t.likes ?? []).includes(uid))) return false;
      if (genre !== "all" && (t.genre || "otro") !== genre) return false;
      if (artistUid && t.uploadedBy !== artistUid) return false;
      if (term) {
        const hay = `${t.title} ${t.artist} ${t.description ?? ""} ${genreMeta(t.genre).label}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
    if (tab === "top") {
      list = [...list].sort(
        (a, b) => ((b.likeCount ?? b.likes?.length ?? 0) * 3 + (b.plays ?? 0)) - ((a.likeCount ?? a.likes?.length ?? 0) * 3 + (a.plays ?? 0)),
      );
    }
    return list;
  }, [tracks, tab, genre, artistUid, q, uid]);

  const totalOriginals = useMemo(() => tracks.filter((t) => t.isOriginal).length, [tracks]);
  const totalPlays = useMemo(() => tracks.reduce((acc, t) => acc + (t.plays ?? 0), 0), [tracks]);

  async function onLike(e: React.MouseEvent, t: Track) {
    e.stopPropagation();
    haptic.tap();
    try {
      await toggleTrackLike(t.id);
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  return (
    <div className="space-y-4 pt-1">
      {/* Hero Banner */}
      <div className="rounded-3xl p-5 bg-gradient-to-br from-brand-500 via-brand-600 to-brand-900 text-white shadow-float relative overflow-hidden">
        <div className="absolute -right-5 -top-4 text-[7.5rem] opacity-15 select-none pointer-events-none animate-float">🎧</div>
        <div className="absolute right-12 bottom-2 text-5xl opacity-20 select-none pointer-events-none">🎤</div>

        <Pill className="bg-sun-400 text-ink">
          <Sparkles className="size-3.5" /> BIBLIOTECA MUSICAL
        </Pill>
        <h1 className="text-[1.7rem] font-extrabold mt-2.5 leading-tight">
          GuayGo Música
        </h1>
        <p className="text-white/85 text-sm mt-1 max-w-[19rem]">
          Sube tus temas propios, graba demos en vivo y comparte canciones con tus amigos.
        </p>

        <div className="flex items-center gap-4 mt-4 text-xs font-semibold text-white/85">
          <span>🎵 {tracks.length} {tracks.length === 1 ? "tema" : "temas"}</span>
          <span>🎤 {totalOriginals} {totalOriginals === 1 ? "original" : "originales"}</span>
          <span>▶ {totalPlays} escuchas</span>
        </div>

        <div className="flex flex-wrap gap-2 mt-4">
          <Button variant="sun" size="md" icon={<Plus className="size-5" />} onClick={() => setUploadOpen(true)}>
            Subir canción
          </Button>
          {filtered.length > 0 && (
            <Button
              variant="white"
              size="md"
              icon={<Play className="size-4 fill-current" />}
              onClick={() => { haptic.tap(); playTrack(filtered[0], filtered); }}
            >
              Reproducir
            </Button>
          )}
        </div>
      </div>

      {/* Community Singers / Artists Carousel */}
      {artists.length > 0 && (
        <Card className="p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="font-display font-bold flex items-center gap-1.5">
              <Mic2 className="size-4 text-sun-500" /> Cantantes de la comunidad
            </p>
            {artistUid && (
              <button onClick={() => setArtistUid(null)} className="text-xs font-semibold text-brand-600 flex items-center gap-0.5">
                Ver todos <X className="size-3.5" />
              </button>
            )}
          </div>
          <div className="flex gap-3.5 overflow-x-auto no-scrollbar -mx-1 px-1 pb-0.5">
            {artists.map((a) => {
              const u = uploaders[a.id];
              const selected = artistUid === a.id;
              return (
                <button
                  key={a.id}
                  onClick={() => setArtistUid(selected ? null : a.id)}
                  className={cn("tap flex flex-col items-center gap-1 w-18 shrink-0 rounded-2xl p-1 transition", selected && "bg-brand-50")}
                >
                  <span className="relative">
                    <Avatar src={avatarOf(u)} name={u?.username} size={56} ring={selected ? "brand" : "gold"} online={u?.online} />
                    <span className="absolute -bottom-1 -right-1 size-6 rounded-full bg-sun-400 text-ink text-[11px] font-bold grid place-items-center ring-2 ring-white">
                      🎤
                    </span>
                  </span>
                  <span className="text-xs font-semibold truncate w-full text-center">
                    {a.id === uid ? "Tú" : u?.username ?? "Artista"}
                  </span>
                  <span className="text-[10px] text-muted -mt-0.5">{a.originals} {a.originals === 1 ? "tema" : "temas"}</span>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {/* Search + Tabs */}
      <Input
        icon={<Search className="size-5" />}
        placeholder="Buscar canción, cantante o género…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        right={q ? <button onClick={() => setQ("")} className="text-muted"><X className="size-4" /></button> : undefined}
      />

      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
        {([
          ["all", "Explorar", Music2],
          ["originals", "Originales 🎤", Mic2],
          ["top", "Top 🔥", Flame],
          ["mine", "Mis temas", Headphones],
          ["favs", "Favoritas", Heart],
        ] as const).map(([k, label, Icon]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={cn(
              "tap shrink-0 h-10 px-4 rounded-2xl text-sm font-semibold flex items-center gap-1.5 transition",
              tab === k ? "bg-brand-600 text-white shadow-card" : "bg-white text-muted hover:text-ink",
            )}
          >
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>

      {/* Genre filter strip */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4">
        <button
          onClick={() => setGenre("all")}
          className={cn(
            "tap shrink-0 h-8 px-3 rounded-full text-xs font-semibold transition",
            genre === "all" ? "bg-ink text-white" : "bg-white text-muted border border-line",
          )}
        >
          Todos los géneros
        </button>
        {MUSIC_GENRES.map((g) => (
          <button
            key={g.id}
            onClick={() => setGenre(g.id)}
            className={cn(
              "tap shrink-0 h-8 px-3 rounded-full text-xs font-semibold transition flex items-center gap-1",
              genre === g.id ? "bg-ink text-white" : "bg-white text-muted border border-line",
            )}
          >
            <span>{g.emoji}</span> {g.label}
          </button>
        ))}
      </div>

      {/* Track List */}
      {!loaded ? (
        <div className="space-y-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <Empty
            icon={<Music2 className="size-8" />}
            title={tracks.length === 0 ? "La biblioteca espera su primer hit" : "Sin resultados"}
            text={
              tracks.length === 0
                ? "Sube tu primer tema propio, graba un demo rápido o comparte una canción con tus amigos."
                : "Prueba con otro filtro o sube una canción nueva."
            }
            action={
              <Button variant="sun" icon={<Plus className="size-4" />} onClick={() => setUploadOpen(true)}>
                Subir canción
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((t) => {
            const isCurrent = current?.id === t.id;
            const isPlaying = isCurrent && playing;
            const likes = t.likes ?? [];
            const liked = !!uid && likes.includes(uid);
            const likeCount = t.likeCount ?? likes.length;
            const g = genreMeta(t.genre);
            const uploader = t.uploadedBy ? uploaders[t.uploadedBy] : undefined;
            const peaks = t.peaks && t.peaks.length >= 16 ? t.peaks : fallbackPeaks(t.id + t.title);
            const progress = isCurrent && duration > 0 ? time / duration : 0;

            return (
              <Card
                key={t.id}
                className={cn(
                  "p-3.5 transition border-2",
                  isCurrent ? "border-brand-400 bg-gradient-to-br from-white to-brand-50/70" : "border-transparent",
                )}
              >
                <div className="flex items-center gap-3.5">
                  <button
                    onClick={() => { haptic.tap(); playTrack(t, filtered); }}
                    className="tap relative shrink-0"
                    aria-label={isPlaying ? `Pausar ${t.title}` : `Reproducir ${t.title}`}
                  >
                    <TrackCover track={t} size={64} playing={isPlaying} />
                    {!isPlaying && (
                      <span className="absolute inset-0 rounded-2xl bg-ink/20 hover:bg-ink/35 grid place-items-center transition">
                        <span className="size-9 rounded-full bg-white/95 text-brand-700 grid place-items-center shadow">
                          <Play className="size-4 fill-current ml-0.5" />
                        </span>
                      </span>
                    )}
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {t.isOriginal && (
                        <Pill className="bg-sun-300/40 text-sun-600 py-0.5 px-2 text-[11px]">🎤 Tema propio</Pill>
                      )}
                      <Pill className="bg-brand-50 text-brand-700 py-0.5 px-2 text-[11px]">{g.emoji} {g.label}</Pill>
                    </div>

                    <button
                      onClick={() => {
                        playTrack(t, filtered);
                        setExpanded(true);
                      }}
                      className="text-left block w-full mt-1"
                    >
                      <p className="font-display font-bold text-base leading-tight truncate">{t.title}</p>
                      <p className="text-xs text-muted truncate mt-0.5">
                        {t.artist} · {formatTime(t.durationSec)}
                      </p>
                    </button>

                    {uploader && (
                      <Link
                        href={uploader.id === uid ? "/perfil" : `/u/${uploader.id}`}
                        className="inline-flex items-center gap-1.5 mt-1 text-[11px] text-muted hover:text-brand-700"
                      >
                        <Avatar src={avatarOf(uploader)} name={uploader.username} size={16} />
                        <span>{uploader.id === uid ? "Subido por ti" : `por ${uploader.username}`}</span>
                      </Link>
                    )}
                  </div>

                  <button
                    onClick={() => { haptic.tap(); playTrack(t, filtered); }}
                    className={cn(
                      "tap size-11 rounded-2xl grid place-items-center shrink-0 transition",
                      isPlaying ? "bg-brand-600 text-white shadow-float" : "bg-brand-50 text-brand-700 hover:bg-brand-100",
                    )}
                    aria-label={isPlaying ? "Pausar" : "Reproducir"}
                  >
                    {isPlaying ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current ml-0.5" />}
                  </button>
                </div>

                {/* Mini waveform */}
                <button
                  onClick={() => { playTrack(t, filtered); setExpanded(true); }}
                  className="block w-full mt-3"
                  aria-label="Abrir reproductor completo"
                >
                  <Waveform peaks={peaks} progress={progress} compact />
                </button>

                {t.description && (
                  <p className="text-xs text-muted mt-2 line-clamp-2">{t.description}</p>
                )}

                {/* Social stats bar */}
                <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-line/80 text-xs font-semibold text-muted">
                  <div className="flex items-center gap-4">
                    <button
                      onClick={(e) => onLike(e, t)}
                      className={cn("tap inline-flex items-center gap-1 transition", liked ? "text-rose-500" : "hover:text-ink")}
                    >
                      <Heart className={cn("size-4", liked && "fill-rose-500")} /> {likeCount}
                    </button>
                    <button
                      onClick={() => { playTrack(t, filtered); setExpanded(true); }}
                      className="tap inline-flex items-center gap-1 hover:text-ink"
                    >
                      <MessageCircle className="size-4" /> {t.commentCount ?? 0}
                    </button>
                    <span className="inline-flex items-center gap-1">
                      <Headphones className="size-3.5" /> {t.plays ?? 0}
                    </span>
                  </div>

                  <button
                    onClick={() => setSharing(t)}
                    className="tap inline-flex items-center gap-1 text-brand-600 hover:text-brand-700"
                  >
                    <Share2 className="size-4" /> Compartir
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <UploadTrackSheet
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(id) => {
          const found = useLive.getState().tracks.find((x) => x.id === id);
          if (found) playTrack(found, useLive.getState().tracks);
        }}
      />
      <ShareTrackSheet track={sharing} onClose={() => setSharing(null)} />
    </div>
  );
}
