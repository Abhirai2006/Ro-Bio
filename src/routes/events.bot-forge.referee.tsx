import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  DayHead,
  JudgeGate,
  NoteLine,
  TeamTag,
  dayInput,
  type LiveDay,
  dayPlain,
  dayPrimary,
  teamsOf,
  useDay,
} from "@/components/site/BotForgeDay";
import { penaltyCost, RACE_PENALTIES } from "@/lib/bot-forge";
import {
  bracketSize,
  buildScores,
  COUNT_MAX,
  noPenalties,
  RACE_RUNS,
  raceBoard,
  roundName,
  runMs,
  secs,
  sumoPlaces,
  sumoRounds,
  sumoStarted,
  sumoWinnerProblem,
  type DayData,
  type Penalties,
  type RunNo,
  type RunRow,
  type SumoMatch,
  type TeamLite,
} from "@/lib/bot-forge-results";
import {
  fmtClock,
  fmtStopwatch,
  raceElapsed,
  raceRunning,
  sumoLeft,
  type RaceLive,
  type SumoLive,
} from "@/lib/bot-forge-stage";
import { botForgeInfo, type ContestSlug } from "@/lib/site";

type Tab = "build" | "sumo" | "race";
const TABS: { id: Tab; label: string }[] = [
  { id: "build", label: "Build check" },
  { id: "sumo", label: "Robo Sumo" },
  { id: "race", label: "Robo Race" },
];

export const Route = createFileRoute("/events/bot-forge/referee")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } =>
    s["tab"] === "sumo" || s["tab"] === "race" || s["tab"] === "build" ? { tab: s["tab"] } : {},
  head: () => ({
    meta: [
      { title: "Bot Forge referees | RO-BIO" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: RefereePage,
});

function RefereePage() {
  return (
    <JudgeGate label="BOT FORGE / REFEREES" title="Bot Forge referees">
      {(pass, lock) => <Referee pass={pass} lock={lock} />}
    </JudgeGate>
  );
}

type Day = ReturnType<typeof useDay>;

function Referee({ pass, lock }: { pass: string; lock: () => void }) {
  const { tab = "build" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const d = useDay(pass, lock);
  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <DayHead
        label="BOT FORGE / REFEREES"
        title="On the day"
        onReload={() => void d.load()}
        onLock={lock}
      >
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Only paid teams are here. Everything saves straight away and this page reads it again
          every 15 seconds, so every coordinator sees the same thing. Results stay private until the
          admin publishes them.
        </p>
      </DayHead>
      <div role="tablist" aria-label="Referee pages" className="mt-6 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={
              tab === t.id
                ? "border-2 border-border bg-ink px-4 py-2 font-bold text-paper"
                : "border-2 border-border bg-card px-4 py-2 font-bold"
            }
            onClick={() => void navigate({ search: { tab: t.id }, replace: true })}
          >
            {t.label}
          </button>
        ))}
      </div>
      <NoteLine note={d.note} />
      {!d.day ? (
        <p className="mt-8 font-pixel text-sm text-primary">LOADING…</p>
      ) : (
        <div className="mt-6" role="tabpanel">
          {tab === "build" && <BuildTab d={d} day={d.day} />}
          {tab === "sumo" && <SumoTab d={d} day={d.day} />}
          {tab === "race" && <RaceTab d={d} day={d.day} />}
        </div>
      )}
    </section>
  );
}

const clock = (at: number) =>
  new Date(at).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
  });

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

// ---- the build check ---------------------------------------------------------------------------

function BuildTab({ d, day }: { d: Day; day: DayData }) {
  const { build } = botForgeInfo;
  return (
    <div className="space-y-8">
      <p className="max-w-3xl">
        Tap <b>Done building</b> when a team's robot is finished and passes the weight and voltage
        check. The first {build.points.length} teams done in each event get{" "}
        {build.points.join(", ")} build points. Give every robot look marks out of {build.lookMax}.
      </p>
      <p className="max-w-3xl">
        At the check, also count any <b>wrong wires</b>, and any <b>code mistakes</b> the team found
        and fixed in its own code before its run. Robo Race: each wrong wire adds{" "}
        {build.wiringRaceSecs} s and each fixed mistake takes {build.fixRaceSecs} s off. Robo Sumo:
        each wrong wire is {build.wiringSumoPoints} build point off and each fixed mistake is{" "}
        {build.fixSumoPoints} build point more. Never tell a team where a mistake is.
      </p>
      {(["robo-sumo", "robo-race"] as ContestSlug[]).map((slug) => (
        <BuildList key={slug} d={d} day={day} slug={slug} />
      ))}
    </div>
  );
}

