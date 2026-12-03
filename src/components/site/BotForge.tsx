// The pieces the Bot Forge pages share: the prize banner, the register button, the contest cards with the
// poster's robots moving on the blueprint mesh, the day's schedule and the rules.
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Window } from "@/components/site/parts";
import { botForgeApi, registrationState, type RuleSection } from "@/lib/bot-forge";
import {
  botForgeInfo,
  botForgePrizeTotal,
  contacts,
  rupees,
  type Contest,
  type ContestSlug,
} from "@/lib/site";
import "./bot-forge.css";

/** Where registration stands, checked again every 30 seconds, so the button changes at the exact minute. */
export function useRegState() {
  const [state, setState] = useState(() => registrationState());
  useEffect(() => {
    const tick = () => setState(registrationState());
    tick();
    const id = window.setInterval(tick, 30000);
    return () => window.clearInterval(id);
  }, []);
  return state;
}

/** A place on the results page: the team name and its members' names, nothing else. */
export type ResultPlace = { place: number; name: string; members: string[] };
export type Results =
  | { published: false }
  | {
      published: true;
      podiums: { contest: ContestSlug; places: ResultPlace[]; unsettled: boolean }[];
    };

/**
 * The public results, read again every 30 seconds so the page changes the moment the admin publishes. Null
 * while loading or when the server cannot be reached.
 */
export function useResults() {
  const [results, setResults] = useState<Results | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      botForgeApi<Results>("results")
        .then((r) => live && setResults(r))
        .catch(() => undefined);
    void load();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 30000);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, []);
  return results;
}

type Count = {
  students: number;
  teams: number;
  byContest: Record<ContestSlug, { students: number; teams: number }>;
};

/**
 * How many students and teams have registered so far, live from the server, for every event and in all.
 * Numbers only, never anyone's details. Shows nothing until the first team registers.
 */
