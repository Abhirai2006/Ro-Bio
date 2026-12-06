import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { JsonLd } from "@/components/site/JsonLd";
import { address } from "@/lib/seo";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import type { ReactNode } from "react";

import appCss from "../styles.css?url";
import { SiteFooter, SiteHeader } from "@/components/site/parts";
import { RoboLayer } from "@/components/site/RoboLayer";
import { ClickSpark } from "@/components/site/ClickSpark";
import { BootScreen } from "@/components/site/BootScreen";
import { NotFound } from "@/components/site/NotFound";
import { site } from "@/lib/site";

const orgLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${site.url}/#org`,
      name: "RO-BIO",
      alternateName: "Ro-Bio Hub",
      url: site.url,
      logo: `${site.url}/favicon.png`,
      image: `${site.url}/og-image.png`,
      description: `RO-BIO is a ${site.focus} club at ${site.college}, Mysuru, India, open to ${site.openTo}.`,
      foundingDate: site.startedOn,
      sameAs: [site.instagram, site.linkedin],
      address,
      parentOrganization: { "@type": "CollegeOrUniversity", name: site.college, address },
    },
    {
      "@type": "WebSite",
      "@id": `${site.url}/#website`,
      url: site.url,
      name: "RO-BIO",
      inLanguage: "en-IN",
      publisher: { "@id": `${site.url}/#org` },
    },
  ],
};

function NotFoundComponent() {
  return <NotFound />;
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">This page didn't load</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something broke on our side. Try again or head home.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="border-2 border-border bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
          >
            Try again
          </button>
          <a href="/" className="border-2 border-border px-4 py-2 text-sm font-bold">
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

/** True when no page matched the address, so only this root route is left: the 404 page shows. */
const lostPage = (matches: { routeId: string }[]) => matches.every((m) => m.routeId === "__root__");

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: ({ matches }) => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      ...(lostPage(matches)
        ? [{ title: "Page not found | RO-BIO" }, { name: "robots", content: "noindex" }]
        : [{ title: "RO-BIO | Robotics and biomedical club for every branch, MUSE Mysuru" }]),
      {
        name: "description",
        content:
          "RO-BIO is a robotics and biomedical engineering club at Mysore University School of Engineering, open to students of every branch.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:site_name", content: "RO-BIO" },
      { property: "og:locale", content: "en_IN" },
      // WhatsApp, Instagram and Telegram previews need an absolute image URL under 300 KB with its size stated.
      { property: "og:image", content: `${site.url}/og-image.png` },
      { property: "og:image:secure_url", content: `${site.url}/og-image.png` },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      {
        property: "og:image:alt",
        content: "The RO-BIO logo: a robot in a space helmet over a wireframe globe",
      },
      { name: "twitter:image", content: `${site.url}/og-image.png` },
      { name: "theme-color", content: "#725dff" },
    ],
    links: [
      {
        rel: "alternate",
        type: "text/plain",
        href: "/llms.txt",
        title: "Summary for AI assistants",
      },
      { rel: "sitemap", type: "application/xml", href: "/sitemap.xml" },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Tektur:wght@400..900&family=Atkinson+Hyperlegible+Next:ital,wght@0,400..800;1,400..800&family=JetBrains+Mono:wght@400;600&family=Silkscreen&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <head>
        <HeadContent />
      </head>
      <body>
        <BootScreen />
        <JsonLd data={orgLd} />
        {children}
        <Scripts />
      </body>
    </html>
  );
}

/** Pages that fill the whole screen on their own: the Robo Spark slides and the Bot Forge stage screens. No header, footer or Robo there. */
const isBarePage = (path: string) =>
  /^\/events\/(robo-spark\/present|bot-forge\/screen\/[^/]+)\/?$/.test(path);

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const path = useRouterState({ select: (s) => s.location.pathname });

  if (isBarePage(path))
    return (
      <QueryClientProvider client={queryClient}>
        <main id="main">
          <Outlet />
        </main>
      </QueryClientProvider>
    );

  return (
    <QueryClientProvider client={queryClient}>
      <SiteHeader />
      <main id="main">
        <Outlet />
      </main>
      <SiteFooter />
      {/* On the judge, certificate, sign-up and recruitment pages Robo would walk over the buttons on phones, so he sits those out. */}
      {!/^\/(events\/robo-spark\/judge|events\/bot-forge\/(register|admin|screens)|certificates|verify\/|admin\/|recruit\/|join)/.test(
        path,
      ) && (
        <>
          <RoboLayer />
          <ClickSpark />
        </>
      )}
    </QueryClientProvider>
  );
}
