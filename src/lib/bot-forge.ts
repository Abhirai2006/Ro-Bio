// Bot Forge: the rules, the team form's checks and the UPI payment link. The numbers (team sizes, kits,
// prizes, fee, dates) come from botForgeInfo in src/lib/site.ts, so a change there shows up here too.
// The same checks run in the browser and on the server, so the form and the API never disagree.
import { BRANCHES, cleanEmail, cleanPersonName, isEmail, tidyNameCase } from "@/lib/certificates";
import { cleanMobile, cleanUsn } from "@/lib/recruit";
import {
  botForge,
  botForgeInfo,
  contestBySlug,
  registrationNow,
  rupees,
  todayInIndia,
  type Contest,
  type ContestSlug,
} from "@/lib/site";

export const CONTEST_SLUGS = botForgeInfo.contests.map((c) => c.slug);
export const isContest = (v: unknown): v is ContestSlug =>
  typeof v === "string" && (CONTEST_SLUGS as string[]).includes(v);

/** Every semester a MUSE student can be in. */
export const BF_SEMS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export const TEAM_NAME_MAX = 40;

// ---- the rules ---------------------------------------------------------------------------------

export type RuleSection = { title: string; points: string[] };

/**
 * What the Robo Race referee counts in a run. Every `per` of a kind adds `secs` seconds to the run's time, so two
 * cones touched add 5 seconds and one cone adds nothing. A kind with 0 seconds costs no added time: the robot goes
 * back and tries again while the clock keeps running. The referee page and the stage screen use the same list.
 */
export const RACE_PENALTIES = [
  {
    key: "wheel",
    secs: 3,
    per: 1,
    short: "One wheel off the track",
    what: "one wheel goes off the track",
  },
  {
    key: "track",
    secs: 20,
    per: 1,
    short: "Whole robot off the track",
    what: "the whole robot leaves the track. It restarts from the last checkpoint, and the clock keeps running",
  },
  {
    key: "cone",
    secs: 5,
    per: 2,
    short: "Cones touched or knocked over",
    what: "every 2 cones the robot touches or knocks over. One cone on its own adds nothing",
  },
  {
    key: "touch",
    secs: 30,
    per: 1,
    short: "Robot touched without the referee's say",
    what: "anyone touches the robot without the referee's say",
  },
  {
    key: "code",
    secs: 2,
    per: 1,
    short: "Code error",
    what: "the robot's code goes wrong during the run (it stops, freezes or does the wrong thing) and the team has to fix or restart it. The clock keeps running",
  },
  {
    key: "dual",
    secs: 0,
    per: 1,
    short: "Failed the Dual-Line Challenge",
    what: "the robot fails the Dual-Line Challenge. It goes back to the checkpoint before it and tries again, and the clock keeps running",
  },
  {
    key: "skip",
    secs: 0,
    per: 1,
    short: "Skipped an obstacle",
    what: "the robot skips an obstacle. It goes back and does that obstacle, and the clock keeps running",
  },
] as const;
export type RacePenalty = (typeof RACE_PENALTIES)[number];
/** The seconds that `n` of one kind add to a run: 3 cones add 5 seconds, 4 add 10. */
export const penaltySecs = (p: RacePenalty, n: number) => Math.floor(n / p.per) * p.secs;
/** What one kind costs, short, for the referee's buttons: "+3 s", "+5 s per 2", or "goes back". */
export const penaltyCost = (p: RacePenalty) =>
  p.secs === 0 ? "goes back" : `+${p.secs} s${p.per > 1 ? ` per ${p.per}` : ""}`;
export type PenaltyKey = (typeof RACE_PENALTIES)[number]["key"];

