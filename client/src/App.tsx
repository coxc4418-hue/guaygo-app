import { lazy, Suspense, useEffect } from "react";
import { Route, Switch, Redirect, useLocation } from "wouter";
import { Toaster } from "sonner";
import { useAuth, initSession } from "./lib/session";
import { useLive } from "./lib/live";
import { initNativeShell } from "./lib/native";
import { logout } from "./lib/actions";
import { Layout } from "./components/Layout";
import { Button, LogoMark, Spinner, Wordmark } from "./components/ui";
import AuthPage from "./pages/Auth";
import HomePage from "./pages/Home";

const MissionsPage = lazy(() => import("./pages/Missions"));
const MusicPage = lazy(() => import("./pages/Music"));
const RankingPage = lazy(() => import("./pages/Ranking"));
const SocialPage = lazy(() => import("./pages/Social"));
const ChatPage = lazy(() => import("./pages/Chat"));
const ProfilePage = lazy(() => import("./pages/Profile"));
const UserPage = lazy(() => import("./pages/User"));
const LeaguesPage = lazy(() => import("./pages/Leagues"));
const NotificationsPage = lazy(() => import("./pages/Notifications"));
const SettingsPage = lazy(() => import("./pages/Settings"));
const AdminPage = lazy(() => import("./pages/Admin"));
const JoinPage = lazy(() => import("./pages/Join"));
const LegalPage = lazy(() => import("./pages/Legal"));

const Fallback = () => <div className="grid place-items-center py-24"><Spinner /></div>;

function Splash() {
  return (
    <div className="min-h-dvh grid place-items-center">
      <div className="flex flex-col items-center gap-3 animate-pop">
        <LogoMark size={72} />
        <Wordmark className="text-4xl" />
        <Spinner className="mt-4" />
      </div>
    </div>
  );
}

function Shell() {
  const { ready, user } = useAuth();
  const me = useLive((s) => s.me);
  const meLoaded = useLive((s) => s.meLoaded);
  const [location] = useLocation();

  useEffect(() => {
    initSession();
    initNativeShell(() => {
      if (window.location.pathname !== "/") {
        window.history.back();
        return true;
      }
      return false;
    });
  }, []);

  if (location.startsWith("/privacidad") || location.startsWith("/terminos") || location.startsWith("/seguridad-infantil")) {
    return <Suspense fallback={<Fallback />}><LegalPage /></Suspense>;
  }
  if (!ready) return <Splash />;
  if (!user) {
    if (location.startsWith("/l/")) sessionStorage.setItem("gg.invite", location.slice(3));
    return <AuthPage />;
  }
  if (!meLoaded) return <Splash />;
  if (me?.banned) {
    return (
      <div className="min-h-dvh grid place-items-center p-6 text-center">
        <div className="card p-8 max-w-sm">
          <p className="text-4xl">🚫</p>
          <p className="font-display font-bold text-xl mt-2">Cuenta suspendida</p>
          <p className="text-muted text-sm mt-1">Tu cuenta fue suspendida por no cumplir las normas de la comunidad.</p>
          <Button className="mt-5 w-full" variant="soft" onClick={logout}>Cerrar sesión</Button>
        </div>
      </div>
    );
  }

  return (
    <Layout>
      <Suspense fallback={<Fallback />}>
        <Switch>
          <Route path="/" component={HomePage} />
          <Route path="/misiones" component={MissionsPage} />
          <Route path="/musica" component={MusicPage} />
          <Route path="/ranking" component={RankingPage} />
          <Route path="/social">{() => <SocialPage />}</Route>
          <Route path="/social/amigos">{() => <SocialPage tab="amigos" />}</Route>
          <Route path="/chat/:id" component={ChatPage} />
          <Route path="/perfil" component={ProfilePage} />
          <Route path="/u/:id" component={UserPage} />
          <Route path="/ligas" component={LeaguesPage} />
          <Route path="/notificaciones" component={NotificationsPage} />
          <Route path="/ajustes" component={SettingsPage} />
          <Route path="/admin" component={AdminPage} />
          <Route path="/l/:code" component={JoinPage} />
          <Route><Redirect to="/" /></Route>
        </Switch>
      </Suspense>
    </Layout>
  );
}

export default function App() {
  return (
    <>
      <Shell />
      <Toaster position="top-center" richColors closeButton offset="calc(env(safe-area-inset-top) + 12px)" toastOptions={{ style: { borderRadius: 18 } }} />
    </>
  );
}
