import { useState } from "react";
import { Link, useLocation } from "wouter";
import { Plus, KeyRound, Globe, Lock, Zap, CalendarDays, Crown, LogOut, RefreshCw, XCircle, ImagePlus, UserX, MapPin, Users, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { EXPRESS_MINUTES } from "@shared/game";
import { closeLeague, createLeague, joinByCode, joinLeague, kickMember, leaveLeague, renewLeague, setLeagueLogo, updateLeague } from "@/lib/actions";
import { useLive, avatarOf } from "@/lib/live";
import { useRanking } from "@/lib/selectors";
import { useDiscover } from "@/lib/hooks";
import { takePhoto } from "@/lib/native";
import { cn, errMsg, timeLeft } from "@/lib/utils";
import { PageHeader } from "@/components/Layout";
import { Avatar, Button, Card, Empty, Input, Pill, SectionTitle, Sheet, Skeleton, Switch } from "@/components/ui";
import { LeagueHeader } from "./Missions";
import type { League } from "@/lib/types";

export default function LeaguesPage() {
  const { league, leagueLoaded } = useLive();
  return (
    <div className="space-y-4">
      <PageHeader title="Ligas" />
      {!leagueLoaded ? <Skeleton className="h-64" /> : league ? <MyLeague league={league} /> : <NoLeague />}
    </div>
  );
}

function MyLeague({ league }: { league: League }) {
  const uid = useLive((s) => s.uid);
  const { members } = useRanking();
  const [busy, setBusy] = useState<string | null>(null);
  const isAdmin = league.adminId === uid;
  const needed = league.isExpress || league.memberCount <= 2 ? 1 : 2;
  const run = async (key: string, fn: () => Promise<unknown>, msg?: string) => {
    setBusy(key);
    try { await fn(); if (msg) toast.success(msg); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); }
  };

  return (
    <>
      <LeagueHeader league={league} />
      <div className="grid grid-cols-3 gap-2">
        <InfoTile icon={<CalendarDays className="size-5" />} label="Temporada" value={`#${league.season}`} />
        <InfoTile icon={<ShieldCheck className="size-5" />} label="Votos para validar" value={String(needed)} />
        <InfoTile icon={<Zap className="size-5" />} label={league.ended ? "Estado" : "Termina en"} value={league.ended ? "Terminada" : timeLeft(league.endsAt)} />
      </div>

      {league.ended && isAdmin && (
        <Card className="p-5 bg-gradient-to-br from-sun-300/30 to-white">
          <p className="font-display font-bold text-lg">🏁 {league.status === "closed" ? "La liga está cerrada" : "La temporada terminó"}</p>
          <p className="text-sm text-muted mt-1">Renueva para empezar una nueva temporada con los mismos miembros. Los puntos de la temporada vuelven a 0; los puntos totales se conservan.</p>
          <div className="grid grid-cols-2 gap-2 mt-4">
            <Button loading={busy === "renew"} icon={<RefreshCw className="size-4" />} onClick={() => run("renew", () => renewLeague(league), "¡Nueva temporada! 🚀")}>Renovar</Button>
            {league.status !== "closed" && <Button variant="danger" loading={busy === "close"} icon={<XCircle className="size-4" />} onClick={() => confirm("¿Cerrar la liga?") && run("close", () => closeLeague(league), "Liga cerrada")}>Cerrar liga</Button>}
          </div>
        </Card>
      )}

      <Card className="p-2">
        <p className="font-display font-bold px-3 pt-2 pb-1">Miembros ({league.memberCount}{league.isEvent ? "" : `/${league.maxMembers}`})</p>
        {members.map((m) => (
          <div key={m.id} className="flex items-center gap-3 p-2.5">
            <Link href={m.id === uid ? "/perfil" : `/u/${m.id}`}><Avatar src={avatarOf(m)} name={m.username} size={46} online={m.online} /></Link>
            <Link href={m.id === uid ? "/perfil" : `/u/${m.id}`} className="flex-1 min-w-0">
              <p className="font-semibold truncate flex items-center gap-1.5">{m.id === uid ? "Tú" : m.username} {m.isAdmin && <Crown className="size-4 text-sun-500 fill-sun-400" />}</p>
              <p className="text-xs text-muted">#{m.rank} · {m.seasonPoints} pts esta temporada</p>
            </Link>
            {isAdmin && !m.isAdmin && (
              <button className="text-muted p-2" aria-label={`Expulsar a ${m.username}`} onClick={() => confirm(`¿Expulsar a ${m.username}?`) && run("kick", () => kickMember(league, m.id), "Miembro expulsado")}>
                <UserX className="size-5" />
              </button>
            )}
          </div>
        ))}
      </Card>

      {isAdmin && !league.isEvent && (
        <Card className="p-4 space-y-4">
          <p className="font-display font-bold">Administrar liga</p>
          <div className="flex items-center gap-3">
            <Globe className="size-5 text-brand-600" />
            <div className="flex-1"><p className="font-semibold">Liga pública</p><p className="text-xs text-muted">Cualquiera puede encontrarla y unirse</p></div>
            <Switch checked={league.isPublic} onChange={(v) => run("pub", () => updateLeague(league.id, { isPublic: v }))} />
          </div>
          <Button variant="soft" className="w-full" icon={<ImagePlus className="size-5" />} loading={busy === "logo"} onClick={async () => {
            const blob = await takePhoto("any").catch(() => null);
            if (blob) run("logo", () => setLeagueLogo(league.id, blob), "Logo actualizado");
          }}>{league.logo ? "Cambiar logo" : "Agregar logo de la liga"}</Button>
          <Link href="/misiones"><Button variant="soft" className="w-full mt-2" icon={<Plus className="size-5" />}>Crear misión especial</Button></Link>
        </Card>
      )}

      <Button variant="danger" className="w-full" icon={<LogOut className="size-5" />} loading={busy === "leave"}
        onClick={() => confirm(isAdmin && league.memberCount > 1 ? "Eres el admin: la liga pasará al miembro más antiguo. ¿Salir?" : "¿Salir de la liga? Conservas tus puntos totales.") && run("leave", leaveLeague, "Saliste de la liga")}>
        Salir de la liga
      </Button>
    </>
  );
}

