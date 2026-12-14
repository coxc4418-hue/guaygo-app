import { useState } from "react";
import { Link } from "wouter";
import { Target, Copy, Users, CalendarDays, Plus, ChevronRight, Clock, CheckCircle2, Lock, MapPin, Share2, Images, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useLive, useUsers } from "@/lib/live";
import { useMissions } from "@/lib/selectors";
import { createSpecial, deleteSpecial } from "@/lib/actions";
import { share } from "@/lib/native";
import { webUrl } from "@/lib/platform";
import { cn, errMsg, fullDate, timeLeft } from "@/lib/utils";
import { Button, Card, Empty, Input, Pill, Segmented, Sheet, Skeleton, Textarea } from "@/components/ui";
import { useMissionFlow } from "@/components/MissionFlow";
import type { League, Mission } from "@/lib/types";

export default function MissionsPage() {
  const { league, uid, leagueLoaded } = useLive();
  const { missions } = useMissions();
  const open = useMissionFlow((s) => s.open);
  const [filter, setFilter] = useState<"available" | "all" | "collage">("available");
  const [creating, setCreating] = useState(false);

  if (!leagueLoaded) return <div className="space-y-3 pt-2"><Skeleton className="h-28" /><Skeleton className="h-96" /></div>;
  if (!league) {
    return (
      <Card className="mt-2">
        <Empty icon={<Target className="size-8" />} title="Aún no tienes liga" text="Las misiones del día aparecen cuando te unes a una liga."
          action={<Link href="/ligas"><Button>Buscar o crear liga</Button></Link>} />
      </Card>
    );
  }
  const isAdmin = league.adminId === uid;
  const specials = missions.filter((m) => m.kind !== "daily");
  const daily = missions.filter((m) => m.kind === "daily");
  const available = daily.filter((m) => m.state === "available").length;
  const shown = filter === "available" ? daily.filter((m) => m.state === "available" || m.state === "pending") : daily;

  return (
    <div className="space-y-4 pt-1">
      <LeagueHeader league={league} />

      {league.ended ? (
        <Card className="p-5 text-center">
          <p className="text-3xl">🏁</p>
          <p className="font-display font-bold text-lg mt-1">{league.status === "closed" ? "La liga fue cerrada" : "La temporada terminó"}</p>
          <p className="text-muted text-sm">{isAdmin ? "Renueva la liga para una nueva temporada." : "Espera a que el admin renueve la liga o únete a otra."}</p>
          <Link href="/ligas"><Button className="mt-4" variant="soft">Ir a ligas</Button></Link>
        </Card>
      ) : (
        <>
          {(specials.length > 0 || isAdmin) && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <p className="font-display font-bold text-lg">⭐ Misiones especiales</p>
                {isAdmin && <Button size="sm" variant="soft" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>Crear</Button>}
              </div>
              {specials.map((m) => <SpecialCard key={m.id} m={m} onOpen={() => open(m)} canDelete={isAdmin && m.kind === "special"} leagueId={league.id} />)}
              {specials.length === 0 && <p className="text-sm text-muted px-1">Crea una misión de encuentro: “Vamos todos a comer a…”. Todos los de la liga pueden completarla.</p>}
            </div>
          )}

          <Card className="p-4">
            <div className="flex items-start gap-3 mb-4">
              <span className="size-12 rounded-2xl bg-brand-50 text-brand-600 grid place-items-center"><Target className="size-6" /></span>
              <div className="flex-1">
                <p className="font-display font-bold text-xl leading-tight">Misiones del día</p>
                <p className="text-sm text-muted">Completa retos y gana puntos.</p>
              </div>
              <Pill className="bg-sun-400 text-ink">{available} disponibles</Pill>
            </div>
            <Segmented value={filter} onChange={setFilter} options={[
              { value: "available", label: "Disponibles" }, { value: "all", label: "Todas" }, { value: "collage", label: <><Images className="size-4" /> Collage</> },
            ]} />
            {filter !== "collage" ? (
              <>
                <div className="flex flex-wrap gap-3 text-[11px] text-muted mt-3 px-1">
                  <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-emerald-500" /> Validada</span>
                  <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-sun-400" /> En validación</span>
                  <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-slate-300" /> Hecha por otro</span>
                </div>
                <div className="mt-3 flex flex-col gap-2.5">
                  {daily.length === 0 && <Skeleton className="h-40" />}
                  {shown.map((m) => <MissionRow key={m.id} m={m} onOpen={() => open(m)} />)}
                  {daily.length > 0 && shown.length === 0 && <p className="text-center text-muted text-sm py-8">¡Completaron todas! Mañana llegan nuevas misiones 🌅</p>}
                </div>
              </>
            ) : <Collage />}
          </Card>
        </>
      )}
      <CreateSpecialSheet open={creating} onClose={() => setCreating(false)} league={league} />
    </div>
  );
}

