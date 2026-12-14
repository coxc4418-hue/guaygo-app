import { useEffect, useState } from "react";
import { Lock, Camera, Images, Trash2, X, Clock, Music2, Play, Pause, Heart } from "lucide-react";
import { toast } from "sonner";
import { PROFILE_TYPES, levelInfo } from "@shared/game";
import { deleteCompletion, loadPhoto } from "@/lib/actions";
import { avatarOf, useLive } from "@/lib/live";
import { usePlayer } from "@/lib/player";
import { formatTime } from "@/lib/audio";
import { haptic } from "@/lib/native";
import { cn, errMsg, fullDate } from "@/lib/utils";
import { Avatar, Card, Empty, Pill, Spinner } from "./ui";
import { TrackCover } from "./MusicPlayer";
import type { Completion, PublicUser } from "@/lib/types";

/** Instagram-style header shared by my profile and other people's. */
export function ProfileHeader({ user, stats, onAvatar, children }: {
  user: PublicUser; stats: { photos: number; friends?: number; missions?: number }; onAvatar?: () => void; children?: React.ReactNode;
}) {
  const lv = levelInfo(user.points);
  const type = PROFILE_TYPES.find((p) => p.id === user.profileType);
  const third = stats.friends !== undefined ? ["amigos", stats.friends] : ["misiones", stats.missions ?? user.missions];
  return (
    <Card className="p-5">
      <div className="flex items-center gap-5">
        <button onClick={onAvatar} disabled={!onAvatar} className="relative shrink-0">
          <Avatar src={avatarOf(user)} name={user.username} size={96} online={user.online} />
          {onAvatar && <span className="absolute bottom-0 right-0 size-8 rounded-full bg-brand-600 text-white grid place-items-center ring-4 ring-white"><Camera className="size-4" /></span>}
        </button>
        <div className="flex-1 grid grid-cols-3 text-center">
          {[["puntos", user.points], ["fotos", stats.photos], third].map(([l, v]) => (
            <div key={l as string}><p className="font-display font-extrabold text-2xl">{v}</p><p className="text-xs text-muted">{l}</p></div>
          ))}
        </div>
      </div>
      <div className="mt-4">
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="text-2xl font-extrabold">{user.username}</h1>
          {user.isPrivate && <Lock className="size-4 text-muted" />}
        </div>
        <div className="flex flex-wrap gap-1.5 mt-1.5">
          <Pill className="bg-brand-50 text-brand-700">⭐ Nivel {lv.level}</Pill>
          {type && <Pill className="bg-sun-300/30 text-sun-600">{type.emoji} {type.label}</Pill>}
          {user.publicId && <Pill className="bg-slate-100 text-muted">ID: {user.publicId}</Pill>}
        </div>
        {user.bio && <p className="mt-3 text-[15px] whitespace-pre-wrap">{user.bio}</p>}
        <div className="h-2 rounded-full bg-brand-50 mt-4 overflow-hidden">
          <div className="h-full bg-gradient-to-r from-sun-400 to-sun-500" style={{ width: `${Math.max(3, lv.progress * 100)}%` }} />
        </div>
        <p className="text-xs text-muted mt-1">{lv.next - user.points} pts para el nivel {lv.level + 1}</p>
      </div>
      {children}
    </Card>
  );
}

