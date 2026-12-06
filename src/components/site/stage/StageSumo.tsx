// The Robo Sumo screen: the match on the ring as a big VS card, with the match clock, falling cherry blossom
// petals and a slow pulse on the ring. When the referee taps the winner, the loser's side breaks away, the winner
// slides forward with confetti and a gong. Under it, the live bracket: who is through, the byes, the next match.
import { useRef } from "react";
import { roundName, sumoRounds, type SumoMatch, type TeamLite } from "@/lib/bot-forge-results";
import {
  fmtClock,
  nextSumoMatch,
  sumoClockLength,
  sumoLeft,
  sumoMatch,
  WARN_MS,
  type StageData,
} from "@/lib/bot-forge-stage";
import { botForgeInfo } from "@/lib/site";
import { Label, Petals, Plate, TeamName, u, useBurst, useCue } from "./parts";

export function StageSumo({ d, t }: { d: StageData; t: number }) {
  const byId = new Map(d.teams.map((x) => [x.id, x]));
  const rounds = sumoRounds(d.sumo);
  const live = d.live.sumo;
  const onRing = live ? sumoMatch(d.sumo, live.key) : null;
  const next = nextSumoMatch(d.sumo, onRing?.key ?? null);
  const m = onRing ?? next;
  const won = onRing?.winner ?? null;
  const left = live ? sumoLeft(live, t) : null;
  const winRef = useRef<HTMLDivElement>(null);

  useCue(live ? `start-${live.key}-${live.startedAt}` : null, live?.startedAt ?? null, t, "beep");
  useCue(
    live && won !== null ? `win-${live.key}-${live.endedAt}` : null,
    live?.endedAt ?? null,
    t,
    "gong",
  );
  useCue(
    live && left === 0 && won === null ? `up-${live.key}-${live.startedAt}` : null,
    live ? live.startedAt + sumoClockLength(live.restarts) : null,
    t,
    "buzzer",
  );
  useBurst(
    winRef,
    live && won !== null ? `win-${live.key}-${live.endedAt}` : null,
    live?.endedAt ?? null,
    t,
  );

  const title = botForgeInfo.art.titles["robo-sumo"];
  const scene = botForgeInfo.art.scenes["robo-sumo"]!;
  const side = (id: number | null, where: "a" | "b") => {
    const state = won === null ? "" : won === id ? "win" : "lose";
    return (
      <VsSide
        key={`${m?.key}-${where}`}
        team={id === null ? null : byId.get(id)}
        where={where}
        state={state}
        innerRef={state === "win" ? winRef : undefined}
      />
    );
  };

  return (
    <div className="stg-view stg-sumo">
      <Petals />
      <header className="stg-head">
        <Plate src={title.src} w={title.w} h={title.h} className="stg-head-title" />
        <div className="stg-head-mid">
          <Label>{onRing ? (won !== null ? "WINNER" : "NOW FIGHTING") : "NEXT MATCH"}</Label>
          <p className="stg-head-big">
            {m
              ? roundName(m.round, rounds.length).toUpperCase()
              : d.sumo.draw
                ? "BRACKET COMPLETE"
                : "THE DRAW IS COMING"}
          </p>
        </div>
        {live && onRing && left !== null ? (
          <div
            className="stg-clock-chip"
            data-warn={left <= WARN_MS && won === null ? "1" : undefined}
            data-zero={left === 0 && won === null ? "1" : undefined}
          >
            <Label>{live.restarts ? `SUDDEN DEATH ${live.restarts}` : "MATCH CLOCK"}</Label>
            <span className="stg-clock-chip-time">{fmtClock(left)}</span>
          </div>
        ) : (
          <div className="stg-clock-chip stg-clock-idle">
            <Label>ROBO SUMO</Label>
            <span className="stg-clock-chip-time">
              {d.teams.filter((x) => x.contest === "robo-sumo").length} TEAMS
            </span>
          </div>
        )}
      </header>

      <section className="stg-vs" data-state={won !== null ? "won" : onRing ? "fight" : "wait"}>
        {m ? (
          <>
            {side(m.a, "a")}
            <div className="stg-vs-mid">
              <div className="stg-ring-pulse" />
              <Plate src={scene.src} w={scene.w} h={scene.h} className="stg-vs-scene" />
              <span className="stg-vs-word">VS</span>
            </div>
            {side(m.b === "bye" ? null : m.b, "b")}
          </>
        ) : (
          <div className="stg-vs-empty">
            <Plate src={scene.src} w={scene.w} h={scene.h} className="stg-vs-scene" />
            <p>
              {d.sumo.draw
                ? "Every match is fought."
                : "The bracket is drawn after the build check."}
            </p>
          </div>
        )}
      </section>

      <Bracket d={d} byId={byId} liveKey={onRing?.key ?? null} nextKey={next?.key ?? null} />
    </div>
  );
}

