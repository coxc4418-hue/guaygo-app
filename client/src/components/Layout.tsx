import { useEffect, useRef, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { Home, Target, Music2, BarChart3, Users, User, Bell, UserPlus, Shield, Trophy } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useLive } from "@/lib/live";
import { usePlayer } from "@/lib/player";
import { useBadges } from "@/lib/selectors";
import { clearBadge } from "@/lib/native";
import { Count, LogoMark, Wordmark, IconButton } from "./ui";
import { StoryViewerHost } from "./StoryViewer";
import { MissionFlowHost } from "./MissionFlow";
import { MusicPlayerHost } from "./MusicPlayer";

const tabs = [
  { path: "/", label: "Inicio", icon: Home },
  { path: "/misiones", label: "Misiones", icon: Target },
  { path: "/musica", label: "Música", icon: Music2 },
  { path: "/ranking", label: "Ranking", icon: BarChart3 },
  { path: "/social", label: "Social", icon: Users },
  { path: "/perfil", label: "Perfil", icon: User },
];

const isTab = (loc: string, path: string) => (path === "/" ? loc === "/" : loc === path || loc.startsWith(path + "/"));

/** Pops a toast for notifications that arrive while the app is open. */
function useLiveToasts() {
  const notifications = useLive((s) => s.notifications);
  const since = useRef(Date.now());
  const shown = useRef(new Set<string>());
  const [, navigate] = useLocation();
  useEffect(() => {
    for (const n of notifications) {
      if (n.read || n.at < since.current || shown.current.has(n.id) || n.type === "message") continue;
      shown.current.add(n.id);
      toast(n.title, { description: n.body, action: n.link ? { label: "Ver", onClick: () => navigate(n.link!) } : undefined });
    }
  }, [notifications, navigate]);
}

export function Layout({ children }: { children: ReactNode }) {
  const [loc] = useLocation();
  const badges = useBadges();
  const isAdmin = useLive((s) => s.isAdmin);
  const hasPlayer = usePlayer((s) => !!s.current);
  const onMainTab = tabs.some((t) => t.path === loc) || loc === "/social/amigos";
  const immersive = loc.startsWith("/chat/");
  const counts: Record<string, number> = { "/social": badges.chats, "/": badges.pendingValidations };
  useLiveToasts();

  useEffect(() => { window.scrollTo(0, 0); }, [loc]);
  useEffect(() => { if (badges.notifications === 0) clearBadge(); }, [badges.notifications]);

  const side = (active: boolean) => cn("tap flex items-center gap-3 h-12 px-4 rounded-2xl font-semibold transition", active ? "bg-white shadow-card text-brand-700" : "text-muted hover:text-ink hover:bg-white/60");

  return (
    <div className="min-h-dvh md:flex md:justify-center">
      <aside className="hidden md:flex flex-col w-64 shrink-0 h-dvh sticky top-0 px-4 py-6 gap-1">
        <Link href="/" className="flex items-center gap-2 px-3 mb-6">
          <LogoMark size={36} />
          <Wordmark className="text-2xl" />
        </Link>
        {tabs.map((t) => (
          <Link key={t.path} href={t.path} className={side(isTab(loc, t.path))}>
            <t.icon className="size-5" />
            <span className="flex-1">{t.label}</span>
            <Count n={counts[t.path] ?? 0} />
          </Link>
        ))}
        <Link href="/ligas" className={side(loc === "/ligas")}><Trophy className="size-5" /> Ligas</Link>
        <Link href="/notificaciones" className={side(loc === "/notificaciones")}>
          <Bell className="size-5" /> <span className="flex-1">Notificaciones</span> <Count n={badges.notifications} />
        </Link>
        {isAdmin && <Link href="/admin" className={side(loc === "/admin")}><Shield className="size-5" /> Admin</Link>}
      </aside>

      <div className="flex-1 md:max-w-xl min-w-0">
        {onMainTab && (
          <header className="sticky top-0 z-40 pt-safe bg-canvas/85 backdrop-blur-xl">
            <div className="h-16 px-4 flex items-center gap-2">
              <Link href="/" className="md:hidden flex items-center gap-2 mr-auto">
                <LogoMark size={30} />
                <Wordmark className="text-xl" />
              </Link>
              <div className="hidden md:block mr-auto font-display font-bold text-xl">{tabs.find((t) => isTab(loc, t.path))?.label}</div>
              <Link href="/social/amigos"><IconButton aria-label="Amigos" badge={badges.friendRequests}><UserPlus className="size-6" /></IconButton></Link>
              <Link href="/notificaciones"><IconButton aria-label="Notificaciones" badge={badges.notifications} className="text-sun-500"><Bell className="size-6" /></IconButton></Link>
            </div>
          </header>
        )}
        <main className={cn(
          "px-4",
          immersive ? "pb-0" : hasPlayer ? "pb-[calc(11rem+env(safe-area-inset-bottom))] md:pb-24" : "pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-10",
        )}>{children}</main>
      </div>

      <nav className={cn("md:hidden fixed bottom-0 inset-x-0 z-50 px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]", immersive && "hidden")}>
        <div className="bg-white/95 backdrop-blur-xl rounded-[1.75rem] shadow-card border border-white flex justify-around h-[4.25rem] px-1">
          {tabs.map((t) => {
            const active = isTab(loc, t.path);
            return (
              <Link key={t.path} href={t.path} className={cn("tap relative flex-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold", active ? "text-brand-600" : "text-slate-400")}>
                <span className="relative">
                  <t.icon className="size-[22px]" strokeWidth={active ? 2.5 : 2} />
                  <Count n={counts[t.path] ?? 0} className="absolute -top-2 -right-3 scale-90" />
                </span>
                {t.label}
                {active && <span className="absolute bottom-1.5 h-1 w-4 rounded-full bg-brand-600" />}
              </Link>
            );
          })}
        </div>
      </nav>

      <MusicPlayerHost />
      <StoryViewerHost />
      <MissionFlowHost />
    </div>
  );
}

/** Header for inner pages (with a back button). */
export function PageHeader({ title, right, back = true }: { title: ReactNode; right?: ReactNode; back?: boolean }) {
  return (
    <div className="sticky top-0 z-40 -mx-4 px-2 bg-canvas/85 backdrop-blur-xl pt-safe">
      <div className="h-16 flex items-center gap-1">
        {back && (
          <IconButton aria-label="Atrás" onClick={() => (window.history.length > 1 ? window.history.back() : (window.location.href = "/"))}>
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
          </IconButton>
        )}
        <h1 className="flex-1 min-w-0 truncate font-display font-bold text-xl px-1">{title}</h1>
        {right}
      </div>
    </div>
  );
}
