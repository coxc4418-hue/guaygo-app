// Rules shared by server and client.

export const LEVEL_STEP = 100; // points per level, grows each level

/** Level n needs LEVEL_STEP * n*(n-1)/2 points: 0, 100, 300, 600, 1000... */
export function levelInfo(points: number) {
  let level = 1;
  while (LEVEL_STEP * ((level + 1) * level) / 2 <= points) level++;
  const floor = (LEVEL_STEP * level * (level - 1)) / 2;
  const next = (LEVEL_STEP * (level + 1) * level) / 2;
  return { level, floor, next, progress: (points - floor) / (next - floor) };
}

export const PROFILE_TYPES = [
  { id: "explorador", label: "Explorador", emoji: "🧭" },
  { id: "foodie", label: "Foodie", emoji: "🍔" },
  { id: "fiestero", label: "Fiestero", emoji: "🎉" },
  { id: "deportista", label: "Deportista", emoji: "⚽" },
  { id: "artista", label: "Artista", emoji: "🎨" },
  { id: "viajero", label: "Viajero", emoji: "✈️" },
  { id: "gamer", label: "Gamer", emoji: "🎮" },
  { id: "musical", label: "Musical", emoji: "🎧" },
] as const;

export const EXPRESS_MINUTES = [5, 10, 15, 30, 45, 60] as const;

export const FRIEND_BONUS = 10;

export const STORY_SECONDS = 20;

export const REPORT_REASONS = [
  "Contenido inapropiado",
  "Acoso o insultos",
  "Spam",
  "Foto falsa o robada",
  "Otro",
] as const;

// ---------------------------------------------------------------- game day
// The game day runs on Dominican Republic time (UTC-4 all year, no DST).
export const GAME_UTC_OFFSET_H = -4;

export function dayKey(now = Date.now()) {
  return new Date(now + GAME_UTC_OFFSET_H * 3600_000).toISOString().slice(0, 10);
}

/** Midnight (local) at the end of the given game day, as epoch ms. */
export function dayEnd(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d + 1) - GAME_UTC_OFFSET_H * 3600_000;
}

/** End of the local day `days - 1` days from now (a 1-day league ends tonight). */
export function leagueEnd(days: number, now = Date.now()) {
  return dayEnd(dayKey(now + (days - 1) * 86400_000));
}

function seeded(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

/** Indexes of the templates a league plays on a given day (stable for everyone). */
export function pickPack(templates: { a?: boolean }[], count: number, seed: string) {
  const rnd = seeded(seed);
  return templates
    .map((t, i) => ({ i, a: t.a !== false, k: rnd() }))
    .filter((x) => x.a)
    .sort((x, y) => x.k - y.k)
    .slice(0, count)
    .map((x) => x.i);
}

export const ONLINE_WINDOW_MS = 3 * 60_000;

export const MUSIC_GENRES = [
  { id: "urbano", label: "Urbano", emoji: "🔥" },
  { id: "reggaeton", label: "Reggaetón", emoji: "💃" },
  { id: "trap", label: "Trap", emoji: "⚡" },
  { id: "pop", label: "Pop", emoji: "✨" },
  { id: "freestyle", label: "Freestyle", emoji: "🎤" },
  { id: "salsa", label: "Tropical", emoji: "🌴" },
  { id: "balada", label: "Balada", emoji: "💜" },
  { id: "rock", label: "Rock", emoji: "🎸" },
  { id: "electronica", label: "Electrónica", emoji: "🎧" },
  { id: "acustico", label: "Acústico", emoji: "🎵" },
  { id: "otro", label: "Otro", emoji: "🎶" },
] as const;

export const MAX_TRACK_BYTES = 10 * 1024 * 1024; // 10 MB max per uploaded audio
export const TRACK_CHUNK_BYTES = 360 * 1024; // ~480 KB base64 per Firestore chunk doc (safe < 1 MiB)
