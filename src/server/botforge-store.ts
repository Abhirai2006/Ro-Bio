// Bot Forge registration: teams, their members and payments, in one SQLite database inside a Cloudflare
// Durable Object. Cloudflare creates it on the first deploy from the "migrations" entry in wrangler.jsonc.
// Students' details live only here, never in the repo. The admin page can delete all of it after the event.
// On the day it also keeps the build checks, the Robo Sumo bracket, the Robo Race runs and the Shark Tank
// marks, against team ids only, and whether the results page is published. For the stage screens it keeps
// what is live (the match on the ring, the run on the track, the team pitching), what each screen shows and
// the prize reveal, in the settings table.
import { DurableObject } from "cloudflare:workers";
import {
  participantCounts,
  teamCode,
  teamNameKey,
  type NewTeam,
  type PayStatus,
  type Team,
} from "@/lib/bot-forge";
import {
  defaultModes,
  idleShark,
  nextSharkTeam,
  raceRunning,
  revealedPlaces,
  revealProblem,
  sharkLeft,
  sharkPhaseMs,
  sumoStartProblem,
  type Live,
  type Modes,
  type RaceLive,
  type Reveal,
  type RevealStep,
  type ScreenMode,
  type SharkLive,
  type StageData,
  type SumoLive,
} from "@/lib/bot-forge-stage";
import {
  buildScores,
  drawSumo,
  noPenalties,
  podiums,
  sumoStarted,
  sumoWinnerProblem,
  type BuildRow,
  type DayData,
  type Penalties,
  type RunNo,
  type RunRow,
  type SharkMarks,
  type SharkRow,
  type SumoState,
  type TeamLite,
} from "@/lib/bot-forge-results";
import { botForgeInfo, contestBySlug, type ContestSlug } from "@/lib/site";

type TeamRow = {
  id: number;
  contest: string;
  num: number;
  code: string;
  name: string;
  members: string;
  phone: string;
  email: string;
  kit: number;
  utr: string | null;
  pay: string;
  added_at: number;
  spot: number;
};

const FAIL_WINDOW = 10 * 60000;
const FAIL_LIMIT = 15;
/** Sign-ups from one network in 10 minutes. High on purpose: a whole class can share the college Wi-Fi. */
const SIGNUP_LIMIT = 60;
/** The most teams the public form takes, so a flood cannot fill the database. */
export const TEAM_CAP = 600;

const toTeam = (r: TeamRow): Team => ({
  id: r.id,
  contest: r.contest as ContestSlug,
  code: r.code,
  name: r.name,
  members: JSON.parse(r.members) as Team["members"],
  phone: r.phone,
  email: r.email,
  kit: r.kit === 1,
  utr: r.utr ?? "",
  pay: r.pay as PayStatus,
  addedAt: r.added_at,
  spot: r.spot === 1,
});

/** The results page: first and second place in each contest, with the members' names only. */
export type PublicPodium = {
  contest: ContestSlug;
  places: { place: number; name: string; members: string[] }[];
  /** A tie for a prize that the referees or the judge have not settled yet. */
  unsettled: boolean;
};

export type Registered =
  | { team: Team; kitGone: boolean }
  | { taken: "usn"; usn: string }
  | { taken: "name" }
  | { full: true };

export type UtrResult = { team: Team } | { error: "no-team" | "utr-taken" | "already-paid" };

