import { useState } from "react";
import { useLocation, useParams, Redirect } from "wouter";
import { UserPlus, MessageCircle, Check, Clock, MoreHorizontal, Flag, Ban, UserMinus } from "lucide-react";
import { toast } from "sonner";
import { acceptFriend, blockUser, openDirect, removeFriend, requestFriend } from "@/lib/actions";
import { useLive } from "@/lib/live";
import { useProfile } from "@/lib/hooks";
import { errMsg, lastSeen } from "@/lib/utils";
import { PageHeader } from "@/components/Layout";
import { Button, Card, Empty, IconButton, Sheet, Skeleton } from "@/components/ui";
import { ProfileHeader, Gallery, UserTracks } from "@/components/ProfileView";
import { ReportSheet } from "@/components/ReportSheet";

export default function UserPage() {
  const { id } = useParams<{ id: string }>();
  const uid = useLive((s) => s.uid);
  const { data, loading, notFound } = useProfile(id);
  const [, navigate] = useLocation();
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [busy, setBusy] = useState(false);

  if (id === uid) return <Redirect to="/perfil" />;

  const run = async <T,>(fn: () => Promise<T>, msg?: string) => {
    setBusy(true);
    try { const r = await fn(); if (msg) toast.success(msg); return r; } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  const u = data?.user;
  return (
    <div className="space-y-4">
      <PageHeader title={u?.username ?? "Perfil"} right={u && <IconButton onClick={() => setMenu(true)} aria-label="Opciones"><MoreHorizontal className="size-6" /></IconButton>} />
      {loading && !u ? <Skeleton className="h-64" /> : notFound || !data || !u ? (
        <Card><Empty icon={<UserMinus className="size-8" />} title="Usuario no encontrado" /></Card>
      ) : (
        <>
          <ProfileHeader user={u} stats={data.stats}>
            <p className="text-sm text-muted mt-2">{lastSeen({ online: u.online, lastSeenAt: u.lastSeen ? new Date(u.lastSeen).toISOString() : null })}</p>
            <div className="grid grid-cols-2 gap-2 mt-4">
              {data.friendship === "none" && <Button size="sm" loading={busy} icon={<UserPlus className="size-4" />} onClick={() => run(() => requestFriend(u.id), "Solicitud enviada")}>Agregar</Button>}
              {data.friendship === "sent" && <Button size="sm" variant="soft" icon={<Clock className="size-4" />} onClick={() => run(() => removeFriend(u.id), "Solicitud cancelada")}>Enviada</Button>}
              {data.friendship === "received" && <Button size="sm" variant="sun" loading={busy} icon={<Check className="size-4" />} onClick={() => run(() => acceptFriend(data.friendshipId!), "¡Ahora son amigos!")}>Aceptar</Button>}
              {data.friendship === "friends" && <Button size="sm" variant="soft" icon={<Check className="size-4" />} disabled>Amigos</Button>}
              <Button size="sm" variant="soft" icon={<MessageCircle className="size-4" />}
                onClick={async () => { const cid = await run(() => openDirect(u.id)); if (cid) navigate(`/chat/${cid}`); }}>
                Mensaje
              </Button>
            </div>
          </ProfileHeader>
          <UserTracks userId={u.id} title={`Temas de ${u.username}`} />
          <Gallery items={data.gallery} canSee={data.canSeeGallery} />
        </>
      )}

      <Sheet open={menu} onClose={() => setMenu(false)} title={u?.username}>
        <div className="flex flex-col gap-2">
          {data?.friendship === "friends" && (
            <Button variant="white" icon={<UserMinus className="size-5" />} onClick={() => { if (confirm("¿Eliminar de tus amigos?")) { run(() => removeFriend(u!.id), "Eliminado de amigos"); setMenu(false); } }}>Eliminar amigo</Button>
          )}
          <Button variant="white" icon={<Flag className="size-5" />} onClick={() => { setMenu(false); setReporting(true); }}>Reportar</Button>
          <Button variant="danger" icon={<Ban className="size-5" />} onClick={async () => {
            if (!u || !confirm(`¿Bloquear a ${u.username}? No podrá escribirte ni enviarte solicitudes.`)) return;
            await run(() => blockUser(u.id), "Usuario bloqueado");
            setMenu(false);
            navigate("/");
          }}>Bloquear</Button>
        </div>
      </Sheet>
      {u && <ReportSheet open={reporting} onClose={() => setReporting(false)} targetType="user" targetId={u.id} />}
    </div>
  );
}
