// Live game state: one set of Firestore listeners per session, shared by every screen.
import { create } from "zustand";
import { useEffect, useMemo, useState } from "react";
import {
  collection, doc, onSnapshot, query, where, orderBy, limit, documentId, getDocs, setDoc, updateDoc,
  serverTimestamp, Timestamp, getDoc, type DocumentData, type Unsubscribe,
} from "firebase/firestore";
import { auth, db } from "./firebase";
import { dayKey, dayEnd, pickPack, levelInfo, ONLINE_WINDOW_MS } from "@shared/game";
import type {
  UserDoc, PublicUser, League, MemberDoc, Completion, Friendship, Conversation, AppNotification, Special, Template, Track,
} from "./types";

// ---------------------------------------------------------------- conversion
export const ms = (v: unknown): number =>
  v instanceof Timestamp ? v.toMillis() : typeof v === "number" ? v : v && typeof (v as any).toMillis === "function" ? (v as any).toMillis() : 0;

function convert<T>(id: string, data: DocumentData): T {
  const out: any = { id };
  for (const [k, v] of Object.entries(data)) out[k] = v instanceof Timestamp ? v.toMillis() : v;
  return out as T;
}

export function avatarOf(u: { avatar?: string | null; username?: string } | undefined | null) {
  if (u?.avatar) return u.avatar;
  return `https://api.dicebear.com/9.x/adventurer/svg?seed=${encodeURIComponent(u?.username || "guay")}&backgroundColor=dbe7ff`;
}

export function toPublic(u: UserDoc): PublicUser {
  return { ...u, level: levelInfo(u.points || 0).level, online: Date.now() - (u.lastSeen || 0) < ONLINE_WINDOW_MS };
}

// ---------------------------------------------------------------- users cache
const userCache = new Map<string, PublicUser>();
const userListeners = new Set<() => void>();
const pending = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function notifyUsers() { userListeners.forEach((fn) => fn()); }

export function cacheUser(u: UserDoc) {
  userCache.set(u.id, toPublic(u));
  notifyUsers();
}

/**
 * Optimistically patches a user's points & missions in local caches and live store
 * right after a write commits, so UI updates instantaneously without waiting for a server round-trip.
 */
export function patchLocalPoints(
  uid: string,
  deltaPoints: number,
  deltaMissions = 0,
  leagueId?: string,
  season?: number,
) {
  if (!uid || (!deltaPoints && !deltaMissions)) return;
  const cached = userCache.get(uid);
  if (cached) {
    const nextPts = Math.max(0, (cached.points || 0) + deltaPoints);
    const nextMissions = Math.max(0, (cached.missions || 0) + deltaMissions);
    userCache.set(uid, toPublic({ ...cached, points: nextPts, missions: nextMissions }));
    notifyUsers();
  }
  const st = useLive.getState();
  const patch: Partial<LiveState> = {};
  if (st.me && st.me.id === uid) {
    const updatedMe: UserDoc = {
      ...st.me,
      points: Math.max(0, (st.me.points || 0) + deltaPoints),
      missions: Math.max(0, (st.me.missions || 0) + deltaMissions),
    };
    userCache.set(uid, toPublic(updatedMe));
    patch.me = updatedMe;
  }
  if (leagueId && st.league?.id === leagueId) {
    const targetSeason = season ?? st.league.season;
    let changed = false;
    const nextMembers = st.members.map((m) => {
      if (m.id !== uid) return m;
      changed = true;
      const base = m.season === targetSeason ? m.points : 0;
      return { ...m, season: targetSeason, points: Math.max(0, base + deltaPoints) };
    });
    if (changed) patch.members = nextMembers;
  }
  if (Object.keys(patch).length) set(patch);
}

/** Loads profiles in batches of 30 (one query per batch). */
export function requestUsers(ids: string[]) {
  let added = false;
  for (const id of ids) if (id && !userCache.has(id) && !pending.has(id)) { pending.add(id); added = true; }
  if (!added || flushTimer) return;
  flushTimer = setTimeout(async () => {
    flushTimer = null;
    const batch = [...pending];
    pending.clear();
    for (let i = 0; i < batch.length; i += 30) {
      const chunk = batch.slice(i, i + 30);
      try {
        const snap = await getDocs(query(collection(db, "users"), where(documentId(), "in", chunk)));
        snap.forEach((d) => userCache.set(d.id, toPublic(convert<UserDoc>(d.id, d.data()))));
        chunk.forEach((id) => { if (!userCache.has(id)) userCache.set(id, toPublic(ghost(id))); });
      } catch { /* offline: try later */ }
    }
    notifyUsers();
  }, 20);
}

const ghost = (id: string): UserDoc => ({
  id, username: "Usuario", usernameLower: "usuario", publicId: "", avatar: null, bio: null, profileType: "explorador",
  isPrivate: true, points: 0, missions: 0, leagueId: null, createdAt: 0, lastSeen: 0,
});

export function getCachedUser(id: string) { return userCache.get(id); }