export function LeagueHeader({ league }: { league: League }) {
  const event = league.isEvent || !!league.logo;
  async function invite() {
    const r = await share({ title: league.name, text: `¡Únete a mi liga "${league.name}" en GuayGo! Código: ${league.code}`, url: webUrl(`/l/${league.code}`) });
    if (r === "copied") toast.success("Invitación copiada");
  }
  return (
    <div className={cn("rounded-3xl p-4 shadow-card relative overflow-hidden", event ? "text-white" : "bg-white border-l-[6px] border-brand-600")}
      style={event ? { background: `linear-gradient(120deg, ${league.themeColor || "#1a1a2e"}, #16213e 55%, #0f3460)` } : undefined}>
      <div className="flex items-start gap-3">
        {league.logo && <img src={league.logo} alt="" className="size-14 rounded-full object-cover ring-2 ring-sun-400 shrink-0" />}
        <div className="flex-1 min-w-0">
          <p className={cn("font-display font-extrabold text-2xl truncate", event && "text-sun-300")}>{league.name}</p>
          <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-sm mt-1", event ? "text-blue-200" : "text-muted")}>
            <span className="flex items-center gap-1"><Users className="size-4" /> {league.memberCount} {league.memberCount === 1 ? "miembro" : "miembros"}</span>
            <span className="flex items-center gap-1"><CalendarDays className="size-4" /> {league.isExpress ? `Express · ${timeLeft(league.endsAt)}` : `Hasta el ${fullDate(league.endsAt - 1)}`}</span>
            {league.venueName && <span className="flex items-center gap-1"><MapPin className="size-4" /> {league.venueName}</span>}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <button onClick={() => { navigator.clipboard?.writeText(league.code); toast.success("Código copiado"); }}
            className={cn("tap font-mono font-bold px-3 py-1.5 rounded-xl text-sm flex items-center gap-1.5", event ? "bg-sun-400/20 text-sun-300 border border-sun-400/50" : "bg-brand-50 text-brand-700")}>
            {league.code} <Copy className="size-3.5" />
          </button>
          <button onClick={invite} className={cn("text-xs font-semibold flex items-center gap-1", event ? "text-blue-200" : "text-brand-600")}><Share2 className="size-3.5" /> Invitar</button>
        </div>
      </div>
    </div>
  );
}

function MissionRow({ m, onOpen }: { m: Mission; onOpen: () => void }) {
  const st = {
    available: { cls: "border-line bg-white", chip: null },
    pending: { cls: "border-sun-400 bg-sun-300/10", chip: <span className="text-sun-600 flex items-center gap-1"><Clock className="size-3.5" /> En validación…</span> },
    done: { cls: "border-emerald-400 bg-emerald-50", chip: <span className="text-emerald-600 flex items-center gap-1"><CheckCircle2 className="size-3.5" /> ¡Validada!</span> },
    taken: { cls: "border-line bg-slate-50 opacity-70", chip: <span className="text-muted flex items-center gap-1"><Lock className="size-3.5" /> La hizo {m.takenBy}</span> },
  }[m.state];
  return (
    <button disabled={m.state !== "available"} onClick={onOpen} className={cn("tap w-full flex items-center gap-3 p-3 rounded-2xl border text-left", st.cls)}>
      <span className="size-14 rounded-2xl bg-brand-50 grid place-items-center text-3xl shrink-0">{m.emoji}</span>
      <span className="flex-1 min-w-0">
        <span className="block font-semibold leading-snug">{m.title}</span>
        <span className="flex items-center gap-3 text-sm mt-0.5">
          <span className="font-bold text-brand-600">{m.points} pts</span>
          {st.chip && <span className="text-xs font-semibold">{st.chip}</span>}
        </span>
      </span>
      {m.state === "available" && <ChevronRight className="size-5 text-muted shrink-0" />}
    </button>
  );
}

