// Every write the app makes. Each one matches a branch of firestore.rules.
import {
  doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, runTransaction, increment, arrayUnion, arrayRemove,
  serverTimestamp, Timestamp, query, where, orderBy, limit, deleteField, addDoc,
} from "firebase/firestore";
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut, deleteUser,
  GoogleAuthProvider, OAuthProvider, signInWithPopup, signInWithRedirect, signInWithCredential, updateProfile as updateAuthProfile, type User as AuthUser,
} from "firebase/auth";
import { auth, db } from "./firebase";
import { useLive, cacheUser, patchLocalPoints } from "./live";
import { isNative, platform } from "./platform";
import { missionPhoto, chatPhoto, avatarPhoto, logoPhoto } from "./images";
import { analyzeAudio, sliceAudioToChunks, fallbackPeaks, clearTrackAudioCache } from "./audio";
import { dayKey, leagueEnd, FRIEND_BONUS, EXPRESS_MINUTES } from "@shared/game";
import type { Completion, League, Mission, SharedTrackRef, Track, UserDoc } from "./types";

const ts = (msValue: number) => Timestamp.fromMillis(msValue);
const st = () => useLive.getState();
const uidOrThrow = () => {
  const u = auth.currentUser?.uid;
  if (!u) throw new Error("Vuelve a iniciar sesión");
  return u;
};

export class UserError extends Error {}

function friendly(e: any): never {
  const code: string = e?.code || "";
  const map: Record<string, string> = {
    "auth/email-already-in-use": "Ese correo ya está registrado",
    "auth/invalid-email": "Correo inválido",
    "auth/weak-password": "La contraseña debe tener al menos 6 caracteres",
    "auth/invalid-credential": "Correo o contraseña incorrectos",
    "auth/wrong-password": "Correo o contraseña incorrectos",
    "auth/user-not-found": "Correo o contraseña incorrectos",
    "auth/too-many-requests": "Demasiados intentos. Espera unos minutos.",
    "auth/network-request-failed": "Sin conexión. Revisa tu internet.",
    "auth/popup-closed-by-user": "Inicio de sesión cancelado",
    "auth/cancelled-popup-request": "Inicio de sesión cancelado",
    "auth/popup-blocked": "Tu navegador bloqueó la ventana de Google. Redirigiendo…",
    "auth/account-exists-with-different-credential": "Ya existe una cuenta con ese correo. Inicia sesión con correo y contraseña.",
    "auth/unauthorized-domain": "Dominio no autorizado para iniciar sesión con Google.",
    "auth/operation-not-allowed": "El acceso con Google no está habilitado en este momento.",
    "auth/requires-recent-login": "Por seguridad, cierra sesión y vuelve a entrar antes de hacer esto",
    "permission-denied": "No tienes permiso para hacer esto",
    unavailable: "Sin conexión. Revisa tu internet.",
  };
  throw new UserError(map[code] || e?.message || "Algo salió mal");
}
const guard = async <T,>(fn: () => Promise<T>): Promise<T> => { try { return await fn(); } catch (e: any) { if (e instanceof UserError) throw e; friendly(e); } };

// ---------------------------------------------------------------- notifications
export async function notify(to: string[], n: { type: string; title: string; body: string; link?: string }) {
  const from = auth.currentUser?.uid;
  if (!from) return;
  const targets = [...new Set(to)].filter((id) => id && id !== from);
  for (let i = 0; i < targets.length; i += 400) {
    const b = writeBatch(db);
    for (const uid of targets.slice(i, i + 400)) {
      b.set(doc(collection(db, "users", uid, "notifications")), {
        type: n.type, title: n.title.slice(0, 80), body: n.body.slice(0, 200), link: n.link ?? null, from, read: false, at: serverTimestamp(),
      });
    }
    await b.commit().catch(() => {});
  }
}

export async function markNotificationsRead(ids?: string[]) {
  const uid = uidOrThrow();
  const list = st().notifications.filter((n) => !n.read && (!ids || ids.includes(n.id)));
  const b = writeBatch(db);
  list.forEach((n) => b.update(doc(db, "users", uid, "notifications", n.id), { read: true }));
  if (list.length) await b.commit();
}

// ---------------------------------------------------------------- auth & profile
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const code = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => ALPHABET[b % ALPHABET.length]).join("");
const USERNAME_RE = /^[A-Za-z0-9_.ÁÉÍÓÚáéíóúÑñÜü]{3,20}$/;

export function checkUsername(name: string) {
  if (!USERNAME_RE.test(name)) throw new UserError("El usuario debe tener 3 a 20 letras, números, punto o guion bajo (sin espacios)");
}

export async function usernameTaken(name: string) {
  const s = await getDoc(doc(db, "usernames", name.toLowerCase()));
  return s.exists() && s.data().uid !== auth.currentUser?.uid;
}

async function createProfile(user: AuthUser, username: string, avatar: string | null) {
  const lower = username.toLowerCase();
  const b = writeBatch(db);
  b.set(doc(db, "usernames", lower), { uid: user.uid });
  b.set(doc(db, "users", user.uid), {
    username, usernameLower: lower, publicId: "GX" + code(4), avatar, bio: null, profileType: "explorador", isPrivate: false,
    points: 0, missions: 0, leagueId: null, createdAt: serverTimestamp(), lastSeen: serverTimestamp(), banned: false, award: null,
  });
  if (user.email) b.set(doc(db, "users", user.uid, "private", "info"), { email: user.email });
  await b.commit();
}

async function freeUsername(base: string) {
  const clean = (base || "guayer").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9_.]/g, "").slice(0, 15) || "guayer";
  const seed = clean.length >= 3 ? clean : `${clean}guay`;
  for (let i = 0; i < 25; i++) {
    const candidate = i === 0 ? seed : `${seed.slice(0, 15)}${Math.floor(100 + Math.random() * 9900)}`;
    if (!(await usernameTaken(candidate))) return candidate;
  }
  return `guayer${Date.now() % 1_000_000}`;
}

