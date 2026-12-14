import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { Search, MessageCircle, Users, UserPlus, Send, Check, X, Plus, Megaphone, Share2, Clock } from "lucide-react";
import { toast } from "sonner";
import { useLive, useUsers, avatarOf, toPublic } from "@/lib/live";
import { useFriendLists, useRanking } from "@/lib/selectors";
import { useAsync } from "@/lib/hooks";
import { acceptFriend, createGroup, openDirect, removeFriend, requestFriend, searchUsers } from "@/lib/actions";
import { share } from "@/lib/native";
import { webUrl } from "@/lib/platform";
import { cn, chatTime, errMsg, lastSeen } from "@/lib/utils";
import { Avatar, Button, Card, Count, Empty, Input, Segmented, Sheet, Skeleton } from "@/components/ui";
import type { Conversation, PublicUser } from "@/lib/types";

export default function SocialPage({ tab: initial }: { tab?: "chats" | "amigos" }) {
  const [tab, setTab] = useState<"chats" | "amigos">(initial ?? "chats");
  const lists = useFriendLists();
  const { conversations, uid } = useLive();
  const unread = conversations.filter((c) => c.lastMessage && c.lastMessage.from !== uid && c.lastAt > (c.reads?.[uid!] ?? 0)).length;
  useEffect(() => { if (initial) setTab(initial); }, [initial]);
  return (
    <div className="pt-1 space-y-4">
      <Segmented value={tab} onChange={setTab} options={[
        { value: "chats", label: <><MessageCircle className="size-4" /> Chats {unread > 0 && <Count n={unread} className="ring-0" />}</> },
        { value: "amigos", label: <><Users className="size-4" /> Amigos {!!lists.received.length && <Count n={lists.received.length} className="ring-0 bg-red-500" />}</> },
      ]} />
      {tab === "chats" ? <Chats /> : <Friends />}
    </div>
  );
}

// ---------------------------------------------------------------- chats
export function useConversationView(c: Conversation | undefined | null) {
  const uid = useLive((s) => s.uid);
  const users = useUsers(c ? c.members.slice(0, 4) : []);
  return useMemo(() => {
    if (!c) return null;
    const otherId = c.type === "direct" ? c.members.find((m) => m !== uid) ?? null : null;
    const other = otherId ? users[otherId] : null;
    return {
      name: c.type === "group" ? c.name ?? "Grupo" : other?.username ?? "…",
      avatar: c.type === "direct" ? avatarOf(other) : null,
      avatars: c.members.filter((m) => m !== uid).slice(0, 3).map((m) => avatarOf(users[m])),
      other,
      otherId,
      unread: !!c.lastMessage && c.lastMessage.from !== uid && c.lastAt > (c.reads?.[uid!] ?? 0),
    };
  }, [c, users, uid]);
}

function ChatRow({ c }: { c: Conversation }) {
  const v = useConversationView(c)!;
  return (
    <Link href={`/chat/${c.id}`} className={cn("tap flex items-center gap-3 p-3 rounded-2xl", v.unread && "bg-brand-50/60")}>
      {c.type === "group" ? (
        <span className="relative size-14 shrink-0">
          {v.avatars.map((a, i) => (
            <Avatar key={i} src={a} size={i === 0 ? 40 : 30} className={cn("absolute ring-2 ring-white", i === 0 && "left-0 top-0", i === 1 && "right-0 top-1", i === 2 && "right-2 bottom-0")} />
          ))}
        </span>
      ) : <Avatar src={v.avatar} name={v.name} size={56} online={v.other?.online} />}
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2">
          <p className="font-bold truncate flex-1">{v.name}</p>
          <span className="text-xs text-muted shrink-0">{c.lastAt ? chatTime(c.lastAt) : ""}</span>
        </div>
        <div className="flex items-center gap-2">
          <p className={cn("text-sm truncate flex-1", v.unread ? "text-ink font-semibold" : "text-muted")}>
            {c.type === "group" && <span className="text-brand-600">{c.members.length} miembros · </span>}
            {c.lastMessage ? c.lastMessage.text : "Empieza la conversación"}
          </p>
          {v.unread && <span className="size-2.5 rounded-full bg-brand-600" />}
        </div>
      </div>
    </Link>
  );
}

