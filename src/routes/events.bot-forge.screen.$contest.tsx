import { createFileRoute, notFound } from "@tanstack/react-router";
import { StageScreen } from "@/components/site/stage/StageScreen";
import { isScreen } from "@/lib/bot-forge-stage";
import { contestBySlug } from "@/lib/site";

// A Bot Forge stage screen: the big Robo Sumo or Robo Race screen, or the Shark Tank laptop. Behind the
// referees' passcode. ?demo=1 plays a made-up show with no passcode and no real data, to try it out.
export const Route = createFileRoute("/events/bot-forge/screen/$contest")({
  validateSearch: (s: Record<string, unknown>): { demo?: 1 } =>
    s["demo"] === 1 || s["demo"] === "1" ? { demo: 1 } : {},
  loader: ({ params }) => {
    if (!isScreen(params.contest)) throw notFound();
  },
  head: ({ params }) => ({
    meta: [
      { title: `Bot Forge ${contestBySlug(params.contest)?.title ?? ""} screen | RO-BIO` },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ScreenPage,
});

function ScreenPage() {
  const { contest } = Route.useParams();
  const { demo } = Route.useSearch();
  if (!isScreen(contest)) return null;
  return <StageScreen key={`${contest}-${demo ?? 0}`} slug={contest} demo={demo === 1} />;
}
