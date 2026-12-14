import { useState } from "react";
import { Link } from "wouter";
import { Clock, Crown, Trophy, ChevronRight } from "lucide-react";
import { useLive, avatarOf } from "@/lib/live";
import { useRanking } from "@/lib/selectors";
import { useGlobalRanking } from "@/lib/hooks";
import { cn, timeLeft } from "@/lib/utils";
import { Avatar, Button, Card, Empty, Segmented, Skeleton } from "@/components/ui";

type Row = { id: string; username: string; avatar: string; level: number; rank: number; points: number };

export default function RankingPage() {
  const [scope, setScope] = useState<"league" | "global">("league");
  const { league, uid, leagueLoaded } = useLive();
  const ranking = useRanking();
  const hasLeague = !!league;
  const effective = hasLeague ? scope : "global";
  const global = useGlobalRanking(effective === "global");

  const rows: Row[] = effective === "league"
    ? ranking.members.map((m) => ({ id: m.id, username: m.username, avatar: avatarOf(m), level: m.level, rank: m.rank, points: m.seasonPoints }))
    : (global.data ?? []).map((u, i) => ({ id: u.id, username: u.username, avatar: avatarOf(u), level: u.level, rank: i + 1, points: u.points }));
  const loading = effective === "league" ? !leagueLoaded : global.loading;
  const myRow = rows.find((r) => r.id === uid);
  const above = myRow && myRow.rank > 1 ? rows.find((r) => r.rank === myRow.rank - 1) : null;
  const top = rows.slice(0, 3);
  const rest = rows.slice(3);
  const maxPts = Math.max(1, ...rows.map((r) => r.points));

  return (
    <div className="pt-1 space-y-4">
      <div className="relative text-center pt-2">
        <Confetti />
        <h1 className="text-[2rem] font-extrabold">{effective === "league" ? "Ranking Semanal" : "Ranking Global"}</h1>
        <p className="text-muted">{effective === "league" ? league?.name : "Los mejores de GuayGo"}</p>
        {effective === "league" && league && (
          <span className="inline-flex items-center gap-2 mt-3 px-4 py-1.5 rounded-full bg-brand-50 text-sm text-ink">
            <Clock className="size-4 text-brand-600" />
            {league.ended ? "La temporada terminó" : <>La temporada termina en <b className="text-brand-600">{timeLeft(league.endsAt)}</b></>}
          </span>
        )}
      </div>

      {hasLeague && <Segmented value={scope} onChange={setScope} options={[{ value: "league", label: "Mi liga" }, { value: "global", label: "Global" }]} />}

      {loading ? <Skeleton className="h-72" /> : rows.length === 0 ? (
        <Card><Empty icon={<Trophy className="size-8" />} title="Aún no hay ranking" text="Únete a una liga para competir." action={<Link href="/ligas"><Button>Ver ligas</Button></Link>} /></Card>
      ) : (
        <>
          <div className="grid grid-cols-3 items-end gap-2 pt-6">
            {[top[1], top[0], top[2]].map((r, i) => {
              if (!r) return <div key={i} />;
              const pos = r.rank;
              const h = pos === 1 ? "h-28" : pos === 2 ? "h-20" : "h-16";
              const color = pos === 1 ? "from-sun-400 to-sun-500" : pos === 2 ? "from-brand-200 to-brand-300" : "from-orange-200 to-orange-300";
              return (
                <Link key={r.id} href={r.id === uid ? "/perfil" : `/u/${r.id}`} className="flex flex-col items-center tap">
                  <div className="relative">
                    {pos === 1 && <Crown className="absolute -top-7 left-1/2 -translate-x-1/2 size-8 text-sun-500 fill-sun-400" />}
                    <Avatar src={r.avatar} name={r.username} size={pos === 1 ? 92 : 72} ring={pos === 1 ? "gold" : "seen"} />
                    <span className={cn("absolute -bottom-2 left-1/2 -translate-x-1/2 size-7 rounded-full grid place-items-center text-sm font-extrabold ring-2 ring-white",
                      pos === 1 ? "bg-sun-400 text-ink" : pos === 2 ? "bg-brand-300 text-white" : "bg-orange-400 text-white")}>{pos}</span>
                  </div>
                  <p className="font-bold mt-3 truncate max-w-full">{r.id === uid ? "Tú" : r.username}</p>
                  <p className="text-brand-600 font-bold text-sm">{r.points} pts</p>
                  <div className={cn("w-full mt-2 rounded-t-2xl bg-gradient-to-b", h, color)} />
                </Link>
              );
            })}
          </div>

          <Card className="-mt-2 p-2">
            {rest.map((r) => (
              <Link key={r.id} href={r.id === uid ? "/perfil" : `/u/${r.id}`} className={cn("tap flex items-center gap-3 p-3 rounded-2xl", r.id === uid && "bg-brand-50")}>
                <span className={cn("w-6 text-center font-bold", r.id === uid ? "text-brand-600 text-lg" : "text-muted")}>{r.rank}</span>
                <Avatar src={r.avatar} name={r.username} size={46} ring={r.id === uid ? "brand" : undefined} />
                <div className="flex-1 min-w-0">
                  <p className={cn("font-semibold truncate", r.id === uid && "text-brand-700")}>{r.id === uid ? "Tú" : r.username}</p>
                  <p className="text-xs text-muted">Nivel {r.level}</p>
                  <div className="h-1.5 rounded-full bg-slate-100 mt-1 overflow-hidden max-w-36">
                    <div className="h-full bg-brand-600 rounded-full" style={{ width: `${(r.points / maxPts) * 100}%` }} />
                  </div>
                </div>
                <span className="font-bold">{r.points} pts</span>
                <ChevronRight className="size-4 text-muted" />
              </Link>
            ))}
            {rest.length === 0 && <p className="text-center text-sm text-muted py-4">¡Invita a más amigos para llenar la tabla!</p>}
          </Card>

          {myRow && above && (
            <p className="text-center text-sm text-muted">Solo <b className="text-brand-600">{above.points - myRow.points + 1} pts</b> para alcanzar el puesto {above.rank} 💪</p>
          )}
        </>
      )}
    </div>
  );
}

function Confetti() {
  const bits = [
    ["8%", "10%", "bg-sun-400", 20], ["18%", "40%", "bg-brand-500", -30], ["85%", "8%", "bg-brand-500", 45],
    ["92%", "45%", "bg-sun-400", -15], ["76%", "70%", "bg-brand-300", 60], ["4%", "70%", "bg-brand-300", 10],
  ] as const;
  return (
    <div className="absolute inset-0 pointer-events-none" aria-hidden>
      {bits.map(([l, t, c, r], i) => <span key={i} className={cn("absolute w-3 h-1.5 rounded-full", c)} style={{ left: l, top: t, transform: `rotate(${r}deg)` }} />)}
    </div>
  );
}