function SpecialCard({ m, onOpen, canDelete, leagueId }: { m: Mission; onOpen: () => void; canDelete: boolean; leagueId: string }) {
  const done = m.state === "done", pending = m.state === "pending";
  return (
    <div className="relative">
      <button onClick={onOpen} disabled={m.state !== "available"} className="tap w-full text-left rounded-3xl p-4 bg-gradient-to-br from-sun-400 to-sun-500 text-ink shadow-card relative overflow-hidden">
        <span className="absolute -right-3 -bottom-4 text-7xl opacity-80">{m.emoji}</span>
        <Pill className="bg-ink text-sun-300">⭐ {m.kind === "global" ? "EVENTO" : "ESPECIAL"} · {m.points} pts</Pill>
        <p className="font-display font-extrabold text-xl leading-tight mt-2 pr-16">{m.title}</p>
        {m.venueName && <p className="text-sm font-semibold mt-1 flex items-center gap-1"><MapPin className="size-4" /> {m.venueName}</p>}
        <p className="text-xs mt-2 font-medium">
          {done ? "✅ ¡La completaste!" : pending ? "⏳ Tu foto está en validación" : `${m.doneCount} ya la hicieron${m.endsAt ? ` · termina en ${timeLeft(m.endsAt)}` : ""}`}
        </p>
      </button>
      {canDelete && (
        <button aria-label="Eliminar misión" onClick={async () => { if (confirm("¿Eliminar esta misión especial?")) { try { await deleteSpecial(leagueId, m.ref); } catch (e) { toast.error(errMsg(e)); } } }}
          className="absolute top-3 right-3 size-9 rounded-xl bg-ink/10 grid place-items-center text-ink"><Trash2 className="size-4" /></button>
      )}
    </div>
  );
}

function Collage() {
  const completions = useLive((s) => s.completions);
  const valid = completions.filter((c) => c.status === "valid").sort((a, b) => b.createdAt - a.createdAt);
  const users = useUsers([...new Set(valid.map((c) => c.userId))]);
  if (!valid.length) return <p className="text-center text-muted text-sm py-8">Las fotos validadas de la liga aparecerán aquí.</p>;
  return (
    <div className="grid grid-cols-3 gap-1.5 mt-3">
      {valid.map((c) => (
        <Link key={c.id} href={`/u/${c.userId}`} className="relative aspect-square rounded-xl overflow-hidden bg-brand-50">
          <img src={c.thumb} alt={c.title} loading="lazy" className="size-full object-cover" />
          <span className="absolute inset-x-0 bottom-0 p-1 text-[10px] text-white bg-gradient-to-t from-black/70 truncate">{c.emoji} {users[c.userId]?.username}</span>
        </Link>
      ))}
    </div>
  );
}

function CreateSpecialSheet({ open, onClose, league }: { open: boolean; onClose: () => void; league: League }) {
  const [f, setF] = useState({ title: "", emoji: "🍔", venueName: "", description: "", points: 30, endsAt: "" });
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      await createSpecial(league.id, { ...f, venueName: f.venueName || null, description: f.description || null, endsAt: f.endsAt ? new Date(f.endsAt).getTime() : null });
      toast.success("Misión especial creada. Avisamos a toda la liga 🔔");
      onClose();
      setF({ ...f, title: "", venueName: "", description: "" });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  const emojis = ["🍔", "🌭", "🍕", "☕", "🍦", "🏖️", "⚽", "🎤", "🎉", "📍", "🌅", "🎨"];
  return (
    <Sheet open={open} onClose={onClose} title="Nueva misión especial">
      <p className="text-sm text-muted mb-4">Una misión de encuentro para toda la liga. Ej: “Ve a comer perros calientes a Chacho Burger y tómate una foto”.</p>
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-2">
        {emojis.map((e) => (
          <button key={e} onClick={() => setF({ ...f, emoji: e })} className={cn("tap size-12 shrink-0 rounded-2xl text-2xl", f.emoji === e ? "bg-brand-600" : "bg-white")}>{e}</button>
        ))}
      </div>
      <div className="flex flex-col gap-3 mt-2">
        <Input placeholder="¿Qué hay que hacer?" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={120} />
        <Input icon={<MapPin className="size-5" />} placeholder="Lugar (opcional)" value={f.venueName} onChange={(e) => setF({ ...f, venueName: e.target.value })} maxLength={80} />
        <Textarea rows={2} placeholder="Detalles: hora, dirección… (opcional)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={400} />
        <label className="text-sm font-semibold">Puntos: <span className="text-brand-600">{f.points}</span>
          <input type="range" min={10} max={100} step={5} value={f.points} onChange={(e) => setF({ ...f, points: Number(e.target.value) })} className="w-full accent-brand-600 mt-1" />
        </label>
        <label className="text-sm font-semibold">Disponible hasta (opcional)
          <input type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} className="mt-1 w-full h-12 px-4 rounded-2xl bg-white border border-line" />
        </label>
      </div>
      <Button className="w-full mt-5" loading={busy} disabled={f.title.trim().length < 4} onClick={save}>Crear y avisar a la liga</Button>
    </Sheet>
  );
}
