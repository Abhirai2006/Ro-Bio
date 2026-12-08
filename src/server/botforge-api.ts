// /api/bot-forge/*: Bot Forge registration and the day. register, payment and results are public (results
// say nothing until the admin publishes them); admin/* needs the admin passcode, BOTFORGE_ADMIN_PASSCODE;
// judge/* (the referees' and the Shark Tank judge's pages) needs the passcode the student coordinators share,
// BOTFORGE_JUDGE_PASSCODE, or the admin passcode. Both are secrets added in the Cloudflare dashboard
// (Settings, Variables and Secrets), never in this public repo. The stage screens and the coordinators'
// control page use judge/screen and judge/live/*, with the same passcode; the admin runs the prize reveal.
import {
  cleanTeamCode,
  cleanUtr,
  isPayStatus,
  participantCounts,
  paymentsOpen,
  registrationState,
  spotEntryOpen,
  validateTeam,
} from "@/lib/bot-forge";
import {
  cleanCount,
  cleanLook,
  COUNT_MAX,
  cleanPenalties,
  cleanSeconds,
  cleanSharkMarks,
  RACE_RUNS,
  type RunNo,
} from "@/lib/bot-forge-results";
import { isRevealStep, isRunNo, isScreen, isScreenMode } from "@/lib/bot-forge-stage";
import { cleanMobile } from "@/lib/recruit";
import { botForgeInfo, eventDate, botForge } from "@/lib/site";
import type { BotForgeStore } from "./botforge-store";

export type BotForgeEnv = {
  BOTFORGE_STORE?: DurableObjectNamespace<BotForgeStore>;
  BOTFORGE_ADMIN_PASSCODE?: string;
  BOTFORGE_JUDGE_PASSCODE?: string;
};

type Store = ReturnType<DurableObjectNamespace<BotForgeStore>["get"]>;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

/** Compares without stopping at the first different letter, so timing does not give the passcode away. */
function same(a: string, b: string) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const readBody = async (request: Request): Promise<Record<string, unknown> | null> => {
  const b = (await request.json().catch(() => null)) as unknown;
  return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
};

/** The address, only as a salted hash: enough to slow a flood down, never stored in the clear. */
async function scramble(ip: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`robio-botforge:${ip}`));
  return [...new Uint8Array(d)]
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Why the form is not taking teams right now, or "" when it is. */
async function closedReason(store: Store, now: number): Promise<string> {
  const state = registrationState(now);
  if (state === "coming-soon") return `Registration opens on ${botForgeInfo.opensLabel}.`;
  if (state !== "open") return "Registration for Bot Forge is closed.";
  if (await store.isPaused())
    return "Registration is paused for a few minutes. Try again soon, or DM us on Instagram.";
  return "";
}

async function handleRegister(request: Request, store: Store, now: number): Promise<Response> {
  if (request.method === "GET") {
    const reason = await closedReason(store, now);
    return json({ open: !reason, reason, kits: await store.kitsLeft() });
  }
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  const body = await readBody(request);
  if (!body) return json({ error: "Fill in the form first." }, 400);
  const reason = await closedReason(store, now);
  if (reason) return json({ error: reason }, 403);
  if (await store.signupLimited(await scramble(request.headers.get("cf-connecting-ip") ?? "local")))
    return json({ error: "Too many forms from this network. Wait 10 minutes and try again." }, 429);
  // A field people never see. Bots fill it in; they get a polite answer and nothing is saved.
  if (typeof body["website"] === "string" && body["website"].trim()) return json({ ok: true });
  const v = validateTeam(body);
  if (!v.ok) return json({ error: v.error }, 400);
  const saved = await store.register(v.value);
  if ("taken" in saved)
    return json(
      {
        error:
          saved.taken === "usn"
            ? `The USN ${saved.usn} is already in a Bot Forge team. Each student can be in one team only. If this is a mistake, call a student coordinator.`
            : "Another team already has that name. Pick a different team name.",
      },
      409,
    );
  if ("full" in saved)
    return json({ error: "The list is full. Please call a student coordinator." }, 503);
  const t = saved.team;
  return json({
    ok: true,
    code: t.code,
    name: t.name,
    contest: t.contest,
    kit: t.kit,
    kitGone: saved.kitGone,
  });
}

