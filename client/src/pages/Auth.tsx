import { useState, type FormEvent } from "react";
import { User, Lock, Mail, Eye, EyeOff, ArrowRight, Heart, Target, Trophy, CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { login, register, resetPassword, socialLogin } from "@/lib/actions";
import { availableProviders, socialLabel, type Provider } from "@/lib/social";
import { haptic } from "@/lib/native";
import { errMsg } from "@/lib/utils";
import { Button, Input, LogoMark, Wordmark } from "@/components/ui";

type Mode = "login" | "register" | "forgot";

const ProviderIcon = ({ p }: { p: Provider }) =>
  p === "google" ? (
    <svg viewBox="0 0 48 48" className="size-6"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
  ) : (
    <svg viewBox="0 0 24 24" className="size-6" fill="#000"><path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.8 1.2 1.8 2.6 3.1 2.6 1.2-.1 1.7-.8 3.2-.8s1.9.8 3.2.8c1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8 0 0-2.5-1-2.6-4.1zM14 5c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1 .1 2.1-.6 2.8-1.4z"/></svg>
  );

export default function AuthPage() {
  const [mode, setMode] = useState<Mode>(() => (sessionStorage.getItem("gg.invite") ? "register" : "login"));
  const [form, setForm] = useState({ username: "", email: "", password: "" });
  const [show, setShow] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const providers = availableProviders();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  function afterLogin(msg: string) {
    haptic.success();
    toast.success(msg);
    const invite = sessionStorage.getItem("gg.invite");
    if (invite) {
      sessionStorage.removeItem("gg.invite");
      window.history.replaceState(null, "", `/l/${invite}`);
    } else if (window.location.pathname !== "/") {
      window.history.replaceState(null, "", "/");
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy("form");
    try {
      if (mode === "login") {
        await login(form.email, form.password);
        afterLogin("¡Bienvenido de vuelta!");
      } else if (mode === "register") {
        if (!accepted) throw new Error("Acepta los términos para continuar");
        await register(form.username, form.email, form.password);
        afterLogin("¡Cuenta creada! 🎉");
      } else {
        await resetPassword(form.email);
        toast.success("Te enviamos un correo para cambiar la contraseña. Revisa también spam.");
        setMode("login");
      }
    } catch (err) {
      haptic.error();
      toast.error(errMsg(err));
    } finally {
      setBusy(null);
    }
  }

  async function social(p: Provider) {
    setBusy(p);
    try {
      const status = await socialLogin(p);
      if (status !== "redirect") afterLogin("¡Bienvenido a GuayGo!");
    } catch (err) {
      if (!/cancel/i.test(errMsg(err))) toast.error(errMsg(err));
    } finally {
      setBusy(null);
    }
  }

  const titles: Record<Mode, [string, string]> = {
    login: ["¡Bienvenido a GuayGo!", "Inicia sesión para continuar"],
    register: ["Crea tu cuenta", "Únete y empieza a completar misiones"],
    forgot: ["Recupera tu cuenta", "Te enviaremos un enlace a tu correo"],
  };

  return (
    <div className="min-h-dvh relative overflow-hidden bg-canvas">
      <div className="absolute -top-24 -left-24 size-72 rounded-full bg-sun-400" />
      <div className="absolute -top-16 -right-28 size-80 rounded-full bg-brand-100" />
      <div className="absolute top-[42%] inset-x-0 h-[70%] bg-gradient-to-b from-brand-500 to-brand-700 rounded-t-[50%_4rem]" />
      <div className="absolute -bottom-24 -right-20 size-72 rounded-full bg-sun-400" />

      <div className="relative max-w-md mx-auto px-5 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] flex flex-col items-center">
        <LogoMark size={76} className="animate-pop" />
        <Wordmark className="text-5xl mt-1" />
        {mode === "login" && (
          <>
            <h1 className="text-center text-[2rem] leading-[1.1] font-extrabold mt-5">
              Conecta. Une.<br /><span className="text-brand-600">Vive experiencias.</span>
            </h1>
            <p className="text-center text-muted mt-3 max-w-xs">Completa misiones, participa en ligas, descubre eventos y gana recompensas.</p>
            <div className="grid grid-cols-3 gap-3 mt-5 w-full">
              {[{ i: Target, t: "Misiones" }, { i: Trophy, t: "Ligas" }, { i: CalendarDays, t: "Eventos" }].map(({ i: I, t }) => (
                <div key={t} className="card py-3 flex flex-col items-center gap-1">
                  <I className="size-7 text-brand-600" />
                  <span className="text-sm font-semibold">{t}</span>
                </div>
              ))}
            </div>
          </>
        )}

        <form onSubmit={submit} className="card w-full mt-6 p-5 sm:p-6 animate-fade-up">
          <h2 className="text-2xl font-bold text-center">{titles[mode][0]}</h2>
          <p className="text-center text-muted text-sm mb-5">{titles[mode][1]}</p>

          <div className="flex flex-col gap-3">
            {mode === "register" && (
              <Input icon={<User className="size-5" />} placeholder="Nombre de usuario" autoComplete="username" value={form.username} onChange={set("username")} required minLength={3} maxLength={20} autoCapitalize="none" />
            )}
            <Input icon={<Mail className="size-5" />} type="email" placeholder="Correo electrónico" autoComplete="email" value={form.email} onChange={set("email")} required autoCapitalize="none" />
            {mode !== "forgot" && (
              <Input
                icon={<Lock className="size-5" />} type={show ? "text" : "password"} placeholder="Contraseña"
                autoComplete={mode === "login" ? "current-password" : "new-password"} value={form.password} onChange={set("password")} required minLength={mode === "login" ? 1 : 6}
                right={<button type="button" onClick={() => setShow(!show)} className="text-muted" aria-label="Mostrar contraseña">{show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}</button>}
              />
            )}
          </div>

          {mode === "login" && (
            <button type="button" onClick={() => setMode("forgot")} className="block ml-auto mt-3 text-sm font-semibold text-brand-600">¿Olvidaste tu contraseña?</button>
          )}
          {mode === "register" && (
            <label className="flex items-start gap-3 mt-4 text-sm text-muted">
              <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5 size-5 accent-brand-600" />
              <span>Acepto los <a href="/terminos" target="_blank" className="text-brand-600 font-semibold">Términos</a> y la <a href="/privacidad" target="_blank" className="text-brand-600 font-semibold">Política de privacidad</a>. Tengo 13 años o más.</span>
            </label>
          )}

          <Button type="submit" size="lg" className="w-full mt-5" loading={busy === "form"}>
            {mode === "login" ? "Entrar a GuayGo" : mode === "register" ? "Crear cuenta" : "Enviar enlace"}
            <ArrowRight className="size-5" />
          </Button>

          {mode !== "forgot" && providers.length > 0 && (
            <>
              <div className="flex items-center gap-3 my-5 text-xs text-muted">
                <span className="h-px flex-1 bg-line" /> o continúa con <span className="h-px flex-1 bg-line" />
              </div>
              <div className="flex flex-col gap-2.5">
                {providers.map((p) => (
                  <button key={p} type="button" onClick={() => social(p)} disabled={!!busy}
                    className={`tap h-13 rounded-2xl font-semibold flex items-center justify-center gap-3 disabled:opacity-50 ${p === "apple" ? "bg-black text-white" : "bg-white border border-line"}`}>
                    {busy === p ? <span className="size-5 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" /> : <span className={p === "apple" ? "invert" : ""}><ProviderIcon p={p} /></span>}
                    Continuar con {socialLabel[p]}
                  </button>
                ))}
              </div>
            </>
          )}

          {mode === "login" ? (
            <Button type="button" variant="outline" size="lg" className="w-full mt-5" onClick={() => setMode("register")}>Crear cuenta</Button>
          ) : (
            <button type="button" onClick={() => setMode("login")} className="block mx-auto mt-5 text-sm font-semibold text-brand-600">
              {mode === "register" ? "¿Ya tienes cuenta? Inicia sesión" : "Volver a iniciar sesión"}
            </button>
          )}
        </form>

        <p className="mt-6 text-white font-semibold flex items-center gap-2"><Heart className="size-5 fill-sun-400 text-sun-400" /> Hecho para unir personas</p>
      </div>
    </div>
  );
}
