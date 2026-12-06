import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  DayHead,
  JudgeGate,
  NoteLine,
  dayPlain,
  dayPrimary,
  type Note,
} from "@/components/site/BotForgeDay";
import { useNow, useStage } from "@/components/site/stage/use-stage";
import { botForgeApi } from "@/lib/bot-forge";
import {
  SCREENS,
  SCREEN_MODES,
  fmtClock,
  raceRunning,
  sharkLeft,
  sharkTeams,
  stageView,
  sumoMatch,
  type ScreenMode,
  type StageData,
} from "@/lib/bot-forge-stage";
import { contestBySlug, type ContestSlug } from "@/lib/site";

// The coordinators' control page for the stage screens, on a phone: what each screen shows now, Auto, Attract or
// Live for each, a link to open each screen, and the Shark Tank clock with its team picker and the 3D shark switch.
export const Route = createFileRoute("/events/bot-forge/screens")({
  head: () => ({
    meta: [
      { title: "Bot Forge stage screens | RO-BIO" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ScreensPage,
});

function ScreensPage() {
  return (
    <JudgeGate label="BOT FORGE / STAGE SCREENS" title="Stage screens">
      {(pass, lock) => <Screens pass={pass} lock={lock} />}
    </JudgeGate>
  );
}

const MODE_TEXT: Record<ScreenMode, { label: string; what: string }> = {
  auto: { label: "Auto", what: "Attract mode whenever nothing is happening on this event." },
  attract: { label: "Attract", what: "Banners, prizes and schedule, whatever is happening." },
  live: { label: "Live", what: "The event's live screen, even when nothing is happening." },
};

const VIEW_TEXT = { reveal: "Prize reveal", live: "Live event", attract: "Attract mode" };

function Screens({ pass, lock }: { pass: string; lock: () => void }) {
  const { data, online, error, now, refresh } = useStage({
    slug: null,
    pass,
    demo: false,
    onLocked: lock,
  });
  const t = useNow(now, 500);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const act = async (path: string, method: string, body: unknown, ok: string) => {
    setBusy(true);
    setNote(null);
    try {
      await botForgeApi(path, { method, body: JSON.stringify(body) }, pass, "judge");
      refresh();
      setNote({ kind: "ok", text: ok });
    } catch (err) {
      setNote({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mx-auto max-w-5xl px-4 py-10">
      <DayHead
        label="BOT FORGE / STAGE SCREENS"
        title="Stage screens"
        onReload={refresh}
        onLock={lock}
      >
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Open each screen once on its laptop and click to start. They update themselves. Here you
          can hold a screen on attract mode or on the live event. The prize reveal is run from the
          admin page and takes over every screen.
        </p>
      </DayHead>
      {!online && (
        <p
          role="alert"
          className="mt-4 border-2 border-destructive bg-destructive/10 p-3 text-sm font-bold"
        >
          Reconnecting... {error}
        </p>
      )}
      <NoteLine note={note} />
      {!data ? (
        <p className="mt-8 font-pixel text-sm text-primary">LOADING...</p>
      ) : (
        <>
          {data.reveal && (
            <p className="mt-6 border-2 border-border bg-secondary p-3 font-bold">
              The prize reveal for {contestBySlug(data.reveal.contest)?.title} is on every screen.
              The admin ends it from the admin page.
            </p>
          )}
          <div className="mt-6 grid gap-5 md:grid-cols-3">
            {SCREENS.map((slug) => (
              <ScreenCard
                key={slug}
                slug={slug}
                d={data}
                t={t}
                busy={busy}
                setMode={(mode) =>
                  void act(
                    "judge/screen/mode",
                    "PUT",
                    { screen: slug, mode },
                    `${contestBySlug(slug)?.title} screen: ${MODE_TEXT[mode].label}.`,
                  )
                }
              />
            ))}
          </div>
          <SharkBox
            d={data}
            t={t}
            busy={busy}
            send={(action, team) =>
              void act("judge/live/shark", "POST", { action, team }, "Shark Tank clock updated.")
            }
            set3d={(on) =>
              void act(
                "judge/screen/mode",
                "PUT",
                { shark3d: on },
                on
                  ? "The 3D shark is on."
                  : "The 3D shark is off: the Shark Tank art shows instead.",
              )
            }
          />
        </>
      )}
    </section>
  );
}

function ScreenCard({
  slug,
  d,
  t,
  busy,
  setMode,
}: {
  slug: ContestSlug;
  d: StageData;
  t: number;
  busy: boolean;
  setMode: (m: ScreenMode) => void;
}) {
  const title = contestBySlug(slug)?.title ?? slug;
  const mode = d.modes[slug] ?? "auto";
  const view = stageView(slug, d, t);
  const name = (id: number | null | "bye") =>
    typeof id === "number" ? (d.teams.find((x) => x.id === id)?.name ?? "Removed team") : "?";
  let happening = "Nothing on right now.";
  if (slug === "robo-sumo" && d.live.sumo) {
    const m = sumoMatch(d.sumo, d.live.sumo.key);
    happening = m
      ? `${d.live.sumo.endedAt ? "Just ended" : "On the ring"}: ${name(m.a)} vs ${name(m.b)}`
      : happening;
  } else if (slug === "robo-race" && d.live.race) {
    const r = d.live.race;
    happening = `${raceRunning(r) ? "On the track" : r.savedAt ? "Just saved" : "Stopped"}: ${name(r.team)}, run ${r.run}`;
  } else if (slug === "shark-tank" && d.live.shark.team !== null) {
    happening = `Pitching: ${name(d.live.shark.team)}`;
  }
  return (
    <article className="border-2 border-border bg-card p-4 shadow-hard">
      <p className="font-pixel text-xs text-primary">
        {slug === "shark-tank" ? "LAPTOP" : "BIG SCREEN"}
      </p>
      <h2 className="mt-1 text-2xl font-black">{title}</h2>
      <p className="mt-2 text-sm">
        Showing now: <b>{VIEW_TEXT[view]}</b>
      </p>
      <p className="mt-1 text-sm text-muted-foreground">{happening}</p>
      <div className="mt-4 grid grid-cols-3 gap-2" role="group" aria-label={`${title} screen mode`}>
        {SCREEN_MODES.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            disabled={busy}
            onClick={() => mode !== m && setMode(m)}
            className={mode === m ? dayPrimary.replace("px-4", "px-2") : dayPlain}
          >
            {MODE_TEXT[m].label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{MODE_TEXT[mode].what}</p>
      <Link
        to="/events/bot-forge/screen/$contest"
        params={{ contest: slug }}
        target="_blank"
        className="mt-4 inline-block text-sm font-bold text-primary underline"
      >
        Open the {title} screen
      </Link>
    </article>
  );
}

function SharkBox({
  d,
  t,
  busy,
  send,
  set3d,
}: {
  d: StageData;
  t: number;
  busy: boolean;
  send: (action: string, team?: number) => void;
  set3d: (on: boolean) => void;
}) {
  const s = d.live.shark;
  const teams = sharkTeams(d.teams);
  const left = sharkLeft(s, t);
  const running = s.endsAt !== null;
  return (
    <section className="mt-8 border-2 border-border bg-card p-4 shadow-hard">
      <p className="font-pixel text-xs text-primary">SHARK TANK CLOCK</p>
      <h2 className="mt-1 text-2xl font-black">Shark Tank laptop</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        The same buttons are on the laptop when the mouse moves. Teams pitch in team number order.
        The clock stops at 0:00 and the laptop buzzes.
      </p>
      <div className="mt-4 flex flex-wrap items-end gap-4">
        <label className="block">
          <span className="text-sm font-bold">Team pitching</span>
          <select
            className="mt-1 block border-2 border-border bg-background px-3 py-2 text-base"
            value={s.team ?? ""}
            disabled={busy}
            onChange={(e) => e.target.value && send("team", Number(e.target.value))}
          >
            <option value="">Nobody yet</option>
            {teams.map((x) => (
              <option key={x.id} value={x.id}>
                {x.code} {x.name}
              </option>
            ))}
          </select>
        </label>
        <p className="font-mono text-4xl font-black" aria-live="polite">
          {s.team === null ? "-:--" : fmtClock(left)}
        </p>
        <p className="text-sm font-bold">
          {s.team === null
            ? "No team up"
            : s.phase === "ready"
              ? "Ready to pitch"
              : `${s.phase === "pitch" ? "Pitch" : "Questions"}${running ? "" : left > 0 ? ", paused" : ", time up"}`}
        </p>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={dayPrimary}
          disabled={busy || s.team === null}
          onClick={() => send("pitch")}
        >
          Start pitch
        </button>
        <button
          type="button"
          className={dayPrimary}
          disabled={busy || s.team === null}
          onClick={() => send("questions")}
        >
          Start questions
        </button>
        {running ? (
          <button type="button" className={dayPlain} disabled={busy} onClick={() => send("pause")}>
            Pause
          </button>
        ) : (
          <button
            type="button"
            className={dayPlain}
            disabled={busy || s.phase === "ready" || !s.left}
            onClick={() => send("resume")}
          >
            Go on
          </button>
        )}
        <button
          type="button"
          className={dayPlain}
          disabled={busy || teams.length === 0}
          onClick={() => send("next")}
        >
          Next team
        </button>
      </div>
      <label className="mt-5 flex items-center gap-3 text-sm font-bold">
        <input
          type="checkbox"
          checked={d.shark3d}
          disabled={busy}
          onChange={(e) => set3d(e.target.checked)}
          className="size-5"
        />
        3D shark behind the clock (turn off if the laptop struggles)
      </label>
    </section>
  );
}
