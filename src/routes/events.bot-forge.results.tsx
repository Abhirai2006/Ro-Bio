import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  ContestArt,
  MechCorners,
  plainBtn,
  useResults,
  type ResultPlace,
} from "@/components/site/BotForge";
import { canonical } from "@/lib/seo";
import { botForge, botForgeInfo, contestBySlug, eventDate, rupees, site } from "@/lib/site";

const prizesAt = botForgeInfo.schedule.at(-1)!.time;
const description = `The Bot Forge results: first and second place in ${botForgeInfo.contests.map((c) => c.title).join(", ")}, ${eventDate(botForge)} at ${site.college}.`;

export const Route = createFileRoute("/events/bot-forge/results")({
  head: () => ({
    links: [canonical("/events/bot-forge/results")],
    meta: [
      { title: "Bot Forge results | RO-BIO" },
      { name: "description", content: description },
      { property: "og:title", content: "Bot Forge results | RO-BIO" },
      { property: "og:description", content: description },
      { property: "og:image", content: `${site.url}/events/bot-forge.jpg` },
    ],
  }),
  component: ResultsPage,
});

function ResultsPage() {
  const results = useResults();
  return (
    <>
      <section className="blueprint relative overflow-hidden border-b-2 border-border">
        <MechCorners />
        <div className="relative mx-auto max-w-6xl px-4 pb-12 pt-14 md:pt-20">
          <p className="font-pixel text-xs text-primary">
            <Link to="/events/bot-forge" className="underline underline-offset-2">
              BOT FORGE
            </Link>{" "}
            / RESULTS
          </p>
          <div className="mt-3 flex items-center gap-4">
            <img
              src={botForgeInfo.art.crest}
              alt=""
              width={600}
              height={584}
              className="h-16 w-auto md:h-24"
            />
            <h1 className="text-4xl font-black leading-[1.05] md:text-6xl">Bot Forge results</h1>
          </div>
          <p className="mt-4 font-display text-xl font-bold text-primary">{eventDate(botForge)}</p>
          <p className="mt-2 max-w-2xl text-lg text-muted-foreground">
            First and second place in every event. Tap a team to see who is in it.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12" aria-live="polite">
        {!results ? (
          <p className="font-pixel text-sm text-primary">LOADING…</p>
        ) : !results.published ? (
          <div className="border-2 border-border bg-card p-6 shadow-hard">
            <p className="font-pixel text-[11px] text-primary">COMING SOON</p>
            <p className="mt-2 text-2xl font-black">
              The results go up after the prize distribution at {prizesAt} on {eventDate(botForge)}.
            </p>
            <p className="mt-2 text-muted-foreground">
              This page updates by itself. Keep it open, or come back later.
            </p>
          </div>
        ) : (
          <ul className="grid gap-6 md:grid-cols-3">
            {results.podiums.map((p) => {
              const c = contestBySlug(p.contest);
              if (!c) return null;
              return (
                <li
                  key={p.contest}
                  className="flex flex-col border-2 border-border bg-card shadow-hard"
                >
                  <ContestArt slug={c.slug} className="aspect-[16/9] border-b-2 border-border" />
                  <div className="flex flex-1 flex-col gap-3 p-4">
                    <h2 className="font-display text-2xl font-black">{c.title}</h2>
                    {p.places.length ? (
                      p.places.map((pl) => (
                        <Winner key={pl.place} pl={pl} prize={c.prizes[pl.place - 1] ?? 0} />
                      ))
                    ) : (
                      <p className="text-muted-foreground">Coming soon.</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-10 flex flex-wrap gap-3">
          <Link to="/events/bot-forge" className={plainBtn}>
            Back to Bot Forge
          </Link>
        </div>
      </section>
    </>
  );
}

function Winner({ pl, prize }: { pl: ResultPlace; prize: number }) {
  const [open, setOpen] = useState(false);
  const first = pl.place === 1;
  const id = `members-${pl.name.replace(/\W+/g, "-")}-${pl.place}`;
  return (
    <div
      className={`border-2 border-border ${first ? "bg-lens text-ink" : "bg-background"} shadow-hard`}
    >
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 p-3 text-left"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        <span>
          <span className="block font-pixel text-[10px]">
            {first ? "1ST PLACE" : "2ND PLACE"}
            {prize ? `, ${rupees(prize)}` : ""}
          </span>
          <span className="mt-1 block font-display text-xl font-black">{pl.name}</span>
        </span>
        <span aria-hidden="true" className="font-pixel text-xs">
          {open ? "HIDE" : "TEAM"}
        </span>
      </button>
      <ul id={id} hidden={!open} className="border-t-2 border-border px-3 pb-3 pt-2">
        {pl.members.map((m) => (
          <li key={m} className="font-bold">
            {m}
          </li>
        ))}
      </ul>
    </div>
  );
}