export function useUsers(ids: string[]) {
  const key = ids.join(",");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const fn = () => setVersion((n) => n + 1);
    userListeners.add(fn);
    requestUsers(key ? key.split(",") : []);
    return () => { userListeners.delete(fn); };
  }, [key]);
  return useMemo(() => {
    const map: Record<string, PublicUser> = {};
    (key ? key.split(",") : []).forEach((id) => { const u = userCache.get(id); if (u) map[id] = u; });
    return map;
  }, [key, version]);
}

export function useUser(id: string | null | undefined) {
  const map = useUsers(id ? [id] : []);
  return id ? map[id] : undefined;
}

// ---------------------------------------------------------------- store
type LiveState = {
  uid: string | null;
  me: UserDoc | null;
  meLoaded: boolean;
  isAdmin: boolean;
  templates: Template[];
  league: League | null;
  leagueLoaded: boolean;
  members: MemberDoc[];
  dayNs: number[] | null;
  day: string;
  specials: Special[];
  globals: Special[];
  completions: Completion[];
  friendships: Friendship[];
  conversations: Conversation[];
  notifications: AppNotification[];
  tracks: Track[];
  tracksLoaded: boolean;
  now: number;
};

const empty: Omit<LiveState, "uid"> = {
  me: null, meLoaded: false, isAdmin: false, templates: [], league: null, leagueLoaded: false, members: [], dayNs: null, day: dayKey(),
  specials: [], globals: [], completions: [], friendships: [], conversations: [], notifications: [], tracks: [], tracksLoaded: false, now: Date.now(),
};

export const useLive = create<LiveState>(() => ({ uid: null, ...empty }));
const set = useLive.setState;

let subs: Unsubscribe[] = [];
let leagueSubs: Unsubscribe[] = [];
let memberUsersSub: { key: string; unsubs: Unsubscribe[] } | null = null;
let leagueKey = "";
let timers: ReturnType<typeof setInterval>[] = [];

function stopMemberUsers() {
  if (!memberUsersSub) return;
  memberUsersSub.unsubs.forEach((u) => u());
  memberUsersSub = null;
}

/** Keeps all league members' user docs (points, level, avatar, online) synced in real time. */
function watchMemberUsers(ids: string[]) {
  const unique = [...new Set(ids.filter(Boolean))].sort();
  const key = unique.join(",");
  if (memberUsersSub?.key === key) return;
  stopMemberUsers();
  if (!unique.length) return;
  const unsubs: Unsubscribe[] = [];
  for (let i = 0; i < unique.length; i += 30) {
    const chunk = unique.slice(i, i + 30);
    unsubs.push(
      onSnapshot(
        query(collection(db, "users"), where(documentId(), "in", chunk)),
        (snap) => {
          snap.forEach((d) => userCache.set(d.id, toPublic(convert<UserDoc>(d.id, d.data()))));
          notifyUsers();
        },
        fail("memberUsers"),
      ),
    );
  }
  memberUsersSub = { key, unsubs };
}

function stopLeague() {
  leagueSubs.forEach((u) => u());
  leagueSubs = [];
  stopMemberUsers();
  leagueKey = "";
  completionsSub?.unsub();
  completionsSub = null;
}

export function stopLive() {
  subs.forEach((u) => u());
  subs = [];
  stopLeague();
  timers.forEach(clearInterval);
  timers = [];
  set({ uid: null, ...empty });
}

const fail = (what: string) => (e: unknown) => console.warn(`[live] ${what}`, e);

export function startLive(uid: string) {
  stopLive();
  set({ uid });

  subs.push(onSnapshot(doc(db, "users", uid), (s) => {
    const me = s.exists() ? convert<UserDoc>(s.id, s.data()) : null;
    if (me) cacheUser(me);
    set({ me, meLoaded: true });
    watchLeague(me?.leagueId ?? null, uid);
  }, fail("me")));

  subs.push(onSnapshot(doc(db, "config", "game"), (s) => set({ templates: (s.data()?.templates as Template[]) ?? [] }), fail("templates")));
  subs.push(onSnapshot(collection(db, "globalMissions"), (s) => set({ globals: s.docs.map((d) => convert<Special>(d.id, d.data())) }), fail("globals")));
  subs.push(onSnapshot(query(collection(db, "friendships"), where("users", "array-contains", uid)),
    (s) => set({ friendships: s.docs.map((d) => convert<Friendship>(d.id, d.data())) }), fail("friends")));
  subs.push(onSnapshot(query(collection(db, "conversations"), where("members", "array-contains", uid), orderBy("lastAt", "desc"), limit(100)),
    (s) => set({ conversations: s.docs.map((d) => {
      const c = convert<Conversation>(d.id, d.data());
      c.reads = Object.fromEntries(Object.entries((d.data().reads ?? {}) as Record<string, unknown>).map(([k, v]) => [k, ms(v)]));
      return c;
    }) }), fail("conversations")));
  subs.push(onSnapshot(query(collection(db, "users", uid, "notifications"), orderBy("at", "desc"), limit(60)),
    (s) => set({ notifications: s.docs.map((d) => convert<AppNotification>(d.id, d.data())) }), fail("notifications")));
  subs.push(onSnapshot(collection(db, "tracks"), (s) => {
    const tracks = s.docs
      .map((d) => convert<Track>(d.id, d.data()))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    set({ tracks, tracksLoaded: true });
    requestUsers([...new Set(tracks.map((t) => t.uploadedBy).filter((x): x is string => !!x))]);
    import("./player").then(({ usePlayer }) => usePlayer.getState().syncTracks(tracks)).catch(() => {});
  }, fail("tracks")));

  const email = auth.currentUser?.email?.toLowerCase();
  if (email && auth.currentUser?.emailVerified) {
    getDoc(doc(db, "admins", email)).then((s) => set({ isAdmin: s.exists() })).catch(() => set({ isAdmin: false }));
  }

  // presence + clock (day rollover, countdowns)
  const seen = () => { if (document.visibilityState === "visible") updateDoc(doc(db, "users", uid), { lastSeen: serverTimestamp() }).catch(() => {}); };
  setTimeout(seen, 1500);
  timers.push(setInterval(seen, 120_000));
  timers.push(setInterval(() => {
    const day = dayKey();
    if (day !== useLive.getState().day) {
      set({ day });
      const lid = useLive.getState().me?.leagueId;
      stopLeague();
      watchLeague(lid ?? null, uid);
    }
    set({ now: Date.now() });
  }, 30_000));
}

