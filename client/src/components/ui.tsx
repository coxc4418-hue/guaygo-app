import { forwardRef, useEffect, useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { media } from "@/lib/platform";

// ---------------------------------------------------------------- Button
type Variant = "primary" | "sun" | "soft" | "ghost" | "outline" | "danger" | "white";
const variants: Record<Variant, string> = {
  primary: "bg-gradient-to-b from-brand-500 to-brand-700 text-white shadow-float hover:brightness-110",
  sun: "bg-sun-400 text-ink hover:bg-sun-300 shadow-[0_8px_20px_-8px_rgb(245_177_0/0.8)]",
  soft: "bg-brand-50 text-brand-700 hover:bg-brand-100",
  ghost: "text-brand-700 hover:bg-brand-50",
  outline: "border-2 border-brand-500 text-brand-700 bg-white hover:bg-brand-50",
  danger: "bg-red-50 text-red-600 hover:bg-red-100",
  white: "bg-white text-ink shadow-card hover:bg-brand-50",
};

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg"; loading?: boolean; icon?: ReactNode };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, icon, className, children, disabled, ...rest }, ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "tap inline-flex items-center justify-center gap-2 font-semibold rounded-2xl select-none disabled:opacity-60",
        size === "sm" && "h-9 px-3.5 text-sm rounded-xl",
        size === "md" && "h-12 px-5 text-[15px]",
        size === "lg" && "h-14 px-6 text-base",
        variants[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-5 animate-spin" /> : icon}
      {children}
    </button>
  );
});

export function IconButton({ className, children, badge, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { badge?: number }) {
  return (
    <button className={cn("tap relative grid place-items-center size-11 rounded-2xl text-brand-700 hover:bg-brand-50", className)} {...rest}>
      {children}
      {!!badge && <Count n={badge} className="absolute -top-0.5 -right-0.5" />}
    </button>
  );
}

export function Count({ n, className }: { n: number; className?: string }) {
  if (!n) return null;
  return (
    <span className={cn("min-w-5 h-5 px-1.5 rounded-full bg-brand-600 text-white text-[11px] font-bold grid place-items-center ring-2 ring-white animate-pop", className)}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

// ---------------------------------------------------------------- Inputs
type InputProps = InputHTMLAttributes<HTMLInputElement> & { icon?: ReactNode; right?: ReactNode };
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ icon, right, className, ...rest }, ref) {
  return (
    <label className={cn("flex items-center gap-3 h-14 px-4 rounded-2xl bg-white border border-line focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-100 transition", className)}>
      {icon && <span className="text-brand-600 shrink-0">{icon}</span>}
      <input ref={ref} className="flex-1 min-w-0 bg-transparent outline-none placeholder:text-muted text-ink" {...rest} />
      {right}
    </label>
  );
});

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn("w-full p-4 rounded-2xl bg-white border border-line outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100 resize-none placeholder:text-muted", props.className)} />;
}

export function Switch({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn("relative w-13 h-8 rounded-full transition shrink-0", checked ? "bg-brand-600" : "bg-slate-200")}
    >
      <span className={cn("absolute top-1 left-1 size-6 rounded-full bg-white shadow transition", checked && "translate-x-5")} />
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[] }) {
  return (
    <div className="flex p-1 bg-white rounded-2xl shadow-card">
      {options.map((o) => (
        <button
          key={o.value} onClick={() => onChange(o.value)}
          className={cn("tap flex-1 h-10 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 transition",
            value === o.value ? "bg-brand-600 text-white shadow" : "text-muted hover:text-ink")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Display
export function Avatar({ src, name, size = 44, ring, online, className }: { src?: string | null; name?: string; size?: number; ring?: "story" | "seen" | "gold" | "brand"; online?: boolean; className?: string }) {
  const [broken, setBroken] = useState(false);
  const url = !broken && src ? media(src) : `https://api.dicebear.com/9.x/adventurer/svg?seed=${encodeURIComponent(name || "?")}&backgroundColor=dbe7ff`;
  const ringCls = ring === "story" ? "bg-gradient-to-tr from-sun-400 via-brand-400 to-brand-600 p-[2.5px]"
    : ring === "gold" ? "bg-gradient-to-tr from-sun-500 to-sun-300 p-[3px]"
    : ring === "brand" ? "bg-brand-500 p-[2.5px]"
    : ring === "seen" ? "bg-slate-200 p-[2px]" : "";
  return (
    <span className={cn("relative inline-block shrink-0 rounded-full", ringCls, className)} style={{ width: size, height: size }}>
      <img
        src={url} alt={name || ""} loading="lazy" onError={() => setBroken(true)} draggable={false}
        className={cn("size-full rounded-full object-cover bg-brand-100", ring && "ring-2 ring-white")}
      />
      {online !== undefined && (
        <span className={cn("absolute bottom-0 right-0 rounded-full ring-2 ring-white", online ? "bg-emerald-500" : "bg-slate-300")} style={{ width: size / 4.2, height: size / 4.2 }} />
      )}
    </span>
  );
}

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("card", className)} {...rest}>{children}</div>;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-6 animate-spin text-brand-600", className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-2xl bg-brand-100/60", className)} />;
}

export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center py-10 px-6 gap-2">
      <div className="size-16 rounded-3xl bg-brand-50 text-brand-600 grid place-items-center mb-2">{icon}</div>
      <p className="font-display font-semibold text-lg">{title}</p>
      {text && <p className="text-muted text-sm max-w-xs">{text}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold", className)}>{children}</span>;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-1 mb-3">
      <h2 className="font-display font-bold text-lg">{children}</h2>
      {action}
    </div>
  );
}

// ---------------------------------------------------------------- Sheet (bottom sheet / centered dialog on desktop)
export function Sheet({ open, onClose, title, children, full }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; full?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end md:items-center justify-center">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px] animate-[fade-up_0.2s_ease-out]" onClick={onClose} />
      <div className={cn(
        "relative w-full md:max-w-md bg-canvas rounded-t-[2rem] md:rounded-[2rem] shadow-2xl flex flex-col animate-[fade-up_0.25s_ease-out]",
        full ? "h-[92dvh] md:h-[80vh]" : "max-h-[92dvh]",
      )}>
        <div className="md:hidden mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-slate-300" />
        <div className="flex items-center justify-between px-5 pt-3 pb-2">
          <h3 className="font-display font-bold text-xl">{title}</h3>
          <IconButton onClick={onClose} aria-label="Cerrar" className="text-muted"><X className="size-5" /></IconButton>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------- Brand
export function LogoMark({ size = 40, className }: { size?: number; className?: string }) {
  const gid = "gg" + useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2f5bf5" />
          <stop offset="1" stopColor="#1838c4" />
        </linearGradient>
      </defs>
      <path d="M50 18A24 24 0 1 0 56 34H34" fill="none" stroke={`url(#${gid})`} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M45 22c-6 0-10.5 4.5-10.5 10.2 0 7.3 10.5 17.8 10.5 17.8s10.5-10.5 10.5-17.8C55.5 26.5 51 22 45 22z" fill="#ffc629" stroke="#fff" strokeWidth="2.5" />
      <circle cx="45" cy="32" r="3.8" fill="#1838c4" />
      <path d="M57 6l1.4 3.6L62 11l-3.6 1.4L57 16l-1.4-3.6L52 11l3.6-1.4z" fill="#5f84fb" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-display font-extrabold tracking-tight", className)}>
      <span className="text-brand-900">Guay</span><span className="text-sun-400">Go</span>
    </span>
  );
}
