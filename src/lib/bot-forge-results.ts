// Bot Forge on the day: the build check, the Robo Sumo bracket, the Robo Race times and the Shark Tank marks.
// Pure functions, shared by the referee pages, the judge's page, the admin page and the server, so they always
// agree. The numbers (build points, look marks, penalties, Shark Tank marks) come from site.ts and bot-forge.ts.
import {
  penaltySecs,
  RACE_PENALTIES,
  SHARK_MARKS,
  type PenaltyKey,
  type SharkKey,
} from "@/lib/bot-forge";
import { botForgeInfo, type ContestSlug } from "@/lib/site";

const { build } = botForgeInfo;

/** A team as the referees see it: its number and name only, never anyone's details. */
export type TeamLite = { id: number; code: string; name: string; contest: ContestSlug };

// ---- the build check ---------------------------------------------------------------------------

/**
 * One team's build check: when it was marked done building, its look marks, and how many wrong wires and fixed
 * code mistakes the coordinators counted (missing or null counts as 0).
 */
export type BuildRow = {
  team: number;
  doneAt: number | null;
  look: number | null;
  wiring?: number | null;
  fixes?: number | null;
};

export type BuildScore = {
  /** 1 for the first team done building, or null while it is not done. */
  order: number | null;
  points: number;
  look: number;
  /** Wrong wires found at the check. */
  wiring: number;
  /** Mistakes the team found and fixed in its own code. */
  fixes: number;
  /** Robo Sumo's build score: build points plus look marks, minus wrong wires, plus fixed mistakes. */
  score: number;
  doneAt: number | null;
};

/** Every team's build points, look marks and build score, for the teams of one contest. */
export function buildScores(teamIds: number[], rows: BuildRow[]): Map<number, BuildScore> {
  const byTeam = new Map(rows.map((r) => [r.team, r]));
  const done = teamIds
    .filter((id) => byTeam.get(id)?.doneAt != null)
    .sort((a, b) => byTeam.get(a)!.doneAt! - byTeam.get(b)!.doneAt! || a - b);
  return new Map(
    teamIds.map((id) => {
      const r = byTeam.get(id);
      const i = done.indexOf(id);
      const points = i >= 0 ? (build.points[i] ?? 0) : 0;
      const look = cleanLook(r?.look) ?? 0;
      const wiring = cleanCount(r?.wiring) ?? 0;
      const fixes = cleanCount(r?.fixes) ?? 0;
      return [
        id,
        {
          order: i >= 0 ? i + 1 : null,
          points,
          look,
          wiring,
          fixes,
          score: points + look - wiring * build.wiringSumoPoints + fixes * build.fixSumoPoints,
          doneAt: r?.doneAt ?? null,
        },
      ];
    }),
  );
}

/** The most wrong wires or fixed mistakes one team can have counted. */
export const COUNT_MAX = 20;

/** A count of wrong wires or fixed mistakes: a whole number from 0 to COUNT_MAX, or null when it is not one. */
export function cleanCount(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= COUNT_MAX ? n : null;
}

/** Look marks as given: a whole number from 0 to the most, or null when it is not one. */
export function cleanLook(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= build.lookMax ? n : null;
}

// ---- Robo Sumo ---------------------------------------------------------------------------------

/** The Robo Sumo draw: the round 1 pairs, in bracket order. A null second team is a bye. */
export type SumoDraw = { size: number; entries: [number, number | null][] };
/** The draw and every match winner so far, by match key like "2-0" (round 2, first match). */
export type SumoState = { draw: SumoDraw | null; winners: Record<string, number> };

export type SumoMatch = {
  key: string;
  round: number;
  index: number;
  /** The two teams, or null while the match before has not been played. "bye" when there is no opponent. */
  a: number | null;
  b: number | null | "bye";
  winner: number | null;
};

const shuffle = <T>(list: T[], rand: () => number): T[] => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
};

/** The smallest bracket (2, 4, 8, 16 and so on) that has room for n teams. */
export const bracketSize = (n: number) => (n <= 2 ? 2 : 2 ** Math.ceil(Math.log2(n)));

