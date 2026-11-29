import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/site/legal";
import { canonical } from "@/lib/seo";
import { site } from "@/lib/site";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy | RO-BIO" },
      {
        name: "description",
        content:
          "What the RO-BIO website stores and shares: the Bot Forge team registration and the recruitment sign-up. No accounts, no analytics, no cookies of our own.",
      },
      { property: "og:title", content: "Privacy Policy | RO-BIO" },
      {
        property: "og:description",
        content:
          "What the RO-BIO website stores and shares: the Bot Forge team registration and the recruitment sign-up. No accounts, no analytics, no cookies of our own.",
      },
    ],
    links: [canonical("/privacy")],
  }),
  component: Page,
});

function Page() {
  return (
    <LegalPage label="LEGAL / PRIVACY" title="Privacy Policy">
      <p>
        This policy covers the RO-BIO website, the site of RO-BIO, a student club for every branch
        at {site.college}, Mysuru. It is written in plain language on purpose.
      </p>

      <h2>The short version</h2>
      <p>
        This site asks for personal information in two places only: the Bot Forge team registration
        and the core recruitment sign-up on the Join page (both below). There are no accounts or
        newsletters. We do not use analytics or advertising trackers. The site sets no cookies of
        its own, and the Google map on the Contact and Bot Forge pages comes from Google.
      </p>

      <h2>What our hosting provider sees</h2>
      <p>
        The site is served by Cloudflare. When you open a page, Cloudflare processes technical
        details such as your IP address, browser type, the page you asked for and the time, so it
        can deliver the site and protect it from abuse. RO-BIO does not use this to identify or
        profile visitors.
      </p>

      <h2>What is stored in your browser</h2>
      <ul>
        <li>
          <strong>robio-theme</strong> (local storage): remembers whether you chose the light or
          dark theme. It stays until you clear your browser data.
        </li>
        <li>
          <strong>robo-woke</strong> (session storage): remembers that Robo, the robot that roams
          the site, has already woken up during this visit, so it does not repeat the whole routine.
          It disappears when you close the tab.
        </li>
        <li>
          <strong>robio-boot</strong> (session storage): remembers that you have already seen the
          intro (Robo being built) during this visit, so it only plays once. It disappears when you
          close the tab.
        </li>
        <li>
          <strong>robio-robo</strong> (local storage): remembers if you chose to rest or hide Robo,
          the robot that roams the site. It stays until you clear your browser data.
        </li>
        <li>
          <strong>robio-botforge-team</strong> (local storage): after you register a Bot Forge team
          on a phone, it remembers the team number, team name and contest, so the payment form can
          fill in the team number. No one's name, USN, phone or email. It stays until you clear your
          browser data.
        </li>
      </ul>
      <p>None of these contains personal information, and none is sent to us.</p>
      <p>
        Club judges and admins who use the recruitment pages also store{" "}
        <strong>robio-recruit-judge</strong> (local storage: the judge's name, squad and passcode,
        so they stay signed in), <strong>robio-recruit-drafts</strong> (local storage: marks not
        saved yet), <strong>robio-recruit-admin</strong> (session storage: the admin passcode until
        the tab closes) and <strong>robio-recruit-sent</strong> (local storage, admins only: which
        result emails were opened, as numbers, no names). The Bot Forge admin page keeps its
        passcode in <strong>robio-botforge-admin</strong> (session storage) until the tab closes,
        and the Bot Forge referee and judge pages keep theirs in{" "}
        <strong>robio-botforge-judge</strong> (session storage) the same way. Signing out removes
        the passcodes.
      </p>

      <h2>Other companies involved</h2>
      <ul>
        <li>
          <strong>Google Fonts.</strong> The site's fonts load from Google (fonts.googleapis.com and
          fonts.gstatic.com). Google receives your IP address and browser details when they load,
          under Google's own privacy policy.
        </li>
        <li>
          <strong>Instagram and LinkedIn.</strong> Links to them leave this site. Their policies
          apply from the moment you click.
        </li>
        <li>
          <strong>Google Maps.</strong> The Contact and Bot Forge pages show a Google map of the
          venue. When it loads, Google can set cookies and see your IP address under its own privacy
          policy. "Open in Google Maps" takes you to Google directly.
        </li>
        <li>
          <strong>Phone links.</strong> A phone number on the site opens your phone's dialler.
          Nothing is sent until you place the call.
        </li>
      </ul>
      <p>
        The Robo Sumo game can vibrate your device using your browser's vibration feature. Nothing
        about it is collected.
      </p>

      <h2>Information about our people</h2>
      <p>
        The Team page shows the name, semester and branch of each core team member. The Contact and
        event pages show the names and phone numbers of event coordinators so visitors can ask about
        events. Anyone listed can ask us to correct or remove their details at any time.
      </p>

      <h2>Merch</h2>
      <p>
        The merch page only shows the club jacket. It sets no cookie and asks for nothing. While the
        designs were being chosen, members could like a design and send a short note, and their
        browser got a random id in a cookie called <strong>robio_voter</strong> so each like counted
        once. That has ended: the page no longer offers it, and we are deleting the likes and notes
        we kept. If your browser still has the <strong>robio_voter</strong> cookie or the{" "}
        <strong>robio-merch-liked</strong> list in local storage, it is no longer used and you can
        clear it.
      </p>
      <h2>Core member recruitment</h2>
      <p>
        Students who apply to join the core team sign up on the Join page of this site. We store
        what they type in a private part of this site so our judges can run the interviews: name,
        USN, email address, WhatsApp number, branch, semester, squad choices and interview day, plus
        the judges' marks and short notes. To slow down spam we keep a scrambled code made from the
        sender's IP address for ten minutes, never the address itself.
      </p>
      <p>
        Only the club's admins and interview judges can see this, behind passcodes. Judges see a
        student's name, USN, branch, semester and squad, never their email or phone number. We use
        it only to choose new members and to tell applicants their results, by email and WhatsApp
        from the club's own accounts. We delete it from this site after recruitment ends, and you
        can ask us to delete yours sooner.
      </p>

      <h2>Bot Forge registration</h2>
      <p>
        Teams register for Bot Forge on this site. We store what the team types in a private part of
        this site: the contest, the team name, each member's name, USN, branch and semester, the
        team leader's WhatsApp number and email, whether the team asked for a club kit, and the UPI
        transaction number (UTR) the team sends after paying the entry fee. We also keep a team
        number we give the team. To slow down spam we keep a scrambled code made from the sender's
        IP address for ten minutes, never the address itself.
      </p>
      <p>
        Only the club's admins can see this, behind a passcode. We use it only to run Bot Forge: to
        check payments against the club's UPI account, hand out club kits, check teams in on the
        day, contact the team leader and make certificates. The payment itself happens in your own
        UPI app, between you and the account holder: this site never sees your bank details.
      </p>
      <p>
        On the day, the student coordinators and the judge record each team's build check, match
        results, race times and Shark Tank marks against its team number. These are not shown to the
        public. If a team wins, its team name and its members' names are shown on the Bot Forge
        results page on this site, never their USNs, phone numbers or emails. Every team agrees to
        this when it registers. We delete the rest of the registration details from this site after
        Bot Forge, and you can ask us to delete yours sooner.
      </p>

      <h2>Your rights</h2>
      <p>
        You can ask what we hold about you, ask us to correct or delete it, and withdraw any
        permission you gave. We handle personal data in line with Indian law, including the Digital
        Personal Data Protection Act, 2023, as it applies to us.
      </p>

      <h2>Children</h2>
      <p>
        This site is meant for a college audience. We do not knowingly collect personal information
        from children.
      </p>

      <h2>How to reach us</h2>
      <p>
        Send a message on Instagram, <a href={site.instagram}>{site.instagramHandle}</a>, or ask the
        faculty coordinator listed on the <a href="/contact">Contact page</a>.
      </p>

      <h2>Changes</h2>
      <p>If this policy changes, the date at the top changes with it.</p>
    </LegalPage>
  );
}
