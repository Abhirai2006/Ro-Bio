// The Shark Tank screen, on the laptop in the corner of the Shark Tank room where the judge can see it: "Now
// pitching", a big pitch clock and then the questions clock, red in the last 30 seconds, with a buzzer at zero.
// The 3D shark circles behind it (or the Shark Tank art, on a slow laptop or with the 3D turned off). It never
// shows any marks: the screen's data has none. The clock can be run from this laptop (keys or buttons) and from a
// coordinator's phone.
import { useEffect, useRef, useState } from "react";
import {
  fmtClock,
  nextSharkTeam,
  sharkLeft,
  sharkPhaseMs,
  sharkTeams,
  WARN_MS,
  type StageData,
} from "@/lib/bot-forge-stage";
import { botForgeInfo } from "@/lib/site";
import { Label, Plate, TeamName, u, useCue } from "./parts";

export type SharkAct = (action: string, team?: number) => Promise<void>;

export function StageShark({
  d,
  t,
  act,
  idle,
}: {
  d: StageData;
  t: number;
  /** Runs a clock button. Null in demo mode. */
  act: SharkAct | null;
  /** The mouse has not moved for a while: the buttons hide. */
  idle: boolean;
}) {
  const byId = new Map(d.teams.map((x) => [x.id, x]));
  const s = d.live.shark;
  const team = s.team === null ? undefined : byId.get(s.team);
  const left = sharkLeft(s, t);
  const running = s.endsAt !== null;
  const warn = s.phase !== "ready" && left <= WARN_MS;
  const zero = s.phase !== "ready" && left === 0;
  const upcoming: string[] = [];
  for (let id = s.team, i = 0; i < 3; i++) {
    const n = nextSharkTeam(d.teams, id);
    if (!n) break;
    upcoming.push(n.name);
    id = n.id;
  }
  const total = sharkPhaseMs(s.phase);

  useCue(
    s.endsAt !== null ? `go-${s.team}-${s.phase}-${s.endsAt}` : null,
    s.endsAt !== null ? s.endsAt - total : null,
    t,
    "beep",
  );
  useCue(
    zero && s.endsAt !== null ? `zero-${s.team}-${s.phase}-${s.endsAt}` : null,
    s.endsAt,
    t,
    "buzzer",
  );

  const title = botForgeInfo.art.titles["shark-tank"];
  return (
    <div className="stg-view stg-shark">
      <SharkBackdrop on={d.shark3d} />
      <header className="stg-head">
        <Plate src={title.src} w={title.w} h={title.h} className="stg-head-title" />
        <div className="stg-head-mid">
          <Label>{team ? (s.phase === "ready" ? "UP NEXT" : "NOW PITCHING") : "SHARK TANK"}</Label>
          <p className="stg-head-big">
            {s.phase === "questions"
              ? "QUESTIONS"
              : s.phase === "pitch"
                ? "THE PITCH"
                : "GET READY"}
          </p>
        </div>
        <div className="stg-clock-chip stg-clock-idle">
          <Label>JUDGE</Label>
          <span className="stg-clock-chip-time" style={{ fontSize: u(3.6) }}>
            {botForgeInfo.judge.name}
          </span>
        </div>
      </header>

      <section
        className="stg-pitch"
        data-warn={warn ? "1" : undefined}
        data-zero={zero ? "1" : undefined}
      >
        {team ? (
          <>
            <span className="stg-pitch-code">{team.code}</span>
            <TeamName team={team} size={10} room={14} className="stg-pitch-name" />
            <div className="stg-pitch-clock">
              <span className="stg-pitch-time">{zero ? "TIME" : fmtClock(left)}</span>
              <span className="stg-pitch-phase">
                {s.phase === "ready"
                  ? `${fmtClock(total)} TO PITCH, THEN ${fmtClock(sharkPhaseMs("questions"))} OF QUESTIONS`
                  : !running && !zero
                    ? "PAUSED"
                    : s.phase === "pitch"
                      ? "PITCH TIME LEFT"
                      : "QUESTION TIME LEFT"}
              </span>
              <span className="stg-pitch-bar" aria-hidden="true">
                <span style={{ width: `${(left / total) * 100}%` }} />
              </span>
            </div>
          </>
        ) : (
          <p className="stg-pitch-wait">The next team is getting ready.</p>
        )}
      </section>

      <footer className="stg-pitch-next">
        {upcoming.length > 0 && (
          <>
            <Label>NEXT</Label>
            <p>{upcoming.join("   /   ")}</p>
          </>
        )}
      </footer>

      {act && <SharkControls d={d} act={act} idle={idle} />}
    </div>
  );
}