/** A registered team sends the UPI transaction number (UTR) of its fee. */
async function handlePayment(request: Request, store: Store, now: number): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  if (!paymentsOpen(now)) return json({ error: "Payments for Bot Forge are closed." }, 403);
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  if (await store.limited(ip))
    return json({ error: "Too many tries. Wait 10 minutes and try again." }, 429);
  const body = await readBody(request);
  const code = cleanTeamCode(body?.["code"]);
  const phone = cleanMobile(body?.["phone"]);
  const utr = cleanUtr(body?.["utr"]);
  if (!code) return json({ error: "Type your team number, like SUMO-07." }, 400);
  if (!phone) return json({ error: "Type the team leader's 10 digit WhatsApp number." }, 400);
  if (!utr)
    return json(
      { error: "Type the 12 digit UPI transaction number (UTR) from your payment app." },
      400,
    );
  const r = await store.sendUtr(code, phone, utr);
  if ("error" in r) {
    if (r.error === "no-team") {
      await store.hit(ip);
      return json(
        {
          error:
            "We could not find that team number with that WhatsApp number. Use the team leader's number from the form.",
        },
        404,
      );
    }
    return json(
      {
        error:
          r.error === "already-paid"
            ? "Your payment is already checked and marked paid. Nothing more to do."
            : "That UTR is already used for another team. Check the number in your payment app.",
      },
      409,
    );
  }
  return json({ ok: true, code: r.team.code, pay: r.team.pay });
}