const InfoTile = ({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) => (
  <Card className="p-3 text-center">
    <span className="text-brand-600 inline-block">{icon}</span>
    <p className="font-display font-bold text-lg leading-tight">{value}</p>
    <p className="text-[11px] text-muted leading-tight">{label}</p>
  </Card>
);

function NoLeague() {
  const { data, loading, reload } = useDiscover();
  const [code, setCode] = useState("");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [, navigate] = useLocation();
  async function join(fn: () => Promise<unknown>, key: string, name?: string) {
    setBusy(key);
    try {
      await fn();
      toast.success(name ? `¡Te uniste a ${name}! 🎉` : "¡Te uniste a la liga! 🎉");
      navigate("/misiones");
    } catch (e) { toast.error(errMsg(e)); reload(); } finally { setBusy(null); }
  }
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button onClick={() => setCreating(true)} className="tap rounded-3xl p-5 text-left text-white bg-gradient-to-br from-brand-500 to-brand-800 shadow-float">
          <Plus className="size-8" />
          <p className="font-display font-extrabold text-xl mt-2">Crear liga</p>
          <p className="text-sm text-white/80">Invita hasta 10 amigos con un código</p>
        </button>
        <Card className="p-5">
          <KeyRound className="size-7 text-brand-600" />
          <p className="font-display font-extrabold text-xl mt-2">Tengo un código</p>
          <form className="flex gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); join(() => joinByCode(code), "code"); }}>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABC123" maxLength={8} aria-label="Código de la liga"
              className="flex-1 min-w-0 h-12 px-4 rounded-2xl bg-canvas border border-line font-mono font-bold tracking-widest uppercase outline-none focus:border-brand-400" />
            <Button type="submit" loading={busy === "code"} disabled={code.length < 6}>Unirme</Button>
          </form>
        </Card>
      </div>

      {loading ? <Skeleton className="h-40" /> : (
        <>
          {!!data?.events.length && (
            <div>
              <SectionTitle>🎉 Eventos especiales</SectionTitle>
              <div className="space-y-3">
                {data.events.map((e) => (
                  <div key={e.id} className="rounded-3xl p-4 text-white shadow-card" style={{ background: `linear-gradient(120deg, ${e.themeColor || "#1a1a2e"}, #16213e 55%, #0f3460)` }}>
                    <div className="flex items-center gap-3">
                      {e.logo ? <img src={e.logo} alt="" className="size-14 rounded-full object-cover ring-2 ring-sun-400" /> : <span className="size-14 rounded-full bg-white/10 grid place-items-center text-3xl">🎉</span>}
                      <div className="flex-1 min-w-0">
                        <p className="font-display font-extrabold text-xl text-sun-300 truncate">{e.name}</p>
                        <p className="text-sm text-blue-200 flex flex-wrap gap-x-3">
                          <span className="flex items-center gap-1"><Users className="size-4" /> {e.memberCount}</span>
                          {e.venueName && <span className="flex items-center gap-1"><MapPin className="size-4" /> {e.venueName}</span>}
                          <span>Termina en {timeLeft(e.endsAt)}</span>
                        </p>
                      </div>
                    </div>
                    <Button variant="sun" className="w-full mt-4" loading={busy === e.id} onClick={() => join(() => joinLeague(e), e.id, e.name)}>Participar</Button>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div>
            <SectionTitle>Ligas públicas</SectionTitle>
            {data?.leagues.length ? (
              <Card className="p-2">
                {data.leagues.map((l) => (
                  <div key={l.id} className="flex items-center gap-3 p-3">
                    {l.logo ? <img src={l.logo} alt="" className="size-12 rounded-2xl object-cover" /> : <span className="size-12 rounded-2xl bg-brand-50 grid place-items-center text-2xl">{l.isExpress ? "⚡" : "🏆"}</span>}
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold truncate">{l.name}</p>
                      <p className="text-xs text-muted">{l.memberCount}/{l.maxMembers} · {l.isExpress ? "Express" : `${l.durationDays} días`} · termina en {timeLeft(l.endsAt)}</p>
                    </div>
                    <Button size="sm" loading={busy === l.id} onClick={() => join(() => joinLeague(l), l.id, l.name)}>Unirme</Button>
                  </div>
                ))}
              </Card>
            ) : <Card><Empty icon={<Globe className="size-8" />} title="No hay ligas públicas ahora" text="¡Crea la tuya y hazla pública!" /></Card>}
          </div>
        </>
      )}
      {creating && <CreateLeague onClose={() => setCreating(false)} />}
    </>
  );
}

function CreateLeague({ onClose }: { onClose: () => void }) {
  const [, navigate] = useLocation();
  const [f, setF] = useState({ name: "", isPublic: false, kind: "days" as "days" | "express", durationDays: 7, durationMinutes: 30, venueName: "" });
  const [busy, setBusy] = useState(false);
  const short = f.kind === "express" || f.durationDays === 1;
  async function create() {
    setBusy(true);
    try {
      const r = await createLeague({
        name: f.name, isPublic: f.isPublic,
        durationDays: f.kind === "days" ? f.durationDays : 1,
        durationMinutes: f.kind === "express" ? f.durationMinutes : null,
        venueName: short ? f.venueName || null : null,
      });
      toast.success(`¡Liga creada! Código: ${r.code}`);
      onClose();
      navigate("/misiones");
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  }
  return (
    <Sheet open onClose={onClose} title="Crear liga">
      <Input placeholder="Nombre de la liga" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={40} />
      <div className="grid grid-cols-2 gap-2 mt-4">
        {([["days", "Por días", CalendarDays, "1 a 7 días"], ["express", "Express", Zap, "5 a 60 minutos"]] as const).map(([k, l, I, d]) => (
          <button key={k} onClick={() => setF({ ...f, kind: k })} className={cn("tap p-4 rounded-2xl border-2 text-left", f.kind === k ? "border-brand-500 bg-brand-50" : "border-transparent bg-white")}>
            <I className="size-6 text-brand-600" /><p className="font-bold mt-1">{l}</p><p className="text-xs text-muted">{d}</p>
          </button>
        ))}
      </div>
      {f.kind === "days" ? (
        <>
          <p className="text-sm font-semibold mt-4">Duración: <span className="text-brand-600">{f.durationDays} {f.durationDays === 1 ? "día" : "días"}</span></p>
          <input type="range" min={1} max={7} value={f.durationDays} onChange={(e) => setF({ ...f, durationDays: Number(e.target.value) })} className="w-full accent-brand-600" aria-label="Duración en días" />
        </>
      ) : (
        <div className="flex flex-wrap gap-2 mt-4">
          {EXPRESS_MINUTES.map((m) => (
            <button key={m} onClick={() => setF({ ...f, durationMinutes: m })} className={cn("tap h-10 px-4 rounded-xl font-semibold", f.durationMinutes === m ? "bg-brand-600 text-white" : "bg-white")}>{m} min</button>
          ))}
          <p className="text-xs text-muted w-full">Ideal para un evento o una salida: se valida con 1 solo voto.</p>
        </div>
      )}
      {short && <Input className="mt-4" icon={<MapPin className="size-5" />} placeholder="Lugar (opcional): bar, playa, evento…" value={f.venueName} onChange={(e) => setF({ ...f, venueName: e.target.value })} maxLength={60} />}
      <div className="flex items-center gap-3 mt-4 card p-4">
        {f.isPublic ? <Globe className="size-5 text-brand-600" /> : <Lock className="size-5 text-brand-600" />}
        <div className="flex-1"><p className="font-semibold">{f.isPublic ? "Pública" : "Privada"}</p><p className="text-xs text-muted">{f.isPublic ? "Aparece en la lista para que cualquiera se una" : "Solo con el código de invitación"}</p></div>
        <Switch checked={f.isPublic} onChange={(v) => setF({ ...f, isPublic: v })} />
      </div>
      <div className="flex flex-wrap gap-2 mt-3"><Pill className="bg-brand-50 text-brand-700">Máx. 10 jugadores</Pill><Pill className="bg-brand-50 text-brand-700">Misiones nuevas cada día</Pill></div>
      <Button className="w-full mt-5" loading={busy} disabled={f.name.trim().length < 3} onClick={create}>Crear liga</Button>
    </Sheet>
  );
}
