import { useEffect, useMemo } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { ArrowRight, Users, Camera, ShieldCheck, Trophy, ChevronRight, UserPlus, Flame, CalendarDays, MapPin, Sparkles, Music2, Play, Pause } from "lucide-react";
import { toast } from "sonner";
import { useMe, useSuggestions, useDiscover } from "@/lib/hooks";
import { useMissions, useStories, useBadges } from "@/lib/selectors";
import { requestFriend } from "@/lib/actions";
import { avatarOf, useLive } from "@/lib/live";
import { usePlayer } from "@/lib/player";
import { share, haptic } from "@/lib/native";
import { webUrl } from "@/lib/platform";
import { cn, errMsg, timeLeft } from "@/lib/utils";
import { levelInfo } from "@shared/game";
import { Avatar, Card, Count, Pill, Skeleton } from "@/components/ui";
import { TrackCover } from "@/components/MusicPlayer";
import { useStoryViewer } from "@/components/StoryViewer";
import { useMissionFlow } from "@/components/MissionFlow";

export default function HomePage() {
  const me = useMe();
  const stories = useStories();
  const { missions } = useMissions();
  const badges = useBadges();
  const openStory = useStoryViewer((s) => s.open);
  const openMission = useMissionFlow((s) => s.open);
  const search = useSearch();
  const [, navigate] = useLocation();

  // deep link from a notification: /?story=<userId>
  useEffect(() => {
    const id = new URLSearchParams(search).get("story");
    if (id && stories.users.some((u) => u.userId === id)) {
      openStory(id);
      navigate("/", { replace: true });
    }
  }, [search, stories.users, openStory, navigate]);

  const recommended = useMemo(() => missions.find((m) => m.state === "available"), [missions]);

  if (me.loading || !me.user) {
    return <div className="space-y-4 pt-2"><Skeleton className="h-32" /><Skeleton className="h-24" /><Skeleton className="h-52" /></div>;
  }
  const user = me.user;
  const lv = levelInfo(user.points);
  const myStory = stories.users.find((u) => u.isMe);
  const firstPending = stories.users.find((u) => !u.isMe && u.unvoted > 0);

  return (
    <div className="space-y-4 pt-1">
      <Link href="/perfil" className="card tap flex items-center gap-4 p-4">
        <button onClick={(e) => { if (myStory) { e.preventDefault(); openStory(myStory.userId); } }} className="shrink-0">
          <Avatar src={avatarOf(user)} name={user.username} size={84} ring={myStory ? "story" : undefined} />
        </button>
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold text-2xl truncate">{user.username}</p>
          <Pill className="bg-brand-50 text-brand-700 mt-1">⭐ Nivel {lv.level}</Pill>
          <div className="flex items-center gap-5 mt-2">
            <div><p className="font-display font-extrabold text-2xl text-sun-500 leading-none">{user.points}</p><p className="text-xs text-muted">puntos</p></div>
            <span className="h-8 w-px bg-line" />
            <div><p className="font-display font-extrabold text-2xl text-violet-500 leading-none">{me.stats.photos}</p><p className="text-xs text-muted">fotos</p></div>
          </div>
        </div>
        <ChevronRight className="size-5 text-muted" />
      </Link>

      {me.league && (
        <Card className="p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="font-display font-bold">Historias de tu liga</p>
            {badges.pendingValidations > 0 && firstPending && (
              <button onClick={() => openStory(firstPending.userId)} className="text-sm font-semibold text-brand-600 flex items-center gap-1">
                Validar {badges.pendingValidations} <ArrowRight className="size-4" />
              </button>
            )}
          </div>
          {stories.users.length > 0 ? (
            <div className="flex gap-4 overflow-x-auto no-scrollbar -mx-1 px-1">
              {stories.users.map((u) => (
                <button key={u.userId} onClick={() => openStory(u.userId)} className="tap flex flex-col items-center gap-1 w-16 shrink-0">
                  <span className="relative">
                    <Avatar src={u.avatarUrl} name={u.username} size={62} ring={u.unvoted > 0 ? "story" : u.isMe ? "brand" : "seen"} />
                    <Count n={u.unvoted} className="absolute -top-1 -right-1 bg-red-500" />
                  </span>
                  <span className="text-xs font-medium truncate w-full text-center">{u.isMe ? "Tú" : u.username}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">Aún no hay fotos hoy. ¡Sé el primero en completar una misión!</p>
          )}
        </Card>
      )}

      {!me.league && (
        <div className="rounded-3xl p-5 bg-gradient-to-br from-brand-500 to-brand-800 text-white shadow-float relative overflow-hidden">
          <div className="absolute -right-8 -bottom-10 text-[9rem] opacity-20 select-none">🏆</div>
          <Pill className="bg-sun-400 text-ink">EMPIEZA AQUÍ</Pill>
          <h2 className="text-2xl font-extrabold mt-3 leading-tight">Únete a una liga<br />o crea la tuya</h2>
          <p className="text-white/80 text-sm mt-2 max-w-[16rem]">Juega con amigos (hasta 10) o entra a un evento especial.</p>
          <Link href="/ligas" className="tap inline-flex items-center gap-2 mt-4 h-12 px-5 rounded-2xl bg-sun-400 text-ink font-bold">Ver ligas <ArrowRight className="size-5" /></Link>
        </div>
      )}

      {me.league && recommended && (
        <div className="rounded-3xl p-5 bg-gradient-to-br from-brand-500 to-brand-800 text-white shadow-float relative overflow-hidden">
          <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[6.5rem] drop-shadow-2xl select-none animate-float">{recommended.kind === "daily" ? "📸" : recommended.emoji}</div>
          <Pill className="bg-sun-400 text-ink"><Flame className="size-3.5" /> {recommended.kind === "daily" ? "MISIÓN RECOMENDADA" : "MISIÓN ESPECIAL"}</Pill>
          <h2 className="text-[1.6rem] font-extrabold mt-3 leading-tight max-w-[14rem]">
            {user.missions === 0 ? "¡Completa tu primera misión y gana puntos!" : "¡Sigue sumando puntos!"}
          </h2>
          <p className="text-white/90 mt-2 max-w-[13rem]">{recommended.emoji} {recommended.title}</p>
          <Pill className="bg-white text-ink mt-3 text-sm">⭐ +{recommended.points} pts</Pill>
          <button onClick={() => openMission(recommended)} className="tap flex items-center gap-2 mt-4 h-12 px-5 rounded-2xl bg-sun-400 text-ink font-bold">
            Empezar misión <ArrowRight className="size-5" />
          </button>
        </div>
      )}

      <Link href="/perfil" className="card tap block p-4">
        <div className="flex items-center justify-between">
          <p className="font-display font-bold">Tu progreso</p>
          <ChevronRight className="size-5 text-muted" />
        </div>
        <div className="flex items-center gap-4 mt-3">
          <div className="relative size-16 shrink-0 grid place-items-center">
            <svg viewBox="0 0 100 100" className="absolute inset-0 size-full"><polygon points="50,4 92,27 92,73 50,96 8,73 8,27" fill="#ffd75e" stroke="#ffc629" strokeWidth="6" /></svg>
            <span className="relative font-display font-extrabold text-2xl text-sun-600">{lv.level}</span>
          </div>
          <div className="flex-1">
            <p className="text-sm text-muted">{lv.next - user.points} pts para el nivel {lv.level + 1}</p>
            <div className="h-3 rounded-full bg-brand-50 mt-2 overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-sun-400 to-sun-500 transition-all" style={{ width: `${Math.max(4, lv.progress * 100)}%` }} />
            </div>
            <p className="text-xs font-semibold text-brand-600 mt-1">{Math.round(lv.progress * 100)}%</p>
          </div>
        </div>
      </Link>

      <MusicSpotlight />
      <Events />
      <PeopleBubbles />

      <div>
        <p className="font-display font-bold text-lg px-1 mb-3">Cómo funciona</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { i: Users, c: "bg-brand-50 text-brand-600", t: "Únete a una liga", d: "Busca o crea tu propia liga", to: "/ligas" },
            { i: Camera, c: "bg-emerald-50 text-emerald-600", t: "Completa misiones", d: "Haz fotos y gana puntos", to: "/misiones" },
            { i: ShieldCheck, c: "bg-violet-50 text-violet-600", t: "La comunidad valida", d: "Obtén votos positivos", to: "/" },
            { i: Trophy, c: "bg-sun-300/30 text-sun-600", t: "Sube en el ranking", d: "Compite y gana recompensas", to: "/ranking" },
          ].map(({ i: I, c, t, d, to }) => (
            <Link key={t} href={to} className="card tap p-4 flex flex-col items-center text-center gap-1.5">
              <span className={cn("size-12 rounded-full grid place-items-center", c)}><I className="size-6" /></span>
              <p className="font-semibold text-sm leading-tight mt-1">{t}</p>
              <p className="text-xs text-muted leading-snug">{d}</p>
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={async () => {
            const r = await share({ title: "GuayGo", text: "¡Únete a GuayGo y completemos misiones juntos! 📸", url: webUrl("/") });
            if (r === "copied") toast.success("Enlace copiado");
          }}
          className="card tap p-4 text-left bg-gradient-to-br from-brand-50 to-white"
        >
          <p className="font-display font-bold">Invita a tus amigos</p>
          <p className="text-xs text-muted mt-1">Cuantos más amigos, más diversión. +10 pts por cada amistad nueva</p>
          <p className="text-3xl mt-2">🙌</p>
        </button>
        <Link href="/ranking" className="card tap p-4 bg-gradient-to-br from-sun-300/25 to-white">
          <p className="font-display font-bold">Ranking semanal</p>
          <p className="text-xs text-muted mt-1">{me.league ? `Termina en ${timeLeft(me.league.endsAt)}` : "Descubre quiénes son los mejores"}</p>
          <p className="text-3xl mt-2">🏆</p>
        </Link>
      </div>
    </div>
  );
}

function MusicSpotlight() {
  const tracks = useLive((s) => s.tracks);
  const { current, playing, playTrack } = usePlayer();
  const latest = tracks[0];
  const isPlayingLatest = !!latest && current?.id === latest.id && playing;
  const originals = tracks.filter((t) => t.isOriginal).length;

  return (
    <Card className="p-4 bg-gradient-to-br from-white via-white to-brand-50/90 border border-brand-100/70">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <span className="size-8 rounded-xl bg-brand-600 text-white grid place-items-center">
            <Music2 className="size-4" />
          </span>
          <div>
            <p className="font-display font-bold leading-tight">GuayGo Música</p>
            <p className="text-[11px] text-muted">
              {tracks.length > 0
                ? `${tracks.length} ${tracks.length === 1 ? "tema" : "temas"}${originals ? ` · ${originals} originales 🎤` : ""}`
                : "Sube tus temas propios y compártelos"}
            </p>
          </div>
        </div>
        <Link href="/musica" className="text-sm font-semibold text-brand-600 flex items-center gap-0.5 shrink-0">
          Explorar <ChevronRight className="size-4" />
        </Link>
      </div>

      {latest ? (
        <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-white shadow-card">
          <button
            onClick={() => { haptic.tap(); playTrack(latest, tracks); }}
            className="tap relative shrink-0"
            aria-label={isPlayingLatest ? "Pausar" : "Reproducir"}
          >
            <TrackCover track={latest} size={52} playing={isPlayingLatest} />
          </button>
          <Link href={`/musica?track=${latest.id}`} className="flex-1 min-w-0">
            <p className="font-display font-bold text-sm truncate">
              {latest.title} {latest.isOriginal && <span className="text-xs">🎤</span>}
            </p>
            <p className="text-xs text-muted truncate">Último lanzamiento · {latest.artist}</p>
          </Link>
          <button
            onClick={() => { haptic.tap(); playTrack(latest, tracks); }}
            className="tap size-10 rounded-full bg-brand-600 text-white grid place-items-center shadow-float shrink-0"
            aria-label={isPlayingLatest ? "Pausar" : "Reproducir"}
          >
            {isPlayingLatest ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current ml-0.5" />}
          </button>
        </div>
      ) : (
        <Link href="/musica" className="tap flex items-center justify-between p-3 rounded-2xl bg-brand-50/80 text-brand-700 text-sm font-semibold">
          <span>🎤 Sube tu primera canción o demo</span>
          <ArrowRight className="size-4 shrink-0" />
        </Link>
      )}
    </Card>
  );
}

function Events() {
  const { data } = useDiscover();
  if (!data?.events.length) return null;
  return (
    <div>
      <p className="font-display font-bold text-lg px-1 mb-3 flex items-center gap-2"><Sparkles className="size-5 text-sun-500" /> Eventos especiales</p>
      <div className="flex gap-3 overflow-x-auto no-scrollbar -mx-4 px-4">
        {data.events.map((e) => (
          <Link key={e.id} href="/ligas" className="tap shrink-0 w-64 rounded-3xl p-4 text-white shadow-card relative overflow-hidden"
            style={{ background: `linear-gradient(135deg, ${e.themeColor || "#1a1a2e"}, #0f1b4d)` }}>
            <div className="flex items-center gap-3">
              {e.logo ? <img src={e.logo} alt="" className="size-12 rounded-full object-cover ring-2 ring-sun-400" /> : <span className="size-12 rounded-full bg-white/15 grid place-items-center text-2xl">🎉</span>}
              <div className="min-w-0">
                <p className="font-display font-bold text-sun-300 truncate">{e.name}</p>
                <p className="text-xs text-white/70">{e.memberCount} participando</p>
              </div>
            </div>
            {e.venueName && <p className="text-sm mt-3 flex items-center gap-1.5"><MapPin className="size-4" /> {e.venueName}</p>}
            <p className="text-xs text-white/70 mt-1 flex items-center gap-1.5"><CalendarDays className="size-3.5" /> Termina en {timeLeft(e.endsAt)}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

function PeopleBubbles() {
  const people = useSuggestions();
  if (!people.length) return null;
  async function add(id: string, name: string) {
    try {
      await requestFriend(id);
      toast.success(`Solicitud enviada a ${name}`);
    } catch (e) {
      toast.error(errMsg(e));
    }
  }
  return (
    <Card className="p-4 overflow-hidden relative bg-gradient-to-b from-white to-brand-50">
      <p className="font-display font-bold">Personas para conocer</p>
      <p className="text-xs text-muted">Toca la burbuja dorada para agregar</p>
      <div className="flex flex-wrap justify-center gap-x-5 gap-y-4 mt-4">
        {people.map((u, i) => (
          <div key={u.id} className="flex flex-col items-center gap-1 w-16 animate-float" style={{ animationDelay: `${i * -0.8}s`, animationDuration: `${5 + (i % 3)}s` }}>
            <span className="relative">
              <Link href={`/u/${u.id}`}><Avatar src={avatarOf(u)} name={u.username} size={56} online={u.online} /></Link>
              <button onClick={() => add(u.id, u.username)} aria-label={`Agregar a ${u.username}`}
                className="tap absolute -bottom-1 -right-1 size-7 rounded-full bg-sun-400 text-ink grid place-items-center ring-2 ring-white shadow">
                <UserPlus className="size-3.5" />
              </button>
            </span>
            <span className="text-[11px] font-medium truncate w-full text-center">{u.username}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}
