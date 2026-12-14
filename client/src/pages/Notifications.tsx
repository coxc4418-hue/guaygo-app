import { useEffect } from "react";
import { useLocation } from "wouter";
import { Bell, Camera, CheckCircle2, XCircle, UserPlus, MessageCircle, Trophy, Megaphone } from "lucide-react";
import { markNotificationsRead } from "@/lib/actions";
import { useLive, useUsers, avatarOf } from "@/lib/live";
import { useBadges } from "@/lib/selectors";
import { clearBadge } from "@/lib/native";
import { cn, ago } from "@/lib/utils";
import { PageHeader } from "@/components/Layout";
import { Avatar, Button, Card, Empty } from "@/components/ui";

const icons: Record<string, [typeof Bell, string]> = {
  validation: [Camera, "bg-brand-50 text-brand-600"],
  validated: [CheckCircle2, "bg-emerald-50 text-emerald-600"],
  rejected: [XCircle, "bg-red-50 text-red-500"],
  friend_request: [UserPlus, "bg-violet-50 text-violet-600"],
  friend_accepted: [UserPlus, "bg-violet-50 text-violet-600"],
  message: [MessageCircle, "bg-brand-50 text-brand-600"],
  league: [Trophy, "bg-sun-300/30 text-sun-600"],
  system: [Megaphone, "bg-sun-300/30 text-sun-600"],
};

export default function NotificationsPage() {
  const notifications = useLive((s) => s.notifications);
  const badges = useBadges();
  const users = useUsers([...new Set(notifications.map((n) => n.from))]);
  const [, navigate] = useLocation();
  useEffect(() => { clearBadge(); }, []);

  return (
    <div className="space-y-3">
      <PageHeader title="Notificaciones" right={badges.notifications > 0 && <Button size="sm" variant="ghost" onClick={() => markNotificationsRead()}>Marcar todo</Button>} />
      {badges.pendingValidations > 0 && (
        <button onClick={() => navigate("/")} className="tap w-full rounded-3xl p-4 bg-gradient-to-r from-brand-500 to-brand-700 text-white text-left flex items-center gap-3 shadow-float">
          <Camera className="size-7" />
          <span className="flex-1"><b>{badges.pendingValidations} {badges.pendingValidations === 1 ? "foto por validar" : "fotos por validar"}</b><br /><span className="text-sm text-white/80">Tu liga necesita tu voto</span></span>
        </button>
      )}
      {!notifications.length ? (
        <Card><Empty icon={<Bell className="size-8" />} title="Todo tranquilo" text="Aquí verás validaciones, solicitudes y avisos de tu liga." /></Card>
      ) : (
        <Card className="p-2">
          {notifications.map((n) => {
            const [I, cls] = icons[n.type] ?? icons.system;
            const actor = users[n.from];
            const showActor = n.type !== "system" && actor;
            return (
              <button key={n.id} onClick={() => { if (!n.read) markNotificationsRead([n.id]); if (n.link) navigate(n.link); }}
                className={cn("tap w-full flex items-start gap-3 p-3 rounded-2xl text-left", !n.read && "bg-brand-50/70")}>
                <span className="relative shrink-0">
                  {showActor ? <Avatar src={avatarOf(actor)} name={actor.username} size={46} /> : <span className={cn("size-[46px] rounded-full grid place-items-center", cls)}><I className="size-5" /></span>}
                  {showActor && <span className={cn("absolute -bottom-1 -right-1 size-6 rounded-full grid place-items-center ring-2 ring-white", cls)}><I className="size-3.5" /></span>}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold leading-snug">{n.title}</span>
                  <span className="block text-sm text-muted leading-snug">{n.body}</span>
                  <span className="block text-xs text-muted mt-1">{ago(n.at)}</span>
                </span>
                {!n.read && <span className="size-2.5 rounded-full bg-brand-600 mt-2 shrink-0" />}
              </button>
            );
          })}
        </Card>
      )}
    </div>
  );
}