/** Shark Tank marks, out of 100. The judge's page uses the same list. */
export const SHARK_MARKS = [
  {
    key: "problem",
    title: "Problem and idea",
    max: 30,
    ask: "Is the problem real and clearly explained, and is the idea fresh?",
  },
  {
    key: "feasibility",
    title: "Technical feasibility",
    max: 30,
    ask: "Could it actually be built, and does the team know how?",
  },
  { key: "impact", title: "Real world impact", max: 20, ask: "Who would it help, and how much?" },
  {
    key: "pitch",
    title: "Pitch and answers",
    max: 20,
    ask: "A clear, confident pitch, and straight answers to the judge.",
  },
] as const;
export type SharkKey = (typeof SHARK_MARKS)[number]["key"];

const { build, clocks } = botForgeInfo;
/** Seconds as words: 120 is "2 minutes", 90 is "90 seconds". */
const mins = (secs: number) =>
  secs % 60 ? `${secs} seconds` : `${secs / 60} minute${secs === 60 ? "" : "s"}`;
const pointsLine = (unit: string) =>
  `The first ${build.points.length} teams done get ${build.points.slice(0, -1).join(", ")} and ${build.points.at(-1)} ${unit}.`;

const kitSection = (c: Contest): RuleSection => ({
  title: "The club kit",
  points: [
    `The club has ${c.kits} kits for ${c.title}. They go to the first ${c.kits} teams that ask for one when they register.`,
    `A club kit is the inner working frame only: ${botForgeInfo.kit.map((k) => `${k.n} ${k.what}`).join(", ")}.`,
    `Every team makes its own outer shell for its robot, from ${botForgeInfo.shellFrom}.`,
    "You may add your own parts to a club kit, as long as the robot still follows these rules.",
    "A team without a club kit brings its own parts. Any parts are fine, as long as the robot follows these rules.",
    "Give the kit back to the club after the event. If your team damages any part of it, your team pays for it.",
  ],
});

const bringSection: RuleSection = { title: "What every team brings", points: botForgeInfo.bring };

const buildingSection = (what: string): RuleSection => ({
  title: "Building it",
  points: [
    "Every robot is built at the venue on the day, in the build time after the inauguration. Bring your parts loose, not already put together.",
    `Every robot is checked for weight and voltage before its first ${what}. A robot that fails can be fixed and checked again.`,
    `When your robot is finished and passes the check, a coordinator marks your team done building. ${pointsLine("build points")}`,
    `The coordinators also give every robot look marks out of ${build.lookMax}, for how good it looks.`,
    "At the check, the coordinators look at your wiring. Every wrong wire they find counts against your team.",
    "If your own code has mistakes, the coordinators will not tell you. Find and fix one before your first match or run, and show a coordinator, and it counts for your team. The coordinators never put mistakes in your code.",
    `A team that is not done building when the events start at 2 pm can still take part, with no build points and 0 look marks.`,
  ],
});

const robotPoints = (c: Contest) => [
  `It weighs ${c.maxKg} kg or less, battery included. There is no size limit.`,
  "Electric power only, at no more than 12 V nominal.",
  `Its shell is made by your team, from ${botForgeInfo.shellFrom}.`,
];

const fair = [
  "Misconduct, damaging the venue or another team's robot, or ignoring the referee can get a team disqualified.",
  "The referee's decision is final.",
];

