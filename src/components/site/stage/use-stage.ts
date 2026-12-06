// The stage screens' data: read from /api/bot-forge/judge/screen every few seconds, with the server's clock, so
// every screen and phone runs its clocks from the same moment. If the internet drops, the last data stays on
// screen and `online` turns false until a read works again. In demo mode it comes from stage-demo.ts instead.
import { useCallback, useEffect, useRef, useState } from "react";
import { isLive, type StageData } from "@/lib/bot-forge-stage";
import { botForge, type ContestSlug } from "@/lib/site";
import { demoData } from "./stage-demo";

/** How often to read: every 1.5 s while something is happening, every 4 s otherwise, every 10 s away from the day. */
function waitMs(slug: ContestSlug | null, d: StageData | null, now: number) {
  if (!d) return 3000;
  if (slug === null) return 3000;
  const day = botForge.date ? Date.parse(`${botForge.date}T12:00:00+05:30`) : now;
  if (Math.abs(now - day) > 36 * 3600000) return 10000;
  if (d.reveal || isLive(slug, d, now)) return 1500;
  return 4000;
}

export function useStage({
  slug,
  pass,
  demo,
  onLocked,
}: {
  /** The screen's event, or null for the coordinators' control page, which reads every 3 seconds. */
  slug: ContestSlug | null;
  pass: string;
  demo: boolean;
  onLocked: () => void;
}) {
  const [data, setData] = useState<StageData | null>(null);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState("");
  const offset = useRef(0);
  const best = useRef(Infinity);
  const lastOk = useRef(0);
  const wake = useRef<() => void>(() => undefined);

  /** The server's clock now. */
  const now = useCallback(() => Date.now() + offset.current, []);

  useEffect(() => {
    if (!demo) return;
    const base = Date.now();
    const tick = () => setData(demoData(slug ?? "robo-sumo", base, Date.now() - base));
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [demo, slug]);

  useEffect(() => {
    if (demo || !pass) return;
    let live = true;
    let timer = 0;
    const read = async () => {
      window.clearTimeout(timer);
      // The control page on a phone stops reading while the phone is locked or on another app.
      if (slug === null && document.visibilityState !== "visible") {
        timer = window.setTimeout(() => void read(), 3000);
        return;
      }
      const t0 = Date.now();
      let next: StageData | null = null;
      try {
        const res = await fetch("/api/bot-forge/judge/screen", {
          headers: { "x-judge-passcode": pass },
          cache: "no-store",
        });
        const body = (await res.json().catch(() => ({}))) as StageData & { error?: string };
        if (!live) return;
        if (res.status === 401) {
          onLocked();
          return;
        }
        if (!res.ok) throw new Error(body.error ?? `The server said ${res.status}.`);
        const t1 = Date.now();
        // The answer was made about halfway through the round trip. Keep the estimate from the quickest one.
        const rtt = t1 - t0;
        if (rtt <= best.current * 1.5 || t1 - lastOk.current > 60000) {
          best.current = Math.min(best.current, rtt);
          offset.current = body.now - (t0 + t1) / 2;
        }
        lastOk.current = t1;
        next = body;
        setData(body);
        setOnline(true);
        setError("");
      } catch (err) {
        if (!live) return;
        setError((err as Error).message);
        if (Date.now() - lastOk.current > 8000) setOnline(false);
      }
      if (!live) return;
      const wait = next ? waitMs(slug, next, Date.now() + offset.current) : 2500;
      timer = window.setTimeout(() => void read(), wait);
    };
    wake.current = () => void read();
    void read();
    const onShow = () => document.visibilityState === "visible" && void read();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      live = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [demo, pass, slug, onLocked]);

  /** Read again now, after a change. */
  const refresh = useCallback(() => wake.current(), []);

  return { data, online, error, now, refresh };
}

/** The server's time, again every `ms` milliseconds, for everything that moves with the clock. */
export function useNow(now: () => number, ms = 250) {
  const [t, setT] = useState(now);
  useEffect(() => {
    const id = window.setInterval(() => setT(now()), ms);
    return () => window.clearInterval(id);
  }, [now, ms]);
  return t;
}
