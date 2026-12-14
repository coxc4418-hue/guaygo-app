import { useState } from "react";
import { Redirect } from "wouter";
import { BarChart3, CalendarDays, Star, ListChecks, Music2, Flag, Users, Megaphone, Trash2, Plus, ImagePlus, Ban, Check, Play, Pause } from "lucide-react";
import { toast } from "sonner";
import { admin, deleteTrack, setLeagueLogo } from "@/lib/actions";
import { useAsync } from "@/lib/hooks";
import { useLive, useUsers, avatarOf } from "@/lib/live";
import { usePlayer } from "@/lib/player";
import { takePhoto } from "@/lib/native";
import { cn, errMsg, fullDate, ago, timeLeft } from "@/lib/utils";
import { PageHeader } from "@/components/Layout";
import { Avatar, Button, Card, Input, Pill, Switch, Textarea } from "@/components/ui";
import { TrackCover } from "@/components/MusicPlayer";
import type { Template } from "@/lib/types";

const tabs = [
  ["stats", "Resumen", BarChart3], ["events", "Eventos", CalendarDays], ["missions", "Especiales", Star], ["templates", "Banco", ListChecks],
  ["tracks", "Música", Music2], ["reports", "Reportes", Flag], ["users", "Usuarios", Users], ["broadcast", "Aviso", Megaphone],
] as const;
type Tab = (typeof tabs)[number][0];

const act = async <T,>(fn: () => Promise<T>, msg?: string) => {
  try { const r = await fn(); if (msg) toast.success(msg); return r; } catch (e) { toast.error(errMsg(e)); }
};

export default function AdminPage() {
  const isAdmin = useLive((s) => s.isAdmin);
  const [tab, setTab] = useState<Tab>("stats");
  if (!isAdmin) return <Redirect to="/" />;
  return (
    <div className="space-y-4">
      <PageHeader title="Administración" />
      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
        {tabs.map(([k, l, I]) => (
          <button key={k} onClick={() => setTab(k)} className={cn("tap shrink-0 h-10 px-4 rounded-xl text-sm font-semibold flex items-center gap-1.5", tab === k ? "bg-brand-600 text-white" : "bg-white text-muted")}>
            <I className="size-4" /> {l}
          </button>
        ))}
      </div>
      {tab === "stats" && <Stats />}
      {tab === "events" && <Events />}
      {tab === "missions" && <Specials />}
      {tab === "templates" && <Templates />}
      {tab === "tracks" && <Tracks />}
      {tab === "reports" && <Reports />}
      {tab === "users" && <UsersTab />}
      {tab === "broadcast" && <Broadcast />}
    </div>
  );
}

function Stats() {
  const { data } = useAsync(admin.stats, []);
  const items = [["users", "Usuarios", "👥"], ["activeToday", "Activos 24h", "🔥"], ["events", "Eventos", "🏆"], ["photosToday", "Fotos hoy", "📸"], ["openReports", "Reportes abiertos", "🚩"]] as const;
  return (
    <div className="grid grid-cols-2 gap-3">
      {items.map(([k, l, e]) => (
        <Card key={k} className="p-4"><p className="text-2xl">{e}</p><p className="font-display font-extrabold text-3xl mt-1">{data?.[k] ?? "–"}</p><p className="text-sm text-muted">{l}</p></Card>
      ))}
    </div>
  );
}

