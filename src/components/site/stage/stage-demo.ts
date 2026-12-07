// Demo mode for the stage screens (?demo=1 on a screen's address): the whole show on a loop, with made-up teams
// and names, worked out in the browser. It never calls the server, so the club can try the screens, the sounds
// and the reveal on the real screens before the day without touching the real results.
import { noPenalties, type RunRow, type TeamLite } from "@/lib/bot-forge-results";
import { defaultModes, idleShark, type StageData } from "@/lib/bot-forge-stage";
import { botForgeInfo, type ContestSlug } from "@/lib/site";

const made = (contest: ContestSlug, code: string, first: number, names: string[]): TeamLite[] =>
  names.map((name, i) => ({
    id: first + i,
    code: `${code}-${String(i + 1).padStart(2, "0")}`,
    name,
    contest,
  }));

const TEAMS: TeamLite[] = [
  ...made("robo-sumo", "SUMO", 1, [
    "Iron Petals",
    "Volt Vipers",
    "Gear Grinders",
    "Torque Titans",
    "Circuit Sumos",
  ]),
  ...made("robo-race", "RACE", 11, [
    "Track Hawks",
    "Nitro Nibbles",
    "Wheel Wizards",
    "Zoom Bots",
    "Pixel Racers",
    "Turbo Turtles",
    "Drift Kings",
  ]),
  ...made("shark-tank", "SHARK", 21, ["Idea Foundry", "Bio Bridge", "Green Grid"]),
];

const members = (n: number) => Array.from({ length: n }, (_, i) => `Demo Member ${i + 1}`);

/** How long one loop of the demo lasts on each screen, in seconds. */
export const DEMO_LOOP: Record<ContestSlug, number> = {
  "robo-sumo": 150,
  "robo-race": 150,
  "shark-tank": 130,
};

/** Runs already in before the loop starts, so the leaderboard has a race in it. */
const EARLIER: RunRow[] = [
  { team: 13, run: 1, ms: 38420, pen: noPenalties() },
  { team: 14, run: 1, ms: 44910, pen: { ...noPenalties(), wheel: 1 } },
  { team: 15, run: 1, ms: 52300, pen: noPenalties() },
  { team: 16, run: 1, ms: 41870, pen: { ...noPenalties(), wheel: 2, cone: 2 } },
  { team: 17, run: 1, ms: null, pen: noPenalties() },
];

/** What the server would say `t` milliseconds into the demo, which started at `base` (a wall clock time). */
export function demoData(slug: ContestSlug, base: number, t: number): StageData {
  const loop = DEMO_LOOP[slug] * 1000;
  const start = base + Math.floor(t / loop) * loop;
  const s = (t % loop) / 1000;
  const at = (sec: number) => start + sec * 1000;
  const d: StageData = {
    now: base + t,
    teams: TEAMS,
    builds: [
      { team: 11, doneAt: base - 3600000, look: 4 },
      { team: 12, doneAt: base - 3500000, look: 3 },
      { team: 1, doneAt: base - 3600000, look: 5 },
    ],
    sumo: {
      draw: {
        size: 8,
        entries: [
          [1, null],
          [2, 3],
          [4, null],
          [5, null],
        ],
      },
      winners: {},
    },
    runs: [...EARLIER],
    live: { sumo: null, race: null, shark: idleShark() },
    modes: defaultModes(),
    shark3d: true,
    reveal: null,
    published: true,
    count: {
      teams: TEAMS.length,
      students: TEAMS.reduce((n, x) => n + (x.contest === "shark-tank" ? 3 : 4), 0),
    },
  };
  const reveal = (from: number, places: [string, string]) => {
    if (s < from) return;
    const step = s < from + 7 ? 0 : s < from + 16 ? 1 : 2;
    const stepAt = [from, from + 7, from + 16][step]!;
    d.reveal = {
      contest: slug,
      step,
      at: at(stepAt),
      places: [
        { place: 1, name: places[0], members: members(4) },
        { place: 2, name: places[1], members: members(4) },
      ].filter((p) => (step === 2 ? true : step === 1 ? p.place === 2 : false)),
    };
  };

  if (slug === "robo-sumo") {
    if (s >= 25) d.live.sumo = { key: "1-1", startedAt: at(25), restarts: 0, endedAt: null };
    if (s >= 41) {
      d.sumo.winners["1-1"] = 2;
      d.live.sumo = { key: "1-1", startedAt: at(25), restarts: 0, endedAt: at(41) };
    }
    if (s >= 61) d.live.sumo = { key: "2-1", startedAt: at(61), restarts: 0, endedAt: null };
    if (s >= 77) {
      d.sumo.winners["2-1"] = 5;
      d.live.sumo = { key: "2-1", startedAt: at(61), restarts: 0, endedAt: at(77) };
    }
    reveal(100, ["Volt Vipers", "Circuit Sumos"]);
  } else if (slug === "robo-race") {
    const runA: RunRow = {
      team: 11,
      run: 1,
      ms: 14800,
      pen: { ...noPenalties(), wheel: 1, cone: 3, dual: 1 },
    };
    const runB: RunRow = { team: 12, run: 1, ms: 31240, pen: noPenalties() };
    if (s >= 22)
      d.live.race = {
        team: 11,
        run: 1,
        startedAt: at(22),
        stoppedAt: null,
        savedAt: null,
        dnf: false,
      };
    if (s >= 36.8) d.live.race = { ...d.live.race!, stoppedAt: at(36.8) };
    if (s >= 40) {
      d.live.race = { ...d.live.race!, savedAt: at(40) };
      d.runs.push(runA);
    }
    if (s >= 65)
      d.live.race = {
        team: 12,
        run: 1,
        startedAt: at(65),
        stoppedAt: null,
        savedAt: null,
        dnf: false,
      };
    if (s >= 96.24) d.live.race = { ...d.live.race!, stoppedAt: at(96.24) };
    if (s >= 99) {
      d.live.race = { ...d.live.race!, savedAt: at(99) };
      d.runs.push(runB);
    }
    if (s >= 124) d.live.race = null;
    reveal(124, ["Nitro Nibbles", "Zoom Bots"]);
  } else {
    const pitch = botForgeInfo.clocks.sharkPitch;
    d.live.shark = { team: 21, phase: "ready", endsAt: null, left: null };
    // The demo's clocks are short: the pitch starts with 40 seconds to go, so the red and the buzzer come soon.
    if (s >= 6) d.live.shark = { team: 21, phase: "pitch", endsAt: at(46), left: null };
    if (s >= 50) d.live.shark = { team: 21, phase: "questions", endsAt: at(86), left: null };
    if (s >= 62) d.live.shark = { team: 21, phase: "questions", endsAt: null, left: 24000 };
    if (s >= 67) d.live.shark = { team: 21, phase: "questions", endsAt: at(91), left: null };
    if (s >= 95) d.live.shark = { team: 22, phase: "ready", endsAt: null, left: pitch * 1000 };
    reveal(102, ["Bio Bridge", "Idea Foundry"]);
  }
  return d;
}