export class BotForgeStore extends DurableObject {
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(() => {
      const sql = ctx.storage.sql;
      sql.exec(
        "CREATE TABLE IF NOT EXISTS teams (id INTEGER PRIMARY KEY AUTOINCREMENT, contest TEXT NOT NULL, num INTEGER NOT NULL, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE, members TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL, kit INTEGER NOT NULL DEFAULT 0, utr TEXT UNIQUE, pay TEXT NOT NULL DEFAULT 'unpaid', added_at INTEGER NOT NULL)",
      );
      // One row per student with a USN, so nobody can be in two teams.
      sql.exec(
        "CREATE TABLE IF NOT EXISTS students (usn TEXT PRIMARY KEY, team_id INTEGER NOT NULL)",
      );
      sql.exec("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
      sql.exec("CREATE TABLE IF NOT EXISTS failures (ip TEXT NOT NULL, at INTEGER NOT NULL)");
      sql.exec("CREATE TABLE IF NOT EXISTS signups (who TEXT NOT NULL, at INTEGER NOT NULL)");
      // Added for spot entries on the day. Teams saved before have 0. Read from the table's own definition,
      // as in recruit-store.ts, which works the same here and in tests.
      const teamsDef =
        sql
          .exec<{
            sql: string;
          }>("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'teams'")
          .toArray()[0]?.sql ?? "";
      if (!/\bspot\b/.test(teamsDef))
        sql.exec("ALTER TABLE teams ADD COLUMN spot INTEGER NOT NULL DEFAULT 0");
      // The day: build checks, Robo Race runs and Shark Tank marks, one row per team (and run).
      sql.exec(
        "CREATE TABLE IF NOT EXISTS builds (team_id INTEGER PRIMARY KEY, done_at INTEGER, look INTEGER)",
      );
      // Added for wrong wires and fixed code mistakes. Checks saved before have none.
      const buildsDef =
        sql
          .exec<{
            sql: string;
          }>("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'builds'")
          .toArray()[0]?.sql ?? "";
      if (!/\bwiring\b/.test(buildsDef)) sql.exec("ALTER TABLE builds ADD COLUMN wiring INTEGER");
      if (!/\bfixes\b/.test(buildsDef)) sql.exec("ALTER TABLE builds ADD COLUMN fixes INTEGER");
      sql.exec(
        "CREATE TABLE IF NOT EXISTS runs (team_id INTEGER NOT NULL, run INTEGER NOT NULL, ms INTEGER, pen TEXT NOT NULL, PRIMARY KEY (team_id, run))",
      );
      sql.exec(
        "CREATE TABLE IF NOT EXISTS shark (team_id INTEGER PRIMARY KEY, marks TEXT NOT NULL, at INTEGER NOT NULL)",
      );
    });
  }

  list(): Team[] {
    return this.ctx.storage.sql
      .exec<TeamRow>("SELECT * FROM teams ORDER BY contest, num")
      .toArray()
      .map(toTeam);
  }

  private row(where: "id" | "code" | "utr", v: string | number): Team | null {
    const r = this.ctx.storage.sql
      .exec<TeamRow>(`SELECT * FROM teams WHERE ${where} = ?`, v)
      .toArray()[0];
    return r ? toTeam(r) : null;
  }

  /** Club kits not yet given out, for each contest that has them. */
  kitsLeft(): Record<string, number> {
    const used = new Map(
      this.ctx.storage.sql
        .exec<{
          contest: string;
          n: number;
        }>("SELECT contest, COUNT(*) AS n FROM teams WHERE kit = 1 GROUP BY contest")
        .toArray()
        .map((r) => [r.contest, r.n]),
    );
    return Object.fromEntries(
      botForgeInfo.contests
        .filter((c) => c.kits > 0)
        .map((c) => [c.slug, Math.max(0, c.kits - (used.get(c.slug) ?? 0))]),
    );
  }

