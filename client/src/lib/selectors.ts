import { useMemo } from "react";
import { dayEnd } from "@shared/game";
import { useLive, useUsers, avatarOf } from "./live";
import type { Mission, Completion, StoryUser, Story, Badges, Member, FriendEntry } from "./types";

const STORY_WINDOW = 36 * 3600_000;

export function useMissions(): { missions: Mission[]; ready: boolean } {
  const { league, dayNs, day, templates, specials, globals, completions, uid, now, leagueLoaded } = useLive();
  const users = useUsers([...new Set(completions.map((c) => c.userId))]);
  return useMemo(() => {
    if (!league || !uid) return { missions: [], ready: leagueLoaded };
    const byId = new Map(completions.map((c) => [c.id, c]));
    const out: Mission[] = [];
    const active = (s: { startsAt: number | null; endsAt: number | null }) => (!s.startsAt || s.startsAt <= now) && (!s.endsAt || s.endsAt > now);

    for (const [kind, list] of [["special", specials], ["global", globals]] as const) {
      for (const s of list) {
        if (!active(s)) continue;
        const prefix = kind === "special" ? "s" : "g";
        const id = `${prefix}_${s.id}_${uid}`;
        const mine = byId.get(id);
        out.push({
          id, kind, ref: s.id, title: s.title, emoji: s.emoji, description: s.description ?? null, venueName: s.venueName ?? null,
          points: s.points, exclusive: false, startsAt: s.startsAt ?? null, endsAt: s.endsAt ?? null,
          expiresAt: s.endsAt ?? league.endsAt,
          state: !mine || mine.status === "invalid" ? "available" : mine.status === "valid" ? "done" : "pending",
          completionId: mine && mine.status !== "invalid" ? mine.id : null, takenBy: null,
          doneCount: completions.filter((c) => c.kind === kind && c.ref === s.id && c.status !== "invalid").length,
        });
      }
    }
    const daily: Mission[] = [];
    for (const n of dayNs ?? []) {
      const t = templates[n];
      if (!t) continue;
      const id = `d_${day}_${n}`;
      const c = byId.get(id);
      const live = c && c.status !== "invalid" ? c : null;
      daily.push({
        id, kind: "daily", ref: `${day}_${n}`, day, n, title: t.t, emoji: t.e, description: null, venueName: null, points: t.p,
        exclusive: true, startsAt: null, endsAt: null, expiresAt: dayEnd(day),
        state: !live ? "available" : live.userId === uid ? (live.status === "valid" ? "done" : "pending") : "taken",
        completionId: live?.userId === uid ? live.id : null,
        takenBy: live && live.userId !== uid ? users[live.userId]?.username ?? "otro" : null,
        doneCount: live ? 1 : 0,
      });
    }
    const order: Record<string, number> = { available: 1, pending: 2, done: 3, taken: 4 };
    daily.sort((a, b) => order[a.state] - order[b.state] || b.points - a.points);
    return { missions: [...out, ...daily], ready: leagueLoaded };
  }, [league, dayNs, day, templates, specials, globals, completions, uid, now, users, leagueLoaded]);
}

export function useStories(): { users: StoryUser[]; votesNeeded: number } {
  const { completions, uid, now, league } = useLive();
  const users = useUsers([...new Set(completions.map((c) => c.userId))]);
  return useMemo(() => {
    const groups = new Map<string, StoryUser>();
    const list = completions
      .filter((c) => c.status === "pending" || (c.status === "valid" && now - c.createdAt < STORY_WINDOW))
      .sort((a, b) => a.createdAt - b.createdAt);
    for (const c of list) {
      const expired = c.status === "pending" && c.expiresAt < now;
      if (expired && c.userId !== uid) continue;
      const u = users[c.userId];
      if (!groups.has(c.userId)) {
        groups.set(c.userId, { userId: c.userId, username: u?.username ?? "…", avatarUrl: avatarOf(u), stories: [], unvoted: 0, isMe: c.userId === uid });
      }
      const g = groups.get(c.userId)!;
      const myVote = uid && uid in (c.votes || {}) ? c.votes[uid] : null;
      if (c.userId !== uid && c.status === "pending" && myVote === null && !expired) g.unvoted++;
      g.stories.push({ ...c, myVote, expired } as Story);
    }
    const arr = [...groups.values()].sort((a, b) => (a.isMe ? -1 : b.isMe ? 1 : (b.unvoted > 0 ? 1 : 0) - (a.unvoted > 0 ? 1 : 0)));
    const needed = league ? (league.isExpress || league.memberCount <= 2 ? 1 : 2) : 2;
    return { users: arr, votesNeeded: needed };
  }, [completions, uid, now, users, league]);
}

export function useBadges(): Badges {
  const { completions, uid, now, conversations, friendships, notifications } = useLive();
  return useMemo(() => ({
    pendingValidations: completions.filter((c) => c.userId !== uid && c.status === "pending" && c.expiresAt > now && !(uid! in (c.votes || {}))).length,
    chats: conversations.filter((c) => c.lastMessage && c.lastMessage.from !== uid && c.lastAt > (c.reads?.[uid!] ?? 0)).length,
    friendRequests: friendships.filter((f) => f.status === "pending" && f.requester !== uid).length,
    notifications: notifications.filter((n) => !n.read).length,
  }), [completions, uid, now, conversations, friendships, notifications]);
}

export function useRanking(): { members: Member[]; me?: Member } {
  const { members, league, uid } = useLive();
  const users = useUsers(members.map((m) => m.id));
  return useMemo(() => {
    if (!league) return { members: [] };
    const rows = members
      .map((m) => ({ m, u: users[m.id], pts: m.season === league.season ? m.points : 0 }))
      .filter((r) => r.u)
      .sort((a, b) => b.pts - a.pts || a.m.joinedAt - b.m.joinedAt)
      .map((r, i) => ({ ...r.u!, rank: i + 1, seasonPoints: r.pts, isAdmin: r.m.id === league.adminId }));
    return { members: rows, me: rows.find((r) => r.id === uid) };
  }, [members, league, users, uid]);
}

export function useFriendLists(): { friends: FriendEntry[]; received: FriendEntry[]; sent: FriendEntry[]; loaded: boolean } {
  const { friendships, uid } = useLive();
  const others = friendships.map((f) => (f.users[0] === uid ? f.users[1] : f.users[0]));
  const users = useUsers(others);
  return useMemo(() => {
    const shape = (f: (typeof friendships)[number]) => {
      const id = f.users[0] === uid ? f.users[1] : f.users[0];
      const u = users[id];
      return u ? { ...u, friendshipId: f.id, since: f.acceptedAt ?? f.createdAt, lastMission: null } : null;
    };
    const ok = <T,>(x: T | null): x is T => !!x;
    return {
      friends: friendships.filter((f) => f.status === "accepted").map(shape).filter(ok).sort((a, b) => Number(b.online) - Number(a.online) || b.lastSeen - a.lastSeen),
      received: friendships.filter((f) => f.status === "pending" && f.requester !== uid).map(shape).filter(ok),
      sent: friendships.filter((f) => f.status === "pending" && f.requester === uid).map(shape).filter(ok),
      loaded: true,
    };
  }, [friendships, users, uid]);
}

export function friendshipWith(otherId: string) {
  const { friendships, uid } = useLive.getState();
  const key = [uid, otherId].sort().join("_");
  return friendships.find((f) => f.id === key) ?? null;
}

export const myPhotoCount = (completions: Completion[], uid: string | null) => completions.filter((c) => c.userId === uid && c.status !== "invalid").length;