/**
 * Draws the bracket. All the byes are in round 1, so every later round is even and nobody gets two byes.
 * They go to the best build scores (a tie to whoever finished building first). Everyone else, and the order
 * of the round 1 pairs, is random.
 */
export function drawSumo(
  teams: { id: number; score: number; doneAt: number | null }[],
  rand: () => number = Math.random,
): SumoDraw {
  if (teams.length < 2) throw new Error("A bracket needs at least 2 teams.");
  const size = bracketSize(teams.length);
  const byes = size - teams.length;
  const ranked = shuffle(teams, rand).sort(
    (x, y) => y.score - x.score || (x.doneAt ?? Infinity) - (y.doneAt ?? Infinity),
  );
  const rest = shuffle(ranked.slice(byes), rand);
  const entries: [number, number | null][] = ranked.slice(0, byes).map((t) => [t.id, null]);
  for (let i = 0; i < rest.length; i += 2) entries.push([rest[i]!.id, rest[i + 1]!.id]);
  return { size, entries: shuffle(entries, rand) };
}

/** Every match, round by round, with the teams known so far and the winners recorded. */
export function sumoRounds(state: SumoState): SumoMatch[][] {
  const { draw, winners } = state;
  if (!draw) return [];
  const rounds: SumoMatch[][] = [];
  const decide = (key: string, a: number | null, b: number | null | "bye") => {
    if (a !== null && b === "bye") return a;
    const w = winners[key];
    return w !== undefined && a !== null && b !== null && (w === a || w === b) ? w : null;
  };
  rounds.push(
    draw.entries.map(([a, b], index) => {
      const key = `1-${index}`;
      const other = b ?? "bye";
      return { key, round: 1, index, a, b: other, winner: decide(key, a, other) };
    }),
  );
  while (rounds.at(-1)!.length > 1) {
    const prev = rounds.at(-1)!;
    const round = rounds.length + 1;
    const next: SumoMatch[] = [];
    for (let index = 0; index < prev.length / 2; index++) {
      const key = `${round}-${index}`;
      const a = prev[index * 2]!.winner;
      const b = prev[index * 2 + 1]!.winner;
      next.push({ key, round, index, a, b, winner: decide(key, a, b) });
    }
    rounds.push(next);
  }
  return rounds;
}

/** "Final", "Semifinals", "Quarterfinals", or "Round 1" and so on. */
export function roundName(round: number, rounds: number) {
  const left = rounds - round;
  if (left === 0) return "Final";
  if (left === 1) return "Semifinals";
  if (left === 2) return "Quarterfinals";
  return `Round ${round}`;
}

/** First and second place, once the final is played. */
export function sumoPlaces(state: SumoState): number[] {
  const final = sumoRounds(state).at(-1)?.[0];
  if (!final || final.winner === null || final.b === "bye" || final.b === null) return [];
  return [final.winner, final.winner === final.a ? final.b : final.a!];
}

/**
 * Why a match's winner cannot be set (or cleared, with winner null) right now, or "" when it can. A winner
 * stays fixed once the next match is played, so the bracket never changes under a later result.
 */
export function sumoWinnerProblem(state: SumoState, key: string, winner: number | null): string {
  const rounds = sumoRounds(state);
  const m = rounds.flat().find((x) => x.key === key);
  if (!m) return "There is no such match.";
  if (m.b === "bye") return "That is a bye: the team goes through by itself.";
  if (m.a === null || m.b === null) return "Both teams of this match are not known yet.";
  if (winner !== null && winner !== m.a && winner !== m.b) return "That team is not in this match.";
  const next = rounds[m.round]?.[Math.floor(m.index / 2)];
  if (next && next.winner !== null)
    return "The next match is already played. Clear that result first.";
  return "";
}

/** True once a match with two real teams has a result, so drawing again would throw a result away. */
export const sumoStarted = (state: SumoState) =>
  sumoRounds(state)
    .flat()
    .some((m) => m.b !== "bye" && m.winner !== null);

