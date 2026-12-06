// Attract mode on the big screens, whenever nothing is happening on that screen's event: the four Bot Forge
// banners drop on a loop, then the cash prizes, the day's schedule with a countdown, the live count of who is
// taking part, and (only once the admin publishes the results) a QR code to the results page.
import qrcode from "qrcode-generator";
import { useCallback, useEffect, useMemo, useState } from "react";
import logo from "@/assets/robio-logo.jpg";
import { allBanners, BannerDrop } from "@/components/site/BotForge";
import { fmtCountdown, nextOnSchedule, type StageData } from "@/lib/bot-forge-stage";
import { botForge, botForgeInfo, botForgePrizeTotal, rupees, site } from "@/lib/site";
import { FrameText, Label, Plate, u } from "./parts";
import { sound } from "./stage-sound";

type Slide = "banners" | "prize" | "schedule" | "count" | "qr";
const LENGTH: Record<Slide, number> = { banners: 16, prize: 13, schedule: 12, count: 11, qr: 13 };

export function StageAttract({ d, now }: { d: StageData; now: () => number }) {
  const slides: Slide[] = d.published
    ? ["banners", "prize", "schedule", "count", "qr"]
    : ["banners", "prize", "schedule", "count"];
  const [step, setStep] = useState(0);
  const slide = slides[step % slides.length]!;
  useEffect(() => {
    const id = window.setTimeout(() => setStep((n) => n + 1), LENGTH[slide] * 1000);
    return () => window.clearTimeout(id);
  }, [step, slide]);

  return (
    <div className="stg-view stg-attract">
      <div className="stg-slide" key={step}>
        {slide === "banners" && <Banners />}
        {slide === "prize" && <Prizes />}
        {slide === "schedule" && <Schedule now={now} />}
        {slide === "count" && <Count d={d} />}
        {slide === "qr" && <ResultsQr />}
      </div>
      <Footer d={d} now={now} />
    </div>
  );
}

