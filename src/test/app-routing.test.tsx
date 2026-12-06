import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("matches a squad page for /team/technical, separate from /team", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/team/technical").at(-1)?.routeId).toBe("/team_/$squad");
    expect(router.matchRoutes("/team").at(-1)?.routeId).toBe("/team");
  });

  it("matches the Bot Forge stage screens and their control page, not an event page", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/events/bot-forge/screens").at(-1)?.routeId).toBe(
      "/events/bot-forge/screens",
    );
    expect(router.matchRoutes("/events/bot-forge/screen/robo-sumo").at(-1)?.routeId).toBe(
      "/events/bot-forge/screen/$contest",
    );
    expect(router.matchRoutes("/events/bot-forge/robo-sumo").at(-1)?.routeId).toBe(
      "/events/bot-forge/$contest",
    );
  });
});
