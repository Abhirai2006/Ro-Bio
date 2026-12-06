// Small pieces every stage screen shares: the size unit, the white plates for the Design squad's art, team names
// that shrink to fit, a clock that ticks every frame, sound cues that play once, confetti and falling petals.
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import type { TeamLite } from "@/lib/bot-forge-results";
import { sound, type SoundName } from "./stage-sound";

/**
 * Every size on a screen is in `--u`: a 192nd of the width of a 16:9 frame (10 px at 1080p, 20 px at 4K), so the
 * screens look the same at any size.
 */
export const u = (n: number) => `calc(var(--u) * ${n})`;

/** The Design squad's art as drawn (on white), on a white plate with the club's hard shadow. */
export function Plate({
  src,
  w,
  h,
  className = "",
  style,
}: {
  src: string;
  w: number;
  h: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={`stg-plate ${className}`} style={style} aria-hidden="true">
      <img src={src} alt="" width={w} height={h} />
    </div>
  );
}

/** A size that shrinks for long names, so a 40 letter team name still fits where a short one does. */
export const fitSize = (text: string, size: number, room = 14) =>
  u(text.length <= room ? size : Math.max(size * 0.45, (size * room) / text.length));

export function TeamName({
  team,
  size,
  room,
  className = "",
}: {
  team: TeamLite | undefined | null;
  size: number;
  room?: number;
  className?: string;
}) {
  const name = team?.name ?? "A removed team";
  return (
    <span className={`stg-team ${className}`} style={{ fontSize: fitSize(name, size, room) }}>
      {name}
    </span>
  );
}

/** Text that changes every frame, like a stopwatch, without redrawing the page each time. */
export function FrameText({ get, className = "" }: { get: () => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      if (ref.current) {
        const v = get();
        if (ref.current.textContent !== v) ref.current.textContent = v;
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [get]);
  return <span ref={ref} className={className} />;
}

/**
 * Plays a sound once for each new thing that happens (`id`), when it happened (`at`) moments ago. A screen opened
 * after the moment stays quiet, so reloading a screen never replays old sounds.
 */
export function useCue(
  id: string | null,
  at: number | null,
  now: number,
  play: Exclude<SoundName, "drumroll"> | (() => void),
) {
  const done = useRef(new Set<string>());
  useEffect(() => {
    if (!id || at === null || done.current.has(id)) return;
    done.current.add(id);
    if (now - at < 8000) {
      if (typeof play === "function") play();
      else sound[play]();
    }
    // `now` moves on every tick: only a new id matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
}

/** Confetti and petals from an element, once for each new `id`, when it happened moments ago. */
export function useBurst(
  ref: React.RefObject<HTMLElement | null>,
  id: string | null,
  at: number | null,
  now: number,
) {
  const done = useRef(new Set<string>());
  useEffect(() => {
    if (!id || at === null || done.current.has(id)) return;
    done.current.add(id);
    if (now - at > 8000 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let stop: (() => void) | null = null;
    void import("../banner-party").then((m) => {
      if (ref.current) stop = m.celebrate(ref.current);
    });
    return () => stop?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
}

const PETAL_COLORS = ["#ffb7c5", "#ffc8d6", "#ff9fb8", "#ffe4ea", "#f7a1c4"];

/** Cherry blossom petals drifting down across the screen. Gone with reduced motion. */
export function Petals({ count = 26 }: { count?: number }) {
  return (
    <div className="stg-petals" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        // spread evenly, with a fixed jitter, so it looks the same on every render
        const r = (n: number) => ((i * 9301 + n * 49297) % 233280) / 233280;
        return (
          <span
            key={i}
            style={
              {
                left: `${(i / count) * 100 + r(1) * 4}%`,
                "--d": `${11 + r(2) * 9}s`,
                "--l": `${-r(3) * 20}s`,
                "--s": r(4) * 0.8 + 0.6,
                "--x": `${(r(5) - 0.5) * 30}vw`,
                background: PETAL_COLORS[i % PETAL_COLORS.length],
              } as CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

/** A small label in the club's pixel font. */
export function Label({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`stg-label ${className}`}>{children}</p>;
}
