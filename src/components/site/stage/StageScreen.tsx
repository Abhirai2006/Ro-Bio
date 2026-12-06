// A Bot Forge stage screen: the passcode (the one the referees share, or the admin's), one click to start the
// sound, then the screen itself. It updates itself from what the referees, the judge and the coordinators enter,
// shows attract mode when nothing is happening, and keeps the last scores up with a small "Reconnecting" if the
// internet drops. ?demo=1 plays a made-up show instead, without the server.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { readPass, savePass } from "@/components/site/BotForgeDay";
import { botForgeApi } from "@/lib/bot-forge";
import { stageView } from "@/lib/bot-forge-stage";
import { contestBySlug, type ContestSlug } from "@/lib/site";
import { StageAttract } from "./StageAttract";
import { StageRace } from "./StageRace";
import { StageReveal } from "./StageReveal";
import { StageShark, type SharkAct } from "./StageShark";
import { StageSumo } from "./StageSumo";
import { Label } from "./parts";
import { unlockSound } from "./stage-sound";
import { useNow, useStage } from "./use-stage";
import "./stage.css";

export function StageScreen({ slug, demo }: { slug: ContestSlug; demo: boolean }) {
  const [pass, setPass] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  useEffect(() => setPass(readPass()), []);
  const lock = useCallback(() => {
    savePass("");
    setPass("");
  }, []);
  const title = contestBySlug(slug)?.title ?? "Bot Forge";

  if (pass === null) return <Frame />;
  if (!demo && !pass)
    return (
      <Frame>
        <Gate title={title} onPass={setPass} />
      </Frame>
    );
  if (!started)
    return (
      <Frame>
        <div className="stg-card stg-start">
          <Label>
            BOT FORGE / {title.toUpperCase()} SCREEN{demo ? " / DEMO" : ""}
          </Label>
          <button
            type="button"
            className="stg-start-btn"
            autoFocus
            onClick={() => {
              unlockSound();
              void document.documentElement.requestFullscreen?.().catch(() => undefined);
              setStarted(true);
            }}
          >
            Click to start
          </button>
          <p>
            One click turns the sound on. Press F11 if the screen is not full. Keep this tab open
            all day.
          </p>
        </div>
      </Frame>
    );
  return <Live slug={slug} demo={demo} pass={pass} lock={lock} />;
}

function Live({
  slug,
  demo,
  pass,
  lock,
}: {
  slug: ContestSlug;
  demo: boolean;
  pass: string;
  lock: () => void;
}) {
  const { data, online, now, refresh } = useStage({ slug, pass, demo, onLocked: lock });
  const t = useNow(now, 200);
  const idle = useIdle();
  useWakeLock();
  const act: SharkAct | null = demo
    ? null
    : async (action, team) => {
        await botForgeApi(
          "judge/live/shark",
          { method: "POST", body: JSON.stringify({ action, team }) },
          pass,
          "judge",
        );
        refresh();
      };
  if (!data)
    return (
      <Frame idle={idle}>
        <div className="stg-card">
          <Label>LOADING</Label>
          <p>{online ? "Getting the day's data..." : "Reconnecting..."}</p>
        </div>
      </Frame>
    );
  const view = stageView(slug, data, t);
  return (
    <Frame idle={idle}>
      {view === "reveal" ? (
        <StageReveal d={data} t={t} />
      ) : view === "attract" ? (
        <StageAttract d={data} now={now} />
      ) : slug === "robo-sumo" ? (
        <StageSumo d={data} t={t} />
      ) : slug === "robo-race" ? (
        <StageRace d={data} t={t} now={now} />
      ) : (
        <StageShark d={data} t={t} act={act} idle={idle} />
      )}
      {!online && <p className="stg-offline">Reconnecting...</p>}
      {demo && <p className="stg-demo">DEMO: made-up teams</p>}
    </Frame>
  );
}

/** The 16:9 frame every screen is drawn in, scaled to fill the screen. */
function Frame({ children, idle = false }: { children?: ReactNode; idle?: boolean }) {
  return (
    <div className="stg" data-idle={idle ? "1" : undefined}>
      <div className="stg-bg" aria-hidden="true" />
      <div className="stg-frame">{children}</div>
    </div>
  );
}

function Gate({ title, onPass }: { title: string; onPass: (p: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const p = String(new FormData(e.currentTarget).get("passcode") ?? "").trim();
    if (!p) return setError("Type the passcode.");
    setBusy(true);
    setError("");
    try {
      await botForgeApi("judge/check", {}, p, "judge");
      savePass(p);
      onPass(p);
    } catch (err) {
      setError((err as Error).message || "Could not reach the server. Check the internet.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="stg-card stg-gate" onSubmit={(e) => void submit(e)}>
      <Label>BOT FORGE / {title.toUpperCase()} SCREEN</Label>
      <h1>Stage screen</h1>
      <p>Type the passcode the coordinators share. It stays in this tab only.</p>
      <input
        name="passcode"
        type="password"
        autoComplete="current-password"
        aria-label="Passcode"
        autoFocus
      />
      {error && (
        <p role="alert" className="stg-gate-err">
          {error}
        </p>
      )}
      <button type="submit" className="stg-start-btn" disabled={busy}>
        {busy ? "Checking..." : "Open"}
      </button>
    </form>
  );
}

/** True once the mouse has not moved for 3 seconds: the pointer and the buttons hide. */
function useIdle() {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let timer = window.setTimeout(() => setIdle(true), 3000);
    const move = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 3000);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("keydown", move);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("keydown", move);
    };
  }, []);
  return idle;
}

/** Keeps the laptop's screen from going to sleep while the stage screen is open. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let live = true;
    const get = async () => {
      try {
        const l = await navigator.wakeLock?.request("screen");
        if (!live) void l?.release();
        else lock = l ?? null;
      } catch {
        /* not allowed here: the laptop's own power settings decide */
      }
    };
    void get();
    const again = () => document.visibilityState === "visible" && void get();
    document.addEventListener("visibilitychange", again);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", again);
      void lock?.release();
    };
  }, []);
}