/** The rules for each contest. */
export function contestRules(slug: ContestSlug): RuleSection[] {
  const c = contestBySlug(slug)!;
  if (slug === "robo-sumo")
    return [
      {
        title: "The robot",
        points: [
          ...robotPoints(c),
          "It can be autonomous, wired or wireless. A wire must stay slack through the whole match.",
          "Not allowed: weapons, sharp or pinching parts, flipping parts, anything fired or thrown, liquids, fire, smoke, signal jammers, or any part made to damage the other robot or the ring.",
        ],
      },
      kitSection(c),
      bringSection,
      buildingSection("match"),
      {
        title: "The ring",
        points: [
          "A circular ring about 150 cm across, with a clear boundary line.",
          "A robot is out the moment any part of it, even one wheel, crosses the boundary line.",
        ],
      },
      {
        title: "The bracket",
        points: [
          "Matches run as a knockout bracket of paid teams: the winner goes through and the loser is out.",
          `Your build score is your build points plus your look marks. Every wrong wire takes ${build.wiringSumoPoints} build point off, and every code mistake you found and fixed adds ${build.fixSumoPoints}.`,
          "Unless the number of teams is 2, 4, 8, 16 and so on, some teams get a bye: they skip round 1 and go straight to round 2. The byes go to the best build scores. If two teams have the same build score, the one that finished building first goes ahead.",
          "Every other pairing is drawn at random.",
          "The winner of the final comes first. The other finalist comes second.",
        ],
      },
      {
        title: "The match",
        points: [
          "One robot against one, starting from opposite sides of the ring on the referee's signal.",
          `A match lasts up to ${mins(clocks.sumoMatch)}. The first robot to push the other one out wins.`,
          `If neither robot is out when time runs out, up to ${clocks.sumoSuddenDeaths} sudden death restarts are played. If there is still no result, the referee picks the winner on control and dominance.`,
          "Once your robot is in the ring, nobody touches it unless the referee says so.",
          "If one robot stops working, the other one wins the match. If both stop, both teams get 2 minutes to fix them. If neither can fight after that, both teams are out.",
        ],
      },
      { title: "Fair play", points: fair },
    ];
  if (slug === "robo-race")
    return [
      {
        title: "The robot",
        points: [
          "Manually controlled, wired or wireless. If it is wireless, each team uses its own channel so remotes do not clash.",
          ...robotPoints(c),
          "Not allowed: any part made to block or damage the track, sharp or sticking out parts, and anything fired or thrown.",
        ],
      },
      kitSection(c),
      bringSection,
      buildingSection("run"),
      {
        title: "The track",
        points: [
          "One track with a start line, a finish line, sharp turns, obstacles and some uneven patches. You see it on the day.",
          "Checkpoints are marked along the track.",
          "The Dual-Line Challenge is a stretch of the track marked by two lines. Your robot must stay between them: it fails the challenge if any wheel crosses either line.",
          "Your robot must cover every obstacle on the track.",
        ],
      },
      {
        title: "The run",
        points: [
          "Paid teams run one at a time, against the clock. The clock starts when your robot leaves the start line and stops when it fully crosses the finish line.",
          "Each team gets 1 run.",
          "There is no second chance. Once your robot leaves the start line, the clock does not stop and the run is not restarted, whatever happens.",
          "Up to 2 members control and handle the robot. The rest of the team waits outside the track area.",
          "A robot that does not move for 3 minutes is out, and gets no time.",
        ],
      },
      {
        title: "Penalties, added to your time",
        points: RACE_PENALTIES.filter((p) => p.secs > 0).map(
          (p) => `${p.secs} seconds${p.per > 1 ? "" : " each time"}: ${p.what}.`,
        ),
      },
      {
        title: "Going back, with the clock running",
        points: RACE_PENALTIES.filter((p) => p.secs === 0).map(
          (p) => `${p.what.charAt(0).toUpperCase()}${p.what.slice(1)}.`,
        ),
      },
      {
        title: "Time off for building, looks and fixed code",
        points: [
          `Build points come off your time as seconds. ${pointsLine("seconds off")}`,
          `Every look mark takes ${build.raceSecondsPerLookMark} more second${build.raceSecondsPerLookMark === 1 ? "" : "s"} off.`,
          `Every code mistake you found and fixed before your run takes ${build.fixRaceSecs} seconds off.`,
        ],
      },
      {
        title: "Time added for wrong wiring",
        points: [`Every wrong wire found at the build check adds ${build.wiringRaceSecs} seconds.`],
      },
      {
        title: "Winning",
        points: [
          "Your time is your run, with its penalties and any time added, minus your time off. The fastest time wins.",
          "If two teams tie for a prize, they run once more, and the faster of that tie-break run goes ahead.",
          ...fair,
        ],
      },
    ];
  return [
    {
      title: "The pitch",
      points: [
        "Pick any problem you care about and pitch your solution, as if to investors: what the problem is, who it hurts, what you would make, and why it would work.",
        "Make your PPT at home before the day. Bring it on a pen drive, with a PDF copy in case.",
        "Come at 2 pm, when the evaluation starts. There is no build time for Shark Tank.",
        `Each team gets ${mins(clocks.sharkPitch)} to pitch, then ${mins(clocks.sharkQuestions)} of questions from the judge. Time is kept strictly.`,
      ],
    },
    {
      title: `Marks, out of ${SHARK_MARKS.reduce((n, m) => n + m.max, 0)}`,
      points: SHARK_MARKS.map((m) => `${m.title}: ${m.max}. ${m.ask}`),
    },
    {
      title: "Fair play",
      points: [
        "The idea and the slides must be your team's own work.",
        "If two teams have the same marks, the judge decides which goes ahead.",
        "The judge's decision is final.",
      ],
    },
  ];
}

