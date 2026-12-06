// The Robo Race screen: the team on the track over the kart track scene, with a live stopwatch run from the
// server's start time. When the run is saved, its time shows, the penalties drop in one by one, the time off
// comes off, and the team slides into its place on the live leaderboard, the top two in gold and silver.
import { useCallback } from "react";
import { RACE_PENALTIES } from "@/lib/bot-forge";
import { runMs, secs, type RaceRow, type TeamLite } from "@/lib/bot-forge-results";
import {
  fmtStopwatch,
  raceElapsed,
  raceRunning,
  stageRaceBoard,
  type StageData,
} from "@/lib/bot-forge-stage";
import { botForgeInfo } from "@/lib/site";
import { FrameText, Label, Plate, TeamName, u, useCue } from "./parts";

/** When each part of a saved run shows, in milliseconds after it was saved. */
const STEP = { first: 1400, each: 1100, gap: 1300 };

export function StageRace({ d, t, now }: { d: StageData; t: number; now: () => number }) {
  const byId = new Map(d.teams.map((x) => [x.id, x]));
  const r = d.live.race;
  const team = r ? byId.get(r.team) : undefined;
  const saved =
    r && r.savedAt !== null ? d.runs.find((x) => x.team === r.team && x.run === r.run) : undefined;
  const since = r?.savedAt != null ? t - r.savedAt : -1;
  const pens = saved ? RACE_PENALTIES.filter((p) => (saved.pen[p.key] ?? 0) > 0) : [];
  const dnf = !!r && r.savedAt !== null && (r.dnf || saved?.ms === null);
  const tieBreak = r?.run === 3;
  const offAt = STEP.first + pens.length * STEP.each;
  const finalAt = offAt + (tieBreak ? 0 : STEP.gap);
  const boardAt = dnf ? 2500 : finalAt + STEP.gap;
  const full = stageRaceBoard(d);
  const board = r && r.savedAt !== null && since < boardAt ? stageRaceBoard(d, r) : full;
  const mine = full.rows.find((x) => x.team === r?.team);
  const withPen = saved && saved.ms !== null ? runMs(saved) : null;
  const result =
    withPen === null || !mine ? null : tieBreak ? withPen : Math.max(0, withPen - mine.off);

  const get = useCallback(() => {
    if (!r) return fmtStopwatch(0);
    if (saved && saved.ms !== null) return fmtStopwatch(saved.ms);
    return fmtStopwatch(raceElapsed(r, now()));
  }, [r, saved, now]);

  useCue(r ? `go-${r.startedAt}` : null, r?.startedAt ?? null, t, "beep");
  useCue(
    r && (r.stoppedAt !== null || r.savedAt !== null) && !dnf ? `stop-${r.startedAt}` : null,
    r ? (r.stoppedAt ?? r.savedAt) : null,
    t,
    "horn",
  );
  useCue(r && dnf ? `dnf-${r.startedAt}` : null, r?.savedAt ?? null, t, "sad");
  // each penalty lands with a thud, and the team's place with a whoosh
  const at = (ms: number) => (r?.savedAt != null ? r.savedAt + ms : null);
  const shown = (ms: number) => since >= ms;
  useCue(
    r && !dnf && pens.length > 0 && shown(STEP.first) ? `p0-${r.savedAt}` : null,
    at(STEP.first),
    t,
    "thud",
  );
  useCue(
    r && !dnf && pens.length > 1 && shown(STEP.first + STEP.each) ? `p1-${r.savedAt}` : null,
    at(STEP.first + STEP.each),
    t,
    "thud",
  );
  useCue(
    r && !dnf && pens.length > 2 && shown(STEP.first + 2 * STEP.each) ? `p2-${r.savedAt}` : null,
    at(STEP.first + 2 * STEP.each),
    t,
    "thud",
  );
  useCue(
    r && !dnf && pens.length > 3 && shown(STEP.first + 3 * STEP.each) ? `p3-${r.savedAt}` : null,
    at(STEP.first + 3 * STEP.each),
    t,
    "thud",
  );
  useCue(
    r && r.savedAt !== null && shown(boardAt) ? `board-${r.savedAt}` : null,
    at(boardAt),
    t,
    "whoosh",
  );

  const scene = botForgeInfo.art.scenes["robo-race"]!;
  const title = botForgeInfo.art.titles["robo-race"];
  const state = !r ? "wait" : raceRunning(r) ? "run" : r.savedAt === null ? "stopped" : "saved";

  return (
    <div className="stg-view stg-race">
      <header className="stg-head">
        <Plate src={title.src} w={title.w} h={title.h} className="stg-head-title" />
        <div className="stg-head-mid">
          <Label>{r ? "ON TRACK NOW" : "NEXT RUN SOON"}</Label>
          <p className="stg-head-big">
            {r ? (tieBreak ? "TIE-BREAK RUN" : `RUN ${r.run}`) : "ROBO RACE"}
          </p>
        </div>
        <div className="stg-clock-chip stg-clock-idle">
          <Label>FASTER OF RUNS 1 AND 2</Label>
          <span className="stg-clock-chip-time" style={{ fontSize: u(4.2) }}>
            MINUS TIME OFF
          </span>
        </div>
      </header>

      <section className="stg-track" data-state={state}>
        <div className="stg-track-art">
          <Plate src={scene.src} w={scene.w} h={scene.h} className="stg-track-scene" />
          <div className="stg-track-name">
            {team ? (
              <>
                <span className="stg-track-code">{team.code}</span>
                <TeamName team={team} size={8} room={16} />
              </>
            ) : (
              <span className="stg-team" style={{ fontSize: u(6) }}>
                Next robot getting ready
              </span>
            )}
          </div>
        </div>
        <div className="stg-watch">
          <span className="stg-watch-dot" aria-hidden="true" />
          <FrameText get={get} className="stg-watch-time" />
          <span className="stg-watch-note">
            {state === "run"
              ? "THE CLOCK IS RUNNING"
              : state === "stopped"
                ? "TIME STOPPED. ADDING PENALTIES"
                : state === "saved"
                  ? dnf
                    ? ""
                    : "CLOCK TIME"
                  : "WAITING FOR THE START"}
          </span>
        </div>
        {state === "saved" && (
          <ol className="stg-count">
            {dnf ? (
              <li className="stg-count-dnf">DID NOT FINISH</li>
            ) : (
              <>
                {pens.map((p, i) =>
                  shown(STEP.first + i * STEP.each) ? (
                    <li key={p.key} className="stg-count-pen">
                      <b>+{p.secs * (saved?.pen[p.key] ?? 0)} s</b>
                      <span>
                        {p.what.split(".")[0]}
                        {(saved?.pen[p.key] ?? 0) > 1 ? ` (x${saved?.pen[p.key]})` : ""}
                      </span>
                    </li>
                  ) : null,
                )}
                {!tieBreak && mine && shown(offAt) && mine.off > 0 && (
                  <li className="stg-count-off">
                    <b>-{secs(mine.off).replace(" s", "")} s</b>
                    <span>time off for building and looks</span>
                  </li>
                )}
                {shown(finalAt) && result !== null && (
                  <li className="stg-count-final">
                    <span>{tieBreak ? "TIE-BREAK TIME" : "THIS RUN"}</span>
                    <b>{secs(result)}</b>
                  </li>
                )}
                {shown(boardAt) &&
                  !tieBreak &&
                  mine?.final != null &&
                  result !== null &&
                  mine.final < result && (
                    <li className="stg-count-note">Their faster run counts: {secs(mine.final)}</li>
                  )}
              </>
            )}
          </ol>
        )}
      </section>

      <Board rows={board.rows} byId={byId} focus={r && since >= boardAt ? r.team : null} />
    </div>
  );
}

function Board({
  rows,
  byId,
  focus,
}: {
  rows: RaceRow[];
  byId: Map<number, TeamLite>;
  focus: number | null;
}) {
  const h = Math.min(9.4, 78 / Math.max(rows.length, 1));
  return (
    <section className="stg-board" aria-label="Robo Race leaderboard">
      <Label>LEADERBOARD</Label>
      <ol className="stg-board-list" style={{ height: u(h * rows.length) }}>
        {rows.map((r, i) => (
          <li
            key={r.team}
            className="stg-board-row"
            data-place={r.place && r.place <= 2 ? r.place : undefined}
            data-focus={focus === r.team ? "1" : undefined}
            style={{ top: u(h * i), height: u(h - 1) }}
          >
            <span className="stg-board-place">{r.place ?? "-"}</span>
            <TeamName team={byId.get(r.team)} size={Math.min(4.6, h * 0.5)} room={18} />
            <span className="stg-board-time">
              {r.final === null ? r.best === null ? <small>NO TIME YET</small> : "" : secs(r.final)}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