/** The 3D shark circling, or the Shark Tank art when 3D is off, too slow, or motion is turned down. */
function SharkBackdrop({ on }: { on: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"wait" | "3d" | "still">("wait");
  useEffect(() => {
    if (!on || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setMode("still");
      return;
    }
    try {
      const c = document.createElement("canvas");
      if (!(c.getContext("webgl2") ?? c.getContext("webgl"))) {
        setMode("still");
        return;
      }
    } catch {
      setMode("still");
      return;
    }
    let stop: (() => void) | null = null;
    let cancelled = false;
    const still = () => {
      if (cancelled) return;
      stop?.();
      stop = null;
      setMode("still");
    };
    void import("./stage-shark")
      .then(({ createStageShark }) => {
        if (cancelled || !host.current) return;
        stop = createStageShark(host.current, {
          url: botForgeInfo.shark.model,
          onReady: () => !cancelled && setMode("3d"),
          onSlow: still,
          onFail: still,
        });
      })
      .catch(still);
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [on]);
  return (
    <div className="stg-shark-bg" data-mode={mode} aria-hidden="true">
      <div ref={host} className="stg-shark-3d" />
      {mode === "still" && (
        <img src={botForgeInfo.shark.still} alt="" className="stg-shark-still" />
      )}
    </div>
  );
}

/**
 * The clock buttons on the laptop itself. They show when the mouse moves and hide again. Keys: Space starts the
 * pitch, pauses and goes on; Q starts the questions; N is the next team.
 */
function SharkControls({ d, act, idle }: { d: StageData; act: SharkAct; idle: boolean }) {
  const s = d.live.shark;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const run = async (action: string, team?: number) => {
    setBusy(true);
    setErr("");
    try {
      await act(action, team);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const left = sharkLeft(s, d.now);
  const space =
    s.team === null
      ? "next"
      : s.endsAt !== null
        ? "pause"
        : s.phase !== "ready" && s.left
          ? "resume"
          : s.phase === "ready"
            ? "pitch"
            : s.phase === "pitch" && left === 0
              ? "questions"
              : null;
  const keys = useRef({ space, run });
  keys.current = { space, run };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement || e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === " " && keys.current.space) {
        e.preventDefault();
        void keys.current.run(keys.current.space);
      } else if (k === "q") void keys.current.run("questions");
      else if (k === "n") void keys.current.run("next");
      else if (k === "p") void keys.current.run("pitch");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="stg-controls" data-hidden={idle && !err ? "1" : undefined}>
      <select
        aria-label="Pick the team that is pitching"
        value={s.team ?? ""}
        disabled={busy}
        onChange={(e) => e.target.value && void run("team", Number(e.target.value))}
      >
        <option value="">Pick a team</option>
        {sharkTeams(d.teams).map((x) => (
          <option key={x.id} value={x.id}>
            {x.code} {x.name}
          </option>
        ))}
      </select>
      <button type="button" disabled={busy || s.team === null} onClick={() => void run("pitch")}>
        Start pitch (P)
      </button>
      <button
        type="button"
        disabled={busy || s.team === null}
        onClick={() => void run("questions")}
      >
        Start questions (Q)
      </button>
      {s.endsAt !== null ? (
        <button type="button" disabled={busy} onClick={() => void run("pause")}>
          Pause (Space)
        </button>
      ) : (
        <button
          type="button"
          disabled={busy || s.phase === "ready" || !s.left}
          onClick={() => void run("resume")}
        >
          Go on (Space)
        </button>
      )}
      <button type="button" disabled={busy} onClick={() => void run("next")}>
        Next team (N)
      </button>
      {err && <span className="stg-controls-err">{err}</span>}
    </div>
  );
}