/** The rules that apply to every Bot Forge contest. */
export function generalRules(): string[] {
  const sizes = botForgeInfo.contests
    .map((c) => `${c.team[0]} to ${c.team[1]} members for ${c.title}`)
    .join(", ");
  return [
    `Open to ${botForgeInfo.openTo}. Bring your college ID card.`,
    `Teams of ${sizes}.`,
    "Each team enters one event only, and each student is in one team only.",
    `The entry fee is ${rupees(botForgeInfo.fee)} per team, paid by UPI when you register. It is not refundable. Only paid teams take part.`,
    `Register on this website by ${botForgeInfo.closesLabel}.`,
    `Every participant gets ${botForgeInfo.forEveryone}.`,
  ];
}

// ---- the team form -----------------------------------------------------------------------------

export type TeamMember = { name: string; usn: string; branch: string; sem: number };

export type NewTeam = {
  contest: ContestSlug;
  name: string;
  members: TeamMember[];
  /** The team leader's (first member's) WhatsApp number and email. */
  phone: string;
  email: string;
  /** The team asked for a club kit. */
  kit: boolean;
};

export type PayStatus = "unpaid" | "sent" | "paid";
export const PAY_LABEL: Record<PayStatus, string> = {
  unpaid: "Not paid yet",
  sent: "Payment sent, being checked",
  paid: "Paid",
};
export const isPayStatus = (v: unknown): v is PayStatus =>
  v === "unpaid" || v === "sent" || v === "paid";

/** A team as the admin page sees it. */
export type Team = NewTeam & {
  id: number;
  code: string;
  utr: string;
  pay: PayStatus;
  addedAt: number;
  /** Added by the admin at the venue on the day, not through the form. */
  spot: boolean;
};

/** A team name with single spaces and no odd characters, or "" when there is nothing left. */
export function cleanTeamName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return [...raw]
    .map((ch) => (ch < " " || ch === "\u007f" || ch === "<" || ch === ">" ? " " : ch))
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, TEAM_NAME_MAX)
    .trim();
}

/** How two team names are compared: "Robo  Rangers" and "robo rangers" are the same team name. */
export const teamNameKey = (name: string) => cleanTeamName(name).toLowerCase();

/** A team's number, like SUMO-07. */
export const teamCode = (c: Pick<Contest, "code">, n: number) =>
  `${c.code}-${String(n).padStart(2, "0")}`;

/** A team number as typed: "sumo 7" or "SUMO-07" both become "SUMO-07". "" when it is not one. */
export function cleanTeamCode(raw: unknown): string {
  const s = typeof raw === "string" ? raw.toUpperCase().replace(/[\s_]+/g, "-") : "";
  const m = /^([A-Z]+)-?(\d{1,3})$/.exec(s);
  if (!m || !botForgeInfo.contests.some((c) => c.code === m[1])) return "";
  return `${m[1]}-${m[2]!.padStart(2, "0")}`;
}

/** A UPI transaction number (UTR): 12 digits. "" when it is not one. */
export function cleanUtr(raw: unknown): string {
  const d = typeof raw === "string" ? raw.replace(/\s+/g, "") : "";
  return /^\d{12}$/.test(d) ? d : "";
}