export function ParticipantCount({ className = "" }: { className?: string }) {
  const [n, setN] = useState<Count | null>(null);
  useEffect(() => {
    let live = true;
    botForgeApi<Count>("count")
      .then((r) => live && setN(r))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!n || !n.students) return null;
  return (
    <p
      className={`inline-block border-2 border-border bg-card px-3 py-2 shadow-hard ${className}`}
      aria-live="polite"
    >
      <b className="font-display text-xl">{n.students} students</b> in{" "}
      <b className="font-display text-xl">{n.teams} teams</b> have registered so far:{" "}
      <span className="text-sm text-muted-foreground">
        {botForgeInfo.contests
          .map((c) => `${c.title} ${n.byContest[c.slug]?.students ?? 0}`)
          .join(", ")}
        .
      </span>
    </p>
  );
}

/** A button to the results page, shown only once the admin publishes them. */
export function ResultsButton() {
  const results = useResults();
  if (!results?.published) return null;
  return (
    <Link to="/events/bot-forge/results" className={bigBtn}>
      See the results
    </Link>
  );
}

export const bigBtn =
  "inline-block border-2 border-border bg-primary px-6 py-3 font-bold text-primary-foreground shadow-hard transition-transform hover:-translate-y-0.5";
export const plainBtn =
  "inline-block border-2 border-border bg-card px-6 py-3 font-bold shadow-hard transition-transform hover:-translate-y-0.5";

/** The register button. Before registration opens it says when; after it closes it says so. */
export function RegisterButton({ contest }: { contest?: ContestSlug }) {
  const state = useRegState();
  const label =
    state === "open"
      ? "Register your team"
      : state === "coming-soon"
        ? `Registration opens ${botForgeInfo.opensLabel}`
        : "Registration is closed";
  return (
    <Link
      to="/events/bot-forge/register"
      search={contest ? { contest } : {}}
      className={state === "open" ? bigBtn : plainBtn}
    >
      {label}
    </Link>
  );
}

/** Two prize chips: first and second place. */
export function PrizePair({ c, dark = false }: { c: Contest; dark?: boolean }) {
  const chip = `border-2 px-3 py-2 ${dark ? "border-paper/70" : "border-border"}`;
  return (
    <div className="flex flex-wrap gap-2">
      <span className={`${chip} ${dark ? "bg-lilac text-ink" : "bg-lens text-ink"}`}>
        <span className="block font-pixel text-[9px]">1ST PRIZE</span>
        <span className="font-display text-2xl font-black">{rupees(c.prizes[0])}</span>
      </span>
      <span className={`${chip} ${dark ? "bg-paper text-ink" : "bg-card"}`}>
        <span className="block font-pixel text-[9px]">2ND PRIZE</span>
        <span className="font-display text-2xl font-black">{rupees(c.prizes[1])}</span>
      </span>
    </div>
  );
}

/** The cash prize banner: the total, then first and second for every contest. The page's main message. */
export function PrizeBanner() {
  return (
    // Room above the banner for the robot, so he never covers the text above it.
    <div className="relative pt-[78px] sm:pt-[96px] md:pt-[120px]">
      {/*
        The poster's robot, arms out. He sits behind the banner and pops up from behind its top edge, until his
        whole jacket shows above it.
      */}
      <img
        src={botForgeInfo.art.heroBot}
        alt=""
        width={296}
        height={154}
        className="bf-presenter pointer-events-none absolute right-3 top-0 z-0 w-36 sm:w-44 md:right-6 md:w-56"
      />
      <section
        className="relative z-10 border-2 border-border bg-ink p-5 text-paper shadow-hard-violet md:p-8"
        aria-labelledby="prizes"
      >
        <p className="font-pixel text-[11px] text-lens">BOT FORGE CASH PRIZES</p>
        <h2 id="prizes" className="mt-2 font-display font-black leading-none">
          <span className="bf-glow block text-6xl text-lilac sm:text-7xl md:text-8xl">
            {rupees(botForgePrizeTotal)}
          </span>
          <span className="mt-3 block text-2xl md:text-3xl">in cash prizes to win</span>
        </h2>
        <p className="mt-4 inline-block border-2 border-dashed border-lens px-3 py-2 font-bold">
          Every participant gets {botForgeInfo.forEveryone}.
        </p>
        <ul className="mt-6 grid gap-4 md:grid-cols-3">
          {botForgeInfo.contests.map((c) => (
            <li key={c.slug} className="border-2 border-paper/40 p-4">
              <Link
                to="/events/bot-forge/$contest"
                params={{ contest: c.slug }}
                className="font-display text-xl font-black underline decoration-lilac underline-offset-4"
              >
                {c.title}
              </Link>
              <div className="mt-3">
                <PrizePair c={c} dark />
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** The yellow "these rules are a draft" box. */
export function DraftNote() {
  if (!botForgeInfo.rulesDraft) return null;
  return (
    <p
      role="note"
      className="border-2 border-dashed border-border bg-[#fff3c4] p-4 font-bold text-ink"
    >
      <span className="font-pixel text-[11px]">DRAFT RULES</span>
      <span className="mt-1 block font-normal">
        These rules are a draft and may change before Bot Forge. The final rules will go up on this
        page.
      </span>
    </p>
  );
}

/**
 * The scene from an event's banner (the kart track, or the two sumo robots at the ring), on white as drawn,
 * with a slow drift so the card feels alive.
 */
export function SceneArt({ slug, className = "" }: { slug: ContestSlug; className?: string }) {
  const sc = botForgeInfo.art.scenes[slug];
  if (!sc) return null;
  return (
    <div className={`relative overflow-hidden bg-white ${className}`} aria-hidden="true">
      <img
        src={sc.src}
        alt=""
        width={sc.w}
        height={sc.h}
        loading="lazy"
        className="bf-scene absolute inset-[4%] h-[92%] w-[92%] object-contain"
      />
    </div>
  );
}

/**
 * The poster's two line-art mechs, peeking in from the top corners of a section, as on the poster. They hover
 * slowly while a scanner glow runs along their lines. Put inside a section that is `relative overflow-hidden`.
 */
export function MechCorners() {
  const mech = (src: string, side: "left" | "right", w: number, h: number) => (
    <div className={`bf-mech bf-mech-${side}`} aria-hidden="true">
      <img src={src} alt="" width={w} height={h} />
      <span className="bf-mech-scan" style={{ "--mech": `url(${src})` } as React.CSSProperties} />
    </div>
  );
  return (
    <>
      {mech(botForgeInfo.art.mechLeft, "left", 399, 581)}
      {mech(botForgeInfo.art.mechRight, "right", 294, 495)}
    </>
  );
}

/** Shark Tank's card: the Design squad's judges at their desk, saying "I'm out". */
export function PitchArt({ className = "" }: { className?: string }) {
  return (
    <div className={`bf-mesh ${className}`} aria-hidden="true">
      <img
        src={botForgeInfo.art.judges}
        alt=""
        width={900}
        height={713}
        loading="lazy"
        className="bf-judges absolute inset-x-[6%] inset-y-[7%] h-[86%] w-[88%] object-contain"
      />
    </div>
  );
}

/** The art for an event: the scene from its banner, or the judges' desk for Shark Tank. */
export function ContestArt({ slug, className = "" }: { slug: ContestSlug; className?: string }) {
  if (botForgeInfo.art.scenes[slug]) return <SceneArt slug={slug} className={className} />;
  return <PitchArt className={className} />;
}

/** The three contests, each with its prizes, team size and moving art. */
export function ContestCards() {
  return (
    <ul className="grid gap-6 md:grid-cols-3">
      {botForgeInfo.contests.map((c) => (
        <li key={c.slug}>
          <div
            data-robo-perch
            className="flex h-full flex-col border-2 border-border bg-card shadow-hard"
          >
            <div className="flex items-center justify-between border-b-2 border-border bg-secondary px-2 py-1">
              <span className="font-pixel text-[10px] tracking-wider">EVENT</span>
              <span className="font-pixel text-[10px]">
                TEAMS OF {c.team[0]} TO {c.team[1]}
              </span>
            </div>
            <ContestArt slug={c.slug} className="aspect-[16/9] border-b-2 border-border" />
            <div className="flex flex-1 flex-col p-4">
              <h3>
                <ContestTitle slug={c.slug} className="h-24" />
              </h3>
              <p className="mt-1 text-muted-foreground">{c.pitch}</p>
              <div className="mt-4">
                <PrizePair c={c} />
              </div>
              {c.kits > 0 && (
                <p className="mt-3 text-sm">
                  {c.kits} club kits (the inner working frame) for the first {c.kits} teams that
                  ask. Every team builds its own shell.
                </p>
              )}
              <Link
                to="/events/bot-forge/$contest"
                params={{ contest: c.slug }}
                className="mt-auto pt-4 font-bold text-primary underline underline-offset-4"
              >
                {c.title} rules
              </Link>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The day, from the inauguration to the prizes. */
export function Schedule() {
  return (
    <ol className="border-2 border-border bg-card shadow-hard">
      {botForgeInfo.schedule.map((s, i) => (
        <li
          key={s.what}
          className={`grid gap-1 p-4 sm:grid-cols-[11rem_1fr] sm:gap-4 ${i ? "border-t-2 border-border" : ""}`}
        >
          <span className="font-mono font-bold text-primary">{s.time}</span>
          <span>{s.what}.</span>
        </li>
      ))}
    </ol>
  );
}

export function RuleBlock({ sections }: { sections: RuleSection[] }) {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      {sections.map((s) => (
        <Window key={s.title} tag="RULES" title={s.title}>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            {s.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Window>
      ))}
    </div>
  );
}

export function Coordinators() {
  return (
    <div className="border-2 border-border bg-card p-5 shadow-hard">
      <p className="font-pixel text-[11px] text-primary">QUESTIONS? CALL A COORDINATOR</p>
      <ul className="mt-3 space-y-3">
        {contacts.map((c) => (
          <li key={c.name} className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span>
              <span className="font-bold">{c.name}</span>{" "}
              <span className="text-sm text-muted-foreground">({c.role})</span>
            </span>
            <a href={`tel:+91${c.phone}`} className="font-mono text-primary underline">
              {c.phone}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SectionHead({
  label,
  id,
  children,
}: {
  label: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <>
      <p className="font-pixel text-xs text-primary">{label}</p>
      <h2 id={id} className="mt-2 text-3xl font-black md:text-4xl">
        {children}
      </h2>
    </>
  );
}

/**
 * An event's title as the Design squad drew it, on a white plate so it looks the same in light and dark mode.
 * Put it inside the heading: the picture's alt text is the event's name, so the heading still reads "Robo Sumo".
 */
export function ContestTitle({ slug, className = "" }: { slug: ContestSlug; className?: string }) {
  const t = botForgeInfo.art.titles[slug];
  const name = botForgeInfo.contests.find((c) => c.slug === slug)?.title ?? "";
  return (
    <span className={`inline-block border-2 border-border bg-white p-2 shadow-hard ${className}`}>
      <img src={t.src} alt={name} width={t.w} height={t.h} className="block h-full w-auto" />
    </span>
  );
}

/** One banner to hang: its picture and what it shows, for screen readers. */
export type Hanging = { src: string; w: number; h: number; alt: string };

/** The main Bot Forge banner, then every event banner the Design squad has sent so far. */
export const allBanners = (): Hanging[] => [
  botForgeInfo.art.banner,
  ...botForgeInfo.contests.flatMap((c) => {
    const b = botForgeInfo.art.eventBanners[c.slug];
    return b ? [b] : [];
  }),
];

/**
 * A banner drop, as at a real inauguration: one banner or a row of them, each rolled up under its rod and tied
 * with a ribbon. Once the page has scrolled the rods well into view, the ribbons snap together, every roll falls
 * and unrolls its banner, two poppers at the ends blast confetti and petals rain down (banner-party.ts), and
 * each banner lands with its own swing. A small button drops them again. With reduced motion they are simply
 * hung, fully down, with no party.
 */
export function BannerDrop({
  banners,
  className = "",
}: {
  banners: Hanging[];
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"rolled" | "falling" | "down">("rolled");
  const [round, setRound] = useState(0);
  const [still, setStill] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStill(true);
      setState("down");
      el.style.setProperty("--drop", "1");
      return;
    }
    el.style.setProperty("--drop", "0");
    setState("rolled");
    let frame = 0;
    let timer = 0;
    let stopParty: (() => void) | null = null;
    let started = false;
    const fall = () => {
      setState("falling");
      // The party lives in its own small file, loaded only when the banners drop.
      void import("./banner-party").then((m) => {
        if (ref.current) stopParty = m.celebrate(ref.current);
      });
      const t0 = performance.now();
      // They fall like a weight: the distance grows with the square of the time.
      const T = 1300;
      const tick = (now: number) => {
        const t = Math.min(1, (now - t0) / T);
        el.style.setProperty("--drop", (t * t).toFixed(4));
        if (t < 1) frame = requestAnimationFrame(tick);
        else setState("down");
      };
      frame = requestAnimationFrame(tick);
    };
    const look = () => {
      if (started) return;
      const top = el.getBoundingClientRect().top;
      // The rods are well in view: snap the ribbons a moment later.
      if (top < window.innerHeight * 0.6 && top > -40) {
        started = true;
        window.removeEventListener("scroll", look);
        timer = window.setTimeout(fall, 350);
      }
    };
    if (round > 0) {
      // Dropping them again: bring the rods back into view, then let go.
      started = true;
      window.scrollTo({
        top: el.getBoundingClientRect().top + window.scrollY - 110,
        behavior: "smooth",
      });
      timer = window.setTimeout(fall, 750);
    } else {
      look();
      window.addEventListener("scroll", look, { passive: true });
    }
    return () => {
      window.removeEventListener("scroll", look);
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      stopParty?.();
    };
  }, [round]);
  return (
    <div className={className}>
      <div ref={ref} className="bf-drops" data-state={state}>
        <div className="bf-popper bf-popper-left" aria-hidden="true" />
        <div className="bf-popper bf-popper-right" aria-hidden="true" />
        <div className={banners.length > 1 ? "bf-drop-row" : ""}>
          {banners.map((b, i) => (
            <figure
              key={b.src}
              className="bf-drop"
              style={{ "--dir": i % 2 ? -1 : 1, "--late": `${i * 70}ms` } as React.CSSProperties}
            >
              <div className="bf-drop-rod" aria-hidden="true" />
              <div className="bf-drop-ribbon" aria-hidden="true" />
              <div className="bf-drop-curl" aria-hidden="true" />
              <div className="bf-drop-roll" aria-hidden="true" />
              <div className="bf-drop-cloth">
                <img src={b.src} alt={b.alt} width={b.w} height={b.h} loading="lazy" />
              </div>
            </figure>
          ))}
        </div>
      </div>
      {!still && state === "down" && (
        <button
          type="button"
          className="bf-drop-again border-2 border-border bg-card px-3 py-1.5 text-sm font-bold shadow-hard"
          onClick={() => {
            setState("rolled");
            setRound((n) => n + 1);
          }}
        >
          {banners.length > 1 ? "Drop the banners again" : "Drop the banner again"}
        </button>
      )}
    </div>
  );
}

/** The club mascot sticker. Decoration only: the RO-BIO logo stays the uploaded one. */
export function Mascot({ className = "" }: { className?: string }) {
  const m = botForgeInfo.art.mascot;
  return (
    <img
      src={m.src}
      alt=""
      width={m.w}
      height={m.h}
      loading="lazy"
      className={`pointer-events-none h-auto select-none ${className}`}
    />
  );
}