function VsSide({
  team,
  where,
  state,
  innerRef,
}: {
  team: TeamLite | null | undefined;
  where: "a" | "b";
  state: "" | "win" | "lose";
  innerRef?: React.Ref<HTMLDivElement> | undefined;
}) {
  const face = (hidden: boolean) => (
    <div className="stg-vs-face" aria-hidden={hidden || undefined}>
      <span className="stg-vs-corner">{where === "a" ? "EAST" : "WEST"}</span>
      {team ? (
        <>
          <span className="stg-vs-code">{team.code}</span>
          <TeamName team={team} size={8.5} room={13} className="stg-vs-name" />
        </>
      ) : (
        <span className="stg-vs-name stg-muted" style={{ fontSize: u(5) }}>
          Winner of an earlier match
        </span>
      )}
    </div>
  );
  return (
    <div ref={innerRef} className="stg-vs-side" data-side={where} data-state={state || undefined}>
      {/* Three pieces that fit together exactly: when this side loses, they break apart and fall. */}
      <div className="stg-shard stg-shard-1">{face(false)}</div>
      <div className="stg-shard stg-shard-2">{face(true)}</div>
      <div className="stg-shard stg-shard-3">{face(true)}</div>
      {state === "win" && <span className="stg-stamp">WINNER</span>}
    </div>
  );
}

function Bracket({
  d,
  byId,
  liveKey,
  nextKey,
}: {
  d: StageData;
  byId: Map<number, TeamLite>;
  liveKey: string | null;
  nextKey: string | null;
}) {
  const rounds = sumoRounds(d.sumo);
  if (!rounds.length)
    return (
      <section className="stg-bracket stg-bracket-empty">
        <Label>THE BRACKET</Label>
        <p>Drawn when building time is over. Byes go to the best build scores.</p>
      </section>
    );
  const first = rounds[0]!.length;
  // Smaller boxes for a big bracket, so it always fits.
  const box = Math.min(6.2, 24 / first);
  const name = (id: number | null) => (id === null ? "?" : (byId.get(id)?.name ?? "Removed team"));
  const row = (m: SumoMatch, id: number | null | "bye") => {
    if (id === "bye") return <span className="stg-br-team stg-muted">BYE</span>;
    const state = m.winner === null || id === null ? "" : m.winner === id ? "in" : "out";
    return (
      <span className="stg-br-team" data-state={state || undefined}>
        {name(id)}
      </span>
    );
  };
  return (
    <section className="stg-bracket" style={{ "--box": u(box) } as React.CSSProperties}>
      {rounds.map((r, i) => (
        <div key={i} className="stg-br-round">
          <Label>{roundName(i + 1, rounds.length).toUpperCase()}</Label>
          <ol className="stg-br-list">
            {r.map((m) => (
              <li
                key={m.key}
                className="stg-br-match"
                data-live={m.key === liveKey ? "1" : undefined}
                data-next={m.key === nextKey ? "1" : undefined}
                data-bye={m.b === "bye" ? "1" : undefined}
              >
                {m.key === liveKey && <span className="stg-br-flag">ON THE RING</span>}
                {m.key === nextKey && <span className="stg-br-flag">NEXT</span>}
                {row(m, m.a)}
                {row(m, m.b)}
              </li>
            ))}
          </ol>
        </div>
      ))}
    </section>
  );
}