type Check<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * Checks a team sent from the registration form. A 1st semester student may leave the USN blank, because
 * many do not have one yet, as on the recruitment form. Everyone else must give one.
 */
export function validateTeam(
  raw: unknown,
  /**
   * A special request the admin adds by hand: the team may be smaller than the event's smallest team (at least
   * 1), the leader's WhatsApp and email may be left blank, and a blank team name takes the leader's name.
   * Only the admin page can send this; the public form never can.
   */
  special = false,
): Check<NewTeam> {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Fill in the form first." };
  const b = raw as Record<string, unknown>;
  if (!isContest(b["contest"])) return { ok: false, error: "Pick the event your team enters." };
  const c = contestBySlug(b["contest"])!;
  let name = cleanTeamName(b["name"]);
  if (name.length < 2 && !special) return { ok: false, error: "Give your team a name." };
  const list: unknown[] = Array.isArray(b["members"]) ? b["members"] : [];
  const [min, max] = special ? [1, c.team[1]] : c.team;
  if (list.length < min || list.length > max)
    return { ok: false, error: `A ${c.title} team has ${min} to ${max} members.` };
  const members: TeamMember[] = [];
  const seen = new Set<string>();
  for (const [i, m] of list.entries()) {
    const who = i === 0 ? "the team leader" : `member ${i + 1}`;
    const r = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
    const person = tidyNameCase(cleanPersonName(r["name"]));
    if (!person) return { ok: false, error: `Type the name of ${who}.` };
    const sem = Number(r["sem"]);
    if (!(BF_SEMS as readonly number[]).includes(sem))
      return { ok: false, error: `Pick the semester of ${person}.` };
    const typed = typeof r["usn"] === "string" ? r["usn"].trim() : "";
    const usn = cleanUsn(typed);
    if (typed && !usn)
      return { ok: false, error: `The USN of ${person} should be 4 to 20 letters and numbers.` };
    if (!usn && sem !== 1) return { ok: false, error: `Type the USN of ${person}.` };
    if (usn && seen.has(usn)) return { ok: false, error: `The USN ${usn} is in this team twice.` };
    if (usn) seen.add(usn);
    const branch = typeof r["branch"] === "string" ? r["branch"].trim() : "";
    if (!(BRANCHES as readonly string[]).includes(branch))
      return { ok: false, error: `Pick the branch of ${person}.` };
    members.push({ name: person, usn, branch, sem });
  }
  if (name.length < 2) name = cleanTeamName(members[0]!.name);
  const typedPhone = typeof b["phone"] === "string" ? b["phone"].trim() : "";
  const phone = cleanMobile(b["phone"]);
  if (!phone && !(special && !typedPhone))
    return { ok: false, error: "Type the team leader's 10 digit WhatsApp number." };
  const email = cleanEmail(b["email"]);
  if ((!email || !isEmail(email)) && !(special && !email))
    return { ok: false, error: "Type the team leader's email." };
  if (b["consent"] !== true)
    return { ok: false, error: "Tick the box to say we may use these details for Bot Forge." };
  return {
    ok: true,
    value: { contest: c.slug, name, members, phone, email, kit: c.kits > 0 && b["kit"] === true },
  };
}

// ---- registration window and payment -----------------------------------------------------------

/** Where Bot Forge registration stands at `now`. */
export const registrationState = (now = Date.now()) => registrationNow(botForge, now);

/** True while registered teams can still send their UPI transaction number. */
export const paymentsOpen = (now = Date.now()) =>
  now >= Date.parse(botForge.opensAt ?? "") && now < Date.parse(botForgeInfo.paymentsCloseAt);

/** True on the day of Bot Forge (India time), when the admin page can add spot entries at the venue. */
export const spotEntryOpen = (now = Date.now()) =>
  !!botForge.date && todayInIndia(new Date(now)) === botForge.date;

/** True once the President's UPI ID is filled in, in site.ts. */
export const upiReady = () => !!botForgeInfo.upi.id.trim();