export function Gallery({ items, canSee, mine, onChanged }: { items: Completion[]; canSee: boolean; mine?: boolean; onChanged?: () => void }) {
  const [open, setOpen] = useState<Completion | null>(null);
  const [full, setFull] = useState<string | null>(null);
  useEffect(() => {
    setFull(null);
    if (open) loadPhoto(open.leagueId, open.id).then(setFull).catch(() => {});
  }, [open]);

  if (!canSee) return <Card><Empty icon={<Lock className="size-8" />} title="Perfil privado" text="Agrégalo como amigo para ver sus fotos." /></Card>;
  if (!items.length) return <Card><Empty icon={<Images className="size-8" />} title="Sin fotos todavía" text={mine ? "Completa misiones y tus fotos validadas aparecerán aquí." : "Aún no tiene fotos validadas."} /></Card>;

  async function remove(item: Completion) {
    if (!confirm(item.status === "valid" ? `¿Eliminar esta foto? Perderás los ${item.points} puntos que ganaste.` : "¿Eliminar esta foto?")) return;
    try {
      await deleteCompletion(item);
      toast.success("Foto eliminada");
      setOpen(null);
      onChanged?.();
    } catch (e) { toast.error(errMsg(e)); }
  }
  return (
    <>
      <div className="grid grid-cols-3 gap-1 rounded-3xl overflow-hidden">
        {items.map((g) => (
          <button key={g.leagueId + g.id} onClick={() => setOpen(g)} className="relative aspect-square bg-brand-50">
            <img src={g.thumb} alt={g.title} loading="lazy" className="size-full object-cover" />
            {g.status === "pending" && <span className="absolute top-1.5 right-1.5 size-6 rounded-full bg-sun-400 grid place-items-center"><Clock className="size-3.5" /></span>}
          </button>
        ))}
      </div>
      {open && (
        <div className="fixed inset-0 z-[70] bg-black/95 flex flex-col" onClick={() => setOpen(null)}>
          <div className="flex justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
            {mine ? <button onClick={(e) => { e.stopPropagation(); remove(open); }} className="size-11 grid place-items-center text-white" aria-label="Eliminar"><Trash2 className="size-5" /></button> : <span />}
            <button className="size-11 grid place-items-center text-white" aria-label="Cerrar"><X className="size-6" /></button>
          </div>
          <div className="flex-1 min-h-0 relative grid place-items-center">
            <img src={full ?? open.thumb} alt="" className={cn("max-h-full max-w-full object-contain", !full && "blur-sm")} />
            {!full && <Spinner className="absolute text-white" />}
          </div>
          <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-white">
            <p className="font-display font-bold text-xl">{open.emoji} {open.title}</p>
            <p className={cn("text-sm mt-1", open.status === "valid" ? "text-emerald-400" : "text-sun-300")}>
              {open.status === "valid" ? `✓ Validada · +${open.points} pts` : "En validación"} · {fullDate(open.createdAt)}
            </p>
          </div>
        </div>
      )}
    </>
  );
}

/** Shows songs uploaded by a given user right inside their profile. */
export function UserTracks({ userId, title }: { userId: string; title: string }) {
  const allTracks = useLive((s) => s.tracks);
  const { current, playing, playTrack, setExpanded } = usePlayer();
  const mine = allTracks.filter((t) => t.uploadedBy === userId);
  if (!mine.length) return null;

  return (
    <div className="space-y-2.5">
      <p className="font-display font-bold text-lg px-1 flex items-center gap-2">
        <Music2 className="size-5 text-brand-600" /> {title} ({mine.length})
      </p>
      <div className="space-y-2">
        {mine.map((t) => {
          const active = current?.id === t.id && playing;
          return (
            <Card key={t.id} className="p-3 flex items-center gap-3">
              <button onClick={() => { haptic.tap(); playTrack(t, mine); }} className="tap shrink-0">
                <TrackCover track={t} size={50} playing={active} />
              </button>
              <button onClick={() => { playTrack(t, mine); setExpanded(true); }} className="flex-1 min-w-0 text-left">
                <p className="font-display font-bold text-sm truncate">
                  {t.title} {t.isOriginal && <span className="text-xs">🎤</span>}
                </p>
                <p className="text-xs text-muted truncate">
                  {t.artist} · {formatTime(t.durationSec)} · <Heart className="inline size-3 text-rose-500" /> {t.likeCount ?? t.likes?.length ?? 0}
                </p>
              </button>
              <button
                onClick={() => { haptic.tap(); playTrack(t, mine); }}
                className={cn("tap size-10 rounded-full grid place-items-center shrink-0", active ? "bg-brand-600 text-white shadow-float" : "bg-brand-50 text-brand-700")}
                aria-label={active ? "Pausar" : "Reproducir"}
              >
                {active ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current ml-0.5" />}
              </button>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
