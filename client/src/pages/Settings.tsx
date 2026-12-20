import { useState } from "react";
import { Link } from "wouter";
import { KeyRound, Ban, FileText, Shield, LogOut, Trash2, ChevronRight, Mail, Info } from "lucide-react";
import { toast } from "sonner";
import { auth } from "@/lib/firebase";
import { deleteAccount, logout, myBlocks, resetPassword, unblockUser } from "@/lib/actions";
import { useAsync, useMe } from "@/lib/hooks";
import { useUsers, avatarOf } from "@/lib/live";
import { platform } from "@/lib/platform";
import { errMsg } from "@/lib/utils";
import { PageHeader } from "@/components/Layout";
import { Avatar, Button, Card, Input, Sheet } from "@/components/ui";

export default function SettingsPage() {
  const me = useMe();
  const [sheet, setSheet] = useState<"blocked" | "delete" | null>(null);
  const email = auth.currentUser?.email;
  const hasPassword = auth.currentUser?.providerData.some((p) => p.providerId === "password");

  const Row = ({ icon, label, onClick, href, danger }: { icon: React.ReactNode; label: string; onClick?: () => void; href?: string; danger?: boolean }) => {
    const inner = (
      <span className={`flex items-center gap-4 p-4 ${danger ? "text-red-600" : ""}`}>
        <span className={danger ? "" : "text-brand-600"}>{icon}</span>
        <span className="flex-1 font-semibold text-left">{label}</span>
        <ChevronRight className="size-5 text-muted" />
      </span>
    );
    return href ? <Link href={href} className="tap block">{inner}</Link> : <button onClick={onClick} className="tap block w-full">{inner}</button>;
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Ajustes" />
      {me.user && (
        <Card className="p-4 flex items-center gap-3">
          <Avatar src={avatarOf(me.user)} name={me.user.username} size={52} />
          <div className="min-w-0"><p className="font-bold truncate">{me.user.username}</p>{email && <p className="text-sm text-muted truncate flex items-center gap-1"><Mail className="size-3.5" /> {email}</p>}</div>
        </Card>
      )}
      <Card className="divide-y divide-line overflow-hidden">
        {hasPassword && email && (
          <Row icon={<KeyRound className="size-5" />} label="Cambiar contraseña" onClick={async () => {
            try { await resetPassword(email); toast.success("Te enviamos un correo para cambiar la contraseña"); } catch (e) { toast.error(errMsg(e)); }
          }} />
        )}
        <Row icon={<Ban className="size-5" />} label="Usuarios bloqueados" onClick={() => setSheet("blocked")} />
      </Card>
      <Card className="divide-y divide-line overflow-hidden">
        <Row icon={<Shield className="size-5" />} label="Política de privacidad" href="/privacidad" />
        <Row icon={<FileText className="size-5" />} label="Términos y normas de la comunidad" href="/terminos" />
        <div className="flex items-center gap-4 p-4 text-muted text-sm"><Info className="size-5" /> GuayGo 1.1.0 · {platform === "web" ? "Web" : platform === "ios" ? "iOS" : "Android"}</div>
      </Card>
      <Card className="divide-y divide-line overflow-hidden">
        <Row icon={<LogOut className="size-5" />} label="Cerrar sesión" onClick={async () => { await logout(); toast.success("Sesión cerrada"); }} danger />
        <Row icon={<Trash2 className="size-5" />} label="Eliminar mi cuenta" onClick={() => setSheet("delete")} danger />
      </Card>
      {sheet === "blocked" && <BlockedSheet onClose={() => setSheet(null)} />}
      {sheet === "delete" && <DeleteSheet onClose={() => setSheet(null)} />}
    </div>
  );
}

function BlockedSheet({ onClose }: { onClose: () => void }) {
  const q = useAsync(myBlocks, []);
  const users = useUsers(q.data ?? []);
  return (
    <Sheet open onClose={onClose} title="Usuarios bloqueados">
      {q.data?.length === 0 && <p className="text-muted text-center py-6">No has bloqueado a nadie.</p>}
      {q.data?.map((id) => (
        <div key={id} className="flex items-center gap-3 py-2">
          <Avatar src={avatarOf(users[id])} name={users[id]?.username} size={44} />
          <span className="flex-1 font-semibold">{users[id]?.username ?? "…"}</span>
          <Button size="sm" variant="soft" onClick={async () => { await unblockUser(id); q.reload(); toast.success("Desbloqueado"); }}>Desbloquear</Button>
        </div>
      ))}
    </Sheet>
  );
}

function DeleteSheet({ onClose }: { onClose: () => void }) {
  const [confirmText, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    try {
      await deleteAccount();
      toast.success("Tu cuenta fue eliminada. ¡Te vamos a extrañar!");
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  }
  return (
    <Sheet open onClose={onClose} title="Eliminar cuenta">
      <p className="text-sm text-muted">Se borrarán para siempre tu perfil, tus fotos, tus amistades y tus puntos. Si administras una liga, pasará a otro miembro.</p>
      <Input className="mt-4" placeholder='Escribe "ELIMINAR"' value={confirmText} onChange={(e) => setConfirm(e.target.value.toUpperCase())} />
      <Button variant="danger" className="w-full mt-4" loading={busy} disabled={confirmText !== "ELIMINAR"} onClick={remove} icon={<Trash2 className="size-5" />}>Eliminar definitivamente</Button>
      <p className="text-xs text-muted mt-3">Si hace mucho que entraste, te pediremos cerrar sesión y volver a entrar antes de eliminarla.</p>
    </Sheet>
  );
}