function Events() {
  const list = useAsync(admin.events, []);
  const [f, setF] = useState({ name: "", venueName: "", venueAddress: "", themeColor: "#1a1a2e", durationDays: 7, dailyMissions: 0 });
  return (
    <>
      <Card className="p-4 space-y-3">
        <p className="font-display font-bold">Nuevo evento especial</p>
        <p className="text-xs text-muted">Liga destacada sin límite de participantes. Agrégale misiones en “Especiales”.</p>
        <Input placeholder="Nombre (ej. LA CASA URBANA)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <Input placeholder="Lugar" value={f.venueName} onChange={(e) => setF({ ...f, venueName: e.target.value })} />
        <Input placeholder="Dirección (opcional)" value={f.venueAddress} onChange={(e) => setF({ ...f, venueAddress: e.target.value })} />
        <div className="grid grid-cols-3 gap-2 text-sm">
          <label>Color<input type="color" value={f.themeColor} onChange={(e) => setF({ ...f, themeColor: e.target.value })} className="w-full h-11 rounded-xl" /></label>
          <label>Días<input type="number" min={1} max={60} value={f.durationDays} onChange={(e) => setF({ ...f, durationDays: Number(e.target.value) })} className="w-full h-11 px-3 rounded-xl border border-line" /></label>
          <label>Misiones diarias<input type="number" min={0} max={40} value={f.dailyMissions} onChange={(e) => setF({ ...f, dailyMissions: Number(e.target.value) })} className="w-full h-11 px-3 rounded-xl border border-line" /></label>
        </div>
        <Button className="w-full" disabled={f.name.trim().length < 3} onClick={async () => { await act(() => admin.createEvent({ ...f, venueName: f.venueName || null, venueAddress: f.venueAddress || null }), "Evento creado"); list.reload(); }}>Crear evento</Button>
      </Card>
      {list.data?.map((e) => (
        <Card key={e.id} className="p-4 flex items-center gap-3">
          <button onClick={async () => { const blob = await takePhoto("any").catch(() => null); if (blob) { await act(() => setLeagueLogo(e.id, blob), "Logo actualizado"); list.reload(); } }}
            className="size-14 rounded-full bg-brand-50 grid place-items-center overflow-hidden shrink-0" aria-label="Cambiar logo">
            {e.logo ? <img src={e.logo} alt="" className="size-full object-cover" /> : <ImagePlus className="size-6 text-brand-600" />}
          </button>
          <div className="flex-1 min-w-0">
            <p className="font-bold truncate">{e.name} <span className="font-mono text-xs text-muted">{e.code}</span></p>
            <p className="text-xs text-muted">{e.memberCount} participantes · termina en {timeLeft(e.endsAt)}</p>
          </div>
          <Switch checked={e.status === "active"} onChange={async (v) => { await act(() => admin.setEventStatus(e.id, v)); list.reload(); }} />
        </Card>
      ))}
    </>
  );
}

function Specials() {
  const list = useAsync(admin.globalMissions, []);
  const [f, setF] = useState({ title: "", emoji: "🎉", venueName: "", description: "", points: 30, startsAt: "", endsAt: "" });
  return (
    <>
      <Card className="p-4 space-y-3">
        <p className="font-display font-bold">Misión especial para todas las ligas</p>
        <p className="text-xs text-muted">Aparece en todas las ligas activas (ej. “Sábado en La Casa Urbana”). Todos pueden completarla. Los admins de cada liga también pueden crear misiones propias desde Misiones.</p>
        <div className="flex gap-2"><Input className="w-20" value={f.emoji} onChange={(e) => setF({ ...f, emoji: e.target.value })} maxLength={4} /><Input className="flex-1" placeholder="Misión" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
        <Input placeholder="Lugar (opcional)" value={f.venueName} onChange={(e) => setF({ ...f, venueName: e.target.value })} />
        <Textarea rows={2} placeholder="Detalles (opcional)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        <div className="grid grid-cols-3 gap-2 text-sm">
          <label>Puntos<input type="number" min={5} max={100} value={f.points} onChange={(e) => setF({ ...f, points: Number(e.target.value) })} className="w-full h-11 px-3 rounded-xl border border-line" /></label>
          <label className="col-span-2">Desde<input type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} className="w-full h-11 px-2 rounded-xl border border-line" /></label>
          <label className="col-span-3">Hasta<input type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} className="w-full h-11 px-2 rounded-xl border border-line" /></label>
        </div>
        <Button className="w-full" icon={<Plus className="size-4" />} disabled={f.title.trim().length < 4} onClick={async () => {
          await act(() => admin.addGlobalMission({
            title: f.title.trim(), emoji: f.emoji, points: f.points, venueName: f.venueName || null, description: f.description || null,
            startsAt: f.startsAt ? new Date(f.startsAt).getTime() : null, endsAt: f.endsAt ? new Date(f.endsAt).getTime() : null,
          }), "Misión creada");
          list.reload();
        }}>Crear misión</Button>
      </Card>
      {list.data?.map((m) => (
        <Card key={m.id} className="p-4 flex items-center gap-3">
          <span className="text-3xl">{m.emoji}</span>
          <div className="flex-1 min-w-0">
            <p className="font-semibold">{m.title}</p>
            <p className="text-xs text-muted">{m.points} pts{m.venueName ? ` · ${m.venueName}` : ""}{m.endsAt ? ` · hasta ${fullDate(m.endsAt)}` : ""}</p>
          </div>
          <button onClick={async () => { if (confirm("¿Eliminar misión?")) { await act(() => admin.deleteGlobalMission(m.id), "Eliminada"); list.reload(); } }} className="text-red-500 p-2" aria-label="Eliminar"><Trash2 className="size-5" /></button>
        </Card>
      ))}
    </>
  );
}

