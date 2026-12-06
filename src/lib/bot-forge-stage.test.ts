import { describe, expect, it } from "vitest";
import {
  fmtClock,
  fmtCountdown,
  fmtStopwatch,
  idleShark,
  nextOnSchedule,
  nextSharkTeam,
  nextSumoMatch,
  raceElapsed,
  revealedPlaces,
  revealProblem,
  sharkLeft,
  stageView,
  sumoLeft,
  sumoStartProblem,
  defaultModes,
  type Live,
} from "./bot-forge-stage";
import { botForge, botForgeInfo } from "./site";
import type { SumoState, TeamLite } from "./bot-forge-results";

const { clocks } = botForgeInfo;
const live = (l: Partial<Live> = {}): Live => ({
  sumo: null,
  race: null,
  shark: idleShark(),
  ...l,
});

describe("stage clocks", () => {
  it("reads like a clock", () => {
    expect(fmtClock(300000)).toBe("5:00");
    expect(fmtClock(299001)).toBe("5:00");
    expect(fmtClock(29999)).toBe("0:30");
    expect(fmtClock(1)).toBe("0:01");
    expect(fmtClock(0)).toBe("0:00");
    expect(fmtClock(-50)).toBe("0:00");
    expect(fmtStopwatch(42370)).toBe("0:42.37");
    expect(fmtStopwatch(83009)).toBe("1:23.00");
    expect(fmtCountdown(3725000)).toBe("01:02:05");
    expect(fmtCountdown(90000000)).toBe("1 day 01:00:00");
  });
  it("runs the Sumo match clock and stops it at the result", () => {
    const s = { key: "1-0", startedAt: 1000, restarts: 0, endedAt: null };
    expect(sumoLeft(s, 1000)).toBe(clocks.sumoMatch * 1000);
    expect(sumoLeft(s, 31000)).toBe(clocks.sumoMatch * 1000 - 30000);
    expect(sumoLeft({ ...s, endedAt: 11000 }, 99999999)).toBe(clocks.sumoMatch * 1000 - 10000);
    expect(sumoLeft({ ...s, restarts: 1 }, 1000)).toBe(clocks.sumoSuddenDeath * 1000);
    expect(sumoLeft(s, 1e12)).toBe(0);
  });
  it("runs the race stopwatch until it is stopped", () => {
    const r = {
      team: 1,
      run: 1 as const,
      startedAt: 1000,
      stoppedAt: null,
      savedAt: null,
      dnf: false,
    };
    expect(raceElapsed(r, 5000)).toBe(4000);
    expect(raceElapsed({ ...r, stoppedAt: 3000 }, 9000)).toBe(2000);
  });
  it("runs the Shark Tank clock, paused or not", () => {
    expect(sharkLeft(idleShark(), 0)).toBe(clocks.sharkPitch * 1000);
    expect(sharkLeft({ team: 1, phase: "questions", endsAt: null, left: null }, 0)).toBe(
      clocks.sharkQuestions * 1000,
    );
    expect(sharkLeft({ team: 1, phase: "pitch", endsAt: 10000, left: null }, 4000)).toBe(6000);
    expect(sharkLeft({ team: 1, phase: "pitch", endsAt: null, left: 7000 }, 4000)).toBe(7000);
    expect(sharkLeft({ team: 1, phase: "pitch", endsAt: 10000, left: null }, 20000)).toBe(0);
  });
  it("counts down to the next part of the day with a fixed time", () => {
    const at = (hm: string) => Date.parse(`${botForge.date}T${hm}:00+05:30`);
    expect(nextOnSchedule(at("09:00"))?.at).toBe(at("11:00"));
    expect(nextOnSchedule(at("12:00"))?.at).toBe(at("14:00"));
    expect(nextOnSchedule(at("15:00"))?.short).toBe("Prize distribution");
    expect(nextOnSchedule(at("18:00"))).toBeNull();
  });
});

describe("what the screens show", () => {
  const base = { reveal: null, modes: defaultModes() };
  it("shows attract mode on the big screens when nothing is live", () => {
    expect(stageView("robo-sumo", { ...base, live: live() }, 0)).toBe("attract");
    expect(stageView("robo-race", { ...base, live: live() }, 0)).toBe("attract");
    expect(stageView("shark-tank", { ...base, live: live() }, 0)).toBe("live");
  });
  it("lets the coordinator hold a screen, and the reveal takes over every screen", () => {
    const modes = {
      ...defaultModes(),
      "robo-sumo": "live" as const,
      "shark-tank": "attract" as const,
    };
    expect(stageView("robo-sumo", { ...base, modes, live: live() }, 0)).toBe("live");
    expect(stageView("shark-tank", { ...base, modes, live: live() }, 0)).toBe("attract");
    const reveal = { contest: "robo-race" as const, step: 0 as const, at: 0, places: [] };
    expect(stageView("shark-tank", { ...base, modes, reveal, live: live() }, 0)).toBe("reveal");
  });
  it("reveals 2nd place before 1st", () => {
    const places = [
      { place: 1, name: "A", members: [] },
      { place: 2, name: "B", members: [] },
    ];
    expect(revealedPlaces(places, 0)).toEqual([]);
    expect(revealedPlaces(places, 1).map((p) => p.name)).toEqual(["B"]);
    expect(revealedPlaces(places, 2)).toHaveLength(2);
    expect(revealProblem({ contest: "robo-sumo", places, unsettled: true }, 1)).toMatch(/tie/);
    expect(revealProblem({ contest: "robo-sumo", places: [], unsettled: false }, 1)).toMatch(
      /no 2nd/,
    );
    expect(revealProblem({ contest: "robo-sumo", places, unsettled: false }, 2)).toBe("");
  });
});

describe("whose turn it is", () => {
  const t = (id: number, contest: TeamLite["contest"]): TeamLite => ({
    id,
    code: `X-${id}`,
    name: `Pretend ${id}`,
    contest,
  });
  it("goes through the Shark Tank teams in order", () => {
    const teams = [t(4, "shark-tank"), t(5, "robo-race"), t(7, "shark-tank")];
    expect(nextSharkTeam(teams, null)?.id).toBe(4);
    expect(nextSharkTeam(teams, 4)?.id).toBe(7);
    expect(nextSharkTeam(teams, 7)).toBeNull();
  });
  it("finds the next Sumo match and refuses byes and unknown teams", () => {
    const state: SumoState = {
      draw: {
        size: 4,
        entries: [
          [1, null],
          [2, 3],
        ],
      },
      winners: {},
    };
    expect(nextSumoMatch(state)?.key).toBe("1-1");
    expect(nextSumoMatch(state, "1-1")).toBeNull();
    expect(sumoStartProblem(state, "1-0")).toMatch(/bye/);
    expect(sumoStartProblem(state, "2-0")).toMatch(/not known/);
    expect(sumoStartProblem(state, "1-1")).toBe("");
    expect(sumoStartProblem({ ...state, winners: { "1-1": 2 } }, "1-1")).toMatch(/winner/);
    expect(nextSumoMatch({ ...state, winners: { "1-1": 2 } })?.key).toBe("2-0");
  });
});
