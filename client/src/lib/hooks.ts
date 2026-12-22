import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { doc, onSnapshot, collection, query, orderBy, limit, limitToLast, getDocs, endBefore } from "firebase/firestore";
import { db } from "./firebase";
import { useLive, useUsers, toPublic, cacheUser, ms } from "./live";
import { userGallery, recentUsers, listDiscover, pairKey } from "./actions";
import type { ChatMessage, Completion, Conversation, League, PublicUser, Track, TrackComment, UserDoc } from "./types";

/** Runs an async loader and keeps its result; `reload()` runs it again. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[], enabled = true) {
  const [state, setState] = useState<{ data?: T; loading: boolean; error?: Error }>({ loading: enabled });
  const seq = useRef(0);
  const run = useCallback(() => {
    if (!enabled) return;
    const id = ++seq.current;
    setState((s) => ({ ...s, loading: true }));
    fn().then(
      (data) => id === seq.current && setState({ data, loading: false }),
      (error) => id === seq.current && setState({ loading: false, error }),
    );
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { run(); }, [run, enabled]);
  return { ...state, reload: run };
}

export function useMe() {
  const { me, meLoaded, league, completions, friendships, uid, isAdmin, members } = useLive();
  return useMemo(() => {
    const user = me ? toPublic(me) : null;
    const myMember = members.find((m) => m.id === uid);
    return {
      loading: !meLoaded,
      user,
      isAdmin,
      league: league ? { ...league, myPoints: myMember && myMember.season === league.season ? myMember.points : 0 } : null,
      stats: {
        photos: completions.filter((c) => c.userId === uid && c.status !== "invalid").length,
        friends: friendships.filter((f) => f.status === "accepted").length,
      },
    };
  }, [me, meLoaded, league, completions, friendships, uid, isAdmin, members]);
}

export type ProfileData = {
  user: PublicUser;
  friendship: "none" | "friends" | "sent" | "received";
  friendshipId: string | null;
  canSeeGallery: boolean;
  gallery: Completion[];
  stats: { photos: number; missions: number };
};

export function useProfile(id: string | undefined) {
  const { uid, friendships } = useLive();
  const [user, setUser] = useState<PublicUser | null | undefined>(undefined);
  useEffect(() => {
    if (!id) return;
    setUser(undefined);
    return onSnapshot(doc(db, "users", id), (s) => {
      if (!s.exists()) return setUser(null);
      const data = s.data();
      const u = { ...data, id: s.id, createdAt: ms(data.createdAt), lastSeen: ms(data.lastSeen) } as UserDoc;
      cacheUser(u);
      setUser(toPublic(u));
    }, () => setUser(null));
  }, [id]);
  const key = id && uid ? pairKey(uid, id) : "";
  const f = friendships.find((x) => x.id === key);
  const friendship: ProfileData["friendship"] = !f ? "none" : f.status === "accepted" ? "friends" : f.requester === uid ? "sent" : "received";
  const isMe = id === uid;
  const canSee = !!user && (isMe || !user.isPrivate || friendship === "friends");
  const gallery = useAsync(() => userGallery(id!, isMe), [id, isMe, canSee], !!id && canSee);
  const data: ProfileData | null = user ? {
    user, friendship, friendshipId: f?.id ?? null, canSeeGallery: canSee, gallery: gallery.data ?? [],
    stats: { photos: (gallery.data ?? []).filter((c) => c.status === "valid").length, missions: user.missions },
  } : null;
  return { data, loading: user === undefined || (canSee && gallery.loading), notFound: user === null || user?.banned, reloadGallery: gallery.reload };
}

export function useSuggestions() {
  const { members, friendships, uid } = useLive();
  const recent = useAsync(() => recentUsers(24), []);
  const leagueIds = members.map((m) => m.id);
  const users = useUsers(leagueIds);
  return useMemo(() => {
    const exclude = new Set([uid, ...friendships.flatMap((f) => f.users)]);
    const out: PublicUser[] = [];
    leagueIds.forEach((id) => { const u = users[id]; if (u && !exclude.has(id)) { out.push(u); exclude.add(id); } });
    (recent.data ?? []).forEach((u) => { if (out.length < 8 && !exclude.has(u.id) && !u.banned) { out.push(toPublic(u)); exclude.add(u.id); } });
    return out.slice(0, 8);
  }, [users, recent.data, friendships, uid, leagueIds.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
}

export const useDiscover = () => useAsync<{ leagues: League[]; events: League[] }>(listDiscover, []);

/** Real-time global leaderboard — points & ranks update live without reloading. */
export function useGlobalRanking(enabled: boolean) {
  const [data, setData] = useState<PublicUser[] | undefined>(undefined);
  const [loading, setLoading] = useState(enabled);
  useEffect(() => {
    if (!enabled) return;
    setLoading((prev) => (data ? false : prev || true));
    return onSnapshot(
      query(collection(db, "users"), orderBy("points", "desc"), limit(50)),
      (snap) => {
        const list: PublicUser[] = [];
        snap.docs.forEach((d) => {
          const raw = d.data();
          const u = { ...raw, id: d.id, createdAt: ms(raw.createdAt), lastSeen: ms(raw.lastSeen) } as UserDoc;
          cacheUser(u);
          if (!u.banned) list.push(toPublic(u));
        });
        setData(list);
        setLoading(false);
      },
      () => setLoading(false),
    );
  }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, loading };
}