// ---- Robo Race ---------------------------------------------------------------------------------

/**
 * Each team gets one run, run 1, and it counts. Run 3 is the tie-break run. (Teams used to get 2 runs; the number 3
 * stays for the tie-break so the saved data keeps one meaning.)
 */
export const RACE_RUNS = [1, 3] as const;
export type RunNo = (typeof RACE_RUNS)[number];
export type Penalties = Record<PenaltyKey, number>;
/** One run: the clock time in milliseconds, or null when the robot did not finish, and the penalties. */
export type RunRow = { team: number; run: RunNo; ms: number | null; pen: Penalties };

export const noPenalties = (): Penalties =>
  Object.fromEntries(RACE_PENALTIES.map((p) => [p.key, 0])) as Penalties;

/** A run's time with its penalties, in milliseconds, or null when it did not finish. */
export function runMs(r: Pick<RunRow, "ms" | "pen">): number | null {
  if (r.ms === null) return null;
  return (
    r.ms + RACE_PENALTIES.reduce((sum, p) => sum + penaltySecs(p, r.pen[p.key] ?? 0) * 1000, 0)
  );
}

export type RaceRow = {
  team: number;
  /** The team's run, with penalties. Null when it is not in or did not finish. */
  best: number | null;
  /** Time off for building, looks and fixed code mistakes. */
  off: number;
  /** Time added for wrong wires. */
  added: number;
  /** The time that counts: best plus time added, minus time off. */
  final: number | null;
  /** The tie-break run, with penalties. */
  tieBreak: number | null;
  /** 1, 2, 3...; null without a time. */
  place: number | null;
};

/** The Robo Race board, fastest first, with the teams that have no time yet at the end. */
export function raceBoard(
  teamIds: number[],
  runs: RunRow[],
  builds: BuildRow[],
): { rows: RaceRow[]; ties: number[][] } {
  const scores = buildScores(teamIds, builds);
  const rows = teamIds.map((team): RaceRow => {
    const mine = runs.filter((r) => r.team === team);
    const times = mine
      .filter((r) => r.run === 1)
      .map(runMs)
      .filter((t): t is number => t !== null);
    const best = times.length ? Math.min(...times) : null;
    const s = scores.get(team)!;
    const off =
      (s.points + s.look * build.raceSecondsPerLookMark + s.fixes * build.fixRaceSecs) * 1000;
    const added = Math.round(s.wiring * build.wiringRaceSecs * 1000);
    const tb = mine.find((r) => r.run === 3);
    return {
      team,
      best,
      off,
      added,
      final: best === null ? null : Math.max(0, best + added - off),
      tieBreak: tb ? runMs(tb) : null,
      place: null,
    };
  });
  const last = (v: number | null) => v ?? Infinity;
  rows.sort(
    (x, y) =>
      last(x.final) - last(y.final) || last(x.tieBreak) - last(y.tieBreak) || x.team - y.team,
  );
  rows.forEach((r, i) => (r.place = r.final === null ? null : i + 1));
  const ties = prizeTies(
    rows.filter((r) => r.final !== null),
    (r) => r.final!,
    (group) => {
      const tb = group.map((r) => r.tieBreak);
      return tb.every((t) => t !== null) && new Set(tb).size === tb.length;
    },
  );
  return { rows, ties };
}

/** Seconds as typed, like "42.37", to whole milliseconds. Null when it is not a time from 0 to 60 minutes. */
export function cleanSeconds(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() ? Number(v.trim()) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0 || n >= 3600) return null;
  return Math.round(n * 1000);
}

/** Penalty counts as sent: whole numbers from 0 to 50, with anything missing as 0. Null when one is wrong. */
export function cleanPenalties(v: unknown): Penalties | null {
  const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out = noPenalties();
  for (const p of RACE_PENALTIES) {
    const n = b[p.key] ?? 0;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 50) return null;
    out[p.key] = n;
  }
  return out;
}

/** Milliseconds as seconds with two decimals, like "42.37 s". */
export const secs = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

// ---- Shark Tank --------------------------------------------------------------------------------

