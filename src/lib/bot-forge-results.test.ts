import { describe, expect, it } from "vitest";
import {
  bracketSize,
  buildScores,
  cleanCount,
  cleanPenalties,
  cleanSeconds,
  cleanSharkMarks,
  drawSumo,
  noPenalties,
  podiums,
  raceBoard,
  roundName,
  runMs,
  sharkBoard,
  sumoPlaces,
  sumoRounds,
  sumoStarted,
  sumoWinnerProblem,
  type SumoState,
} from "./bot-forge-results";

// A repeatable "random" so the draws in these tests are the same every run.
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

const play = (state: SumoState, key: string, pick: "a" | "b") => {
  const m = sumoRounds(state)
    .flat()
    .find((x) => x.key === key)!;
  const winner = (pick === "a" ? m.a : m.b) as number;
  expect(sumoWinnerProblem(state, key, winner)).toBe("");
  return { ...state, winners: { ...state.winners, [key]: winner } };
};

const marks = (problem: number, feasibility: number, impact: number, pitch: number) => ({
  problem,
  feasibility,
  impact,
  pitch,
});

describe("build check", () => {
  it("gives 5, 2 and 1 build points to the first three teams done, plus look marks", () => {
    const s = buildScores(
      [1, 2, 3, 4, 5],
      [
        { team: 3, doneAt: 100, look: 4 },
        { team: 1, doneAt: 200, look: 5 },
        { team: 5, doneAt: 300, look: null },
        { team: 2, doneAt: 400, look: 2 },
        { team: 4, doneAt: null, look: 3 },
      ],
    );
    expect(s.get(3)).toMatchObject({ order: 1, points: 5, look: 4, score: 9 });
    expect(s.get(1)).toMatchObject({ order: 2, points: 2, score: 7 });
    expect(s.get(5)).toMatchObject({ order: 3, points: 1, look: 0, score: 1 });
    expect(s.get(2)).toMatchObject({ order: 4, points: 0, score: 2 });
    expect(s.get(4)).toMatchObject({ order: null, points: 0, look: 3, score: 3 });
  });
  it("takes a build point off for each wrong wire and adds one for each fixed code mistake", () => {
    const s = buildScores(
      [1, 2],
      [
        { team: 1, doneAt: 1, look: 3, wiring: 2, fixes: 1 },
        { team: 2, doneAt: null, look: null, wiring: 1, fixes: null },
      ],
    );
    // 5 build points + 3 look marks - 2 wrong wires + 1 fixed mistake
    expect(s.get(1)).toMatchObject({ wiring: 2, fixes: 1, score: 7 });
    expect(s.get(2)).toMatchObject({ wiring: 1, fixes: 0, score: -1 });
  });
  it("only takes whole counts from 0 to 20", () => {
    expect([0, 3, 20, "4"].map(cleanCount)).toEqual([0, 3, 20, 4]);
    expect([-1, 21, 1.5, "x", null].map(cleanCount)).toEqual([null, null, null, null, null]);
  });
});