let completionsSub: { key: string; unsub: Unsubscribe } | null = null;

function watchCompletions(lid: string, season: number) {
  const key = `${lid}:${season}`;
  if (completionsSub?.key === key) return;
  completionsSub?.unsub();
  const unsub = onSnapshot(query(collection(db, "leagues", lid, "completions"), where("season", "==", season), limit(500)), (s) => {
    const completions = s.docs.map((d) => ({ ...convert<Completion>(d.id, d.data()), leagueId: lid }));
    set({ completions });
    requestUsers([...new Set(completions.map((c) => c.userId))]);
  }, fail("completions"));
  completionsSub = { key, unsub };
}

function watchLeague(lid: string | null, uid: string) {
  const day = dayKey();
  const key = lid ? `${lid}:${day}` : "";
  if (key === leagueKey && lid) return;
  stopLeague();
  if (!lid) {
    set({ league: null, leagueLoaded: true, members: [], dayNs: null, specials: [], completions: [] });
    return;
  }
  leagueKey = key;
  if (useLive.getState().league?.id !== lid) set({ leagueLoaded: false, league: null, members: [], completions: [], dayNs: null });

  leagueSubs.push(onSnapshot(doc(db, "leagues", lid), (s) => {
    if (!s.exists()) {
      set({ league: null, leagueLoaded: true });
      updateDoc(doc(db, "users", uid), { leagueId: null }).catch(() => {});
      return;
    }
    const l = convert<League>(s.id, s.data());
    l.ended = l.status !== "active" || l.endsAt < Date.now();
    set({ league: l, leagueLoaded: true });
    watchCompletions(lid, l.season);
    if (useLive.getState().dayNs === null) ensureDailyPack(lid, day);
  }, fail("league")));

  leagueSubs.push(onSnapshot(collection(db, "leagues", lid, "members"), (s) => {
    const members = s.docs.map((d) => convert<MemberDoc>(d.id, d.data()));
    set({ members });
    const ids = members.map((m) => m.id);
    requestUsers(ids);
    watchMemberUsers(ids);
    // kicked out (my member doc is gone): free my profile for another league
    if (!s.metadata.fromCache && !members.some((m) => m.id === uid)) {
      updateDoc(doc(db, "users", uid), { leagueId: null }).catch(() => {});
    }
  }, fail("members")));

  leagueSubs.push(onSnapshot(doc(db, "leagues", lid, "days", day), (s) => {
    set({ dayNs: s.exists() ? (s.data().ns as number[]) : null, day });
    if (!s.exists() && !s.metadata.fromCache) ensureDailyPack(lid, day);
  }, fail("day")));

  leagueSubs.push(onSnapshot(collection(db, "leagues", lid, "specials"),
    (s) => set({ specials: s.docs.map((d) => convert<Special>(d.id, d.data())) }), fail("specials")));
}

let packing = false;
async function ensureDailyPack(lid: string, day: string) {
  const st = useLive.getState();
  const l = st.league;
  if (packing || !l || l.id !== lid || l.ended || l.dailyMissions <= 0 || !st.templates.length) {
    if (!st.templates.length) setTimeout(() => useLive.getState().league?.id === lid && ensureDailyPack(lid, day), 1500);
    return;
  }
  packing = true;
  try {
    const ns = pickPack(st.templates, l.dailyMissions, `${lid}:${day}`);
    await setDoc(doc(db, "leagues", lid, "days", day), { ns, expiresAt: Timestamp.fromMillis(dayEnd(day)) });
  } catch {
    /* another member created it first */
  } finally {
    packing = false;
  }
}

if (import.meta.env.DEV) (window as any).__live = useLive;