function Templates() {
  const templates = useLive((s) => s.templates);
  const [f, setF] = useState({ t: "", e: "📷", p: 10 });
  const save = (list: Template[], msg?: string) => act(() => admin.setTemplates(list), msg);
  return (
    <>
      <Card className="p-4 space-y-3">
        <p className="font-display font-bold">Banco de misiones diarias</p>
        <p className="text-xs text-muted">Cada liga recibe cada día un paquete al azar sacado de aquí. {templates.filter((t) => t.a !== false).length} activas. Para quitar una, desactívala (no se borran para no afectar fotos anteriores).</p>
        <div className="flex gap-2">
          <Input className="w-20" value={f.e} onChange={(e) => setF({ ...f, e: e.target.value })} maxLength={4} />
          <Input className="flex-1" placeholder="Nueva misión" value={f.t} onChange={(e) => setF({ ...f, t: e.target.value })} />
          <Input className="w-24" type="number" value={f.p} onChange={(e) => setF({ ...f, p: Number(e.target.value) })} />
        </div>
        <Button className="w-full" disabled={f.t.trim().length < 4} onClick={async () => { await save([...templates, { t: f.t.trim(), e: f.e, p: f.p, a: true }], "Agregada"); setF({ ...f, t: "" }); }}>Agregar al banco</Button>
      </Card>
      <Card className="p-2">
        {templates.map((t, i) => (
          <div key={i} className={cn("flex items-center gap-3 p-2.5", t.a === false && "opacity-50")}>
            <span className="text-2xl w-8 text-center">{t.e}</span>
            <span className="flex-1 text-sm">{t.t}</span>
            <Pill className="bg-brand-50 text-brand-700">{t.p}</Pill>
            <Switch checked={t.a !== false} onChange={(v) => save(templates.map((x, j) => (j === i ? { ...x, a: v } : x)))} />
          </div>
        ))}
      </Card>
    </>
  );
}

function Tracks() {
  const tracks = useLive((s) => s.tracks);
  const { current, playing, playTrack } = usePlayer();
  const [f, setF] = useState({ title: "", artist: "", url: "/music/", durationSec: 180 });
  return (
    <>
      <Card className="p-4 space-y-3">
        <p className="font-display font-bold">Biblioteca musical (oficial y comunidad)</p>
        <p className="text-xs text-muted">Los usuarios pueden subir sus propias canciones desde <b>Música</b>. Aquí también puedes añadir enlaces externos o moderar cualquier tema publicado.</p>
        <Input placeholder="Título" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <Input placeholder="Artista" value={f.artist} onChange={(e) => setF({ ...f, artist: e.target.value })} />
        <Input placeholder="/music/archivo.mp3 o enlace https" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} />
        <Input type="number" placeholder="Duración (segundos)" value={f.durationSec} onChange={(e) => setF({ ...f, durationSec: Number(e.target.value) })} />
        <Button className="w-full" disabled={!f.title || !f.artist || f.url.length < 8} onClick={async () => { await act(() => admin.addTrack({ ...f, coverUrl: null }), "Canción agregada"); setF({ title: "", artist: "", url: "/music/", durationSec: 180 }); }}>Agregar canción por enlace</Button>
      </Card>
      {tracks.map((t) => {
        const active = current?.id === t.id && playing;
        return (
          <Card key={t.id} className="p-3.5 flex items-center gap-3">
            <TrackCover track={t} size={48} playing={active} />
            <div className="flex-1 min-w-0">
              <p className="font-semibold truncate">{t.title} {t.isOriginal && <Pill className="bg-sun-300/40 text-sun-600 ml-1 py-0.5">🎤 Propio</Pill>}</p>
              <p className="text-xs text-muted truncate">{t.artist} · ▶ {t.plays ?? 0} · ❤️ {t.likeCount ?? t.likes?.length ?? 0}</p>
            </div>
            <button onClick={() => playTrack(t, tracks)} className="tap size-10 rounded-full bg-brand-50 text-brand-700 grid place-items-center shrink-0" aria-label={active ? "Pausar" : "Reproducir"}>
              {active ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current ml-0.5" />}
            </button>
            <button onClick={async () => { if (confirm("¿Quitar canción?")) { await act(() => deleteTrack(t), "Eliminada"); } }} className="text-red-500 p-2" aria-label="Eliminar"><Trash2 className="size-5" /></button>
          </Card>
        );
      })}
    </>
  );
}