describe("Robo Sumo bracket", () => {
  it("makes the bracket the next 2, 4, 8 or 16", () => {
    expect([2, 3, 4, 5, 7, 8, 9, 16, 17].map(bracketSize)).toEqual([2, 4, 4, 8, 8, 8, 16, 16, 32]);
  });
  it("puts every bye in round 1, for the best build scores", () => {
    // 5 teams: a bracket of 8, so 3 byes and one real match in round 1.
    const teams = [
      { id: 1, score: 8, doneAt: 10 },
      { id: 2, score: 0, doneAt: null },
      { id: 3, score: 6, doneAt: 30 },
      { id: 4, score: 6, doneAt: 20 },
      { id: 5, score: 6, doneAt: 40 },
    ];
    for (let seed = 1; seed < 30; seed++) {
      const d = drawSumo(teams, seeded(seed));
      expect(d.size).toBe(8);
      expect(d.entries).toHaveLength(4);
      const byes = d.entries.filter(([, b]) => b === null).map(([a]) => a);
      // 1 is best; 4 and 3 tie with 5 on score but finished building first.
      expect(byes.sort()).toEqual([1, 3, 4]);
      const all = d.entries.flat().filter((x) => x !== null);
      expect(all.sort()).toEqual([1, 2, 3, 4, 5]);
    }
  });
  it("plays 5 teams down to a winner and a runner up, with no odd round after round 1", () => {
    const teams = [1, 2, 3, 4, 5].map((id) => ({ id, score: 6 - id, doneAt: id }));
    let s: SumoState = { draw: drawSumo(teams, seeded(7)), winners: {} };
    let rounds = sumoRounds(s);
    expect(rounds.map((r) => r.length)).toEqual([4, 2, 1]);
    expect(roundName(1, 3)).toBe("Quarterfinals");
    expect(roundName(2, 3)).toBe("Semifinals");
    expect(roundName(3, 3)).toBe("Final");
    expect(sumoStarted(s)).toBe(false);
    const real = rounds[0]!.find((m) => m.b !== "bye")!;
    s = play(s, real.key, "b");
    expect(sumoStarted(s)).toBe(true);
    rounds = sumoRounds(s);
    expect(rounds[1]!.every((m) => m.a !== null && m.b !== null)).toBe(true);
    s = play(s, "2-0", "a");
    s = play(s, "2-1", "b");
    s = play(s, "3-0", "a");
    // The semifinal cannot change once the final is played.
    expect(sumoWinnerProblem(s, "2-0", null)).toMatch(/next match is already played/);
    const final = sumoRounds(s)[2]![0]!;
    expect(sumoPlaces(s)).toEqual([final.a, final.b]);
  });
  it("needs both teams and the right team for a result, and a bye needs none", () => {
    const s: SumoState = {
      draw: {
        size: 4,
        entries: [
          [1, null],
          [2, 3],
        ],
      },
      winners: {},
    };
    expect(sumoWinnerProblem(s, "1-0", 1)).toMatch(/bye/);
    expect(sumoWinnerProblem(s, "1-1", 9)).toMatch(/not in this match/);
    expect(sumoWinnerProblem(s, "2-0", 1)).toMatch(/not known/);
    expect(sumoWinnerProblem(s, "9-9", 1)).toMatch(/no such match/);
    expect(sumoRounds(s)[1]![0]).toMatchObject({ a: 1, b: null });
    expect(sumoPlaces(s)).toEqual([]);
  });
  it("draws 2 teams straight into the final, and refuses 1", () => {
    const d = drawSumo([
      { id: 1, score: 0, doneAt: null },
      { id: 2, score: 0, doneAt: null },
    ]);
    expect(d.entries).toHaveLength(1);
    expect(() => drawSumo([{ id: 1, score: 0, doneAt: null }])).toThrow();
  });
});

describe("Robo Race times", () => {
  const pen = (p: Partial<ReturnType<typeof noPenalties>> = {}) => ({ ...noPenalties(), ...p });
  it("adds the penalties from the rules", () => {
    expect(runMs({ ms: 40000, pen: pen({ wheel: 1, track: 1, touch: 1 }) })).toBe(
      40000 + 3000 + 20000 + 30000,
    );
    // 5 s for every 2 cones: 1 cone adds nothing, 3 cones add 5 s, 4 add 10 s
    expect(runMs({ ms: 40000, pen: pen({ cone: 1 }) })).toBe(40000);
    expect(runMs({ ms: 40000, pen: pen({ cone: 3 }) })).toBe(45000);
    expect(runMs({ ms: 40000, pen: pen({ cone: 4 }) })).toBe(50000);
    // failing the Dual-Line Challenge or skipping an obstacle sends the robot back, with no added time
    expect(runMs({ ms: 40000, pen: pen({ dual: 2, skip: 1 }) })).toBe(40000);
    expect(runMs({ ms: null, pen: pen() })).toBeNull();
  });
  it("takes the one run with its penalties, then the time off for building, and look marks change nothing", () => {
    const { rows } = raceBoard(
      [1, 2, 3],
      [
        { team: 1, run: 1, ms: 44000, pen: pen({ wheel: 2 }) },
        { team: 2, run: 1, ms: 52000, pen: pen() },
        { team: 3, run: 1, ms: null, pen: pen() },
      ],
      [
        { team: 2, doneAt: 1, look: 5 },
        { team: 1, doneAt: 2, look: 0 },
      ],
    );
    // Team 2: 52 s, first done (5 s off) = 47 s. Its 5 look marks take nothing off.
    // Team 1: 44 s and 2 wheels off (6 s) = 50 s, second done (2 s off) = 48 s.
    expect(rows.map((r) => [r.team, r.final, r.place])).toEqual([
      [2, 47000, 1],
      [1, 48000, 2],
      [3, null, null],
    ]);
  });
  it("adds 2 s per code error, 0.5 s per wrong wire, and takes 10 s off per fixed code mistake", () => {
    expect(runMs({ ms: 40000, pen: pen({ code: 3 }) })).toBe(46000);
    const { rows } = raceBoard(
      [1],
      [{ team: 1, run: 1, ms: 60000, pen: pen({ code: 1 }) }],
      [{ team: 1, doneAt: null, look: 0, wiring: 2, fixes: 1 }],
    );
    // 60 s + 2 s code error + 1 s for 2 wrong wires - 10 s for 1 fixed mistake = 53 s
    expect(rows[0]).toMatchObject({ best: 62000, added: 1000, off: 10000, final: 53000 });
  });
  it("flags a tie for a prize until the tie-break run settles it", () => {
    const runs = [
      { team: 1, run: 1 as const, ms: 40000, pen: pen() },
      { team: 2, run: 1 as const, ms: 40000, pen: pen() },
      { team: 3, run: 1 as const, ms: 60000, pen: pen() },
    ];
    expect(raceBoard([1, 2, 3], runs, []).ties).toEqual([[1, 2]]);
    const settled = raceBoard(
      [1, 2, 3],
      [
        ...runs,
        { team: 1, run: 3, ms: 41000, pen: pen() },
        { team: 2, run: 3, ms: 39000, pen: pen() },
      ],
      [],
    );
    expect(settled.ties).toEqual([]);
    expect(settled.rows.map((r) => r.team)).toEqual([2, 1, 3]);
    // A tie for third place decides no prize, so it is not flagged.
    const third = [
      { team: 1, run: 1 as const, ms: 30000, pen: pen() },
      { team: 2, run: 1 as const, ms: 35000, pen: pen() },
      { team: 3, run: 1 as const, ms: 40000, pen: pen() },
      { team: 4, run: 1 as const, ms: 40000, pen: pen() },
    ];
    expect(raceBoard([1, 2, 3, 4], third, []).ties).toEqual([]);
  });
  it("reads times and penalty counts as typed", () => {
    expect(cleanSeconds("42.37")).toBe(42370);
    expect(cleanSeconds(" 9 ")).toBe(9000);
    expect(cleanSeconds("0")).toBeNull();
    expect(cleanSeconds("abc")).toBeNull();
    expect(cleanPenalties({ wheel: 2 })).toEqual(pen({ wheel: 2 }));
    expect(cleanPenalties({ wheel: -1 })).toBeNull();
    expect(cleanPenalties({ wheel: 1.5 })).toBeNull();
  });
});

