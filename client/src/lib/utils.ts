import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { formatDistanceToNowStrict, isToday, isYesterday, format } from "date-fns";
import { es } from "date-fns/locale";

export const cn = (...v: ClassValue[]) => twMerge(clsx(v));

export function ago(d: string | number | Date | null | undefined) {
  if (!d) return "";
  return "hace " + formatDistanceToNowStrict(new Date(d), { locale: es });
}

export function chatTime(d: string | number | Date) {
  const date = new Date(d);
  if (isToday(date)) return format(date, "HH:mm");
  if (isYesterday(date)) return "Ayer";
  return format(date, "d MMM", { locale: es });
}

export const fullDate = (d: string | number | Date) => format(new Date(d), "d 'de' MMMM", { locale: es });

export function timeLeft(end: string | number | Date) {
  const ms = new Date(end).getTime() - Date.now();
  if (ms <= 0) return "Terminada";
  const min = Math.ceil(ms / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.ceil(h / 24);
  return `${d} ${d === 1 ? "día" : "días"}`;
}

export function lastSeen(u: { online?: boolean; lastSeenAt: string | null }) {
  if (u.online) return "En línea";
  if (!u.lastSeenAt) return "Sin conexión";
  const d = new Date(u.lastSeenAt);
  if (isToday(d)) return `Activo ${ago(d)}`;
  if (isYesterday(d)) return "Última vez: ayer";
  return `Última vez: ${format(d, "d MMM", { locale: es })}`;
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Algo salió mal");
