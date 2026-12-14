import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { Plus, SendHorizontal, Info, Flag, Ban, LogOut, UserPlus, Check, Music2, Play, Pause } from "lucide-react";
import { toast } from "sonner";
import { format, isSameDay } from "date-fns";
import { es } from "date-fns/locale";
import { useLive, useUsers, avatarOf } from "@/lib/live";
import { usePlayer } from "@/lib/player";
import { useConversation, useMessages } from "@/lib/hooks";
import { sendText, sendImage, sendTrackMessage, markConversationRead, leaveGroup, addGroupMembers, blockUser } from "@/lib/actions";
import { takePhoto, haptic } from "@/lib/native";
import { cn, errMsg, lastSeen } from "@/lib/utils";
import { PageHeader } from "@/components/Layout";
import { Avatar, Button, IconButton, Sheet, Spinner } from "@/components/ui";
import { TrackCover } from "@/components/MusicPlayer";
import { ReportSheet } from "@/components/ReportSheet";
import { useConversationView, usePeopleToAdd, PeoplePicker } from "./Social";
import type { Conversation, Track } from "@/lib/types";

export default function ChatPage() {
  const { id } = useParams<{ id: string }>();
  const uid = useLive((s) => s.uid)!;
  const [, navigate] = useLocation();
  const c = useConversation(id);
  const view = useConversationView(c);
  const users = useUsers(c?.members ?? []);
  const { messages, loading, hasMore, loadOlder } = useMessages(id);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [pickTrack, setPickTrack] = useState(false);
  const [reportMsg, setReportMsg] = useState<string | null>(null);
  const tracks = useLive((s) => s.tracks);
  const { current: playingTrack, playing: isTrackPlaying, playTrack } = usePlayer();
  const stick = useRef(true);

  useEffect(() => { if (c === null) { toast.error("Chat no encontrado"); navigate("/social"); } }, [c, navigate]);
  // mark read on open and whenever someone else writes
  const lastFrom = messages[messages.length - 1]?.from;
  useEffect(() => { if (c) markConversationRead(id); }, [id, !!c, messages.length, lastFrom]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => { if (stick.current) window.scrollTo(0, document.body.scrollHeight); }, [messages.length]);
  useEffect(() => {
    const onScroll = () => { stick.current = window.innerHeight + window.scrollY >= document.body.scrollHeight - 120; };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  async function send() {
    const body = text.trim();
    if (!body) return;
    setText("");
    stick.current = true;
    try { await sendText(id, body); } catch (e) { setText(body); toast.error(errMsg(e)); }
  }

  async function photo() {
    try {
      const blob = await takePhoto("any");
      if (!blob) return;
      setSending(true);
      stick.current = true;
      await sendImage(id, blob);
      haptic.tap();
    } catch (e) { toast.error(errMsg(e)); } finally { setSending(false); }
  }

  async function shareTrackInChat(t: Track) {
    try {
      stick.current = true;
      await sendTrackMessage(id, t);
      setPickTrack(false);
      haptic.success();
    } catch (e) { toast.error(errMsg(e)); }
  }

  function playSharedTrack(trackId: string) {
    const found = tracks.find((t) => t.id === trackId);
    if (found) {
      haptic.tap();
      playTrack(found, tracks);
    } else {
      navigate(`/musica?track=${trackId}`);
    }
  }

  const other = view?.other;
  return (
    <div className="min-h-dvh flex flex-col">
      <PageHeader
        title={c && view ? (
          <Link href={other ? `/u/${other.id}` : "#"} onClick={(e) => { if (!other) { e.preventDefault(); setShowInfo(true); } }} className="flex items-center gap-3 min-w-0">
            <Avatar src={c.type === "group" ? view.avatars[0] : view.avatar} name={view.name} size={40} online={other ? other.online : undefined} />
            <span className="min-w-0">
              <span className="block truncate text-base">{view.name}</span>
              <span className="block text-xs font-sans font-medium text-muted truncate">
                {other ? lastSeen({ online: other.online, lastSeenAt: other.lastSeen ? new Date(other.lastSeen).toISOString() : null }) : `${c.members.length} miembros`}
              </span>
            </span>
          </Link>
        ) : "Chat"}
        right={<IconButton onClick={() => setShowInfo(true)} aria-label="Información"><Info className="size-5" /></IconButton>}
      />

      <div className="flex-1 flex flex-col gap-1 py-3">
        {loading && <div className="grid place-items-center py-10"><Spinner /></div>}
        {hasMore && !loading && (
          <button onClick={() => { stick.current = false; loadOlder(); }} className="self-center text-sm font-semibold text-brand-600 py-2">Ver mensajes anteriores</button>
        )}
        {!loading && messages.length === 0 && (
          <div className="text-center text-muted text-sm py-16"><p className="text-4xl mb-2">👋</p>Saluda y organicen la próxima misión juntos</div>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || !isSameDay(new Date(prev.at), new Date(m.at));
          const mine = m.from === uid;
          const grouped = prev && prev.from === m.from && !newDay && prev.type !== "system";
          const author = users[m.from];
          return (
            <div key={m.id}>
              {newDay && <p className="text-center text-xs text-muted my-3 first-letter:uppercase">{format(new Date(m.at), "EEEE d 'de' MMMM", { locale: es })}</p>}
              {m.type === "system" ? (
                <p className="text-center text-xs text-muted my-2 px-6">{m.text}</p>
              ) : (
                <div className={cn("flex items-end gap-2", mine ? "justify-end" : "justify-start", !grouped && "mt-2")}>
                  {!mine && c?.type === "group" && (grouped ? <span className="w-8" /> : <Avatar src={avatarOf(author)} name={author?.username} size={32} />)}
                  <div
                    onContextMenu={(e) => { if (!mine) { e.preventDefault(); setReportMsg(m.id); } }}
                    className={cn("max-w-[78%] rounded-3xl overflow-hidden", mine ? "bg-brand-600 text-white rounded-br-lg" : "bg-white shadow-card rounded-bl-lg", m.pending && "opacity-60")}
                  >
                    {!mine && c?.type === "group" && !grouped && <p className="text-xs font-bold text-brand-600 px-4 pt-2">{author?.username}</p>}
                    {m.type === "image" && m.image && <img src={m.image} alt="" loading="lazy" className="max-h-80 w-full object-cover" />}
                    {m.type === "track" && m.track && (() => {
                      const active = playingTrack?.id === m.track.id && isTrackPlaying;
                      return (
                        <div className={cn("p-3 flex items-center gap-3 min-w-[210px]", mine ? "bg-brand-700/40" : "bg-brand-50/70")}>
                          <TrackCover track={{ id: m.track.id, title: m.track.title, coverUrl: m.track.coverUrl }} size={48} playing={active} />
                          <div className="flex-1 min-w-0">
                            <p className={cn("text-[10px] font-bold uppercase tracking-wider", mine ? "text-sun-300" : "text-brand-600")}>🎵 GuayGo Música</p>
                            <p className="font-display font-bold text-sm truncate">{m.track.title}</p>
                            <p className={cn("text-xs truncate", mine ? "text-white/80" : "text-muted")}>{m.track.artist}</p>
                          </div>
                          <button
                            onClick={() => playSharedTrack(m.track!.id)}
                            className={cn("tap size-10 rounded-full grid place-items-center shrink-0", mine ? "bg-sun-400 text-ink" : "bg-brand-600 text-white")}
                            aria-label={active ? "Pausar canción" : "Escuchar canción"}
                          >
                            {active ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current ml-0.5" />}
                          </button>
                        </div>
                      );
                    })()}
                    {m.text && <p className="px-4 py-2.5 whitespace-pre-wrap break-words leading-snug">{m.text}</p>}
                    <p className={cn("text-[10px] px-4 pb-1.5 -mt-1 text-right", mine ? "text-white/70" : "text-muted", !m.text && "pt-1.5")}>
                      {format(new Date(m.at), "HH:mm")} {mine && !m.pending && <Check className="inline size-3" />}
                    </p>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {sending && <div className="self-end text-xs text-muted flex items-center gap-2 px-2"><Spinner className="size-4" /> Enviando foto…</div>}
      </div>

      <div className="sticky bottom-0 -mx-4 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-canvas/90 backdrop-blur-xl">
        <div className="flex items-end gap-2">
          <button onClick={photo} className="tap size-12 shrink-0 rounded-2xl bg-brand-50 text-brand-600 grid place-items-center" aria-label="Enviar foto"><Plus className="size-6" /></button>
          <button onClick={() => setPickTrack(true)} className="tap size-12 shrink-0 rounded-2xl bg-sun-300/35 text-sun-600 grid place-items-center" aria-label="Compartir canción"><Music2 className="size-5" /></button>
          <textarea
            rows={1} value={text} placeholder="Escribe un mensaje…" maxLength={2000}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); send(); } }}
            className="flex-1 min-h-12 max-h-32 py-3 px-4 rounded-3xl bg-white border border-line outline-none focus:border-brand-400 resize-none field-sizing-content"
          />
          <button onClick={send} disabled={!text.trim()} className="tap size-12 shrink-0 rounded-full bg-brand-600 text-white grid place-items-center disabled:opacity-40" aria-label="Enviar">
            <SendHorizontal className="size-5" />
          </button>
        </div>
      </div>

      {c && <ChatInfo open={showInfo} onClose={() => setShowInfo(false)} c={c} uid={uid} />}
      <Sheet open={pickTrack} onClose={() => setPickTrack(false)} title="Enviar canción al chat">
        {tracks.length === 0 ? (
          <div className="text-center py-8 space-y-3">
            <p className="text-sm text-muted">Aún no hay canciones en GuayGo Música.</p>
            <Button variant="sun" onClick={() => { setPickTrack(false); navigate("/musica"); }}>Ir a GuayGo Música</Button>
          </div>
        ) : (
          <div className="space-y-2 pb-2 max-h-[60vh] overflow-y-auto">
            {tracks.map((t) => (
              <button
                key={t.id}
                onClick={() => shareTrackInChat(t)}
                className="tap card w-full p-2.5 flex items-center gap-3 text-left hover:bg-brand-50/60"
              >
                <TrackCover track={t} size={46} />
                <div className="flex-1 min-w-0">
                  <p className="font-display font-bold text-sm truncate">{t.title} {t.isOriginal && "🎤"}</p>
                  <p className="text-xs text-muted truncate">{t.artist}</p>
                </div>
                <span className="text-xs font-bold text-brand-600 px-2">Enviar</span>
              </button>
            ))}
          </div>
        )}
      </Sheet>
      <ReportSheet open={!!reportMsg} onClose={() => setReportMsg(null)} targetType="message" targetId={`${id}/${reportMsg ?? ""}`} />
    </div>
  );
}

function ChatInfo({ open, onClose, c, uid }: { open: boolean; onClose: () => void; c: Conversation; uid: string }) {
  const [, navigate] = useLocation();
  const [reporting, setReporting] = useState(false);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const users = useUsers(c.members);
  const people = usePeopleToAdd(c.members);
  const other = c.type === "direct" ? users[c.members.find((m) => m !== uid)!] : null;

  async function leave() {
    if (!confirm("¿Salir del grupo?")) return;
    try { await leaveGroup(c.id); navigate("/social"); } catch (e) { toast.error(errMsg(e)); }
  }
  async function block() {
    if (!other || !confirm(`¿Bloquear a ${other.username}? No podrá escribirte ni enviarte solicitudes.`)) return;
    try { await blockUser(other.id); toast.success("Usuario bloqueado"); onClose(); navigate("/social"); } catch (e) { toast.error(errMsg(e)); }
  }
  return (
    <Sheet open={open} onClose={onClose} title={c.type === "group" ? c.name ?? "Grupo" : "Información"}>
      {!adding ? (
        <>
          <p className="text-sm font-semibold text-muted mb-2">{c.members.length} miembros</p>
          <div className="space-y-1">
            {c.members.map((id) => {
              const m = users[id];
              return (
                <Link key={id} href={id === uid ? "/perfil" : `/u/${id}`} className="tap flex items-center gap-3 p-2 rounded-2xl hover:bg-white">
                  <Avatar src={avatarOf(m)} name={m?.username} size={44} online={m?.online} />
                  <span className="flex-1"><span className="block font-semibold">{id === uid ? "Tú" : m?.username ?? "…"}</span><span className="text-xs text-muted">{id === c.createdBy ? "Creador" : m ? lastSeen({ online: m.online, lastSeenAt: m.lastSeen ? new Date(m.lastSeen).toISOString() : null }) : ""}</span></span>
                </Link>
              );
            })}
          </div>
          <div className="flex flex-col gap-2 mt-5">
            {c.type === "group" ? (
              <>
                <Button variant="soft" icon={<UserPlus className="size-5" />} onClick={() => setAdding(true)}>Agregar personas</Button>
                <Button variant="danger" icon={<LogOut className="size-5" />} onClick={leave}>Salir del grupo</Button>
              </>
            ) : (
              <>
                <Button variant="soft" icon={<Flag className="size-5" />} onClick={() => setReporting(true)}>Reportar a {other?.username}</Button>
                <Button variant="danger" icon={<Ban className="size-5" />} onClick={block}>Bloquear</Button>
              </>
            )}
          </div>
        </>
      ) : (
        <>
          <PeoplePicker people={people} picked={picked} setPicked={setPicked} />
          <div className="grid grid-cols-2 gap-2 mt-4">
            <Button variant="soft" onClick={() => setAdding(false)}>Volver</Button>
            <Button disabled={!picked.length} onClick={async () => { try { await addGroupMembers(c.id, picked); toast.success("Agregados"); setPicked([]); setAdding(false); } catch (e) { toast.error(errMsg(e)); } }}>Agregar ({picked.length})</Button>
          </div>
        </>
      )}
      {other && <ReportSheet open={reporting} onClose={() => setReporting(false)} targetType="user" targetId={other.id} />}
    </Sheet>
  );
}
