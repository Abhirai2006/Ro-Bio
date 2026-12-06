// Bot Forge stage screens: the big Robo Sumo and Robo Race screens and the Shark Tank laptop. What is live on
// each one (the match on the ring, the run on the track, the team pitching), what each screen shows, the
// clocks, and the prize reveal. Pure functions shared by the server, the screens, the referee page and the
// coordinators' control page, so they always agree. The Shark Tank marks are never part of any of this.
import {
  raceBoard,
  sumoRounds,
  RACE_RUNS,
  type BuildRow,
  type RunNo,
  type RunRow,
  type SumoMatch,
  type SumoState,
  type TeamLite,
} from "@/lib/bot-forge-results";
import { botForge, botForgeInfo, type ContestSlug } from "@/lib/site";

const { clocks } = botForgeInfo;

/** The three screens, one per event. */
export const SCREENS: ContestSlug[] = ["robo-sumo", "robo-race", "shark-tank"];
export const isScreen = (v: unknown): v is ContestSlug =>
  typeof v === "string" && (SCREENS as string[]).includes(v);

/** Auto: attract mode whenever nothing is happening. Attract or Live: held there by a coordinator. */
export type ScreenMode = "auto" | "attract" | "live";
export const SCREEN_MODES: ScreenMode[] = ["auto", "attract", "live"];
export const isScreenMode = (v: unknown): v is ScreenMode =>
  v === "auto" || v === "attract" || v === "live";
export type Modes = Record<ContestSlug, ScreenMode>;
export const defaultModes = (): Modes => ({
  "robo-sumo": "auto",
  "robo-race": "auto",
  "shark-tank": "auto",
});

/** How long a result stays on a big screen in Auto before attract mode comes back. */
export const HOLD_MS = { sumo: 20000, race: 25000 };

/** The Robo Sumo match on the ring: since when its clock runs, and when its winner was tapped. */
export type SumoLive = { key: string; startedAt: number; restarts: number; endedAt: number | null };
/** The Robo Race run on the track: started, stopped, and saved (with or without a time). */
export type RaceLive = {
  team: number;
  run: RunNo;
  startedAt: number;
  stoppedAt: number | null;
  savedAt: number | null;
  dnf: boolean;
};
export type SharkPhase = "ready" | "pitch" | "questions";
/** The team pitching now, and its clock: running until `endsAt`, or stopped with `left` to go. */
export type SharkLive = {
  team: number | null;
  phase: SharkPhase;
  endsAt: number | null;
  left: number | null;
};
export type Live = { sumo: SumoLive | null; race: RaceLive | null; shark: SharkLive };
export const idleShark = (): SharkLive => ({
  team: null,
  phase: "ready",
  endsAt: null,
  left: null,
});

/** The prize reveal: 0 shows the event's title, 1 adds 2nd place, 2 adds 1st place. */
export type RevealStep = 0 | 1 | 2;
export const isRevealStep = (v: unknown): v is RevealStep => v === 0 || v === 1 || v === 2;
export type Reveal = { contest: ContestSlug; step: RevealStep; at: number };
/** A place as the reveal shows it: the team name and its members' names, nothing else. */
export type RevealPlace = { place: number; name: string; members: string[] };

/** Everything a stage screen needs, in one answer. Never the Shark Tank marks. */
export type StageData = {
  /** The server's clock when it answered, so every screen and phone runs its clocks from the same time. */
  now: number;
  teams: TeamLite[];
  builds: BuildRow[];
  sumo: SumoState;
  runs: RunRow[];
  live: Live;
  modes: Modes;
  shark3d: boolean;
  /** Only the places revealed so far. */
  reveal: (Reveal & { places: RevealPlace[] }) | null;
  published: boolean;
  /** Students and teams taking part: paid teams only. */
  count: { students: number; teams: number };
};

// ---- clocks ------------------------------------------------------------------------------------

/** How long a Robo Sumo match clock runs: the match, or a sudden death restart. */
export const sumoClockLength = (restarts: number) =>
  (restarts ? clocks.sumoSuddenDeath : clocks.sumoMatch) * 1000;

/** Time left on the match clock. It stops when the winner is tapped. */
export function sumoLeft(s: SumoLive, now: number) {
  const at = s.endedAt ?? now;
  return Math.max(0, s.startedAt + sumoClockLength(s.restarts) - at);
}

/** The run's time on the stopwatch so far, or where it stopped. */
export const raceElapsed = (r: RaceLive, now: number) =>
  Math.max(0, (r.stoppedAt ?? r.savedAt ?? now) - r.startedAt);

/** True while the run's stopwatch is running. */
export const raceRunning = (r: RaceLive | null) =>
  !!r && r.stoppedAt === null && r.savedAt === null;

export const sharkPhaseMs = (phase: SharkPhase) =>
  (phase === "questions" ? clocks.sharkQuestions : clocks.sharkPitch) * 1000;

/** Time left on the Shark Tank clock. */
export function sharkLeft(s: SharkLive, now: number) {
  if (s.endsAt !== null) return Math.max(0, s.endsAt - now);
  return s.left ?? sharkPhaseMs(s.phase);
}

/** The clock turns red in the last 30 seconds. */
export const WARN_MS = 30000;

