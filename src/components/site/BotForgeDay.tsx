// What the Bot Forge referee pages and the Shark Tank judge's page share: the passcode gate (the passcode the
// student coordinators share, BOTFORGE_JUDGE_PASSCODE, or the admin's), and the day's data, read again every
// 15 seconds so two coordinators on two phones see each other's results.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { botForgeApi } from "@/lib/bot-forge";
import type { DayData, TeamLite } from "@/lib/bot-forge-results";
import type { Live } from "@/lib/bot-forge-stage";
import type { ContestSlug } from "@/lib/site";

export const dayInput =
  "mt-1 block w-full border-2 border-border bg-background px-3 py-2 text-base";
export const dayPrimary =
  "border-2 border-border bg-primary px-4 py-2 font-bold text-primary-foreground shadow-hard disabled:opacity-60";
export const dayPlain =
  "border-2 border-border bg-card px-3 py-1.5 text-sm font-bold disabled:opacity-60";

const KEY = "robio-botforge-judge";
/** The referees' passcode as saved in this tab, shared by the referee, judge, screen and control pages. */
export const readPass = () => {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};
export const savePass = (p: string) => {
  try {
    if (p) sessionStorage.setItem(KEY, p);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked: they type it again next time */
  }
};

/** Asks for the passcode, then shows the page with it. The passcode stays in this tab only. */
export function JudgeGate({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children: (pass: string, lock: () => void) => ReactNode;
}) {
  const [pass, setPass] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setPass(readPass()), []);
  const lock = useCallback(() => {
    savePass("");
    setPass("");
  }, []);
  if (pass === null)
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 font-pixel text-sm text-primary">LOADING…</div>
    );
  if (pass) return <>{children(pass, lock)}</>;
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const p = String(new FormData(e.currentTarget).get("passcode") ?? "").trim();
    if (!p) return setError("Type the passcode.");
    setBusy(true);
    setError("");
    try {
      await botForgeApi("judge/check", {}, p, "judge");
      savePass(p);
      setPass(p);
    } catch (err) {
      setError((err as Error).message || "Could not reach the server. Check your internet.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mx-auto max-w-md px-4 py-14">
      <p className="font-pixel text-xs text-primary">{label}</p>
      <h1 className="mt-3 text-4xl font-black">{title}</h1>
      <p className="mt-3 text-muted-foreground">
        For the Bot Forge student coordinators and the judge. Enter the passcode the coordinators
        share. It stays in this tab only, until you close it.
      </p>
      <form
        onSubmit={(e) => void submit(e)}
        className="mt-8 space-y-5 border-2 border-border bg-card p-5 shadow-hard"
      >
        <label className="block">
          <span className="font-bold">Passcode</span>
          <input
            name="passcode"
            type="password"
            autoComplete="current-password"
            className={dayInput}
          />
        </label>
        {error && (
          <p role="alert" className="font-bold text-destructive">
            {error}
          </p>
        )}
        <button type="submit" className={dayPrimary} disabled={busy}>
          {busy ? "Checking..." : "Open"}
        </button>
      </form>
    </section>
  );
}

export type Note = { kind: "ok" | "err"; text: string } | null;

/**
 * The day as the referees' pages read it: what is on the ring and the track now, and how far this phone's clock
 * is from the server's (`skew`), so the referee's stopwatch agrees with the big screen.
 */
export type LiveDay = DayData & { live?: Live; now?: number; skew: number };

/** The day's data, the call to change it, and a note to show after each change. */
export function useDay(pass: string, lock: () => void) {
  const [day, setDay] = useState<LiveDay | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [busy, setBusy] = useState(false);
  const call = useCallback(
    <T,>(path: string, init: RequestInit = {}) => botForgeApi<T>(path, init, pass, "judge"),
    [pass],
  );
  const load = useCallback(async () => {
    try {
      const d = await call<Omit<LiveDay, "skew">>("judge/day");
      setDay({ ...d, skew: d.now ? d.now - Date.now() : 0 });
    } catch (err) {
      const m = (err as Error).message;
      if (/passcode/i.test(m)) lock();
      setNote({ kind: "err", text: m });
    }
  }, [call, lock]);
  useEffect(() => {
    void load();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 15000);
    return () => window.clearInterval(id);
  }, [load]);
  /** Runs a change, then reads the day again. Resolves true when it worked. */
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setNote(null);
    try {
      await fn();
      await load();
      setNote({ kind: "ok", text: ok });
      return true;
    } catch (err) {
      setNote({ kind: "err", text: (err as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = (path: string, method: string, body?: unknown) =>
    call(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { day, note, busy, load, act, send };
}

/** The teams of one contest, and a way to find any team by id. */
export function teamsOf(day: DayData, contest: ContestSlug) {
  const teams = day.teams.filter((t) => t.contest === contest);
  const byId = new Map(day.teams.map((t) => [t.id, t]));
  return { teams, byId };
}

/** A team as the referees see it: its number, then its name. */
export function TeamTag({
  t,
  fallback = "Removed team",
}: {
  t?: TeamLite | undefined;
  fallback?: string;
}) {
  if (!t) return <span className="text-muted-foreground">{fallback}</span>;
  return (
    <span>
      <b className="font-mono">{t.code}</b> <span>{t.name}</span>
    </span>
  );
}

export function NoteLine({ note }: { note: Note }) {
  if (!note) return null;
  return (
    <p
      role={note.kind === "err" ? "alert" : "status"}
      className={`mt-4 border-2 p-3 text-sm font-bold ${note.kind === "err" ? "border-destructive bg-destructive/10" : "border-border bg-secondary"}`}
    >
      {note.text}
    </p>
  );
}

/** The page frame: label, title, and the reload and lock buttons. */
export function DayHead({
  label,
  title,
  onReload,
  onLock,
  children,
}: {
  label: string;
  title: string;
  onReload: () => void;
  onLock: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="font-pixel text-xs text-primary">{label}</p>
        <h1 className="mt-2 text-3xl font-black sm:text-4xl">{title}</h1>
        {children}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={dayPlain} onClick={onReload}>
          Reload
        </button>
        <button type="button" className={dayPlain} onClick={onLock}>
          Lock this tab
        </button>
      </div>
    </div>
  );
}
