import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { Share2, Copy, Send, MessageCircle, Check, Users } from "lucide-react";
import { toast } from "sonner";
import { useLive, useUsers, avatarOf } from "@/lib/live";
import { openDirect, sendTrackMessage } from "@/lib/actions";
import { share, haptic } from "@/lib/native";
import { webUrl } from "@/lib/platform";
import { errMsg } from "@/lib/utils";
import { Avatar, Button, Input, Sheet } from "./ui";
import { TrackCover } from "./MusicPlayer";
import type { Track } from "@/lib/types";

export function ShareTrackSheet({ track, onClose }: { track: Track | null; onClose: () => void }) {
  const { uid, conversations, friendships } = useLive();
  const [, navigate] = useLocation();
  const [note, setNote] = useState("");
  const [sentTo, setSentTo] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const friendIds = useMemo(
    () =>
      friendships
        .filter((f) => f.status === "accepted")
        .map((f) => f.users.find((u) => u !== uid)!)
        .filter(Boolean),
    [friendships, uid],
  );

  const directOtherIds = useMemo(
    () =>
      conversations
        .filter((c) => c.type === "direct")
        .map((c) => c.members.find((m) => m !== uid)!)
        .filter(Boolean),
    [conversations, uid],
  );

  const userMap = useUsers([...new Set([...friendIds, ...directOtherIds])]);

  // Show existing conversations first, then friends without an open conversation
  const directUsersWithChat = useMemo(() => new Set(directOtherIds), [directOtherIds]);
  const extraFriends = useMemo(() => friendIds.filter((id) => !directUsersWithChat.has(id)), [friendIds, directUsersWithChat]);

  if (!track) return null;

  async function sendToConversation(cid: string, label: string) {
    if (!track) return;
    setBusyId(cid);
    try {
      await sendTrackMessage(cid, track, note);
      haptic.success();
      setSentTo((s) => ({ ...s, [cid]: true }));
      toast.success(`Tema enviado a ${label} 🎵`, {
        action: { label: "Abrir chat", onClick: () => { onClose(); navigate(`/chat/${cid}`); } },
      });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusyId(null);
    }
  }

  async function sendToFriend(friendId: string, label: string) {
    if (!track) return;
    setBusyId(`f:${friendId}`);
    try {
      const cid = await openDirect(friendId);
      await sendTrackMessage(cid, track, note);
      haptic.success();
      setSentTo((s) => ({ ...s, [`f:${friendId}`]: true }));
      toast.success(`Tema enviado a ${label} 🎵`, {
        action: { label: "Abrir chat", onClick: () => { onClose(); navigate(`/chat/${cid}`); } },
      });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusyId(null);
    }
  }

  async function shareExternal() {
    if (!track) return;
    const url = webUrl(`/musica?track=${track.id}`);
    const text = track.isOriginal
      ? `🎤 Escucha "${track.title}" de ${track.artist} (tema propio) en GuayGo Música`
      : `🎵 Escucha "${track.title}" · ${track.artist} en GuayGo Música`;
    const r = await share({ title: `${track.title} · GuayGo Música`, text, url });
    if (r === "copied") toast.success("Enlace copiado al portapapeles");
  }

  async function copyLink() {
    if (!track) return;
    const url = webUrl(`/musica?track=${track.id}`);
    await navigator.clipboard?.writeText(url).catch(() => {});
    toast.success("Enlace copiado");
  }

  return (
    <Sheet open={!!track} onClose={onClose} title="Compartir canción">
      <div className="space-y-4 pb-2">
        <div className="card p-3 flex items-center gap-3">
          <TrackCover track={track} size={52} />
          <div className="min-w-0 flex-1">
            <p className="font-display font-bold truncate">{track.title}</p>
            <p className="text-xs text-muted truncate">{track.artist}{track.isOriginal ? " · 🎤 Tema propio" : ""}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button variant="primary" size="sm" icon={<Share2 className="size-4" />} onClick={shareExternal}>
            Compartir enlace
          </Button>
          <Button variant="soft" size="sm" icon={<Copy className="size-4" />} onClick={copyLink}>
            Copiar link
          </Button>
        </div>

        <div>
          <p className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">Enviar a un chat de GuayGo</p>
          <Input
            placeholder="Mensaje opcional (ej. ¡Escucha mi nuevo tema! 🔥)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            className="h-12 mb-3"
          />

          {conversations.length === 0 && extraFriends.length === 0 ? (
            <div className="card p-5 text-center text-sm text-muted">
              <MessageCircle className="size-7 mx-auto text-brand-400 mb-1.5" />
              Agrega amigos o inicia un chat para compartir temas directo por mensaje.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
              {conversations.map((c) => {
                const otherId = c.type === "direct" ? c.members.find((m) => m !== uid) : null;
                const other = otherId ? userMap[otherId] : null;
                const label = c.type === "group" ? (c.name || "Grupo") : (other?.username || "Chat");
                const isSent = !!sentTo[c.id];
                return (
                  <div key={c.id} className="card p-2.5 flex items-center gap-3">
                    {c.type === "group" ? (
                      <span className="size-10 rounded-full bg-brand-100 text-brand-700 grid place-items-center shrink-0">
                        <Users className="size-5" />
                      </span>
                    ) : (
                      <Avatar src={avatarOf(other)} name={label} size={40} online={other?.online} />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm truncate">{label}</p>
                      <p className="text-[11px] text-muted">{c.type === "group" ? `${c.members.length} miembros` : "Chat directo"}</p>
                    </div>
                    <Button
                      size="sm"
                      variant={isSent ? "soft" : "primary"}
                      loading={busyId === c.id}
                      disabled={isSent}
                      icon={isSent ? <Check className="size-4" /> : <Send className="size-3.5" />}
                      onClick={() => sendToConversation(c.id, label)}
                    >
                      {isSent ? "Enviado" : "Enviar"}
                    </Button>
                  </div>
                );
              })}

              {extraFriends.map((fid) => {
                const u = userMap[fid];
                if (!u) return null;
                const key = `f:${fid}`;
                const isSent = !!sentTo[key];
                return (
                  <div key={key} className="card p-2.5 flex items-center gap-3">
                    <Avatar src={avatarOf(u)} name={u.username} size={40} online={u.online} />
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm truncate">{u.username}</p>
                      <p className="text-[11px] text-muted">Amigo</p>
                    </div>
                    <Button
                      size="sm"
                      variant={isSent ? "soft" : "primary"}
                      loading={busyId === key}
                      disabled={isSent}
                      icon={isSent ? <Check className="size-4" /> : <Send className="size-3.5" />}
                      onClick={() => sendToFriend(fid, u.username)}
                    >
                      {isSent ? "Enviado" : "Enviar"}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}