/** "4:59": minutes and seconds, rounding up, so it reads 0:00 only at zero. */
export function fmtClock(ms: number) {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "0:42.37": a stopwatch, to the hundredth of a second. */
export function fmtStopwatch(ms: number) {
  const cs = Math.floor(Math.max(0, ms) / 10);
  const m = Math.floor(cs / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${m}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

/** "02:14:05", or "1 day 02:14:05" when it is further away. */
export function fmtCountdown(ms: number) {
  const t = Math.ceil(Math.max(0, ms) / 1000);
  const days = Math.floor(t / 86400);
  const hms = [Math.floor((t % 86400) / 3600), Math.floor((t % 3600) / 60), t % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  return days ? `${days} day${days === 1 ? "" : "s"} ${hms}` : hms;
}

/** The next part of the day that has a fixed time, for the countdown. Null once the last one has started. */
export function nextOnSchedule(now: number) {
  for (const s of botForgeInfo.schedule) {
    if (!s.at || !botForge.date) continue;
    const at = Date.parse(`${botForge.date}T${s.at}:00+05:30`);
    if (at > now) return { at, short: s.short ?? s.what, time: s.time };
  }
  return null;
}

// ---- Robo Sumo ---------------------------------------------------------------------------------

/** The match, by key. */
export const sumoMatch = (state: SumoState, key: string): SumoMatch | null =>
  sumoRounds(state)
    .flat()
    .find((m) => m.key === key) ?? null;

/** Why this match cannot start on the ring now, or "" when it can. */
export function sumoStartProblem(state: SumoState, key: string): string {
  if (!state.draw) return "Draw the bracket first.";
  const m = sumoMatch(state, key);
  if (!m) return "There is no such match.";
  if (m.b === "bye") return "That is a bye: there is no match to start.";
  if (m.a === null || m.b === null) return "Both teams of this match are not known yet.";
  if (m.winner !== null) return "This match already has a winner.";
  return "";
}

/** The next match to fight, in bracket order, leaving out the one on the ring now. */
export function nextSumoMatch(state: SumoState, skip: string | null = null): SumoMatch | null {
  return (
    sumoRounds(state)
      .flat()
      .find(
        (m) => m.key !== skip && m.b !== "bye" && m.a !== null && m.b !== null && m.winner === null,
      ) ?? null
  );
}

// ---- Robo Race ---------------------------------------------------------------------------------

export const isRunNo = (v: unknown): v is RunNo => (RACE_RUNS as readonly unknown[]).includes(v);

/**
 * The leaderboard as the screen shows it. While a saved run is still being counted out on the screen, the board
 * leaves that run out, so the team slides into its new place only when its time is done.
 */
export function stageRaceBoard(
  d: Pick<StageData, "teams" | "runs" | "builds">,
  hide?: Pick<RaceLive, "team" | "run"> | null,
) {
  const ids = d.teams.filter((t) => t.contest === "robo-race").map((t) => t.id);
  const runs = hide ? d.runs.filter((r) => !(r.team === hide.team && r.run === hide.run)) : d.runs;
  return raceBoard(ids, runs, d.builds);
}

// ---- Shark Tank --------------------------------------------------------------------------------

/** The Shark Tank teams, in the order they pitch: by team number. */
export const sharkTeams = (teams: TeamLite[]) => teams.filter((t) => t.contest === "shark-tank");

/** The team after `current` in pitching order (the first when nobody is up yet), or null after the last. */
export function nextSharkTeam(teams: TeamLite[], current: number | null): TeamLite | null {
  const list = sharkTeams(teams);
  if (current === null) return list[0] ?? null;
  const i = list.findIndex((t) => t.id === current);
  return list[i + 1] ?? null;
}

// ---- what each screen shows --------------------------------------------------------------------

/** True while something is happening on this screen's event. */
export function isLive(slug: ContestSlug, d: Pick<StageData, "live">, now: number): boolean {
  const { sumo, race, shark } = d.live;
  if (slug === "robo-sumo")
    return !!sumo && (sumo.endedAt === null || now - sumo.endedAt < HOLD_MS.sumo);
  if (slug === "robo-race")
    return !!race && (race.savedAt === null || now - race.savedAt < HOLD_MS.race);
  return shark.team !== null;
}

export type StageView = "reveal" | "live" | "attract";

/**
 * What a screen shows now. The prize reveal takes over every screen. Otherwise a coordinator's choice holds,
 * and in Auto the big screens show attract mode whenever nothing is happening. The Shark Tank laptop has no
 * attract mode in Auto: it waits for the next team, with the shark.
 */
export function stageView(
  slug: ContestSlug,
  d: Pick<StageData, "reveal" | "modes" | "live">,
  now: number,
): StageView {
  if (d.reveal) return "reveal";
  const mode = d.modes[slug] ?? "auto";
  if (mode !== "auto") return mode;
  if (slug === "shark-tank") return "live";
  return isLive(slug, d, now) ? "live" : "attract";
}

/** The places a reveal step shows: none, then 2nd, then 2nd and 1st. */
export const revealedPlaces = (places: RevealPlace[], step: RevealStep) =>
  places.filter((p) => (step === 2 ? p.place <= 2 : step === 1 ? p.place === 2 : false));

/** Why the reveal cannot go to this step for an event, or "" when it can. */
export function revealProblem(
  podium: { contest: ContestSlug; places: RevealPlace[]; unsettled: boolean } | undefined,
  step: RevealStep,
): string {
  if (!podium) return "There is no such event.";
  const title = botForgeInfo.contests.find((c) => c.slug === podium.contest)?.title ?? "This event";
  if (podium.unsettled) return `${title} has a tie for a prize that is not settled yet.`;
  if (step === 1 && !podium.places.some((p) => p.place === 2))
    return `${title} has no 2nd place yet.`;
  if (step === 2 && !podium.places.some((p) => p.place === 1)) return `${title} has no winner yet.`;
  return "";
}