export function useTracks(): Track[] {
  return useLive((s) => s.tracks);
}

export function useTrackComments(trackId: string | null) {
  const [comments, setComments] = useState<TrackComment[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!trackId) { setComments([]); return; }
    setLoading(true);
    return onSnapshot(
      query(collection(db, "tracks", trackId, "comments"), orderBy("at", "asc"), limitToLast(60)),
      (s) => {
        const list = s.docs.map((d) => ({
          id: d.id,
          userId: String(d.data().userId ?? ""),
          text: String(d.data().text ?? ""),
          at: ms(d.data().at) || Date.now(),
        }));
        setComments(list);
        setLoading(false);
      },
      () => setLoading(false),
    );
  }, [trackId]);
  const authors = useUsers([...new Set(comments.map((c) => c.userId).filter(Boolean))]);
  return { comments, authors, loading };
}

export function useConversation(id: string) {
  const conv = useLive((s) => s.conversations.find((c) => c.id === id));
  const [fallback, setFallback] = useState<Conversation | null | undefined>(undefined);
  useEffect(() => {
    if (conv) return;
    return onSnapshot(doc(db, "conversations", id), (s) => {
      if (!s.exists()) return setFallback(null);
      const d = s.data();
      setFallback({ ...(d as any), id: s.id, lastAt: ms(d.lastAt), reads: {} });
    }, () => setFallback(null));
  }, [id, !!conv]); // eslint-disable-line react-hooks/exhaustive-deps
  return conv ?? fallback;
}

const PAGE = 40;
export function useMessages(cid: string) {
  const [msgs, setMsgs] = useState<ChatMessage[]>([]);
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const firstSnap = useRef<any>(null);
  useEffect(() => {
    setMsgs([]); setOlder([]); setLoading(true);
    return onSnapshot(query(collection(db, "conversations", cid, "messages"), orderBy("at"), limitToLast(PAGE)), { includeMetadataChanges: true }, (s) => {
      firstSnap.current = s.docs[0] ?? null;
      setHasMore(s.size >= PAGE);
      setMsgs(s.docs.map((d) => ({ ...(d.data() as any), id: d.id, at: ms(d.data().at) || Date.now(), pending: d.metadata.hasPendingWrites })));
      setLoading(false);
    }, () => setLoading(false));
  }, [cid]);
  const loadOlder = useCallback(async () => {
    const first = older.length ? (older as any).cursor : firstSnap.current;
    if (!first) return;
    const s = await getDocs(query(collection(db, "conversations", cid, "messages"), orderBy("at"), endBefore(first), limitToLast(PAGE)));
    const page = s.docs.map((d) => ({ ...(d.data() as any), id: d.id, at: ms(d.data().at) }));
    const next = [...page, ...older] as ChatMessage[] & { cursor?: unknown };
    (next as any).cursor = s.docs[0] ?? null;
    setOlder(next);
    setHasMore(s.size >= PAGE);
  }, [cid, older]);
  return { messages: [...older, ...msgs], loading, hasMore, loadOlder };
}