export async function handleBotForgeApi(
  request: Request,
  env: BotForgeEnv,
  now = Date.now(),
): Promise<Response> {
  const url = new URL(request.url);
  const route = url.pathname.replace(/^\/api\/bot-forge\/?/, "");
  const admin = route.startsWith("admin/");
  const judge = route.startsWith("judge/");
  const open = ["register", "payment", "results", "count"];
  if (!admin && !judge && !open.includes(route)) return json({ error: "Not found." }, 404);
  if (!env.BOTFORGE_STORE)
    return json(
      {
        error:
          "Bot Forge storage is not connected. Check the durable_objects entry in wrangler.jsonc.",
      },
      503,
    );
  const store = env.BOTFORGE_STORE.get(env.BOTFORGE_STORE.idFromName("bot-forge-2026"));
  if (route === "register") return handleRegister(request, store, now);
  if (route === "payment") return handlePayment(request, store, now);
  // How many students and teams have registered, for the public counter. Numbers only, never details.
  if (route === "count") {
    if (request.method !== "GET") return json({ error: "Use GET." }, 405);
    const { total, byContest } = participantCounts(await store.list());
    return json({
      students: total.students,
      teams: total.teams,
      byContest: Object.fromEntries(
        Object.entries(byContest).map(([k, v]) => [k, { students: v.students, teams: v.teams }]),
      ),
    });
  }
  if (route === "results") {
    if (request.method !== "GET") return json({ error: "Use GET." }, 405);
    if (!(await store.isPublished())) return json({ published: false });
    return json({ published: true, podiums: await store.podiums() });
  }

  const adminPass = (env.BOTFORGE_ADMIN_PASSCODE ?? "").trim();
  const judgePass = (env.BOTFORGE_JUDGE_PASSCODE ?? "").trim();
  // The admin passcode opens the referees' pages too.
  const accepted = admin ? [adminPass] : [judgePass, adminPass];
  if (!accepted.some(Boolean))
    return json(
      {
        error: admin
          ? "The admin passcode is not set up yet. Add BOTFORGE_ADMIN_PASSCODE in the Cloudflare dashboard."
          : "The referee passcode is not set up yet. Add BOTFORGE_JUDGE_PASSCODE in the Cloudflare dashboard.",
      },
      503,
    );
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  const given = (request.headers.get(admin ? "x-admin-passcode" : "x-judge-passcode") ?? "").trim();
  const passOk = !!given && accepted.some((p) => p && same(given, p));
  // The stage screens read this every few seconds: one call to the store each time, to stay well inside the
  // day's request allowance.
  if (route === "judge/screen") {
    if (request.method !== "GET") return json({ error: "Use GET." }, 405);
    const r = await store.screenPoll(ip, passOk, now);
    if (r === "limited")
      return json({ error: "Too many wrong passcodes. Wait 10 minutes and try again." }, 429);
    if (r === "wrong") return json({ error: "That passcode is not right." }, 401);
    return json(r);
  }
  if (await store.limited(ip))
    return json({ error: "Too many wrong passcodes. Wait 10 minutes and try again." }, 429);
  if (!passOk) {
    await store.hit(ip);
    return json({ error: "That passcode is not right." }, 401);
  }
  if (judge) return handleJudge(request, store, url, route.slice("judge/".length), now);

  const action = route.slice("admin/".length);
  const method = request.method;
  const id = Number(url.searchParams.get("id"));
  const needId = () => (!Number.isInteger(id) || id < 1 ? "Say which team." : "");

  if (action === "check" && method === "GET") return json({ ok: true });
  if (action === "list" && method === "GET")
    return json({
      teams: await store.list(),
      kits: await store.kitsLeft(),
      paused: await store.isPaused(),
      reason: await closedReason(store, now),
      spotOpen: spotEntryOpen(now),
      published: await store.isPublished(),
      podiums: await store.podiums(),
      reveal: await store.reveal(),
    });

  // A team that comes to the desk on the day. It pays there, so it is saved as paid.
  // A team the admin adds by hand on any day, after it has paid: a special request may be smaller than the
  // event's smallest team, with the leader's WhatsApp and email left blank.
  if (action === "add" && method === "POST") {
    const b = (await readBody(request)) ?? {};
    const v = validateTeam(b, b["special"] === true);
    if (!v.ok) return json({ error: v.error }, 400);
    const typed = typeof b["utr"] === "string" ? b["utr"].trim() : "";
    const utr = cleanUtr(typed);
    if (typed && !utr) return json({ error: "A UPI transaction number (UTR) has 12 digits." }, 400);
    const saved = await store.register(v.value, { byAdmin: true, ...(utr ? { utr } : {}) });
    if ("taken" in saved)
      return json(
        {
          error:
            saved.taken === "usn"
              ? `The USN ${saved.usn} is already in a Bot Forge team.`
              : saved.taken === "utr"
                ? "That UTR is already used for another team."
                : "Another team already has that name.",
        },
        409,
      );
    if ("full" in saved) return json({ error: "The list is full." }, 503);
    return json({ ok: true, team: saved.team, kitGone: saved.kitGone });
  }

  if (action === "spot" && method === "POST") {
    if (!spotEntryOpen(now))
      return json(
        { error: `Spot entries open on the day of Bot Forge, ${eventDate(botForge)}.` },
        403,
      );
    const v = validateTeam(await readBody(request));
    if (!v.ok) return json({ error: v.error }, 400);
    const saved = await store.register(v.value, { spot: true });
    if ("taken" in saved)
      return json(
        {
          error:
            saved.taken === "usn"
              ? `The USN ${saved.usn} is already in a Bot Forge team.`
              : "Another team already has that name.",
        },
        409,
      );
    if ("full" in saved) return json({ error: "The list is full." }, 503);
    return json({ ok: true, team: saved.team, kitGone: saved.kitGone });
  }

  if (action === "publish" && method === "PUT") {
    const on = (await readBody(request))?.["published"];
    if (typeof on !== "boolean") return json({ error: "Send published as true or false." }, 400);
    await store.setPublished(on);
    return json({ published: on });
  }

  // The prize reveal on every stage screen: an event's title, then its 2nd place, then its 1st. Names only.
  if (action === "reveal" && method === "PUT") {
    const b = (await readBody(request)) ?? {};
    if (b["off"] === true) {
      await store.setReveal(null, now);
      return json({ reveal: null });
    }
    if (!isScreen(b["contest"]) || !isRevealStep(b["step"]))
      return json({ error: "Say which event and which step: 0, 1 or 2." }, 400);
    const r = await store.setReveal({ contest: b["contest"], step: b["step"] }, now);
    if (r && "error" in r) return json(r, 409);
    return json({ reveal: r });
  }

  if (action === "signups" && method === "PUT") {
    const paused = (await readBody(request))?.["paused"];
    if (typeof paused !== "boolean") return json({ error: "Send paused as true or false." }, 400);
    await store.setPaused(paused);
    return json({ paused });
  }

  if (action === "pay" && method === "PUT") {
    if (needId()) return json({ error: needId() }, 400);
    const pay = (await readBody(request))?.["pay"];
    if (!isPayStatus(pay)) return json({ error: "Payment must be unpaid, sent or paid." }, 400);
    const team = await store.setPay(id, pay);
    return team ? json({ team }) : json({ error: "No such team." }, 404);
  }

  if (action === "kit" && method === "PUT") {
    if (needId()) return json({ error: needId() }, 400);
    const on = (await readBody(request))?.["on"];
    if (typeof on !== "boolean") return json({ error: "Send on as true or false." }, 400);
    const r = await store.setKit(id, on);
    if (r === null) return json({ error: "No such team." }, 404);
    if (r === "none") return json({ error: "This contest has no club kits." }, 400);
    if (r === "full")
      return json({ error: "Every kit for this contest is out. Take one back first." }, 409);
    return json({ team: r });
  }

  // The admin fixes a team's event, members and kit. Its name, leader's number and email stay as they are.
  if (action === "team" && method === "PUT") {
    if (needId()) return json({ error: needId() }, 400);
    const old = (await store.list()).find((t) => t.id === id);
    if (!old) return json({ error: "No such team." }, 404);
    const b = (await readBody(request)) ?? {};
    const v = validateTeam(
      {
        contest: b["contest"],
        members: b["members"],
        kit: b["kit"] === true,
        name: old.name,
        phone: old.phone,
        email: old.email,
        consent: true,
      },
      // a team the admin added as a special request may stay small
      b["special"] === true,
    );
    if (!v.ok) return json({ error: v.error }, 400);
    const r = await store.edit(id, v.value);
    if (!r) return json({ error: "No such team." }, 404);
    if ("taken" in r)
      return json({ error: `The USN ${r.usn} is already in another Bot Forge team.` }, 409);
    return json(r);
  }

  if (action === "team" && method === "DELETE") {
    if (needId()) return json({ error: needId() }, 400);
    return (await store.remove(id)) ? json({ removed: id }) : json({ error: "No such team." }, 404);
  }

  if (action === "all" && method === "DELETE") {
    if ((await readBody(request))?.["confirm"] !== "DELETE")
      return json({ error: "Type DELETE to confirm. This removes every team." }, 400);
    await store.wipe();
    return json({ ok: true });
  }

  return json({ error: "Not found." }, 404);
}