function BuildList({ d, day, slug }: { d: Day; day: DayData; slug: ContestSlug }) {
  const { teams } = teamsOf(day, slug);
  const title = botForgeInfo.contests.find((c) => c.slug === slug)!.title;
  const scores = buildScores(
    teams.map((t) => t.id),
    day.builds,
  );
  const rows = [...teams].sort(
    (a, b) =>
      (scores.get(a.id)!.order ?? Infinity) - (scores.get(b.id)!.order ?? Infinity) || a.id - b.id,
  );
  const look = (t: TeamLite) => day.builds.find((b) => b.team === t.id)?.look ?? null;
  return (
    <div>
      <h2 className="text-2xl font-black">
        {title} <span className="text-base font-normal">({teams.length} paid teams)</span>
      </h2>
      {!teams.length ? (
        <p className="mt-3 text-muted-foreground">No paid teams yet.</p>
      ) : (
        <ul className="mt-3 grid gap-3 md:grid-cols-2">
          {rows.map((t) => {
            const s = scores.get(t.id)!;
            const given = look(t);
            return (
              <li key={t.id} className="border-2 border-border bg-card p-4 shadow-hard">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <TeamTag t={t} />
                  {slug === "robo-sumo" && (
                    <span className="border-2 border-border bg-secondary px-2 py-0.5 text-sm font-bold">
                      Build score {s.score}
                    </span>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                  {s.order === null ? (
                    <button
                      type="button"
                      className={dayPrimary}
                      disabled={d.busy}
                      onClick={() =>
                        void d.act(
                          () => d.send(`judge/build?id=${t.id}`, "PUT", { done: true }),
                          `${t.code} is done building.`,
                        )
                      }
                    >
                      Done building
                    </button>
                  ) : (
                    <>
                      <span className="font-bold">
                        Done {ordinal(s.order)} at {clock(s.doneAt!)}: {s.points} build point
                        {s.points === 1 ? "" : "s"}
                      </span>
                      <button
                        type="button"
                        className={dayPlain}
                        disabled={d.busy}
                        onClick={() => {
                          if (!window.confirm(`Undo "done building" for ${t.code}?`)) return;
                          void d.act(
                            () => d.send(`judge/build?id=${t.id}`, "PUT", { done: false }),
                            `${t.code} is back to building.`,
                          );
                        }}
                      >
                        Undo
                      </button>
                    </>
                  )}
                </div>
                <fieldset className="mt-3">
                  <legend className="text-sm font-bold">
                    Look marks{given === null ? ": not given yet" : `: ${given}`}
                  </legend>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {Array.from({ length: botForgeInfo.build.lookMax + 1 }, (_, n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={given === n}
                        aria-label={`${n} look marks for ${t.code}`}
                        disabled={d.busy}
                        className={`h-10 w-10 border-2 border-border font-bold ${given === n ? "bg-primary text-primary-foreground" : "bg-background"}`}
                        onClick={() =>
                          void d.act(
                            () => d.send(`judge/build?id=${t.id}`, "PUT", { look: n }),
                            `${t.code}: ${n} look marks.`,
                          )
                        }
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <CountField
                    d={d}
                    t={t}
                    field="wiring"
                    label="Wrong wires"
                    value={s.wiring}
                    effect={
                      slug === "robo-race"
                        ? `+${botForgeInfo.build.wiringRaceSecs} s each`
                        : `${botForgeInfo.build.wiringSumoPoints} build point off each`
                    }
                  />
                  <CountField
                    d={d}
                    t={t}
                    field="fixes"
                    label="Code mistakes found and fixed"
                    value={s.fixes}
                    effect={
                      slug === "robo-race"
                        ? `${botForgeInfo.build.fixRaceSecs} s off each`
                        : `+${botForgeInfo.build.fixSumoPoints} build point each`
                    }
                  />
                </div>
                {slug === "robo-race" && (
                  <p className="mt-3 text-sm font-bold">
                    Time off{" "}
                    {s.points +
                      s.look * botForgeInfo.build.raceSecondsPerLookMark +
                      s.fixes * botForgeInfo.build.fixRaceSecs}{" "}
                    s, time added {s.wiring * botForgeInfo.build.wiringRaceSecs} s
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** A count the coordinators keep at the build check, with buttons to take one off or add one. */
function CountField({
  d,
  t,
  field,
  label,
  value,
  effect,
}: {
  d: Day;
  t: TeamLite;
  field: "wiring" | "fixes";
  label: string;
  value: number;
  effect: string;
}) {
  const set = (n: number) =>
    void d.act(
      () => d.send(`judge/build?id=${t.id}`, "PUT", { [field]: n }),
      `${t.code}: ${label.toLowerCase()} ${n}.`,
    );
  return (
    <fieldset>
      <legend className="text-sm font-bold">
        {label}: {value}
      </legend>
      <p className="text-xs text-muted-foreground">{effect}</p>
      <div className="mt-1 flex items-center gap-1.5">
        <button
          type="button"
          aria-label={`One less: ${label.toLowerCase()} for ${t.code}`}
          disabled={d.busy || value <= 0}
          className="h-10 w-10 border-2 border-border bg-background font-bold"
          onClick={() => set(value - 1)}
        >
          &minus;
        </button>
        <span className="w-8 text-center text-lg font-black" aria-hidden="true">
          {value}
        </span>
        <button
          type="button"
          aria-label={`One more: ${label.toLowerCase()} for ${t.code}`}
          disabled={d.busy || value >= COUNT_MAX}
          className="h-10 w-10 border-2 border-border bg-background font-bold"
          onClick={() => set(value + 1)}
        >
          +
        </button>
      </div>
    </fieldset>
  );
}

// ---- Robo Sumo ---------------------------------------------------------------------------------

function SumoTab({ d, day }: { d: Day; day: LiveDay }) {
  const { teams, byId } = teamsOf(day, "robo-sumo");
  const rounds = sumoRounds(day.sumo);
  const started = sumoStarted(day.sumo);
  const places = sumoPlaces(day.sumo);
  const n = teams.length;
  const byes = n >= 2 ? bracketSize(n) - n : 0;
  const draw = (again: boolean) => {
    if (again && !window.confirm("Draw the whole bracket again? The pairings will change.")) return;
    void d.act(
      () => d.send("judge/sumo/draw", "POST", { again }),
      "The bracket is drawn. Good luck to every team!",
    );
  };
  return (
    <div>
      <div className="border-2 border-border bg-card p-4 shadow-hard">
        <p>
          <b>{n} paid teams.</b>{" "}
          {n < 2
            ? "The bracket needs at least 2."
            : `A bracket of ${bracketSize(n)}: ${byes ? `${byes} bye${byes === 1 ? "" : "s"} in round 1, for the best build scores. ` : "no byes. "}Everyone else is paired at random.`}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Draw it when building time is over, after the build check. Once a match has a result, it
          cannot be drawn again.
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          When both robots are set on the ring, press Start match: the{" "}
          {fmtClock(botForgeInfo.clocks.sumoMatch * 1000)} clock runs on the big screen. No clear
          winner at the end? Up to {botForgeInfo.clocks.sumoSuddenDeaths} sudden death restarts,
          then the referee picks the winner.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {!day.sumo.draw ? (
            <button
              type="button"
              className={dayPrimary}
              disabled={d.busy || n < 2}
              onClick={() => draw(false)}
            >
              Draw the bracket
            </button>
          ) : (
            !started && (
              <button
                type="button"
                className={dayPlain}
                disabled={d.busy || n < 2}
                onClick={() => draw(true)}
              >
                Draw again
              </button>
            )
          )}
        </div>
      </div>

      {places.length === 2 && (
        <div className="mt-6 border-2 border-border bg-ink p-5 text-paper shadow-hard-violet">
          <p className="font-pixel text-[10px] text-lens">ROBO SUMO RESULT</p>
          <p className="mt-2 text-2xl font-black">
            1st: <TeamTag t={byId.get(places[0]!)} />
          </p>
          <p className="mt-1 text-xl font-bold">
            2nd: <TeamTag t={byId.get(places[1]!)} />
          </p>
        </div>
      )}

      {rounds.length > 0 && (
        <div className="mt-6 grid gap-6 lg:auto-cols-fr lg:grid-flow-col">
          {rounds.map((r, i) => (
            <div key={i}>
              <h2 className="font-pixel text-xs text-primary">
                {roundName(i + 1, rounds.length).toUpperCase()}
              </h2>
              <ol className="mt-3 space-y-3">
                {r.map((m) => (
                  <MatchCard
                    key={m.key}
                    m={m}
                    d={d}
                    live={day.live?.sumo ?? null}
                    skew={day.skew}
                    byId={byId}
                    canClear={!sumoWinnerProblem(day.sumo, m.key, null)}
                  />
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MatchCard({
  m,
  d,
  live,
  skew,
  byId,
  canClear,
}: {
  m: SumoMatch;
  d: Day;
  /** The match on the ring now, if any: shown on the big screen with its clock. */
  live: SumoLive | null;
  skew: number;
  byId: Map<number, TeamLite>;
  /** False once the next match is played: that result has to be cleared first. */
  canClear: boolean;
}) {
  const label = (id: number | null) => (id === null ? undefined : byId.get(id));
  if (m.b === "bye")
    return (
      <li className="border-2 border-dashed border-border bg-background p-3 text-sm">
        <TeamTag t={label(m.a)} />
        <span className="mt-1 block text-muted-foreground">Bye: goes straight through.</span>
      </li>
    );
  const ready = m.a !== null && m.b !== null;
  const set = (winner: number | null) => {
    const who = winner === null ? null : byId.get(winner);
    void d.act(
      () => d.send("judge/sumo/winner", "PUT", { key: m.key, winner }),
      who ? `${who.code} wins and goes through.` : "Result cleared.",
    );
  };
  const side = (id: number | null) => {
    if (id === null)
      return <p className="py-2 text-muted-foreground">Winner of an earlier match</p>;
    const won = m.winner === id;
    const lost = m.winner !== null && !won;
    return (
      <div
        className={`flex flex-wrap items-center justify-between gap-2 py-2 ${lost ? "opacity-50" : ""}`}
      >
        <span className={won ? "font-black" : ""}>
          {won && "WON: "}
          <TeamTag t={label(id)} />
        </span>
        {ready && m.winner === null && (
          <button type="button" className={dayPlain} disabled={d.busy} onClick={() => set(id)}>
            Won
          </button>
        )}
      </div>
    );
  };
  const onRing = live?.key === m.key;
  const restartsLeft = onRing ? botForgeInfo.clocks.sumoSuddenDeaths - live.restarts : 0;
  const ring = (key: string | null, restart: boolean, ok: string) =>
    void d.act(() => d.send("judge/live/sumo", "PUT", { key, restart }), ok);
  const start = () => {
    if (live && !onRing && live.endedAt === null) {
      if (!window.confirm("Another match is on the ring. Start this one instead?")) return;
    }
    ring(m.key, false, "Match started. The clock is running on the big screen.");
  };
  return (
    <li
      className={`border-2 bg-card p-3 shadow-hard ${onRing && m.winner === null ? "border-primary" : "border-border"}`}
    >
      {onRing && m.winner === null && (
        <p className="mb-2 flex flex-wrap items-center justify-between gap-2 bg-ink px-2 py-1 font-pixel text-[10px] text-paper">
          <span>
            ON THE RING
            {live.restarts ? `: SUDDEN DEATH ${live.restarts}` : ""}
          </span>
          <span className="font-mono text-base font-bold">
            <Ticker text={() => fmtClock(sumoLeft(live, Date.now() + skew))} />
          </span>
        </p>
      )}
      {side(m.a)}
      <p className="border-y border-input py-1 text-center font-pixel text-[10px]">VS</p>
      {side(m.b)}
      {ready && m.winner === null && (
        <div className="mt-2 flex flex-wrap gap-2">
          {!onRing ? (
            <button type="button" className={dayPrimary} disabled={d.busy} onClick={start}>
              Start match
            </button>
          ) : (
            <>
              <button
                type="button"
                className={dayPlain}
                disabled={d.busy || restartsLeft <= 0}
                title={
                  restartsLeft <= 0 ? "No sudden death restarts left: pick the winner." : undefined
                }
                onClick={() => {
                  if (window.confirm("No clear winner? Start a sudden death restart?"))
                    ring(m.key, true, "Sudden death: the clock starts again.");
                }}
              >
                Sudden death ({restartsLeft} left)
              </button>
              <button
                type="button"
                className={dayPlain}
                disabled={d.busy}
                onClick={() => ring(null, false, "Taken off the big screen.")}
              >
                Take off the screen
              </button>
            </>
          )}
        </div>
      )}
      {m.winner !== null && canClear && (
        <button
          type="button"
          className={`${dayPlain} mt-2`}
          disabled={d.busy}
          onClick={() => {
            if (window.confirm("Clear this result?")) set(null);
          }}
        >
          Clear result
        </button>
      )}
    </li>
  );
}

// ---- Robo Race ---------------------------------------------------------------------------------

function RaceTab({ d, day }: { d: Day; day: LiveDay }) {
  const { teams, byId } = teamsOf(day, "robo-race");
  const { rows, ties } = raceBoard(
    teams.map((t) => t.id),
    day.runs,
    day.builds,
  );
  const [open, setOpen] = useState<number | null>(null);
  const tied = new Set(ties.flat());
  const race = day.live?.race ?? null;
  // A stopped run waiting for its penalties: that team's runs open with the time filled in.
  const waiting = race && race.stoppedAt !== null && race.savedAt === null ? race : null;
  return (
    <div>
      <Stopwatch d={d} day={day} teams={teams} race={race} />
      <p className="max-w-3xl">
        Each team gets 1 run, with no second chance. Type its clock time and count its penalties:
        the page adds them, adds the time for wrong wiring, then takes off the time for building,
        looks and fixed code. Count every code error: 2 s each. Count every cone: the page adds 5 s
        for each 2. Failing the Dual-Line Challenge or skipping an obstacle adds no time, but count
        it so the big screen shows it. Run 3 is only for a tie for a prize.
      </p>
      {ties.length > 0 && (
        <p
          role="alert"
          className="mt-4 border-2 border-destructive bg-destructive/10 p-3 font-bold"
        >
          Tie for a prize:{" "}
          {ties
            .map((g) => g.map((id) => byId.get(id)?.code ?? "a removed team").join(" and "))
            .join("; ")}
          . They run once more: add run 3 for each of them.
        </p>
      )}
      {!teams.length ? (
        <p className="mt-4 text-muted-foreground">No paid Robo Race teams yet.</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {rows.map((r) => {
            const t = byId.get(r.team)!;
            const mine = day.runs.filter((x) => x.team === r.team);
            const isOpen = open === r.team || waiting?.team === r.team;
            return (
              <li key={r.team} className="border-2 border-border bg-card p-4 shadow-hard">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="w-10 text-center font-display text-2xl font-black">
                      {r.place ?? "-"}
                    </span>
                    <TeamTag t={t} />
                    {tied.has(r.team) && (
                      <span className="border-2 border-destructive px-1.5 text-xs font-bold">
                        TIE
                      </span>
                    )}
                  </div>
                  <div className="text-right text-sm">
                    <span className="block font-display text-xl font-black">
                      {r.final === null ? "No time yet" : secs(r.final)}
                    </span>
                    {r.best !== null && (
                      <span className="text-muted-foreground">
                        run {secs(r.best)}
                        {r.added > 0 ? `, plus ${secs(r.added)} for wiring` : ""}, minus{" "}
                        {secs(r.off)} off
                      </span>
                    )}
                    {r.tieBreak !== null && (
                      <span className="block text-muted-foreground">
                        tie-break run {secs(r.tieBreak)}
                      </span>
                    )}
                  </div>
                </div>
                <p className="mt-2 text-sm">
                  {RACE_RUNS.map((n) => {
                    const run = mine.find((x) => x.run === n);
                    if (!run) return n === 3 ? "" : "Run: not run yet";
                    const total = runMs(run);
                    return `${n === 3 ? "Tie-break run" : "Run"}: ${total === null ? "did not finish" : secs(total)}`;
                  })
                    .filter(Boolean)
                    .join(". ")}
                </p>
                {waiting?.team !== r.team && (
                  <button
                    type="button"
                    className={`${dayPlain} mt-3`}
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : r.team)}
                  >
                    {isOpen ? "Close" : "Enter or change runs"}
                  </button>
                )}
                {isOpen && (
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    {RACE_RUNS.filter(
                      // the tie-break run only for a team in a tie for a prize, or one that already has it
                      (n) =>
                        n === 1 ||
                        tied.has(r.team) ||
                        mine.some((x) => x.run === 3) ||
                        (waiting?.team === r.team && waiting.run === 3),
                    ).map((n) => {
                      const saved = mine.find((x) => x.run === n);
                      const stopped =
                        waiting && waiting.team === r.team && waiting.run === n ? waiting : null;
                      return (
                        <RunEditor
                          key={`${n}-${JSON.stringify(saved ?? null)}-${stopped?.stoppedAt ?? ""}`}
                          d={d}
                          team={t}
                          run={n}
                          saved={saved}
                          stopped={stopped}
                        />
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/**
 * The Robo Race stopwatch. Start when the robot crosses the start line and Stop when it crosses the finish: the
 * big screen runs the same clock. The stopped time fills in that run below, to save with its penalties. Only one
 * robot is on the track at a time.
 */
function Stopwatch({
  d,
  day,
  teams,
  race,
}: {
  d: Day;
  day: LiveDay;
  teams: TeamLite[];
  race: RaceLive | null;
}) {
  const [team, setTeam] = useState<number | "">("");
  const [run, setRun] = useState<RunNo>(1);
  const pick = (id: number | "") => {
    setTeam(id);
    if (id === "") return;
    const done = new Set(day.runs.filter((x) => x.team === id).map((x) => x.run));
    setRun(!done.has(1) ? 1 : 3);
  };
  const send = (action: string, ok: string, body: object = {}) =>
    void d.act(() => d.send("judge/live/race", "POST", { action, ...body }), ok);
  const code = (id: number) => teams.find((x) => x.id === id)?.code ?? "a removed team";
  const running = raceRunning(race);
  const stopped = race && race.stoppedAt !== null && race.savedAt === null;
  return (
    <div className="mb-6 border-2 border-border bg-card p-4 shadow-hard">
      <p className="font-pixel text-xs text-primary">STOPWATCH: ON THE BIG SCREEN</p>
      {race && (running || stopped) ? (
        <>
          <p className="mt-2 font-bold">
            {code(race.team)}, {race.run === 3 ? "tie-break run" : "run"}
            {stopped ? ": stopped" : ": on the clock"}
          </p>
          <p className="mt-1 font-mono text-5xl font-black" aria-live="off">
            <Ticker text={() => fmtStopwatch(raceElapsed(race, Date.now() + day.skew))} />
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {running && (
              <button
                type="button"
                className={`${dayPrimary} px-8 py-3 text-lg`}
                disabled={d.busy}
                onClick={() => send("stop", "Stopped. Add the penalties below and save the run.")}
              >
                Stop
              </button>
            )}
            <button
              type="button"
              className={dayPlain}
              disabled={d.busy}
              onClick={() => {
                if (window.confirm("Cancel this run? Nothing is saved, as if it never started."))
                  send("cancel", "Run cancelled. Nothing was saved.");
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className={dayPlain}
              disabled={d.busy}
              onClick={() => {
                if (
                  window.confirm(
                    `${code(race.team)} did not finish ${race.run === 3 ? "the tie-break run" : "the run"}? It is saved with no time.`,
                  )
                )
                  send("dnf", `${code(race.team)}: saved as did not finish.`);
              }}
            >
              Did not finish
            </button>
          </div>
          {stopped && (
            <p className="mt-2 text-sm text-muted-foreground">
              The time is filled in below. Check it, add the penalties and press Save.
            </p>
          )}
        </>
      ) : (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="text-sm font-bold">Team</span>
            <select
              className={dayInput}
              value={team}
              onChange={(e) => pick(e.target.value ? Number(e.target.value) : "")}
            >
              <option value="">Pick the team on the start line</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-bold">Run</span>
            <select
              className={dayInput}
              value={run}
              onChange={(e) => setRun(Number(e.target.value) as RunNo)}
            >
              <option value={1}>The run</option>
              <option value={3}>Tie-break run</option>
            </select>
          </label>
          <button
            type="button"
            className={`${dayPrimary} px-8 py-3 text-lg`}
            disabled={d.busy || team === ""}
            onClick={() =>
              team !== "" && send("start", `${code(team)} is on the clock.`, { team, run })
            }
          >
            Start
          </button>
        </div>
      )}
    </div>
  );
}

function RunEditor({
  d,
  team,
  run,
  saved,
  stopped = null,
}: {
  d: Day;
  team: TeamLite;
  run: RunNo;
  saved?: RunRow | undefined;
  /** The run just stopped on the stopwatch: its time is filled in, ready for the penalties. */
  stopped?: RaceLive | null;
}) {
  const [time, setTime] = useState(
    stopped
      ? (raceElapsed(stopped, 0) / 1000).toFixed(2)
      : saved?.ms
        ? String(saved.ms / 1000)
        : "",
  );
  const [dnf, setDnf] = useState(saved ? saved.ms === null : false);
  const [pen, setPen] = useState<Penalties>(saved?.pen ?? noPenalties());
  const id = `run-${team.id}-${run}`;
  const bump = (k: keyof Penalties, by: number) =>
    setPen((p) => ({ ...p, [k]: Math.max(0, Math.min(50, p[k] + by)) }));
  const save = () =>
    void d.act(
      () => d.send(`judge/run?id=${team.id}`, "PUT", { run, time, dnf, pen }),
      `${team.code}: ${run === 3 ? "tie-break run" : "run"} saved.`,
    );
  return (
    <div className={`border-2 bg-background p-3 ${stopped ? "border-primary" : "border-border"}`}>
      <p className="font-pixel text-[10px] text-primary">
        {run === 3 ? "TIE-BREAK RUN (ONLY FOR A TIE)" : "THE RUN"}
      </p>
      {stopped && (
        <p className="mt-1 text-sm font-bold">
          From the stopwatch. Check it, add the penalties, then save.
        </p>
      )}
      <label className="mt-2 block" htmlFor={`${id}-time`}>
        <span className="text-sm font-bold">Clock time, in seconds</span>
        <input
          id={`${id}-time`}
          inputMode="decimal"
          placeholder="like 42.37"
          className={dayInput}
          value={time}
          disabled={dnf}
          onChange={(e) => setTime(e.target.value)}
        />
      </label>
      <label className="mt-2 flex items-center gap-2 text-sm font-bold">
        <input
          type="checkbox"
          className="h-5 w-5"
          checked={dnf}
          onChange={(e) => setDnf(e.target.checked)}
        />
        Did not finish
      </label>
      <fieldset className="mt-3 space-y-2" disabled={dnf}>
        <legend className="text-sm font-bold">Penalties</legend>
        {RACE_PENALTIES.map((p) => {
          const what = p.short;
          return (
            <div key={p.key} className="flex items-center justify-between gap-2 text-sm">
              <span>
                <b>{penaltyCost(p)}</b> {what}
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  className="h-9 w-9 border-2 border-border bg-card font-bold"
                  aria-label={`One less: ${what}`}
                  onClick={() => bump(p.key, -1)}
                >
                  -
                </button>
                <span className="w-6 text-center font-bold">{pen[p.key]}</span>
                <button
                  type="button"
                  className="h-9 w-9 border-2 border-border bg-card font-bold"
                  aria-label={`One more: ${what}`}
                  onClick={() => bump(p.key, 1)}
                >
                  +
                </button>
              </span>
            </div>
          );
        })}
      </fieldset>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={dayPrimary} disabled={d.busy} onClick={save}>
          {run === 3 ? "Save the tie-break run" : "Save the run"}
        </button>
        {saved && (
          <button
            type="button"
            className={dayPlain}
            disabled={d.busy}
            onClick={() => {
              if (
                !window.confirm(
                  `Delete the ${run === 3 ? "tie-break run" : "run"} of ${team.code}?`,
                )
              )
                return;
              void d.act(
                () => d.send(`judge/run?id=${team.id}&run=${run}`, "DELETE"),
                `${team.code}: ${run === 3 ? "tie-break run" : "run"} deleted.`,
              );
            }}
          >
            Delete
          </button>
        )}
      </div>
    </div>
  );
}

/** Text that changes with the clock, read again 4 times a second. */
function Ticker({ text }: { text: () => string }) {
  const [, setN] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setN((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, []);
  return <>{text()}</>;
}