  /**
   * Saves a new team and gives it the next number in its contest. A kit is held for it if it asked and one is
   * left; `kitGone` says it asked but the kits had run out. Refused when a USN is already in a team or the
   * team name is taken.
   */
  register(
    t: NewTeam,
    /** A spot entry on the day, or a team the admin adds by hand: both are saved as paid, with a UTR if one was given. */
    how: { spot?: boolean; byAdmin?: boolean; utr?: string } = {},
  ): Registered | { taken: "utr" } {
    const spot = !!how.spot;
    const paid = spot || !!how.byAdmin;
    if (how.utr && this.row("utr", how.utr)) return { taken: "utr" };
    const sql = this.ctx.storage.sql;
    const { n } = sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM teams").one();
    if (n >= TEAM_CAP) return { full: true };
    for (const m of t.members) {
      if (!m.usn) continue;
      if (sql.exec("SELECT usn FROM students WHERE usn = ?", m.usn).toArray().length)
        return { taken: "usn", usn: m.usn };
    }
    const key = teamNameKey(t.name);
    if (sql.exec("SELECT id FROM teams WHERE name_key = ?", key).toArray().length)
      return { taken: "name" };
    const c = contestBySlug(t.contest)!;
    const kit = t.kit && (this.kitsLeft()[c.slug] ?? 0) > 0;
    const { next } = sql
      .exec<{
        next: number;
      }>("SELECT COALESCE(MAX(num), 0) + 1 AS next FROM teams WHERE contest = ?", c.slug)
      .one();
    const code = teamCode(c, next);
    sql.exec(
      "INSERT INTO teams (contest, num, code, name, name_key, members, phone, email, kit, utr, pay, spot, added_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      c.slug,
      next,
      code,
      t.name,
      key,
      JSON.stringify(t.members),
      t.phone,
      t.email,
      kit ? 1 : 0,
      how.utr || null,
      // A spot entry pays at the desk, and the admin adds a team by hand once it has paid.
      paid ? "paid" : "unpaid",
      spot ? 1 : 0,
      Date.now(),
    );
    const team = this.row("code", code)!;
    for (const m of t.members)
      if (m.usn) sql.exec("INSERT INTO students (usn, team_id) VALUES (?, ?)", m.usn, team.id);
    return { team, kitGone: t.kit && !kit };
  }

  /**
   * A team sends the UPI transaction number of its fee. The team number and the leader's WhatsApp number must
   * match, so nobody else can change it. A paid team's number stays as the admin checked it.
   */
  sendUtr(code: string, phone: string, utr: string): UtrResult {
    const team = this.row("code", code);
    if (!team || team.phone !== phone) return { error: "no-team" };
    if (team.pay === "paid") return { error: "already-paid" };
    const other = this.row("utr", utr);
    if (other && other.id !== team.id) return { error: "utr-taken" };
    this.ctx.storage.sql.exec("UPDATE teams SET utr = ?, pay = 'sent' WHERE id = ?", utr, team.id);
    return { team: this.row("id", team.id)! };
  }

  setPay(id: number, pay: PayStatus): Team | null {
    this.ctx.storage.sql.exec("UPDATE teams SET pay = ? WHERE id = ?", pay, id);
    return this.row("id", id);
  }

  /** Gives a team a club kit or takes it back. "full" when every kit for that contest is out. */
  setKit(id: number, on: boolean): Team | null | "full" | "none" {
    const team = this.row("id", id);
    if (!team) return null;
    if (!contestBySlug(team.contest)?.kits) return "none";
    if (on && !team.kit && (this.kitsLeft()[team.contest] ?? 0) <= 0) return "full";
    this.ctx.storage.sql.exec("UPDATE teams SET kit = ? WHERE id = ?", on ? 1 : 0, id);
    return this.row("id", id);
  }

