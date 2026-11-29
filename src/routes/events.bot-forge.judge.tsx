import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  DayHead,
  JudgeGate,
  NoteLine,
  TeamTag,
  dayInput,
  dayPlain,
  dayPrimary,
  teamsOf,
  useDay,
} from "@/components/site/BotForgeDay";
import { SHARK_MARKS } from "@/lib/bot-forge";
import {
  SHARK_TOTAL,
  sharkBoard,
  sharkTotal,
  type DayData,
  type SharkMarks,
  type TeamLite,
} from "@/lib/bot-forge-results";
import { botForgeInfo } from "@/lib/site";

export const Route = createFileRoute("/events/bot-forge/judge")({
  head: () => ({
    meta: [
      { title: "Shark Tank judge | RO-BIO" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: JudgePage,
});

function JudgePage() {
  return (
    <JudgeGate label="BOT FORGE / SHARK TANK JUDGE" title="Shark Tank marks">
      {(pass, lock) => <Judge pass={pass} lock={lock} />}
    </JudgeGate>
  );
}

type Day = ReturnType<typeof useDay>;

function Judge({ pass, lock }: { pass: string; lock: () => void }) {
  const d = useDay(pass, lock);
  return (
    <section className="mx-auto max-w-4xl px-4 py-10">
      <DayHead
        label="BOT FORGE / SHARK TANK JUDGE"
        title="Shark Tank marks"
        onReload={() => void d.load()}
        onLock={lock}
      >
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          {botForgeInfo.judge.name}: tap a team, type its marks and save. Only paid teams are here.
          The marks stay private; the results page shows first and second only, after the admin
          publishes it.
        </p>
      </DayHead>
      <NoteLine note={d.note} />
      {!d.day ? (
        <p className="mt-8 font-pixel text-sm text-primary">LOADING…</p>
      ) : (
        <Board d={d} day={d.day} />
      )}
    </section>
  );
}

function Board({ d, day }: { d: Day; day: DayData }) {
  const { teams, byId } = teamsOf(day, "shark-tank");
  const { rows, ties } = sharkBoard(
    teams.map((t) => t.id),
    day.shark,
    day.sharkTieOrder,
  );
  const [open, setOpen] = useState<number | null>(null);
  if (!teams.length) return <p className="mt-8 text-muted-foreground">No paid teams yet.</p>;
  return (
    <div className="mt-6 space-y-6">
      {ties.map((g) => (
        <TieBox key={g.join("-")} d={d} group={g} byId={byId} />
      ))}
      <ol className="space-y-3">
        {rows.map((r) => {
          const t = byId.get(r.team)!;
          const saved = day.shark.find((s) => s.team === r.team)?.marks;
          const isOpen = open === r.team;
          return (
            <li key={r.team} className="border-2 border-border bg-card p-4 shadow-hard">
              <button
                type="button"
                className="flex w-full flex-wrap items-center justify-between gap-3 text-left"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : r.team)}
              >
                <span className="flex items-center gap-3">
                  <span className="w-8 text-center font-display text-2xl font-black">
                    {r.place ?? "-"}
                  </span>
                  <TeamTag t={t} />
                </span>
                <span className="font-display text-xl font-black">
                  {r.total === null ? "Not marked" : `${r.total} / ${SHARK_TOTAL}`}
                </span>
              </button>
              {isOpen && (
                <MarkForm
                  key={JSON.stringify(saved ?? null)}
                  d={d}
                  team={t}
                  saved={saved}
                  onDone={() => setOpen(null)}
                />
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function MarkForm({
  d,
  team,
  saved,
  onDone,
}: {
  d: Day;
  team: TeamLite;
  saved?: SharkMarks | undefined;
  onDone: () => void;
}) {
  const [marks, setMarks] = useState<Record<string, string>>(() =>
    Object.fromEntries(SHARK_MARKS.map((m) => [m.key, saved ? String(saved[m.key]) : ""])),
  );
  const nums = Object.fromEntries(
    SHARK_MARKS.map((m) => [m.key, Number(marks[m.key] || 0)]),
  ) as SharkMarks;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await d.act(
      () =>
        d.send(`judge/shark?id=${team.id}`, "PUT", {
          marks: Object.fromEntries(SHARK_MARKS.map((m) => [m.key, Number(marks[m.key])])),
        }),
      `${team.code}: ${sharkTotal(nums)} marks saved.`,
    );
    if (ok) onDone();
  };
  return (
    <form onSubmit={(e) => void save(e)} className="mt-4 space-y-4 border-t-2 border-input pt-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {SHARK_MARKS.map((m) => (
          <label key={m.key} className="block">
            <span className="font-bold">
              {m.title} <span className="font-normal">(out of {m.max})</span>
            </span>
            <span className="block text-sm text-muted-foreground">{m.ask}</span>
            <input
              type="number"
              inputMode="numeric"
              required
              min={0}
              max={m.max}
              step={1}
              className={dayInput}
              value={marks[m.key]}
              onChange={(e) => setMarks((x) => ({ ...x, [m.key]: e.target.value }))}
            />
          </label>
        ))}
      </div>
      <p className="text-lg font-black">
        Total: {sharkTotal(nums)} / {SHARK_TOTAL}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={dayPrimary} disabled={d.busy}>
          Save marks
        </button>
        {saved && (
          <button
            type="button"
            className={dayPlain}
            disabled={d.busy}
            onClick={() => {
              if (!window.confirm(`Delete the marks of ${team.code}?`)) return;
              void d.act(
                () => d.send(`judge/shark?id=${team.id}`, "DELETE"),
                `${team.code}: marks deleted.`,
              );
            }}
          >
            Delete marks
          </button>
        )}
      </div>
    </form>
  );
}

/** Two or more teams with the same total for a prize: the judge taps them in order, best first. */
function TieBox({ d, group, byId }: { d: Day; group: number[]; byId: Map<number, TeamLite> }) {
  const [order, setOrder] = useState<number[]>([]);
  const left = group.filter((id) => !order.includes(id));
  const save = () =>
    void d.act(
      () => d.send("judge/shark/tie", "PUT", { order }),
      "Tie settled. The board is in your order.",
    );
  return (
    <div
      role="alert"
      className="border-2 border-destructive bg-destructive/10 p-4"
      aria-label="Tie for a prize"
    >
      <p className="font-bold">
        These teams have the same marks for a prize. As the judge, decide which goes ahead: tap them
        in order, best first.
      </p>
      <ol className="mt-3 list-decimal space-y-1 pl-6">
        {order.map((id) => (
          <li key={id}>
            <TeamTag t={byId.get(id)} />
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap gap-2">
        {left.map((id) => (
          <button
            key={id}
            type="button"
            className={dayPlain}
            onClick={() => setOrder((o) => [...o, id])}
          >
            {byId.get(id)?.code ?? "Removed team"}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className={dayPrimary}
          disabled={d.busy || left.length > 0}
          onClick={save}
        >
          Save this order
        </button>
        {order.length > 0 && (
          <button type="button" className={dayPlain} onClick={() => setOrder([])}>
            Start again
          </button>
        )}
      </div>
    </div>
  );
}
