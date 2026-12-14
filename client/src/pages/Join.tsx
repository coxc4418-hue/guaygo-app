import { useState } from "react";
import { useLocation, useParams } from "wouter";
import { Users, MapPin, CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { findLeagueByCode, joinLeague } from "@/lib/actions";
import { useAsync } from "@/lib/hooks";
import { useLive, useUser, avatarOf } from "@/lib/live";
import { errMsg, timeLeft } from "@/lib/utils";
import { PageHeader } from "@/components/Layout";
import { Avatar, Button, Card, Empty, Skeleton } from "@/components/ui";

/** Landing for invite links: /l/CODE */
export default function JoinPage() {
  const { code } = useParams<{ code: string }>();
  const [, navigate] = useLocation();
  const myLeague = useLive((s) => s.league);
  const [busy, setBusy] = useState(false);
  const q = useAsync(() => findLeagueByCode(code), [code]);
  const l = q.data;
  const admin = useUser(l?.adminId);

  async function join() {
    if (!l) return;
    setBusy(true);
    try {
      await joinLeague(l);
      toast.success("¡Bienvenido a la liga! 🎉");
      navigate("/misiones", { replace: true });
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Invitación" />
      {q.loading ? <Skeleton className="h-72" /> : !l ? (
        <Card><Empty icon={<Users className="size-8" />} title="Invitación no válida" text="El código no existe o la liga ya cerró." action={<Button onClick={() => navigate("/ligas")}>Ver ligas</Button>} /></Card>
      ) : (
        <Card className="p-6 text-center">
          {l.logo ? <img src={l.logo} alt="" className="size-24 rounded-full mx-auto object-cover ring-4 ring-sun-400" /> : <div className="text-6xl">🏆</div>}
          {admin && <p className="text-muted mt-4 flex items-center justify-center gap-2"><Avatar src={avatarOf(admin)} name={admin.username} size={24} /> {admin.username} te invita a</p>}
          <h1 className="text-3xl font-extrabold mt-1">{l.name}</h1>
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm text-muted mt-3">
            <span className="flex items-center gap-1"><Users className="size-4" /> {l.memberCount}{l.isEvent ? "" : `/${l.maxMembers}`}</span>
            <span className="flex items-center gap-1"><CalendarDays className="size-4" /> {l.ended ? "Terminada" : `Termina en ${timeLeft(l.endsAt)}`}</span>
            {l.venueName && <span className="flex items-center gap-1"><MapPin className="size-4" /> {l.venueName}</span>}
          </div>
          {myLeague?.id === l.id ? (
            <Button className="w-full mt-6" onClick={() => navigate("/misiones")}>Ya estás en esta liga · Ver misiones</Button>
          ) : myLeague ? (
            <p className="mt-6 text-sm text-muted">Ya estás en <b>{myLeague.name}</b>. Sal de esa liga para unirte a esta.</p>
          ) : (
            <Button size="lg" className="w-full mt-6" loading={busy} disabled={l.ended} onClick={join}>Unirme a la liga</Button>
          )}
        </Card>
      )}
    </div>
  );
}