/** The referees' and the judge's calls, after the passcode check. */
async function handleJudge(
  request: Request,
  store: Store,
  url: URL,
  action: string,
  now: number,
): Promise<Response> {
  const method = request.method;
  const id = Number(url.searchParams.get("id"));
  const badId = !Number.isInteger(id) || id < 1;
  const notTeam = () => json({ error: "That team is not a paid team of this event." }, 404);
  const fail = (r: object) => ("error" in r ? json(r, 409) : null);

  if (action === "check" && method === "GET") return json({ ok: true });
  // The day, with what is live and the server's clock, so the referee's stopwatch agrees with the screens.
  if (action === "day" && method === "GET")
    return json({ ...(await store.day()), live: await store.live(), now });

  // ---- the stage screens -----------------------------------------------------------------------

  if (action === "live/sumo" && method === "PUT") {
    const b = (await readBody(request)) ?? {};
    if (b["key"] === null) return json({ live: await store.stopSumo() });
    if (typeof b["key"] !== "string") return json({ error: "Say which match." }, 400);
    const r = await store.startSumo(b["key"], b["restart"] === true, now);
    return fail(r) ?? json({ live: r });
  }

  if (action === "live/race" && method === "POST") {
    const b = (await readBody(request)) ?? {};
    const what = b["action"];
    if (what !== "start" && what !== "stop" && what !== "cancel" && what !== "dnf")
      return json({ error: "Say start, stop, cancel or dnf." }, 400);
    if (what === "start" && (!Number.isInteger(b["team"]) || !isRunNo(b["run"])))
      return json({ error: "Say which team and which run: 1, or 3 for the tie-break run." }, 400);
    const r = await store.raceAction(
      what,
      now,
      Number(b["team"]) || 0,
      isRunNo(b["run"]) ? b["run"] : 1,
    );
    return fail(r) ?? json(r);
  }

  if (action === "live/shark" && method === "POST") {
    const b = (await readBody(request)) ?? {};
    const what = b["action"];
    if (
      what !== "team" &&
      what !== "next" &&
      what !== "pitch" &&
      what !== "questions" &&
      what !== "pause" &&
      what !== "resume"
    )
      return json({ error: "Say team, next, pitch, questions, pause or resume." }, 400);
    if (what === "team" && !Number.isInteger(b["team"]))
      return json({ error: "Say which team." }, 400);
    const r = await store.sharkAction(what, now, Number(b["team"]) || 0);
    return fail(r) ?? json({ live: r });
  }

  if (action === "screen/mode" && method === "PUT") {
    const b = (await readBody(request)) ?? {};
    if (typeof b["shark3d"] === "boolean")
      return json({ shark3d: await store.setShark3d(b["shark3d"]) });
    if (!isScreen(b["screen"]) || !isScreenMode(b["mode"]))
      return json({ error: "Say which screen, and auto, attract or live." }, 400);
    return json({ modes: await store.setMode(b["screen"], b["mode"]) });
  }

  if (action === "build" && method === "PUT") {
    if (badId) return json({ error: "Say which team." }, 400);
    const b = (await readBody(request)) ?? {};
    const change: {
      done?: boolean;
      look?: number | null;
      wiring?: number | null;
      fixes?: number | null;
    } = {};
    if ("done" in b) {
      if (typeof b["done"] !== "boolean")
        return json({ error: "Send done as true or false." }, 400);
      change.done = b["done"];
    }
    if ("look" in b) {
      const look = b["look"] === null ? null : cleanLook(b["look"]);
      if (b["look"] !== null && look === null)
        return json({ error: `Look marks are 0 to ${botForgeInfo.build.lookMax}.` }, 400);
      change.look = look;
    }
    for (const key of ["wiring", "fixes"] as const)
      if (key in b) {
        const n = b[key] === null ? null : cleanCount(b[key]);
        if (b[key] !== null && n === null)
          return json(
            {
              error: `${key === "wiring" ? "Wrong wires" : "Fixed code mistakes"} are a count from 0 to ${COUNT_MAX}.`,
            },
            400,
          );
        change[key] = n;
      }
    const row = await store.setBuild(id, change);
    return row ? json({ build: row }) : notTeam();
  }

  if (action === "sumo/draw" && method === "POST") {
    const again = (await readBody(request))?.["again"] === true;
    const r = await store.draw(again);
    return fail(r) ?? json({ sumo: r });
  }

  if (action === "sumo/winner" && method === "PUT") {
    const b = (await readBody(request)) ?? {};
    const key = typeof b["key"] === "string" ? b["key"] : "";
    const w = b["winner"];
    if (w !== null && (typeof w !== "number" || !Number.isInteger(w)))
      return json({ error: "Say which team won, or null to clear it." }, 400);
    const r = await store.setWinner(key, w, now);
    return fail(r) ?? json({ sumo: r });
  }

  if (action === "run" && (method === "PUT" || method === "DELETE")) {
    if (badId) return json({ error: "Say which team." }, 400);
    const b = method === "PUT" ? ((await readBody(request)) ?? {}) : {};
    const run = Number(method === "PUT" ? b["run"] : url.searchParams.get("run"));
    if (!(RACE_RUNS as readonly number[]).includes(run))
      return json({ error: "Say which run: 1, or 3 for the tie-break run." }, 400);
    if (method === "DELETE") {
      await store.clearRun(id, run as RunNo);
      return json({ ok: true });
    }
    const dnf = b["dnf"] === true;
    const ms = dnf ? null : cleanSeconds(b["time"]);
    if (!dnf && ms === null) return json({ error: "Type the time in seconds, like 42.37." }, 400);
    const pen = cleanPenalties(b["pen"]);
    if (!pen) return json({ error: "Penalty counts are whole numbers from 0 to 50." }, 400);
    const row = await store.setRun(id, run as RunNo, ms, pen, now);
    return row ? json({ run: row }) : notTeam();
  }

  if (action === "shark" && (method === "PUT" || method === "DELETE")) {
    if (badId) return json({ error: "Say which team." }, 400);
    if (method === "DELETE") {
      await store.clearShark(id);
      return json({ ok: true });
    }
    const marks = cleanSharkMarks((await readBody(request))?.["marks"]);
    if (!marks) return json({ error: "Every mark must be a whole number within its most." }, 400);
    const row = await store.setShark(id, marks);
    return row ? json({ shark: row }) : notTeam();
  }

  if (action === "shark/tie" && method === "PUT") {
    const order = (await readBody(request))?.["order"];
    if (
      !Array.isArray(order) ||
      order.length < 2 ||
      !order.every((x) => typeof x === "number" && Number.isInteger(x)) ||
      new Set(order).size !== order.length
    )
      return json({ error: "Send the tied teams in order, best first." }, 400);
    return json({ sharkTieOrder: await store.setSharkTie(order as number[]) });
  }

  return json({ error: "Not found." }, 404);
}