function Chats() {
  const conversations = useLive((s) => s.conversations);
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Card className="p-4 flex items-center gap-4">
        <span className="size-12 rounded-2xl bg-brand-50 text-brand-600 grid place-items-center shrink-0"><Megaphone className="size-6" /></span>
        <div className="flex-1">
          <p className="font-display font-bold">¡Organiza el plan!</p>
          <p className="text-sm text-muted">Crea un grupo con tu liga o amigos para ir juntos a las misiones.</p>
        </div>
      </Card>
      <Button className="w-full" variant="soft" icon={<Plus className="size-5" />} onClick={() => setCreating(true)}>Nuevo grupo</Button>
      {!conversations.length ? (
        <Card><Empty icon={<MessageCircle className="size-8" />} title="Sin conversaciones" text="Escribe a tus amigos o compañeros de liga desde su perfil, o crea un grupo." /></Card>
      ) : (
        <Card className="p-2">{conversations.map((c) => <ChatRow key={c.id} c={c} />)}</Card>
      )}
      <NewGroupSheet open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

export function usePeopleToAdd(exclude: string[] = []) {
  const lists = useFriendLists();
  const { members } = useRanking();
  const uid = useLive((s) => s.uid);
  return useMemo(() => {
    const skip = new Set([uid, ...exclude]);
    const map = new Map<string, PublicUser & { tag: string }>();
    members.forEach((m) => !skip.has(m.id) && map.set(m.id, { ...m, tag: "Liga" }));
    lists.friends.forEach((f) => !skip.has(f.id) && map.set(f.id, { ...f, tag: map.has(f.id) ? "Liga · Amigo" : "Amigo" }));
    return [...map.values()];
  }, [lists.friends, members, uid, exclude.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
}

function NewGroupSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const people = usePeopleToAdd();
  const { members } = useRanking();
  const uid = useLive((s) => s.uid);
  const [, navigate] = useLocation();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    try {
      const id = await createGroup(name, picked);
      onClose();
      setName(""); setPicked([]);
      navigate(`/chat/${id}`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Nuevo grupo" full>
      <Input placeholder="Nombre del grupo (ej. Los del jangueo)" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
      {members.length > 1 && (
        <button onClick={() => setPicked(members.filter((m) => m.id !== uid).map((m) => m.id))} className="text-sm font-semibold text-brand-600 mt-3">+ Agregar a toda mi liga</button>
      )}
      <PeoplePicker people={people} picked={picked} setPicked={setPicked} />
      <Button className="w-full mt-4 sticky bottom-0" loading={busy} disabled={name.trim().length < 2 || picked.length === 0} onClick={create}>
        Crear grupo ({picked.length})
      </Button>
    </Sheet>
  );
}

export function PeoplePicker({ people, picked, setPicked }: { people: (PublicUser & { tag?: string })[]; picked: string[]; setPicked: (v: string[]) => void }) {
  return (
    <div className="mt-3 space-y-1">
      {people.map((p) => {
        const on = picked.includes(p.id);
        return (
          <button key={p.id} onClick={() => setPicked(on ? picked.filter((x) => x !== p.id) : [...picked, p.id])} className={cn("tap w-full flex items-center gap-3 p-2.5 rounded-2xl", on && "bg-brand-50")}>
            <Avatar src={avatarOf(p)} name={p.username} size={44} />
            <span className="flex-1 text-left"><span className="block font-semibold">{p.username}</span>{p.tag && <span className="text-xs text-muted">{p.tag}</span>}</span>
            <span className={cn("size-6 rounded-full border-2 grid place-items-center", on ? "bg-brand-600 border-brand-600 text-white" : "border-slate-300")}>{on && <Check className="size-4" />}</span>
          </button>
        );
      })}
      {people.length === 0 && <p className="text-sm text-muted text-center py-6">Agrega amigos o únete a una liga para crear grupos.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- friends
function Friends() {
  const lists = useFriendLists();
  const [, navigate] = useLocation();
  const [sub, setSub] = useState<"friends" | "received" | "sent">("friends");
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const search = useAsync(() => searchUsers(debounced), [debounced], debounced.length >= 2);

  const act = async (fn: () => Promise<any>, msg?: string) => { try { const r = await fn(); if (msg) toast.success(msg); return r; } catch (e) { toast.error(errMsg(e)); } };
  const message = async (userId: string) => { const id = await act(() => openDirect(userId)); if (id) navigate(`/chat/${id}`); };
  const relation = (id: string) =>
    lists.friends.some((f) => f.id === id) ? "friends" : lists.sent.some((f) => f.id === id) ? "sent" : lists.received.some((f) => f.id === id) ? "received" : "none";

  return (
    <>
      <Input icon={<Search className="size-5" />} placeholder="Buscar usuario o ID…" value={q} onChange={(e) => setQ(e.target.value)} autoCapitalize="none"
        right={q && <button onClick={() => setQ("")} className="text-muted" aria-label="Borrar"><X className="size-5" /></button>} />

      {debounced.length >= 2 ? (
        <Card className="p-2">
          {search.loading && <Skeleton className="h-16 m-2" />}
          {!search.loading && search.data?.length === 0 && <p className="text-center text-muted text-sm py-6">No encontramos a “{debounced}”</p>}
          {search.data?.map(toPublic).map((u) => {
            const rel = relation(u.id);
            return (
              <div key={u.id} className="flex items-center gap-3 p-2.5">
                <Link href={`/u/${u.id}`}><Avatar src={avatarOf(u)} name={u.username} size={48} /></Link>
                <Link href={`/u/${u.id}`} className="flex-1 min-w-0"><p className="font-semibold truncate">{u.username}</p><p className="text-xs text-muted">ID: {u.publicId} · Nivel {u.level}</p></Link>
                {rel === "none" && <Button size="sm" icon={<UserPlus className="size-4" />} onClick={() => act(() => requestFriend(u.id), "Solicitud enviada")}>Agregar</Button>}
                {rel === "sent" && <span className="text-xs text-muted flex items-center gap-1"><Clock className="size-3.5" /> Enviada</span>}
                {rel === "received" && <Button size="sm" variant="sun" onClick={() => act(() => requestFriend(u.id), "¡Ahora son amigos!")}>Aceptar</Button>}
                {rel === "friends" && <Button size="sm" variant="soft" onClick={() => message(u.id)} aria-label="Escribir"><MessageCircle className="size-4" /></Button>}
              </div>
            );
          })}
        </Card>
      ) : (
        <>
          <div className="flex bg-white rounded-2xl shadow-card p-1">
            {([["friends", "Amigos", Users, 0], ["received", "Solicitudes", UserPlus, lists.received.length], ["sent", "Enviadas", Send, 0]] as const).map(([k, label, I, n]) => (
              <button key={k} onClick={() => setSub(k)} className={cn("tap flex-1 h-11 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5", sub === k ? "text-brand-700 bg-brand-50" : "text-muted")}>
                <I className="size-4" /> {label} {n > 0 && <span className="min-w-5 h-5 px-1 rounded-full bg-red-500 text-white text-[11px] grid place-items-center">{n}</span>}
              </button>
            ))}
          </div>

          {sub === "friends" ? (
            <>
              <p className="font-semibold px-1">Mis amigos ({lists.friends.length})</p>
              {lists.friends.length ? lists.friends.map((f) => (
                <Card key={f.id} className="p-3 flex items-center gap-3">
                  <Link href={`/u/${f.id}`}><Avatar src={avatarOf(f)} name={f.username} size={60} online={f.online} /></Link>
                  <Link href={`/u/${f.id}`} className="flex-1 min-w-0">
                    <p className="font-bold text-lg leading-tight truncate">{f.username}</p>
                    <p className="text-sm text-muted">ID: {f.publicId} · Nivel {f.level}</p>
                    <p className={cn("text-sm", f.online ? "text-emerald-600 font-medium" : "text-muted")}>{lastSeen({ online: f.online, lastSeenAt: f.lastSeen ? new Date(f.lastSeen).toISOString() : null })}</p>
                  </Link>
                  <button onClick={() => message(f.id)} className="tap size-12 rounded-2xl bg-brand-50 text-brand-600 grid place-items-center" aria-label={`Escribir a ${f.username}`}>
                    <MessageCircle className="size-6 fill-brand-600" />
                  </button>
                </Card>
              )) : <Card><Empty icon={<Users className="size-8" />} title="Aún no tienes amigos" text="Busca usuarios por nombre o ID, o agrega a tus compañeros de liga." /></Card>}
            </>
          ) : sub === "received" ? (
            lists.received.length ? lists.received.map((f) => (
              <Card key={f.id} className="p-3 flex items-center gap-3">
                <Link href={`/u/${f.id}`}><Avatar src={avatarOf(f)} name={f.username} size={52} /></Link>
                <Link href={`/u/${f.id}`} className="flex-1 min-w-0"><p className="font-bold truncate">{f.username}</p><p className="text-xs text-muted">Quiere ser tu amigo · +10 pts</p></Link>
                <Button size="sm" variant="ghost" aria-label="Rechazar" onClick={() => act(() => removeFriend(f.id))}><X className="size-4" /></Button>
                <Button size="sm" onClick={async () => { const bonus = await act(() => acceptFriend(f.friendshipId)); if (bonus !== undefined) toast.success(bonus ? `¡Ahora son amigos! +${bonus} pts` : "¡Ahora son amigos!"); }}><Check className="size-4" /> Aceptar</Button>
              </Card>
            )) : <Card><Empty icon={<UserPlus className="size-8" />} title="Sin solicitudes" /></Card>
          ) : (
            lists.sent.length ? lists.sent.map((f) => (
              <Card key={f.id} className="p-3 flex items-center gap-3">
                <Avatar src={avatarOf(f)} name={f.username} size={52} />
                <div className="flex-1 min-w-0"><p className="font-bold truncate">{f.username}</p><p className="text-xs text-muted">Esperando respuesta</p></div>
                <Button size="sm" variant="danger" onClick={() => act(() => removeFriend(f.id), "Solicitud cancelada")}>Cancelar</Button>
              </Card>
            )) : <Card><Empty icon={<Send className="size-8" />} title="No has enviado solicitudes" /></Card>
          )}

          <div className="card p-5 bg-gradient-to-br from-brand-50 to-white flex items-center gap-4">
            <div className="text-5xl">🤝</div>
            <div className="flex-1">
              <p className="font-display font-bold text-lg">¡Juega con tus amigos!</p>
              <p className="text-sm text-muted">Añade amigos para completar misiones juntos y subir en el ranking.</p>
              <Button size="sm" className="mt-3" icon={<Share2 className="size-4" />}
                onClick={async () => { const r = await share({ title: "GuayGo", text: "¡Únete a GuayGo conmigo! 📸", url: webUrl("/") }); if (r === "copied") toast.success("Enlace copiado"); }}>
                Invitar amigos
              </Button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