// One profile creation per account, even if register(), the social flow and the
// auth listener all ask at the same time.
const profileJobs = new Map<string, Promise<void>>();

/** Makes sure a signed-in account has its GuayGo profile (first social login). */
export function ensureProfile(user: AuthUser, wanted?: string): Promise<void> {
  const running = profileJobs.get(user.uid);
  if (running) return running;
  const job = (async () => {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists()) return;
    const name = wanted && !(await usernameTaken(wanted)) ? wanted : await freeUsername(wanted || user.displayName || user.email?.split("@")[0] || "");
    await createProfile(user, name, null);
  })();
  profileJobs.set(user.uid, job);
  job.catch(() => profileJobs.delete(user.uid));
  return job;
}

/** Username chosen in the sign-up form, used if the auth listener creates the profile first. */
export let pendingName: string | null = null;

export const register = (username: string, email: string, password: string) => guard(async () => {
  username = username.trim();
  checkUsername(username);
  if (await usernameTaken(username)) throw new UserError("Ese nombre de usuario ya existe");
  pendingName = username;
  try {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateAuthProfile(cred.user, { displayName: username }).catch(() => {});
    await ensureProfile(cred.user, username);
  } finally {
    pendingName = null;
  }
});

export const login = (email: string, password: string) => guard(async () => {
  await signInWithEmailAndPassword(auth, email.trim(), password);
});

export const resetPassword = (email: string) => guard(async () => {
  auth.languageCode = "es";
  await sendPasswordResetEmail(auth, email.trim());
});