function Reports() {
  const list = useAsync(admin.reports, []);
  const users = useUsers([...new Set((list.data ?? []).flatMap((r: any) => [r.reporter, r.targetType === "user" ? r.targetId : ""]).filter(Boolean))]);
  if (!list.data?.length) return <Card className="p-8 text-center text-muted">Sin reportes 🎉</Card>;
  return (
    <>
      {list.data.map((r: any) => (
        <Card key={r.id} className={cn("p-4", r.status !== "open" && "opacity-60")}>
          <p className="font-semibold">{r.reason}</p>
          <p className="text-xs text-muted">
            {r.targetType === "user" ? `Usuario: ${users[r.targetId]?.username ?? r.targetId}` : r.targetType === "completion" ? "Foto de misión" : r.targetType === "track" ? "Canción" : "Mensaje de chat"} · reportado por {users[r.reporter]?.username ?? "…"} · {ago(r.at)}
          </p>
          {r.status === "open" && (
            <div className="flex flex-wrap gap-2 mt-3">
              <Button size="sm" variant="soft" icon={<Check className="size-4" />} onClick={async () => { await act(() => admin.resolveReport(r, false), "Marcado como revisado"); list.reload(); }}>Sin acción</Button>
              {r.targetType !== "user" && <Button size="sm" variant="danger" icon={<Trash2 className="size-4" />} onClick={async () => { await act(() => admin.resolveReport(r, true), "Contenido eliminado"); list.reload(); }}>Borrar contenido</Button>}
              {r.targetType === "user" && <Button size="sm" variant="danger" icon={<Ban className="size-4" />} onClick={async () => { if (confirm("¿Suspender a este usuario?")) { await act(() => admin.setBanned(r.targetId, true), "Usuario suspendido"); await admin.resolveReport(r, false); list.reload(); } }}>Suspender</Button>}
            </div>
          )}
        </Card>
      ))}
    </>
  );
}

function UsersTab() {
  const [q, setQ] = useState("");
  const list = useAsync(() => admin.users(q), [q]);
  return (
    <>
      <Input placeholder="Buscar por usuario o ID" value={q} onChange={(e) => setQ(e.target.value)} />
      <Card className="p-2">
        {list.data?.map((u) => (
          <div key={u.id} className="flex items-center gap-3 p-2.5">
            <Avatar src={avatarOf(u)} name={u.username} size={40} />
            <div className="flex-1 min-w-0">
              <p className="font-semibold truncate">{u.username} {u.banned && <Pill className="bg-red-100 text-red-600 ml-1">suspendido</Pill>}</p>
              <p className="text-xs text-muted truncate">ID {u.publicId} · {u.points} pts</p>
            </div>
            <Button size="sm" variant={u.banned ? "soft" : "danger"} onClick={async () => { await act(() => admin.setBanned(u.id, !u.banned), u.banned ? "Reactivado" : "Suspendido"); list.reload(); }}>
              {u.banned ? "Reactivar" : "Suspender"}
            </Button>
          </div>
        ))}
      </Card>
    </>
  );
}

function Broadcast() {
  const [f, setF] = useState({ title: "", body: "" });
  return (
    <Card className="p-4 space-y-3">
      <p className="font-display font-bold">Enviar aviso a todos</p>
      <p className="text-xs text-muted">Llega a las notificaciones de todos los usuarios. Úsalo con moderación.</p>
      <Input placeholder="Título" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={60} />
      <Textarea rows={3} placeholder="Mensaje" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={200} />
      <Button className="w-full" icon={<Megaphone className="size-4" />} disabled={f.title.length < 2 || f.body.length < 2}
        onClick={async () => { if (!confirm("¿Enviar a todos los usuarios?")) return; const n = await act(() => admin.broadcast(f.title, f.body)); if (n !== undefined) { toast.success(`Enviado a ${n} usuarios`); setF({ title: "", body: "" }); } }}>
        Enviar
      </Button>
    </Card>
  );
}