  /**
   * The admin fixes a team: its event and its members. A team that moves to another event gets that event's
   * next team number; its payment stays as it was. It keeps or gets a club kit only while one is left in its
   * event (`kitGone` says it wanted one and none was left). Each USN can still be in one team only. Moving
   * event clears anything the referees saved for it under the old one.
   */
  edit(
    id: number,
    t: NewTeam,
  ): { team: Team; kitGone: boolean } | { taken: "usn"; usn: string } | null {
    const sql = this.ctx.storage.sql;
    const old = this.row("id", id);
    if (!old) return null;
    for (const m of t.members) {
      if (!m.usn) continue;
      const other = sql
        .exec<{ team_id: number }>("SELECT team_id FROM students WHERE usn = ?", m.usn)
        .toArray()[0];
      if (other && other.team_id !== id) return { taken: "usn", usn: m.usn };
    }
    const c = contestBySlug(t.contest)!;
    const moved = old.contest !== c.slug;
    let num = sql.exec<{ num: number }>("SELECT num FROM teams WHERE id = ?", id).one().num;
    let code = old.code;
    if (moved) {
      num = sql
        .exec<{
          next: number;
        }>("SELECT COALESCE(MAX(num), 0) + 1 AS next FROM teams WHERE contest = ?", c.slug)
        .one().next;
      code = teamCode(c, num);
    }
    // Kits left in the event, not counting the one this team already holds there.
    const free = (this.kitsLeft()[c.slug] ?? 0) + (!moved && old.kit && c.kits > 0 ? 1 : 0);
    const kit = c.kits > 0 && t.kit && free > 0;
    sql.exec(
      "UPDATE teams SET contest = ?, num = ?, code = ?, members = ?, kit = ? WHERE id = ?",
      c.slug,
      num,
      code,
      JSON.stringify(t.members),
      kit ? 1 : 0,
      id,
    );
    sql.exec("DELETE FROM students WHERE team_id = ?", id);
    for (const m of t.members)
      if (m.usn) sql.exec("INSERT INTO students (usn, team_id) VALUES (?, ?)", m.usn, id);
    if (moved)
      for (const table of ["builds", "runs", "shark"])
        sql.exec(`DELETE FROM ${table} WHERE team_id = ?`, id);
    return { team: this.row("id", id)!, kitGone: t.kit && !kit };
  }

  remove(id: number): boolean {
    const sql = this.ctx.storage.sql;
    if (!this.row("id", id)) return false;
    sql.exec("DELETE FROM students WHERE team_id = ?", id);
    sql.exec("DELETE FROM teams WHERE id = ?", id);
    for (const table of ["builds", "runs", "shark"])
      sql.exec(`DELETE FROM ${table} WHERE team_id = ?`, id);
    return true;
  }

  wipe(): void {
    const sql = this.ctx.storage.sql;
    for (const table of ["students", "teams", "builds", "runs", "shark"])
      sql.exec(`DELETE FROM ${table}`);
    sql.exec(
      "DELETE FROM settings WHERE key IN ('sumo', 'shark_ties', 'published', 'sumo_live', 'race_live', 'shark_live', 'screen_modes', 'shark3d', 'reveal')",
    );
  }

  // ---- the day ---------------------------------------------------------------------------------

  private setting<T>(key: string, fallback: T): T {
    const v = this.ctx.storage.sql
      .exec<{ value: string }>("SELECT value FROM settings WHERE key = ?", key)
      .toArray()[0]?.value;
    return v === undefined ? fallback : (JSON.parse(v) as T);
  }

  private save(key: string, value: unknown): void {
    if (value === null) {
      this.ctx.storage.sql.exec("DELETE FROM settings WHERE key = ?", key);
      return;
    }
    this.ctx.storage.sql.exec(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      key,
      JSON.stringify(value),
    );
  }

  /** Paid teams, with their number and name only: the teams that take part on the day. */
  private paidTeams(): TeamLite[] {
    return this.ctx.storage.sql
      .exec<Pick<TeamRow, "id" | "code" | "name" | "contest">>(
        "SELECT id, code, name, contest FROM teams WHERE pay = 'paid' ORDER BY contest, num",
      )
      .toArray()
      .map((r) => ({ id: r.id, code: r.code, name: r.name, contest: r.contest as ContestSlug }));
  }