async function sha256Hex(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const socialLogin = (provider: "google" | "apple") => guard(async (): Promise<"ok" | "redirect"> => {
  if (!isNative) {
    const p = provider === "google" ? new GoogleAuthProvider() : new OAuthProvider("apple.com");
    if (provider === "google") (p as GoogleAuthProvider).setCustomParameters({ prompt: "select_account" });
    if (provider === "apple") (p as OAuthProvider).addScope("email");
    try {
      const cred = await signInWithPopup(auth, p);
      await ensureProfile(cred.user);
      return "ok";
    } catch (e: any) {
      const c = e?.code || "";
      if (c === "auth/popup-blocked" || c === "auth/operation-not-supported-in-this-environment") {
        await signInWithRedirect(auth, p);
        return "redirect";
      }
      throw e;
    }
  }
  const { nativeSignIn } = await import("./social");
  if (provider === "google") {
    const { idToken, name } = await nativeSignIn("google");
    const cred = await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
    if (name && !cred.user.displayName) await updateAuthProfile(cred.user, { displayName: name }).catch(() => {});
    await ensureProfile(cred.user, name);
    return "ok";
  } else {
    const rawNonce = code(24);
    const { idToken, name } = await nativeSignIn("apple", await sha256Hex(rawNonce));
    const cred = await signInWithCredential(auth, new OAuthProvider("apple.com").credential({ idToken, rawNonce }));
    if (name && !cred.user.displayName) await updateAuthProfile(cred.user, { displayName: name }).catch(() => {});
    await ensureProfile(cred.user, name);
    return "ok";
  }
});

export const logout = () => signOut(auth);

export const updateMyProfile = (p: { username?: string; bio?: string | null; profileType?: string; isPrivate?: boolean }) => guard(async () => {
  const uid = uidOrThrow();
  const me = st().me!;
  const patch: Record<string, unknown> = {};
  const b = writeBatch(db);
  if (p.username !== undefined && p.username.trim() !== me.username) {
    const name = p.username.trim();
    checkUsername(name);
    if (name.toLowerCase() !== me.usernameLower) {
      if (await usernameTaken(name)) throw new UserError("Ese nombre de usuario ya existe");
      b.set(doc(db, "usernames", name.toLowerCase()), { uid });
      b.delete(doc(db, "usernames", me.usernameLower));
    }
    patch.username = name;
    patch.usernameLower = name.toLowerCase();
  }
  if (p.bio !== undefined) patch.bio = p.bio?.trim().slice(0, 160) || null;
  if (p.profileType) patch.profileType = p.profileType;
  if (p.isPrivate !== undefined) patch.isPrivate = p.isPrivate;
  b.update(doc(db, "users", uid), patch);
  await b.commit();
});

export const setAvatar = (blob: Blob) => guard(async () => {
  await updateDoc(doc(db, "users", uidOrThrow()), { avatar: await avatarPhoto(blob) });
});

// ---------------------------------------------------------------- leagues
type NewLeague = { name: string; isPublic: boolean; durationDays: number; durationMinutes: number | null; venueName: string | null };

export const createLeague = (o: NewLeague) => guard(async () => {
  const uid = uidOrThrow();
  if (st().me?.leagueId) throw new UserError("Ya estás en una liga. Sal de ella para crear otra.");
  const name = o.name.trim();
  if (name.length < 3 || name.length > 40) throw new UserError("El nombre debe tener entre 3 y 40 caracteres");
  const express = !!o.durationMinutes && (EXPRESS_MINUTES as readonly number[]).includes(o.durationMinutes);
  const days = express ? 1 : Math.max(1, Math.min(7, o.durationDays));
  const lref = doc(collection(db, "leagues"));
  for (let attempt = 0; attempt < 4; attempt++) {
    const c = code(6);
    const b = writeBatch(db);
    b.set(doc(db, "leagueCodes", c), { lid: lref.id });
    b.set(lref, {
      name, code: c, adminId: uid, isPublic: o.isPublic, isEvent: false, isExpress: express,
      durationDays: days, durationMinutes: express ? o.durationMinutes : null, maxMembers: 10,
      dailyMissions: express ? 12 : 40, venueName: express || days === 1 ? o.venueName?.trim() || null : null,
      logo: null, themeColor: null, season: 1, startsAt: serverTimestamp(),
      endsAt: ts(express ? Date.now() + o.durationMinutes! * 60_000 : leagueEnd(days)),
      status: "active", memberCount: 1, createdAt: serverTimestamp(),
    });
    b.set(doc(db, "leagues", lref.id, "members", uid), { points: 0, season: 1, joinedAt: serverTimestamp() });
    b.update(doc(db, "users", uid), { leagueId: lref.id });
    try {
      await b.commit();
      return { id: lref.id, code: c };
    } catch (e: any) {
      if (attempt === 3) throw e; // code collision is the only expected failure
    }
  }
  throw new UserError("No se pudo crear la liga");
});

export async function findLeagueByCode(c: string): Promise<League | null> {
  const s = await getDoc(doc(db, "leagueCodes", c.trim().toUpperCase()));
  if (!s.exists()) return null;
  const l = await getDoc(doc(db, "leagues", s.data().lid));
  if (!l.exists()) return null;
  const data = l.data();
  const out: any = { id: l.id, ...data };
  for (const k of ["startsAt", "endsAt", "createdAt"]) out[k] = (data[k] as Timestamp)?.toMillis?.() ?? 0;
  out.ended = out.status !== "active" || out.endsAt < Date.now();
  return out as League;
}

export const joinLeague = (l: League) => guard(async () => {
  const uid = uidOrThrow();
  const me = st().me;
  if (me?.leagueId === l.id) return;
  if (me?.leagueId) throw new UserError("Ya estás en otra liga. Sal de ella para unirte a esta.");
  if (l.ended) throw new UserError("Esta liga ya terminó su temporada");
  if (!l.isEvent && l.memberCount >= l.maxMembers) throw new UserError(`La liga está llena (máximo ${l.maxMembers})`);
  const b = writeBatch(db);
  b.set(doc(db, "leagues", l.id, "members", uid), { points: 0, season: l.season, joinedAt: serverTimestamp() });
  b.update(doc(db, "users", uid), { leagueId: l.id });
  b.update(doc(db, "leagues", l.id), { memberCount: increment(1) });
  await b.commit();
  if (!l.isEvent) notify([l.adminId], { type: "league", title: l.name, body: `${me?.username} se unió a tu liga 🎉`, link: "/ranking" });
});

export const joinByCode = (c: string) => guard(async () => {
  const l = await findLeagueByCode(c);
  if (!l) throw new UserError("No existe una liga con ese código");
  await joinLeague(l);
  return l;
});

export const leaveLeague = () => guard(async () => {
  const uid = uidOrThrow();
  const { league, members } = st();
  if (!league) {
    await updateDoc(doc(db, "users", uid), { leagueId: null });
    return;
  }
  const b = writeBatch(db);
  b.delete(doc(db, "leagues", league.id, "members", uid));
  b.update(doc(db, "users", uid), { leagueId: null });
  const heir = members.filter((m) => m.id !== uid).sort((a, x) => a.joinedAt - x.joinedAt)[0];
  if (league.adminId === uid && heir) b.update(doc(db, "leagues", league.id), { memberCount: increment(-1), adminId: heir.id });
  else b.update(doc(db, "leagues", league.id), { memberCount: increment(-1) });
  await b.commit();
  if (league.adminId === uid && heir) notify([heir.id], { type: "league", title: league.name, body: "Ahora eres el administrador de la liga 👑", link: "/ligas" });
});

export const updateLeague = (lid: string, patch: Partial<Pick<League, "name" | "isPublic" | "venueName">>) => guard(async () => {
  await updateDoc(doc(db, "leagues", lid), patch);
});

export const setLeagueLogo = (lid: string, blob: Blob) => guard(async () => {
  await updateDoc(doc(db, "leagues", lid), { logo: await logoPhoto(blob) });
});

export const renewLeague = (l: League) => guard(async () => {
  const end = l.isExpress && l.durationMinutes ? Date.now() + l.durationMinutes * 60_000 : leagueEnd(l.durationDays);
  await updateDoc(doc(db, "leagues", l.id), { season: l.season + 1, status: "active", startsAt: serverTimestamp(), endsAt: ts(end) });
  notify(st().members.map((m) => m.id), { type: "league", title: l.name, body: `¡Empezó la temporada ${l.season + 1}! A por las misiones 🚀`, link: "/misiones" });
});

export const closeLeague = (l: League) => guard(async () => {
  await updateDoc(doc(db, "leagues", l.id), { status: "closed" });
  notify(st().members.map((m) => m.id), { type: "league", title: l.name, body: "La liga fue cerrada por su administrador", link: "/ligas" });
});

export const kickMember = (l: League, uid: string) => guard(async () => {
  const b = writeBatch(db);
  b.delete(doc(db, "leagues", l.id, "members", uid));
  b.update(doc(db, "leagues", l.id), { memberCount: increment(-1) });
  await b.commit();
});

export const createSpecial = (lid: string, s: { title: string; emoji: string; points: number; venueName: string | null; description: string | null; endsAt: number | null }) => guard(async () => {
  const uid = uidOrThrow();
  await addDoc(collection(db, "leagues", lid, "specials"), {
    title: s.title.trim(), emoji: s.emoji, points: s.points, venueName: s.venueName?.trim() || null, description: s.description?.trim() || null,
    startsAt: null, endsAt: s.endsAt ? ts(s.endsAt) : null, createdBy: uid, createdAt: serverTimestamp(),
  });
  const { league, members } = st();
  notify(members.map((m) => m.id), { type: "league", title: `⭐ Misión especial en ${league?.name ?? "tu liga"}`, body: s.title, link: "/misiones" });
});

export const deleteSpecial = (lid: string, sid: string) => guard(async () => { await deleteDoc(doc(db, "leagues", lid, "specials", sid)); });

export async function listDiscover() {
  const toLeague = (d: any): League => {
    const data = d.data();
    const out: any = { id: d.id, ...data };
    for (const k of ["startsAt", "endsAt", "createdAt"]) out[k] = data[k]?.toMillis?.() ?? 0;
    out.ended = out.status !== "active" || out.endsAt < Date.now();
    return out;
  };
  const [pub, ev] = await Promise.all([
    getDocs(query(collection(db, "leagues"), where("isPublic", "==", true), where("status", "==", "active"), limit(40))),
    getDocs(query(collection(db, "leagues"), where("isEvent", "==", true), where("status", "==", "active"), limit(20))),
  ]);
  const leagues = pub.docs.map(toLeague).filter((l) => !l.isEvent && !l.ended && l.memberCount > 0 && l.memberCount < l.maxMembers);
  const events = ev.docs.map(toLeague).filter((l) => !l.ended);
  return { leagues, events };
}

// ---------------------------------------------------------------- missions & votes
export const submitMission = (m: Mission, blob: Blob, extra: { caption?: string; track?: Track | null; trackStart?: number }) => guard(async () => {
  const uid = uidOrThrow();
  const { league } = st();
  if (!league) throw new UserError("Únete a una liga para jugar");
  if (league.ended) throw new UserError("La temporada de la liga terminó");
  const { full, thumb } = await missionPhoto(blob);
  const cid = m.kind === "daily" ? m.id : `${m.kind === "special" ? "s" : "g"}_${m.ref}_${uid}`;
  const needed = league.isExpress || league.memberCount <= 2 ? 1 : 2;
  const data: Record<string, unknown> = {
    kind: m.kind, ref: m.ref, title: m.title, emoji: m.emoji, points: m.points, userId: uid, season: league.season,
    thumb, caption: extra.caption?.trim().slice(0, 140) || null,
    track: extra.track ? { id: extra.track.id, title: extra.track.title, artist: extra.track.artist, url: extra.track.url, start: Math.floor(extra.trackStart || 0), source: extra.track.source ?? "url" } : null,
    status: "pending", yes: 0, no: 0, votes: {}, needed, createdAt: serverTimestamp(), expiresAt: ts(m.expiresAt),
  };
  if (m.kind === "daily") { data.day = m.day; data.n = m.n; }
  const b = writeBatch(db);
  b.set(doc(db, "leagues", league.id, "photos", cid), { data: full, userId: uid });
  b.set(doc(db, "leagues", league.id, "completions", cid), data);
  try {
    await b.commit();
  } catch (e: any) {
    if (e?.code === "permission-denied" && m.exclusive) throw new UserError("Alguien de tu liga ya hizo esta misión");
    throw e;
  }
  const others = st().members.map((x) => x.id).filter((x) => x !== uid);
  notify(others, { type: "validation", title: "Nueva foto para validar 📸", body: `${st().me?.username} hizo "${m.title}". ¿Es válida?`, link: `/?story=${uid}` });
});

export async function loadPhoto(leagueId: string, cid: string) {
  const s = await getDoc(doc(db, "leagues", leagueId, "photos", cid));
  return s.exists() ? (s.data().data as string) : null;
}

export const vote = (c: Completion, isValid: boolean) => guard(async () => {
  const uid = uidOrThrow();
  const lid = c.leagueId;
  const result = await runTransaction(db, async (tx) => {
    const cref = doc(db, "leagues", lid, "completions", c.id);
    const snap = await tx.get(cref);
    if (!snap.exists()) throw new UserError("La foto ya no existe");
    const cur = snap.data();
    if (cur.userId === uid) throw new UserError("No puedes votar tu propia foto");
    if (cur.status !== "pending") throw new UserError("Esta foto ya fue validada");
    if ((cur.votes ?? {})[uid] !== undefined) throw new UserError("Ya votaste esta foto");
    if ((cur.expiresAt as Timestamp).toMillis() < Date.now()) throw new UserError("Esta foto ya expiró");
    const yes = cur.yes + (isValid ? 1 : 0);
    const no = cur.no + (isValid ? 0 : 1);
    const status = yes >= cur.needed ? "valid" : no >= cur.needed ? "invalid" : "pending";
    const award = `c:${lid}:${c.id}`;
    let ownerMember: any = null;
    const mref = doc(db, "leagues", lid, "members", cur.userId);
    if (status === "valid") ownerMember = await tx.get(mref);
    tx.update(cref, { [`votes.${uid}`]: isValid, yes, no, status, resolvedAt: status === "pending" ? null : serverTimestamp() });
    if (status === "valid") {
      tx.update(doc(db, "users", cur.userId), { points: increment(cur.points), missions: increment(1), award });
      if (ownerMember?.exists()) {
        const md = ownerMember.data();
        const base = md.season === cur.season ? md.points : 0;
        tx.update(mref, { points: base + cur.points, season: cur.season, award });
      }
    }
    return { status, points: cur.points as number, owner: cur.userId as string, title: cur.title as string, season: cur.season as number };
  });
  if (result.status === "valid") {
    patchLocalPoints(result.owner, result.points, 1, lid, result.season);
    notify([result.owner], { type: "validated", title: "¡Foto validada! ✅", body: `"${result.title}": ganaste ${result.points} puntos`, link: "/perfil" });
  }
  if (result.status === "invalid") notify([result.owner], { type: "rejected", title: "Foto rechazada", body: `Tu liga no validó "${result.title}". ¡Inténtalo de nuevo!`, link: "/misiones" });
  return result;
});

export const deleteCompletion = (c: Completion) => guard(async () => {
  const uid = uidOrThrow();
  const b = writeBatch(db);
  b.delete(doc(db, "leagues", c.leagueId, "completions", c.id));
  b.delete(doc(db, "leagues", c.leagueId, "photos", c.id));
  await b.commit();
  // points earned with a deleted photo are given back
  if (c.status === "valid" && c.userId === uid) {
    const me = st().me;
    patchLocalPoints(uid, -c.points, -1, c.leagueId, c.season);
    if (me) await updateDoc(doc(db, "users", uid), { points: Math.max(0, me.points - c.points), missions: Math.max(0, me.missions - 1) }).catch(() => {});
    const m = st().members.find((x) => x.id === uid);
    if (m && m.season === c.season) await updateDoc(doc(db, "leagues", c.leagueId, "members", uid), { points: Math.max(0, m.points - c.points) }).catch(() => {});
  }
});

/** Photos of a user across leagues (profile gallery). */
export async function userGallery(userId: string, includePending: boolean) {
  const snap = await getDocs(query(
    // collection group across leagues
    (await import("firebase/firestore")).collectionGroup(db, "completions"),
    where("userId", "==", userId), orderBy("createdAt", "desc"), limit(90),
  ));
  return snap.docs
    .map((d) => {
      const data = d.data();
      return { ...data, id: d.id, leagueId: d.ref.parent.parent!.id, createdAt: data.createdAt?.toMillis?.() ?? 0, expiresAt: data.expiresAt?.toMillis?.() ?? 0 } as Completion;
    })
    .filter((c) => c.status === "valid" || (includePending && c.status === "pending"));
}

// ---------------------------------------------------------------- friends & safety
export const pairKey = (a: string, b: string) => (a < b ? `${a}_${b}` : `${b}_${a}`);

export const requestFriend = (otherId: string) => guard(async () => {
  const uid = uidOrThrow();
  const key = pairKey(uid, otherId);
  const existing = st().friendships.find((f) => f.id === key);
  if (existing?.status === "accepted") throw new UserError("Ya son amigos");
  if (existing && existing.requester !== uid) return acceptFriend(key);
  if (existing) throw new UserError("Ya enviaste una solicitud");
  await setDoc(doc(db, "friendships", key), { users: key.split("_"), requester: uid, status: "pending", createdAt: serverTimestamp(), acceptedAt: null });
  notify([otherId], { type: "friend_request", title: "Nueva solicitud de amistad", body: `${st().me?.username} quiere ser tu amigo`, link: "/social/amigos" });
  return "sent";
});

export const acceptFriend = (key: string) => guard(async () => {
  const uid = uidOrThrow();
  const [a, b] = key.split("_");
  const other = a === uid ? b : a;
  const rewarded = await getDoc(doc(db, "friendRewards", key)).then((s) => s.exists()).catch(() => true);
  const batch = writeBatch(db);
  batch.update(doc(db, "friendships", key), { status: "accepted", acceptedAt: serverTimestamp() });
  if (!rewarded) {
    batch.set(doc(db, "friendRewards", key), { at: serverTimestamp() });
    for (const id of [a, b]) batch.update(doc(db, "users", id), { points: increment(FRIEND_BONUS), award: `f:${key}` });
  }
  await batch.commit();
  if (!rewarded) {
    patchLocalPoints(a, FRIEND_BONUS, 0);
    patchLocalPoints(b, FRIEND_BONUS, 0);
  }
  notify([other], { type: "friend_accepted", title: "¡Nueva amistad! 🤝", body: `${st().me?.username} aceptó tu solicitud${rewarded ? "" : `. +${FRIEND_BONUS} puntos`}`, link: `/u/${uid}` });
  return rewarded ? 0 : FRIEND_BONUS;
});

export const removeFriend = (otherId: string) => guard(async () => {
  await deleteDoc(doc(db, "friendships", pairKey(uidOrThrow(), otherId)));
});

export const blockUser = (otherId: string) => guard(async () => {
  const uid = uidOrThrow();
  await setDoc(doc(db, "users", uid, "blocks", otherId), { at: serverTimestamp() });
  await deleteDoc(doc(db, "friendships", pairKey(uid, otherId))).catch(() => {});
});

export const unblockUser = (otherId: string) => guard(async () => { await deleteDoc(doc(db, "users", uidOrThrow(), "blocks", otherId)); });

export async function myBlocks() {
  const snap = await getDocs(collection(db, "users", uidOrThrow(), "blocks"));
  return snap.docs.map((d) => d.id);
}

export const report = (targetType: "user" | "completion" | "message" | "track", targetId: string, reason: string) => guard(async () => {
  await addDoc(collection(db, "reports"), { reporter: uidOrThrow(), targetType, targetId, reason: reason.slice(0, 600), status: "open", at: serverTimestamp() });
});

// ---------------------------------------------------------------- chat
export const openDirect = (otherId: string) => guard(async () => {
  const uid = uidOrThrow();
  const members = [uid, otherId].sort();
  const id = `d_${members[0]}_${members[1]}`;
  if (st().conversations.some((c) => c.id === id)) return id;
  try {
    await setDoc(doc(db, "conversations", id), { type: "direct", members, createdBy: uid, name: null, lastMessage: null, lastAt: serverTimestamp(), reads: {} });
  } catch (e: any) {
    // it may already exist (created by the other person)
    const s = await getDoc(doc(db, "conversations", id)).catch(() => null);
    if (!s?.exists()) throw new UserError("Solo puedes escribir a tus amigos o compañeros de liga");
  }
  return id;
});

export const createGroup = (name: string, memberIds: string[]) => guard(async () => {
  const uid = uidOrThrow();
  const n = name.trim();
  if (n.length < 2) throw new UserError("Ponle un nombre al grupo");
  const members = [...new Set([uid, ...memberIds])].slice(0, 50);
  const ref = doc(collection(db, "conversations"));
  await setDoc(ref, { type: "group", name: n.slice(0, 40), members, createdBy: uid, lastMessage: null, lastAt: serverTimestamp(), reads: {} });
  await sendMessage(ref.id, { type: "system", text: `${st().me?.username} creó el grupo "${n}"` });
  notify(memberIds, { type: "message", title: n, body: `${st().me?.username} te agregó al grupo`, link: `/chat/${ref.id}` });
  return ref.id;
});

export async function sendMessage(cid: string, m: { type: "text" | "image" | "system" | "track"; text?: string; image?: string; track?: SharedTrackRef }) {
  const uid = uidOrThrow();
  const b = writeBatch(db);
  const ref = doc(collection(db, "conversations", cid, "messages"));
  const payload: Record<string, unknown> = { from: uid, type: m.type, text: m.text ?? null, image: m.image ?? null, at: serverTimestamp() };
  if (m.track) payload.track = m.track;
  b.set(ref, payload);
  const preview = m.type === "image" ? "📷 Foto" : m.type === "track" ? `🎵 ${m.track?.title ?? "Canción"}` : (m.text ?? "").slice(0, 120);
  b.update(doc(db, "conversations", cid), {
    lastMessage: { text: preview, from: uid, type: m.type },
    lastAt: serverTimestamp(),
    [`reads.${uid}`]: serverTimestamp(),
  });
  await guard(() => b.commit());
  return ref.id;
}

export const sendText = (cid: string, text: string) => sendMessage(cid, { type: "text", text: text.trim().slice(0, 2000) });
export const sendImage = async (cid: string, blob: Blob) => sendMessage(cid, { type: "image", image: await chatPhoto(blob) });
export const sendTrackMessage = (cid: string, track: Track, note?: string) =>
  sendMessage(cid, {
    type: "track",
    text: note?.trim().slice(0, 300) || undefined,
    track: { id: track.id, title: track.title.slice(0, 80), artist: track.artist.slice(0, 60), coverUrl: track.coverUrl ?? null },
  });

export async function markConversationRead(cid: string) {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  await updateDoc(doc(db, "conversations", cid), { [`reads.${uid}`]: serverTimestamp() }).catch(() => {});
}

export const addGroupMembers = (cid: string, ids: string[]) => guard(async () => {
  await updateDoc(doc(db, "conversations", cid), { members: arrayUnion(...ids) });
  await sendMessage(cid, { type: "system", text: `${st().me?.username} agregó ${ids.length === 1 ? "a una persona" : `a ${ids.length} personas`}` });
});

export const leaveGroup = (cid: string) => guard(async () => {
  const uid = uidOrThrow();
  await sendMessage(cid, { type: "system", text: `${st().me?.username} salió del grupo` }).catch(() => {});
  await updateDoc(doc(db, "conversations", cid), { members: arrayRemove(uid) });
});

// ---------------------------------------------------------------- discovery
export async function searchUsers(q: string) {
  const term = q.trim();
  if (term.length < 2) return [];
  const lower = term.toLowerCase();
  const [byName, byId] = await Promise.all([
    getDocs(query(collection(db, "users"), where("usernameLower", ">=", lower), where("usernameLower", "<=", lower + ""), limit(20))),
    getDocs(query(collection(db, "users"), where("publicId", "==", term.toUpperCase()), limit(1))),
  ]);
  const map = new Map<string, UserDoc>();
  [...byId.docs, ...byName.docs].forEach((d) => {
    const data = d.data();
    const u = { ...data, id: d.id, createdAt: data.createdAt?.toMillis?.() ?? 0, lastSeen: data.lastSeen?.toMillis?.() ?? 0 } as UserDoc;
    cacheUser(u);
    map.set(d.id, u);
  });
  return [...map.values()].filter((u) => u.id !== auth.currentUser?.uid && !u.banned);
}

export async function recentUsers(n = 20) {
  const snap = await getDocs(query(collection(db, "users"), orderBy("lastSeen", "desc"), limit(n)));
  return snap.docs.map((d) => {
    const data = d.data();
    const u = { ...data, id: d.id, createdAt: data.createdAt?.toMillis?.() ?? 0, lastSeen: data.lastSeen?.toMillis?.() ?? 0 } as UserDoc;
    cacheUser(u);
    return u;
  });
}

export async function topUsers(n = 50) {
  const snap = await getDocs(query(collection(db, "users"), orderBy("points", "desc"), limit(n)));
  return snap.docs.map((d) => {
    const data = d.data();
    const u = { ...data, id: d.id, createdAt: data.createdAt?.toMillis?.() ?? 0, lastSeen: data.lastSeen?.toMillis?.() ?? 0 } as UserDoc;
    cacheUser(u);
    return u;
  });
}

export async function tracksList() {
  const snap = await getDocs(collection(db, "tracks"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Track);
}

// ---------------------------------------------------------------- music library
export type UploadTrackInput = {
  title: string;
  artist: string;
  genre: string;
  description?: string;
  isOriginal: boolean;
  coverBlob?: Blob | null;
  file?: Blob | null;
  externalUrl?: string;
  durationSec?: number;
  notifyLeague?: boolean;
};

export const uploadTrack = (
  input: UploadTrackInput,
  onProgress?: (pct: number, label: string) => void,
) => guard(async () => {
  const uid = uidOrThrow();
  const title = input.title.trim().slice(0, 80);
  const artist = input.artist.trim().slice(0, 60);
  const genre = input.genre.trim().slice(0, 30) || "urbano";
  const description = input.description?.trim().slice(0, 300) || null;
  if (title.length < 2) throw new UserError("Ponle un título a la canción (mínimo 2 letras)");
  if (artist.length < 1) throw new UserError("Escribe el nombre del artista o cantante");

  onProgress?.(8, "Preparando portada…");
  const coverUrl = input.coverBlob ? await logoPhoto(input.coverBlob) : null;

  const ref = doc(collection(db, "tracks"));

  if (input.file) {
    onProgress?.(18, "Analizando audio y onda…");
    const [{ durationSec, peaks }, { chunks, mimeType }] = await Promise.all([
      analyzeAudio(input.file, `${title}-${artist}`),
      sliceAudioToChunks(input.file),
    ]);

    onProgress?.(30, "Creando ficha del tema…");
    await setDoc(ref, {
      title,
      artist,
      url: "",
      coverUrl,
      durationSec,
      genre,
      description,
      isOriginal: input.isOriginal,
      uploadedBy: uid,
      source: "chunks",
      chunkCount: chunks.length,
      mimeType,
      peaks,
      likes: [],
      likeCount: 0,
      plays: 0,
      commentCount: 0,
      createdAt: serverTimestamp(),
    });

    const uploadedIndices: number[] = [];
    try {
      for (let i = 0; i < chunks.length; i++) {
        const pct = 32 + Math.round(((i + 1) / chunks.length) * 63);
        onProgress?.(pct, `Subiendo audio (${i + 1}/${chunks.length})…`);
        await setDoc(doc(db, "tracks", ref.id, "chunks", String(i)), {
          i,
          data: chunks[i],
          uploadedBy: uid,
        });
        uploadedIndices.push(i);
      }
    } catch (e) {
      // Clean up partial upload so no broken track stays in the library
      await Promise.all(uploadedIndices.map((i) => deleteDoc(doc(db, "tracks", ref.id, "chunks", String(i))).catch(() => {})));
      await deleteDoc(ref).catch(() => {});
      throw e;
    }
  } else {
    const url = (input.externalUrl || "").trim();
    if (!url || (!url.startsWith("https://") && !url.startsWith("/music/"))) {
      throw new UserError("Ingresa un enlace https:// directo al audio o sube un archivo");
    }
    onProgress?.(55, "Publicando canción…");
    const durationSec = Math.max(1, Math.min(900, Math.round(input.durationSec || 180)));
    await setDoc(ref, {
      title,
      artist,
      url: url.slice(0, 500),
      coverUrl,
      durationSec,
      genre,
      description,
      isOriginal: input.isOriginal,
      uploadedBy: uid,
      source: "url",
      chunkCount: 0,
      mimeType: null,
      peaks: fallbackPeaks(`${title}-${artist}`),
      likes: [],
      likeCount: 0,
      plays: 0,
      commentCount: 0,
      createdAt: serverTimestamp(),
    });
  }

  onProgress?.(100, "¡Lista en GuayGo Música!");

  if (input.notifyLeague) {
    const { members, me } = st();
    const targets = members.map((m) => m.id).filter((id) => id !== uid);
    if (targets.length) {
      notify(targets, {
        type: "music",
        title: input.isOriginal ? `🎤 Nuevo tema propio de ${me?.username || artist}` : `🎵 Nueva canción en GuayGo`,
        body: `${title} · ${artist}`,
        link: `/musica?track=${ref.id}`,
      });
    }
  }

  return ref.id;
});

export const updateTrackMeta = (
  tid: string,
  patch: { title: string; artist: string; genre: string; description: string | null; coverUrl: string | null; isOriginal: boolean },
) => guard(async () => {
  uidOrThrow();
  await updateDoc(doc(db, "tracks", tid), {
    title: patch.title.trim().slice(0, 80),
    artist: patch.artist.trim().slice(0, 60),
    genre: patch.genre.trim().slice(0, 30),
    description: patch.description?.trim().slice(0, 300) || null,
    coverUrl: patch.coverUrl,
    isOriginal: patch.isOriginal,
  });
});

export const deleteTrack = (track: { id: string; source?: "chunks" | "url" }) => guard(async () => {
  uidOrThrow();
  clearTrackAudioCache(track.id);
  if (track.source === "chunks") {
    const snap = await getDocs(collection(db, "tracks", track.id, "chunks"));
    for (let i = 0; i < snap.docs.length; i += 400) {
      const b = writeBatch(db);
      snap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
      await b.commit().catch(() => {});
    }
  }
  await deleteDoc(doc(db, "tracks", track.id));
});

export const toggleTrackLike = (tid: string) => guard(async () => {
  const uid = uidOrThrow();
  const ref = doc(db, "tracks", tid);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new UserError("Esta canción ya no existe");
    const cur: string[] = Array.isArray(snap.data().likes) ? snap.data().likes : [];
    const liked = cur.includes(uid);
    const next = liked ? cur.filter((x) => x !== uid) : [...cur, uid];
    tx.update(ref, { likes: next, likeCount: next.length });
    return !liked;
  });
});