function Banners() {
  useEffect(() => {
    // the poppers go off as the banners fall
    const id = window.setTimeout(() => sound.pop(), 450);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div className="stg-banners">
      <BannerDrop banners={allBanners()} />
    </div>
  );
}

/** The cash prizes: the total counts up under the poster's robot, and each event's prizes slide in. */
function Prizes() {
  const start = useMemo(() => performance.now(), []);
  const count = useCallback(() => {
    const p = Math.min(1, (performance.now() - start) / 2200);
    return rupees(Math.round(botForgePrizeTotal * (1 - Math.pow(1 - p, 3))));
  }, [start]);
  return (
    <div className="stg-prize">
      <div className="stg-rays" aria-hidden="true" />
      <div className="stg-prize-main">
        <img
          src={botForgeInfo.art.heroBot}
          alt=""
          width={296}
          height={154}
          className="stg-prize-bot"
        />
        <div className="stg-prize-box">
          <Label>BOT FORGE CASH PRIZES</Label>
          <p className="stg-prize-total">
            <FrameText get={count} />
          </p>
          <p className="stg-prize-sub">IN CASH PRIZES TO WIN</p>
          <p className="stg-prize-every">Every participant gets {botForgeInfo.forEveryone}.</p>
        </div>
      </div>
      <ul className="stg-prize-cards">
        {botForgeInfo.contests.map((c, i) => {
          const t = botForgeInfo.art.titles[c.slug];
          return (
            <li key={c.slug} style={{ animationDelay: `${0.5 + i * 0.35}s` }}>
              <Plate src={t.src} w={t.w} h={t.h} className="stg-prize-title" />
              <div className="stg-prize-chips">
                <span data-place="1">
                  <small>1ST</small>
                  {rupees(c.prizes[0])}
                </span>
                <span data-place="2">
                  <small>2ND</small>
                  {rupees(c.prizes[1])}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Schedule({ now }: { now: () => number }) {
  const next = nextOnSchedule(now());
  const get = useCallback(() => {
    const n = nextOnSchedule(now());
    return n ? fmtCountdown(n.at - now()) : "";
  }, [now]);
  const at = (hm?: string) =>
    hm && botForge.date ? Date.parse(`${botForge.date}T${hm}:00+05:30`) : null;
  return (
    <div className="stg-sched">
      <div className="stg-sched-next">
        {next ? (
          <>
            <Label>NEXT UP</Label>
            <p className="stg-sched-what">{next.short}</p>
            <p className="stg-sched-at">at {next.time}</p>
            <FrameText get={get} className="stg-sched-count" />
          </>
        ) : (
          <>
            <Label>BOT FORGE</Label>
            <p className="stg-sched-what">Thank you for coming!</p>
          </>
        )}
        <img src={botForgeInfo.art.mascot.src} alt="" className="stg-sched-mascot" />
      </div>
      <ol className="stg-sched-list">
        {botForgeInfo.schedule.map((s) => {
          const when = at(s.at);
          const state =
            next && when === next.at ? "next" : when !== null && when <= now() ? "done" : "";
          return (
            <li key={s.what} data-state={state || undefined}>
              <span className="stg-sched-time">{s.time}</span>
              <span>{s.what}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Count({ d }: { d: StageData }) {
  const art = (slug: string) =>
    slug === "shark-tank"
      ? { src: botForgeInfo.art.judges, w: 900, h: 713 }
      : botForgeInfo.art.scenes[slug as "robo-sumo"]!;
  return (
    <div className="stg-count-slide">
      <Label>TAKING PART TODAY</Label>
      <p className="stg-count-big">
        <b>{d.count.students}</b> students <span>in</span> <b>{d.count.teams}</b> teams
      </p>
      <ul className="stg-count-events">
        {botForgeInfo.contests.map((c, i) => {
          const a = art(c.slug);
          const n = d.teams.filter((x) => x.contest === c.slug).length;
          return (
            <li key={c.slug} style={{ animationDelay: `${0.3 + i * 0.3}s` }}>
              <Plate src={a.src} w={a.w} h={a.h} className="stg-count-art" />
              <p>
                <b>{n}</b> {n === 1 ? "team" : "teams"}
              </p>
              <span>{c.title}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const RESULTS_PATH = "/events/bot-forge/results";

function ResultsQr() {
  const path = useMemo(() => {
    const q = qrcode(0, "M");
    q.addData(`${site.url}${RESULTS_PATH}`, "Byte");
    q.make();
    const n = q.getModuleCount();
    let p = "";
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) if (q.isDark(r, c)) p += `M${c} ${r}h1v1h-1z`;
    return { p, n };
  }, []);
  return (
    <div className="stg-qr">
      <div className="stg-qr-code">
        <svg
          viewBox={`-2 -2 ${path.n + 4} ${path.n + 4}`}
          role="img"
          aria-label="QR code to the results page"
        >
          <path d={path.p} fill="#201e2d" />
        </svg>
      </div>
      <div className="stg-qr-text">
        <Label>THE RESULTS ARE OUT</Label>
        <p className="stg-qr-big">Scan for the results</p>
        <p className="stg-qr-url">
          {site.url.replace(/^https?:\/\//, "")}
          {RESULTS_PATH}
        </p>
      </div>
    </div>
  );
}

function Footer({ d, now }: { d: StageData; now: () => number }) {
  const get = useCallback(() => {
    const n = nextOnSchedule(now());
    return n
      ? `${n.short.toUpperCase()} IN ${fmtCountdown(n.at - now())}`
      : "SEE YOU AT THE NEXT RO-BIO EVENT";
  }, [now]);
  return (
    <footer className="stg-foot">
      <img src={logo} alt="RO-BIO" className="stg-foot-logo" />
      <Plate
        src={botForgeInfo.art.wordmark.src}
        w={botForgeInfo.art.wordmark.w}
        h={botForgeInfo.art.wordmark.h}
        className="stg-foot-word"
      />
      <span className="stg-foot-chip">
        <FrameText get={get} />
      </span>
      <span className="stg-foot-chip" style={{ marginLeft: u(1.5) }}>
        {d.count.students} STUDENTS / {d.count.teams} TEAMS TAKING PART
      </span>
    </footer>
  );
}