/** The note a team puts on its payment, so the club can match it to the team. */
export const payNote = (code: string) => `Bot Forge ${code}`;

/** The link a UPI app opens: it fills in who to pay, the fee and the note. */
export function upiLink(code: string): string {
  const q = new URLSearchParams({
    pa: botForgeInfo.upi.id.trim(),
    pn: botForgeInfo.upi.payee.trim() || "RO-BIO",
    am: botForgeInfo.fee.toFixed(2),
    cu: "INR",
    tn: payNote(code),
  });
  // keep the @ of the UPI ID as it is: some UPI apps do not read it written as %40
  return `upi://pay?${q.toString().replace(/\+/g, "%20").replace(/%40/g, "@")}`;
}

// ---- talking to the server ---------------------------------------------------------------------

/** One call to /api/bot-forge/*. Throws with the server's own words when it says no. */
export async function botForgeApi<T>(
  path: string,
  init: RequestInit = {},
  passcode?: string,
  /** Which passcode it is: the admin's, or the one the referees and the judge share. */
  as: "admin" | "judge" = "admin",
): Promise<T> {
  const res = await fetch(`/api/bot-forge/${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(passcode ? { [`x-${as}-passcode`]: passcode } : {}),
      ...(init.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error ?? `The server said ${res.status}.`);
  return data;
}

/** How many teams and students, all registered and in paid teams only. */
export type Tally = { teams: number; students: number; paidTeams: number; paidStudents: number };

/** The participant numbers for each event and for all of Bot Forge. Numbers only, never anyone's details. */
export function participantCounts(teams: Pick<Team, "contest" | "pay" | "members">[]): {
  total: Tally;
  byContest: Record<ContestSlug, Tally>;
} {
  const blank = (): Tally => ({ teams: 0, students: 0, paidTeams: 0, paidStudents: 0 });
  const total = blank();
  const byContest = Object.fromEntries(CONTEST_SLUGS.map((s) => [s, blank()])) as Record<
    ContestSlug,
    Tally
  >;
  for (const t of teams) {
    for (const tally of [total, byContest[t.contest]]) {
      if (!tally) continue;
      tally.teams++;
      tally.students += t.members.length;
      if (t.pay === "paid") {
        tally.paidTeams++;
        tally.paidStudents += t.members.length;
      }
    }
  }
  return { total, byContest };
}

/** The totals for the bottom of the admin's Excel file: one row per event, then all of Bot Forge. */
export function totalsRows(teams: Team[]): string[][] {
  const { total, byContest } = participantCounts(teams);
  const row = (label: string, t: Tally) => [
    label,
    "",
    `${t.teams} teams, ${t.paidTeams} paid`,
    `${t.students} students, ${t.paidStudents} in paid teams`,
  ];
  return [
    [],
    ["Totals"],
    ...botForgeInfo.contests.map((c) => row(c.title, byContest[c.slug])),
    row("All of Bot Forge", total),
  ];
}

/** One row per team for the admin's Excel file, with the members one per line in their cells. */
export function teamsSheet(teams: Team[]): string[][] {
  const head = [
    "Team number",
    "Contest",
    "Team name",
    "Members",
    "USNs",
    "Branches and semesters",
    "Leader WhatsApp",
    "Leader email",
    "Club kit",
    "Entry",
    "UTR",
    "Payment",
    "Registered at",
  ];
  const rows = teams.map((t) => [
    t.code,
    contestBySlug(t.contest)?.title ?? t.contest,
    t.name,
    t.members.map((m) => m.name).join("\n"),
    t.members.map((m) => m.usn || "no USN yet").join("\n"),
    t.members.map((m) => `${m.branch}, sem ${m.sem}`).join("\n"),
    t.phone,
    t.email,
    t.kit ? "Yes" : "No",
    t.spot ? "Spot entry" : "Online",
    t.utr,
    PAY_LABEL[t.pay],
    new Date(t.addedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
  ]);
  return [head, ...rows];
}