export type SharkMarks = Record<SharkKey, number>;
export type SharkRow = { team: number; marks: SharkMarks };
export const SHARK_TOTAL = SHARK_MARKS.reduce((n, m) => n + m.max, 0);

export const sharkTotal = (m: SharkMarks) => SHARK_MARKS.reduce((n, k) => n + (m[k.key] ?? 0), 0);

/** The judge's marks as sent: every one a whole number from 0 to its most. Null when one is wrong. */
export function cleanSharkMarks(v: unknown): SharkMarks | null {
  const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out = {} as SharkMarks;
  for (const m of SHARK_MARKS) {
    const raw = b[m.key];
    const n = typeof raw === "string" && raw.trim() ? Number(raw) : raw;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > m.max) return null;
    out[m.key] = n;
  }
  return out;
}

export type SharkBoardRow = { team: number; total: number | null; place: number | null };

/**
 * The Shark Tank board, best first, with unmarked teams at the end. When totals tie, the judge's own order
 * (`tieOrder`, team ids) decides. `ties` lists the ties for a prize the judge has not decided yet.
 */
export function sharkBoard(
  teamIds: number[],
  marks: SharkRow[],
  tieOrder: number[],
): { rows: SharkBoardRow[]; ties: number[][] } {
  const by = new Map(marks.map((m) => [m.team, sharkTotal(m.marks)]));
  const rank = (id: number) => {
    const i = tieOrder.indexOf(id);
    return i < 0 ? Infinity : i;
  };
  const rows = teamIds.map((team) => ({ team, total: by.get(team) ?? null }));
  rows.sort(
    (x, y) => (y.total ?? -1) - (x.total ?? -1) || rank(x.team) - rank(y.team) || x.team - y.team,
  );
  const placed: SharkBoardRow[] = rows.map((r, i) => ({
    ...r,
    place: r.total === null ? null : i + 1,
  }));
  const ties = prizeTies(
    placed.filter((r) => r.total !== null),
    (r) => r.total!,
    (group) => group.every((r) => tieOrder.includes(r.team)),
  );
  return { rows: placed, ties };
}

/**
 * Groups of teams level on `value` that decide a prize (first or second place) and are not settled yet.
 * `rows` are in board order.
 */
function prizeTies<R extends { team: number }>(
  rows: R[],
  value: (r: R) => number,
  settled: (group: R[]) => boolean,
): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < rows.length && i < 2;) {
    const v = value(rows[i]!);
    let j = i;
    while (j < rows.length && value(rows[j]!) === v) j++;
    const group = rows.slice(i, j);
    if (group.length > 1 && !settled(group)) out.push(group.map((r) => r.team));
    i = j;
  }
  return out;
}

// ---- the results page --------------------------------------------------------------------------

/** First and second place in one contest, as team ids, as far as they are known. */
export type Podium = { contest: ContestSlug; places: number[]; unsettled: boolean };

/** Everything the day's pages save, in one piece. */
export type DayData = {
  teams: TeamLite[];
  builds: BuildRow[];
  sumo: SumoState;
  runs: RunRow[];
  shark: SharkRow[];
  sharkTieOrder: number[];
};

/** First and second place in every contest, from what the referees and the judge saved. */
export function podiums(d: DayData): Podium[] {
  const ids = (c: ContestSlug) => d.teams.filter((t) => t.contest === c).map((t) => t.id);
  const race = raceBoard(ids("robo-race"), d.runs, d.builds);
  const shark = sharkBoard(ids("shark-tank"), d.shark, d.sharkTieOrder);
  const top = (rows: { team: number; place: number | null }[]) =>
    rows
      .filter((r) => r.place !== null)
      .slice(0, 2)
      .map((r) => r.team);
  return [
    { contest: "robo-sumo", places: sumoPlaces(d.sumo), unsettled: false },
    { contest: "robo-race", places: top(race.rows), unsettled: race.ties.length > 0 },
    { contest: "shark-tank", places: top(shark.rows), unsettled: shark.ties.length > 0 },
  ];
}