describe("Shark Tank marks", () => {
  it("checks every mark against its most", () => {
    expect(cleanSharkMarks(marks(30, 30, 20, 20))).toEqual(marks(30, 30, 20, 20));
    expect(cleanSharkMarks(marks(31, 0, 0, 0))).toBeNull();
    expect(cleanSharkMarks({ problem: 10 })).toBeNull();
    expect(cleanSharkMarks({ ...marks(1, 2, 3, 4), pitch: "4" })).toEqual(marks(1, 2, 3, 4));
  });
  it("ranks by total, and the judge settles a tie", () => {
    const rows = [
      { team: 1, marks: marks(20, 20, 10, 10) },
      { team: 2, marks: marks(25, 15, 10, 10) },
      { team: 3, marks: marks(10, 10, 10, 10) },
    ];
    const open = sharkBoard([1, 2, 3, 4], rows, []);
    expect(open.ties).toEqual([[1, 2]]);
    expect(open.rows.at(-1)).toEqual({ team: 4, total: null, place: null });
    const settled = sharkBoard([1, 2, 3, 4], rows, [2, 1]);
    expect(settled.ties).toEqual([]);
    expect(settled.rows.map((r) => r.team)).toEqual([2, 1, 3, 4]);
  });
});

describe("results", () => {
  it("names first and second in each contest, and marks an open tie", () => {
    const p = podiums({
      teams: [
        { id: 1, code: "SUMO-01", name: "A", contest: "robo-sumo" },
        { id: 2, code: "SUMO-02", name: "B", contest: "robo-sumo" },
        { id: 3, code: "RACE-01", name: "C", contest: "robo-race" },
        { id: 4, code: "SHARK-01", name: "D", contest: "shark-tank" },
        { id: 5, code: "SHARK-02", name: "E", contest: "shark-tank" },
      ],
      builds: [],
      sumo: { draw: { size: 2, entries: [[1, 2]] }, winners: { "1-0": 2 } },
      runs: [{ team: 3, run: 1, ms: 30000, pen: noPenalties() }],
      shark: [
        { team: 4, marks: marks(20, 10, 10, 10) },
        { team: 5, marks: marks(20, 10, 10, 10) },
      ],
      sharkTieOrder: [],
    });
    expect(p).toEqual([
      { contest: "robo-sumo", places: [2, 1], unsettled: false },
      { contest: "robo-race", places: [3], unsettled: false },
      { contest: "shark-tank", places: [4, 5], unsettled: true },
    ]);
  });
});