  /** Everything the referees and the judge have saved, for the paid teams. */
  day(): DayData {
    const sql = this.ctx.storage.sql;
    return {
      teams: this.paidTeams(),
      builds: sql
        .exec<{
          team_id: number;
          done_at: number | null;
          look: number | null;
          wiring: number | null;
          fixes: number | null;
        }>("SELECT * FROM builds")
        .toArray()
        .map((r) => ({
          team: r.team_id,
          doneAt: r.done_at,
          look: r.look,
          wiring: r.wiring,
          fixes: r.fixes,
        })),
      sumo: this.sumo(),
      runs: sql
        .exec<{ team_id: number; run: number; ms: number | null; pen: string }>(
          "SELECT * FROM runs",
        )
        .toArray()
        .map((r) => ({
          team: r.team_id,
          run: r.run as RunNo,
          ms: r.ms,
          pen: JSON.parse(r.pen) as Penalties,
        })),
      shark: sql
        .exec<{ team_id: number; marks: string }>("SELECT team_id, marks FROM shark")
        .toArray()
        .map((r) => ({ team: r.team_id, marks: JSON.parse(r.marks) as SharkMarks })),
      sharkTieOrder: this.setting<number[]>("shark_ties", []),
    };
  }

  private sumo(): SumoState {
    return this.setting<SumoState>("sumo", { draw: null, winners: {} });
  }

  /** A paid team of one of these contests, or null. */
  private dayTeam(id: number, contests: ContestSlug[]): TeamLite | null {
    return this.paidTeams().find((t) => t.id === id && contests.includes(t.contest)) ?? null;
  }

  /**
   * Marks a Robo Sumo or Robo Race team done building (or not), and sets its look marks and its counts of wrong
   * wires and fixed code mistakes.
   */
  setBuild(
    id: number,
    change: {
      done?: boolean;
      look?: number | null;
      wiring?: number | null;
      fixes?: number | null;
    },
  ): BuildRow | null {
    if (!this.dayTeam(id, ["robo-sumo", "robo-race"])) return null;
    const sql = this.ctx.storage.sql;
    const old = sql
      .exec<{
        done_at: number | null;
        look: number | null;
        wiring: number | null;
        fixes: number | null;
      }>("SELECT done_at, look, wiring, fixes FROM builds WHERE team_id = ?", id)
      .toArray()[0];
    const doneAt =
      change.done === undefined
        ? (old?.done_at ?? null)
        : change.done
          ? (old?.done_at ?? Date.now())
          : null;
    const look = change.look === undefined ? (old?.look ?? null) : change.look;
    const wiring = change.wiring === undefined ? (old?.wiring ?? null) : change.wiring;
    const fixes = change.fixes === undefined ? (old?.fixes ?? null) : change.fixes;
    sql.exec(
      "INSERT INTO builds (team_id, done_at, look, wiring, fixes) VALUES (?, ?, ?, ?, ?) ON CONFLICT (team_id) DO UPDATE SET done_at = excluded.done_at, look = excluded.look, wiring = excluded.wiring, fixes = excluded.fixes",
      id,
      doneAt,
      look,
      wiring,
      fixes,
    );
    return { team: id, doneAt, look, wiring, fixes };
  }

  /** Draws the Robo Sumo bracket from the paid teams. Drawing again is refused once a match has a result. */
  draw(again: boolean): SumoState | { error: string } {
    const now = this.sumo();
    if (now.draw && !again) return { error: "The bracket is already drawn." };
    if (sumoStarted(now))
      return { error: "Matches are already played. Clear every result first to draw again." };
    const d = this.day();
    const ids = d.teams.filter((t) => t.contest === "robo-sumo").map((t) => t.id);
    if (ids.length < 2) return { error: "The bracket needs at least 2 paid Robo Sumo teams." };
    const scores = buildScores(ids, d.builds);
    const state: SumoState = {
      draw: drawSumo(ids.map((id) => ({ id, ...scores.get(id)! }))),
      winners: {},
    };
    this.save("sumo", state);
    return state;
  }

  /** Records a match's winner, or clears it with null. */
  setWinner(key: string, winner: number | null, now = Date.now()): SumoState | { error: string } {
    const state = this.sumo();
    if (!state.draw) return { error: "Draw the bracket first." };
    const problem = sumoWinnerProblem(state, key, winner);
    if (problem) return { error: problem };
    const winners = { ...state.winners };
    if (winner === null) delete winners[key];
    else winners[key] = winner;
    const next = { ...state, winners };
    this.save("sumo", next);
    // The match on the ring ends with its result: its clock stops and the screen shows the winner.
    const live = this.setting<SumoLive | null>("sumo_live", null);
    if (live && live.key === key)
      this.save("sumo_live", { ...live, endedAt: winner === null ? null : now });
    return next;
  }

