import { useState } from "react";
import { Link } from "wouter";
import { Lock, Settings, Pencil, Trophy, ChevronRight, Shield, Share2 } from "lucide-react";
import { toast } from "sonner";
import { PROFILE_TYPES } from "@shared/game";
import { setAvatar, updateMyProfile } from "@/lib/actions";
import { useMe, useProfile } from "@/lib/hooks";
import { takePhoto, share } from "@/lib/native";
import { webUrl } from "@/lib/platform";
import { cn, errMsg } from "@/lib/utils";
import { Button, Card, Input, Sheet, Skeleton, Switch, Textarea } from "@/components/ui";
import { ProfileHeader, Gallery, UserTracks } from "@/components/ProfileView";
import type { PublicUser } from "@/lib/types";

export default function ProfilePage() {
  const me = useMe();
  const profile = useProfile(me.user?.id);
  const [editing, setEditing] = useState(false);
  if (!me.user) return <Skeleton className="h-64 mt-2" />;
  const user = me.user;

  async function changeAvatar() {
    try {
      const blob = await takePhoto("any");
      if (!blob) return;
      await setAvatar(blob);
      toast.success("Foto de perfil actualizada");
    } catch (e) { toast.error(errMsg(e)); }
  }

  async function togglePrivate(v: boolean) {
    try {
      await updateMyProfile({ isPrivate: v });
      toast.success(v ? "Ahora solo tus amigos ven tu galería" : "Tu galería es pública");
    } catch (e) { toast.error(errMsg(e)); }
  }

  return (
    <div className="pt-1 space-y-4">
      <ProfileHeader user={user} stats={me.stats} onAvatar={changeAvatar}>
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2 mt-4">
          <Button variant="soft" size="sm" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Editar perfil</Button>
          <Button variant="soft" size="sm" icon={<Share2 className="size-4" />}
            onClick={async () => { const r = await share({ title: "GuayGo", text: `Agrégame en GuayGo: ${user.username} (ID ${user.publicId})`, url: webUrl("/") }); if (r === "copied") toast.success("Copiado"); }}>
            Compartir
          </Button>
          <Link href="/ajustes"><Button variant="soft" size="sm" aria-label="Ajustes"><Settings className="size-4" /></Button></Link>
        </div>
      </ProfileHeader>

      <Card className="p-4 flex items-center gap-4">
        <span className="size-12 rounded-2xl bg-brand-50 text-brand-600 grid place-items-center shrink-0"><Lock className="size-6" /></span>
        <div className="flex-1">
          <p className="font-display font-bold">Perfil privado</p>
          <p className="text-sm text-muted">{user.isPrivate ? "Solo tus amigos pueden ver tu galería" : "Todos pueden ver tu galería"}</p>
        </div>
        <Switch checked={user.isPrivate} onChange={togglePrivate} />
      </Card>

      <Link href="/ligas" className="card tap p-4 flex items-center gap-4">
        <span className="size-12 rounded-2xl bg-sun-300/30 text-sun-600 grid place-items-center shrink-0"><Trophy className="size-6" /></span>
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold">{me.league ? me.league.name : "Sin liga"}</p>
          <p className="text-sm text-muted">{me.league ? `${me.league.myPoints} pts esta temporada` : "Únete o crea una liga"}</p>
        </div>
        <ChevronRight className="size-5 text-muted" />
      </Link>

      {me.isAdmin && (
        <Link href="/admin" className="card tap p-4 flex items-center gap-4 md:hidden">
          <span className="size-12 rounded-2xl bg-ink text-sun-300 grid place-items-center shrink-0"><Shield className="size-6" /></span>
          <p className="flex-1 font-display font-bold">Panel de administración</p>
          <ChevronRight className="size-5 text-muted" />
        </Link>
      )}

      <UserTracks userId={user.id} title="Mis temas en GuayGo Música" />

      <p className="font-display font-bold text-lg px-1">Mis fotos</p>
      {profile.loading ? <Skeleton className="h-40" /> : <Gallery items={profile.data?.gallery ?? []} canSee mine onChanged={profile.reloadGallery} />}

      {editing && <EditProfile user={user} onClose={() => setEditing(false)} />}
    </div>
  );
}

function EditProfile({ user, onClose }: { user: PublicUser; onClose: () => void }) {
  const [f, setF] = useState({ username: user.username, bio: user.bio ?? "", profileType: user.profileType });
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      await updateMyProfile(f);
      toast.success("Perfil actualizado");
      onClose();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  }
  return (
    <Sheet open onClose={onClose} title="Editar perfil">
      <label className="text-sm font-semibold">Nombre de usuario</label>
      <Input className="mt-1" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} maxLength={20} autoCapitalize="none" />
      <label className="text-sm font-semibold block mt-4">Descripción</label>
      <Textarea className="mt-1" rows={3} maxLength={160} placeholder="Cuéntale a la gente quién eres" value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} />
      <p className="text-xs text-muted text-right">{f.bio.length}/160</p>
      <label className="text-sm font-semibold block mt-2">¿Qué tipo de perfil eres?</label>
      <div className="grid grid-cols-4 gap-2 mt-2">
        {PROFILE_TYPES.map((p) => (
          <button key={p.id} onClick={() => setF({ ...f, profileType: p.id })}
            className={cn("tap flex flex-col items-center gap-1 py-3 rounded-2xl border-2 text-xs font-semibold", f.profileType === p.id ? "border-brand-500 bg-brand-50 text-brand-700" : "border-transparent bg-white")}>
            <span className="text-2xl">{p.emoji}</span>{p.label}
          </button>
        ))}
      </div>
      <Button className="w-full mt-5" loading={busy} onClick={save}>Guardar</Button>
    </Sheet>
  );
}
