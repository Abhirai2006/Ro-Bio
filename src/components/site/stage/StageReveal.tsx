// The prize reveal at prize distribution, on every screen in step, run from the admin page one event at a time:
// the event's title, then 2nd place, then a drumroll and 1st place with a big confetti blast. Team names and
// members' names only. Every screen times it from the moment the admin pressed the button, so they stay together.
import { useRef } from "react";
import type { RevealPlace, StageData } from "@/lib/bot-forge-stage";
import { botForgeInfo, contestBySlug, rupees } from "@/lib/site";
import { Label, Plate, fitSize, u, useBurst, useCue } from "./parts";
import { sound } from "./stage-sound";

/** How long the drumroll lasts before 1st place shows, in milliseconds. */
const ROLL = 3200;

export function StageReveal({ d, t }: { d: StageData; t: number }) {
  const r = d.reveal!;
  const c = contestBySlug(r.contest)!;
  const since = t - r.at;
  const second = r.places.find((p) => p.place === 2);
  const first = r.places.find((p) => p.place === 1);
  const rolling = r.step === 2 && since < ROLL;
  const showFirst = r.step === 2 && !rolling && !!first;
  const firstRef = useRef<HTMLDivElement>(null);
  const key = `${r.contest}-${r.step}-${r.at}`;

  useCue(r.step === 0 ? `title-${key}` : null, r.at, t, "whoosh");
  useCue(r.step === 1 ? `second-${key}` : null, r.at, t, () => {
    sound.whoosh();
    sound.pop();
  });
  useCue(r.step === 2 ? `roll-${key}` : null, r.at, t, () => sound.drumroll(ROLL / 1000));
  useCue(showFirst ? `first-${key}` : null, r.at + ROLL, t, "crash");
  useBurst(firstRef, showFirst ? `first-${key}` : null, r.at + ROLL, t);

  const title = botForgeInfo.art.titles[r.contest];
  return (
    <div className="stg-view stg-reveal" data-step={r.step} data-roll={rolling ? "1" : undefined}>
      <div className="stg-spots" aria-hidden="true">
        <span />
        <span />
      </div>
      <header className="stg-reveal-head">
        <Label>PRIZE DISTRIBUTION</Label>
        <Plate src={title.src} w={title.w} h={title.h} className="stg-reveal-title" />
        <p className="stg-reveal-prizes">
          1st {rupees(c.prizes[0])} <span>/</span> 2nd {rupees(c.prizes[1])}
        </p>
      </header>
      <section className="stg-podium">
        {second && (
          <PlaceCard p={second} prize={c.prizes[1]} small={showFirst} key={`2-${r.contest}`} />
        )}
        {rolling && <p className="stg-roll">AND THE WINNER IS...</p>}
        {showFirst && first && (
          <div ref={firstRef} className="stg-first-wrap">
            <PlaceCard p={first} prize={c.prizes[0]} />
          </div>
        )}
      </section>
    </div>
  );
}

function PlaceCard({
  p,
  prize,
  small = false,
}: {
  p: RevealPlace;
  prize: number;
  small?: boolean;
}) {
  const big = p.place === 1;
  return (
    <div className="stg-place" data-place={p.place} data-small={small ? "1" : undefined}>
      <p className="stg-place-tag">
        {big ? "1ST PLACE" : "2ND PLACE"} <span>{rupees(prize)}</span>
      </p>
      <p className="stg-place-name" style={{ fontSize: fitSize(p.name, big ? 11 : 8, 14) }}>
        {p.name}
      </p>
      {p.members.length > 0 && (
        <ul className="stg-place-members" style={{ fontSize: u(big ? 3.4 : 2.8) }}>
          {p.members.map((m, i) => (
            <li key={`${m}-${i}`}>{m}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