  /** Saves one Robo Race run: its clock time (null when the robot did not finish) and its penalties. */
  setRun(
    id: number,
    run: RunNo,
    ms: number | null,
    pen: Penalties,
    now = Date.now(),
  ): RunRow | null {
    if (!this.dayTeam(id, ["robo-race"])) return null;
    // Saving the run that is on the track shows it on the screen: its time, then its penalties, then its place.
    const live = this.setting<RaceLive | null>("race_live", null);
    if (live && live.team === id && live.run === run && live.savedAt === null)
      this.save("race_live", {
        ...live,
        stoppedAt: live.stoppedAt ?? now,
        savedAt: now,
        dnf: ms === null,
      });
    this.ctx.storage.sql.exec(
      "INSERT INTO runs (team_id, run, ms, pen) VALUES (?, ?, ?, ?) ON CONFLICT (team_id, run) DO UPDATE SET ms = excluded.ms, pen = excluded.pen",
      id,
      run,
      ms,
      JSON.stringify(pen),
    );
    return { team: id, run, ms, pen };
  }

  clearRun(id: number, run: RunNo): void {
    this.ctx.storage.sql.exec("DELETE FROM runs WHERE team_id = ? AND run = ?", id, run);
  }

  /** Saves the judge's Shark Tank marks for one team. */
  setShark(id: number, marks: SharkMarks): SharkRow | null {
    if (!this.dayTeam(id, ["shark-tank"])) return null;
    this.ctx.storage.sql.exec(
      "INSERT INTO shark (team_id, marks, at) VALUES (?, ?, ?) ON CONFLICT (team_id) DO UPDATE SET marks = excluded.marks, at = excluded.at",
      id,
      JSON.stringify(marks),
      Date.now(),
    );
    return { team: id, marks };
  }

  clearShark(id: number): void {
    this.ctx.storage.sql.exec("DELETE FROM shark WHERE team_id = ?", id);
  }

  /** The judge settles a tie: these teams, best first. Their old places in the order are replaced. */
  setSharkTie(order: number[]): number[] {
    const next = this.setting<number[]>("shark_ties", []).filter((id) => !order.includes(id));
    next.push(...order);
    this.save("shark_ties", next);
    return next;
  }

  // ---- the stage screens -----------------------------------------------------------------------

  /** What is live on each screen's event. */
  live(): Live {
    return {
      sumo: this.setting<SumoLive | null>("sumo_live", null),
      race: this.setting<RaceLive | null>("race_live", null),
      shark: this.setting<SharkLive>("shark_live", idleShark()),
    };
  }

  /** A Robo Sumo match goes on the ring and its clock starts, or a sudden death restart starts the clock again. */
  startSumo(key: string, restart: boolean, now: number): Live | { error: string } {
    const state = this.sumo();
    const problem = sumoStartProblem(state, key);
    if (problem) return { error: problem };
    const cur = this.setting<SumoLive | null>("sumo_live", null);
    if (restart) {
      if (!cur || cur.key !== key) return { error: "Start this match first." };
      if (cur.restarts >= botForgeInfo.clocks.sumoSuddenDeaths)
        return {
          error: `All ${botForgeInfo.clocks.sumoSuddenDeaths} sudden death restarts are used. The referee picks the winner.`,
        };
      this.save("sumo_live", { ...cur, restarts: cur.restarts + 1, startedAt: now, endedAt: null });
    } else this.save("sumo_live", { key, startedAt: now, restarts: 0, endedAt: null });
    return this.live();
  }

  /** Nothing is on the ring any more. */
  stopSumo(): Live {
    this.save("sumo_live", null);
    return this.live();
  }