export async function recordTrackPlay(tid: string) {
  if (!auth.currentUser?.uid) return;
  const ref = doc(db, "tracks", tid);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const plays = typeof snap.data().plays === "number" ? snap.data().plays : 0;
    tx.update(ref, { plays: plays + 1 });
  }).catch(() => {});
}

export const addTrackComment = (track: Track, text: string) => guard(async () => {
  const uid = uidOrThrow();
  const clean = text.trim().slice(0, 300);
  if (!clean) throw new UserError("Escribe un comentario");
  const cref = doc(collection(db, "tracks", track.id, "comments"));
  const tref = doc(db, "tracks", track.id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(tref);
    if (!snap.exists()) throw new UserError("Esta canción ya no existe");
    const count = typeof snap.data().commentCount === "number" ? snap.data().commentCount : 0;
    tx.set(cref, { userId: uid, text: clean, at: serverTimestamp() });
    tx.update(tref, { commentCount: count + 1 });
  });
  if (track.uploadedBy && track.uploadedBy !== uid) {
    notify([track.uploadedBy], {
      type: "music",
      title: `💬 Comentario en "${track.title}"`,
      body: `${st().me?.username || "Alguien"}: ${clean}`,
      link: `/musica?track=${track.id}`,
    });
  }
});

export const deleteTrackComment = (tid: string, cid: string) => guard(async () => {
  uidOrThrow();
  const cref = doc(db, "tracks", tid, "comments", cid);
  const tref = doc(db, "tracks", tid);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(tref);
    tx.delete(cref);
    if (snap.exists()) {
      const count = typeof snap.data().commentCount === "number" ? snap.data().commentCount : 0;
      tx.update(tref, { commentCount: Math.max(0, count - 1) });
    }
  });
});