  /**
   * The Robo Race stopwatch: start a team's run, stop it (its time goes on the referee's page to be saved with
   * the penalties), cancel it (a false start), or mark it did not finish, which saves it straight away.
   */
  raceAction(
    action: "start" | "stop" | "cancel" | "dnf",
    now: number,
    team = 0,
    run: RunNo = 1,
  ): { live: Live; ms?: number } | { error: string } {
    const cur = this.setting<RaceLive | null>("race_live", null);
    const code = (id: number) =>
      this.paidTeams().find((t) => t.id === id)?.code ?? "a removed team";
    if (action === "start") {
      if (!this.dayTeam(team, ["robo-race"]))
        return { error: "That team is not a paid team of this event." };
      if (raceRunning(cur))
        return {
          error: `Run ${cur!.run} of ${code(cur!.team)} is on the clock. Stop or cancel it first.`,
        };
      if (cur && cur.savedAt === null)
        return {
          error: `Save or cancel the stopped run ${cur.run} of ${code(cur.team)} first.`,
        };
      this.save("race_live", {
        team,
        run,
        startedAt: now,
        stoppedAt: null,
        savedAt: null,
        dnf: false,
      } satisfies RaceLive);
      return { live: this.live() };
    }
    if (action === "cancel") {
      this.save("race_live", null);
      return { live: this.live() };
    }
    if (!cur || cur.savedAt !== null) return { error: "No run is on the track." };
    if (action === "stop") {
      if (cur.stoppedAt !== null) return { error: "This run is already stopped." };
      this.save("race_live", { ...cur, stoppedAt: now });
      return { live: this.live(), ms: now - cur.startedAt };
    }
    // did not finish: saved at once, with no time and no penalties
    this.setRun(cur.team, cur.run, null, noPenalties(), now);
    return { live: this.live() };
  }

  /** The Shark Tank clock: pick the team, start the pitch or the questions, pause and go on, next team. */
  sharkAction(
    action: "team" | "next" | "pitch" | "questions" | "pause" | "resume",
    now: number,
    team = 0,
  ): Live | { error: string } {
    const cur = this.setting<SharkLive>("shark_live", idleShark());
    const fresh = (id: number | null): SharkLive => ({ ...idleShark(), team: id });
    let next: SharkLive;
    if (action === "team") {
      if (!this.dayTeam(team, ["shark-tank"]))
        return { error: "That team is not a paid Shark Tank team." };
      next = fresh(team);
    } else if (action === "next") {
      const t = nextSharkTeam(this.paidTeams(), cur.team);
      if (!t) return { error: "That was the last team. Pick a team to go again." };
      next = fresh(t.id);
    } else if (action === "pitch" || action === "questions") {
      if (cur.team === null) return { error: "Pick the team that is pitching first." };
      next = { team: cur.team, phase: action, endsAt: now + sharkPhaseMs(action), left: null };
    } else if (action === "pause") {
      if (cur.endsAt === null) return { error: "The clock is not running." };
      next = { ...cur, endsAt: null, left: sharkLeft(cur, now) };
    } else {
      if (cur.endsAt !== null || cur.phase === "ready" || !cur.left)
        return { error: "There is nothing to go on with." };
      next = { ...cur, endsAt: now + cur.left, left: null };
    }
    this.save("shark_live", next);
    return this.live();
  }

  modes(): Modes {
    return { ...defaultModes(), ...this.setting<Partial<Modes>>("screen_modes", {}) };
  }

  setMode(screen: ContestSlug, mode: ScreenMode): Modes {
    this.save("screen_modes", { ...this.modes(), [screen]: mode });
    return this.modes();
  }

  /** The 3D shark on the Shark Tank screen: on unless a coordinator turns it off. */
  setShark3d(on: boolean): boolean {
    this.save("shark3d", on);
    return on;
  }

  reveal(): Reveal | null {
    return this.setting<Reveal | null>("reveal", null);
  }

  /** The admin moves the prize reveal on every screen to an event's step, or ends it with null. */
  setReveal(
    to: { contest: ContestSlug; step: RevealStep } | null,
    now: number,
  ): Reveal | null | { error: string } {
    if (!to) {
      this.save("reveal", null);
      return null;
    }
    const problem = revealProblem(
      this.podiums().find((p) => p.contest === to.contest),
      to.step,
    );
    if (problem) return { error: problem };
    const r: Reveal = { contest: to.contest, step: to.step, at: now };
    this.save("reveal", r);
    return r;
  }

  /** Everything a stage screen shows, in one piece. No Shark Tank marks, no contact details, no USNs. */
  stage(now: number): StageData {
    const d = this.day();
    const r = this.reveal();
    const podium = r ? this.podiums().find((p) => p.contest === r.contest) : undefined;
    const { total } = participantCounts(this.list());
    return {
      now,
      teams: d.teams,
      builds: d.builds,
      sumo: d.sumo,
      runs: d.runs,
      live: this.live(),
      modes: this.modes(),
      shark3d: this.setting<boolean>("shark3d", true),
      reveal: r ? { ...r, places: revealedPlaces(podium?.places ?? [], r.step) } : null,
      published: this.isPublished(),
      count: { students: total.paidStudents, teams: total.paidTeams },
    };
  }

  /**
   * One call for each read a screen makes, so the screens cost one request each time they look: the passcode
   * was checked by the Worker (`ok`), and wrong ones count towards the limit as on the other pages.
   */
  screenPoll(ip: string, ok: boolean, now: number): StageData | "limited" | "wrong" {
    if (this.limited(ip)) return "limited";
    if (!ok) {
      this.hit(ip);
      return "wrong";
    }
    return this.stage(now);
  }

  isPublished(): boolean {
    return this.setting<boolean>("published", false);
  }

  setPublished(on: boolean): void {
    this.save("published", on);
  }

  /** First and second place in every contest, with the team names and the members' names only. */
  podiums(): PublicPodium[] {
    const byId = new Map(this.list().map((t) => [t.id, t]));
    return podiums(this.day()).map((p) => ({
      contest: p.contest,
      unsettled: p.unsettled,
      places: p.places.flatMap((id, i) => {
        const t = byId.get(id);
        return t ? [{ place: i + 1, name: t.name, members: t.members.map((m) => m.name) }] : [];
      }),
    }));
  }

  /** True when the admin has paused registration. */
  isPaused(): boolean {
    return (
      this.ctx.storage.sql
        .exec<{ value: string }>("SELECT value FROM settings WHERE key = 'paused'")
        .toArray()[0]?.value === "1"
    );
  }

  setPaused(paused: boolean): void {
    this.ctx.storage.sql.exec(
      "INSERT INTO settings (key, value) VALUES ('paused', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      paused ? "1" : "0",
    );
  }

  /** Counts a sign-up or payment form sent from one (scrambled) network; true once it has sent too many. */
  signupLimited(who: string): boolean {
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM signups WHERE at < ?", Date.now() - FAIL_WINDOW);
    const { n } = sql
      .exec<{ n: number }>("SELECT COUNT(*) AS n FROM signups WHERE who = ?", who)
      .one();
    if (n >= SIGNUP_LIMIT) return true;
    sql.exec("INSERT INTO signups (who, at) VALUES (?, ?)", who, Date.now());
    return false;
  }

  /** True after too many wrong passcodes, or wrong team number and phone pairs, from one address. */
  limited(ip: string): boolean {
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM failures WHERE at < ?", Date.now() - FAIL_WINDOW);
    const { n } = sql
      .exec<{ n: number }>("SELECT COUNT(*) AS n FROM failures WHERE ip = ?", ip)
      .one();
    return n >= FAIL_LIMIT;
  }

  hit(ip: string): void {
    this.ctx.storage.sql.exec("INSERT INTO failures (ip, at) VALUES (?, ?)", ip, Date.now());
  }
}