// ---------------------------------------------------------------- account deletion
export const deleteAccount = () => guard(async () => {
  const user = auth.currentUser;
  if (!user) throw new UserError("Vuelve a iniciar sesión");
  const uid = user.uid;
  const me = st().me;
  if (st().league) await leaveLeague().catch(() => {});
  const mine = await userGallery(uid, true).catch(() => [] as Completion[]);
  for (const c of mine) {
    const b = writeBatch(db);
    b.delete(doc(db, "leagues", c.leagueId, "completions", c.id));
    b.delete(doc(db, "leagues", c.leagueId, "photos", c.id));
    await b.commit().catch(() => {});
  }
  for (const f of st().friendships) await deleteDoc(doc(db, "friendships", f.id)).catch(() => {});
  for (const c of st().conversations.filter((x) => x.type === "group")) await updateDoc(doc(db, "conversations", c.id), { members: arrayRemove(uid) }).catch(() => {});
  const b = writeBatch(db);
  if (me) b.delete(doc(db, "usernames", me.usernameLower));
  b.delete(doc(db, "users", uid, "private", "info"));
  b.delete(doc(db, "users", uid));
  await b.commit();
  await deleteUser(user);
});

// ---------------------------------------------------------------- admin
export const admin = {
  async stats() {
    const { getCountFromServer, collectionGroup } = await import("firebase/firestore");
    const today = new Date(new Date().setHours(0, 0, 0, 0));
    const count = async (q: any) => (await getCountFromServer(q)).data().count;
    const [users, active, events, photos, reports] = await Promise.all([
      count(collection(db, "users")),
      count(query(collection(db, "users"), where("lastSeen", ">=", Timestamp.fromMillis(Date.now() - 86400_000)))),
      count(query(collection(db, "leagues"), where("isEvent", "==", true))),
      count(query(collectionGroup(db, "completions"), where("createdAt", ">=", Timestamp.fromDate(today)))).catch(() => 0),
      count(query(collection(db, "reports"), where("status", "==", "open"))),
    ]);
    return { users, activeToday: active, events, photosToday: photos, openReports: reports };
  },
  async events() {
    const snap = await getDocs(query(collection(db, "leagues"), where("isEvent", "==", true), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data(), endsAt: d.data().endsAt?.toMillis?.() ?? 0 })) as any[];
  },
  createEvent: (e: { name: string; venueName: string | null; venueAddress: string | null; themeColor: string; durationDays: number; dailyMissions: number }) => guard(async () => {
    const uid = uidOrThrow();
    const lref = doc(collection(db, "leagues"));
    const c = code(6);
    const b = writeBatch(db);
    b.set(doc(db, "leagueCodes", c), { lid: lref.id });
    b.set(lref, {
      name: e.name.trim(), code: c, adminId: uid, isPublic: true, isEvent: true, isExpress: false, durationDays: e.durationDays, durationMinutes: null,
      maxMembers: 100000, dailyMissions: e.dailyMissions, venueName: e.venueName || null, venueAddress: e.venueAddress || null, logo: null,
      themeColor: e.themeColor, season: 1, startsAt: serverTimestamp(), endsAt: ts(leagueEnd(e.durationDays)), status: "active", memberCount: 0, createdAt: serverTimestamp(),
    });
    await b.commit();
    return lref.id;
  }),
  setEventStatus: (id: string, active: boolean) => guard(async () => { await updateDoc(doc(db, "leagues", id), { status: active ? "active" : "closed" }); }),
  async globalMissions() {
    const snap = await getDocs(collection(db, "globalMissions"));
    return snap.docs.map((d) => ({ id: d.id, ...d.data(), endsAt: d.data().endsAt?.toMillis?.() ?? null })) as any[];
  },
  addGlobalMission: (m: { title: string; emoji: string; points: number; venueName: string | null; description: string | null; startsAt: number | null; endsAt: number | null }) => guard(async () => {
    await addDoc(collection(db, "globalMissions"), {
      ...m, startsAt: m.startsAt ? ts(m.startsAt) : null, endsAt: m.endsAt ? ts(m.endsAt) : null, createdBy: uidOrThrow(), createdAt: serverTimestamp(),
    });
  }),
  deleteGlobalMission: (id: string) => guard(async () => { await deleteDoc(doc(db, "globalMissions", id)); }),
  setTemplates: (templates: { t: string; e: string; p: number; a?: boolean }[]) => guard(async () => {
    await setDoc(doc(db, "config", "game"), { templates, updatedAt: serverTimestamp() }, { merge: true });
  }),
  addTrack: (t: { title: string; artist: string; url: string; durationSec: number; coverUrl: string | null }) => guard(async () => {
    await addDoc(collection(db, "tracks"), {
      ...t,
      genre: "urbano",
      description: null,
      isOriginal: false,
      uploadedBy: uidOrThrow(),
      source: "url",
      chunkCount: 0,
      mimeType: null,
      peaks: fallbackPeaks(`${t.title}-${t.artist}`),
      likes: [],
      likeCount: 0,
      plays: 0,
      commentCount: 0,
      createdAt: serverTimestamp(),
    });
  }),
  deleteTrack: (id: string) => guard(async () => { await deleteTrack({ id, source: "chunks" }); }),
  async reports() {
    const snap = await getDocs(query(collection(db, "reports"), orderBy("at", "desc"), limit(100)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data(), at: d.data().at?.toMillis?.() ?? 0 })) as any[];
  },
  resolveReport: (r: { id: string; targetType: string; targetId: string }, deleteContent: boolean) => guard(async () => {
    if (deleteContent && r.targetType === "completion") {
      const [lid, cid] = r.targetId.split("/");
      const b = writeBatch(db);
      b.delete(doc(db, "leagues", lid, "completions", cid));
      b.delete(doc(db, "leagues", lid, "photos", cid));
      await b.commit();
    }
    if (deleteContent && r.targetType === "message") {
      const [cid, mid] = r.targetId.split("/");
      await updateDoc(doc(db, "conversations", cid, "messages", mid), { type: "system", text: "Mensaje eliminado por moderación", image: null });
    }
    if (deleteContent && r.targetType === "track") {
      await deleteTrack({ id: r.targetId, source: "chunks" }).catch(() => {});
    }
    await updateDoc(doc(db, "reports", r.id), { status: "resolved" });
  }),
  async users(q: string) {
    const list = q.trim() ? await searchUsers(q) : (await getDocs(query(collection(db, "users"), orderBy("createdAt", "desc"), limit(50)))).docs.map((d) => ({ ...d.data(), id: d.id }) as UserDoc);
    return list;
  },
  setBanned: (uid: string, banned: boolean) => guard(async () => { await updateDoc(doc(db, "users", uid), { banned }); }),
  broadcast: (title: string, body: string) => guard(async () => {
    const snap = await getDocs(query(collection(db, "users"), limit(5000)));
    await notify(snap.docs.map((d) => d.id), { type: "system", title, body, link: "/" });
    return snap.size;
  }),
};

export { deleteField, dayKey, platform };
