import { describe, expect, it } from "vitest";
import { handleBotForgeApi, type BotForgeEnv } from "./botforge-api";
import { BotForgeStore } from "./botforge-store";
import { sqliteState } from "@/test/sqlite-state";
import { botForge, botForgeInfo } from "@/lib/site";
import { sumoRounds, type SumoState } from "@/lib/bot-forge-results";
import type { PublicPodium } from "./botforge-store";
import type { Team } from "@/lib/bot-forge";

const ADMIN = "admin-pass";
const JUDGE = "judge-pass";
// Moments around the registration window, from site.ts.
const OPEN = Date.parse(botForge.opensAt!) + 60000;
const BEFORE = Date.parse(botForge.opensAt!) - 60000;
const AFTER = Date.parse(botForge.closesAt!) + 60000;
// Midday on the day of Bot Forge, India time, and the evening before.
const DAY = Date.parse(`${botForge.date}T12:00:00+05:30`);
const EVE = Date.parse(`${botForge.date}T00:00:00+05:30`) - 60000;

function setup(env: Partial<BotForgeEnv> = {}) {
  const store = new BotForgeStore(sqliteState(), {});
  const full: BotForgeEnv = {
    BOTFORGE_STORE: {
      idFromName: () => ({ toString: () => "bot-forge-2026" }),
      get: () => store as never,
    },
    BOTFORGE_ADMIN_PASSCODE: ADMIN,
    BOTFORGE_JUDGE_PASSCODE: JUDGE,
    ...env,
  };
  const call = async (
    path: string,
    init: {
      method?: string;
      body?: unknown;
      pass?: string;
      judge?: string;
      ip?: string;
      now?: number;
    } = {},
  ) => {
    const res = await handleBotForgeApi(
      new Request(`https://x.test/api/bot-forge/${path}`, {
        method: init.method ?? "GET",
        headers: {
          "content-type": "application/json",
          ...(init.pass !== undefined ? { "x-admin-passcode": init.pass } : {}),
          ...(init.judge !== undefined ? { "x-judge-passcode": init.judge } : {}),
          "cf-connecting-ip": init.ip ?? "1.1.1.1",
        },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      }),
      full,
      init.now ?? OPEN,
    );
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  return { store, call };
}

const member = (n: number, extra: Record<string, unknown> = {}) => ({
  name: `Test Student ${String.fromCharCode(64 + n)}`,
  usn: `4MU00TS0${String(n).padStart(2, "0")}`,
  branch: "Computer Science & Design",
  sem: 3,
  ...extra,
});
let next = 1;
const team = (contest: string, extra: Record<string, unknown> = {}) => {
  const members = [member(next++), member(next++), member(next++)];
  return {
    contest,
    name: `Team ${next}`,
    members,
    phone: "9000000000",
    email: "leader@example.com",
    kit: false,
    consent: true,
    ...extra,
  };
};

describe("Bot Forge registration window", () => {
  it("opens and closes by itself at the times in site.ts", async () => {
    const { call } = setup();
    expect((await call("register", { now: BEFORE })).data["open"]).toBe(false);
    expect((await call("register", { now: OPEN })).data["open"]).toBe(true);
    expect((await call("register", { now: AFTER })).data["open"]).toBe(false);
    const early = await call("register", { method: "POST", body: team("robo-sumo"), now: BEFORE });
    expect(early.status).toBe(403);
    expect(early.data["error"]).toContain(botForgeInfo.opensLabel);
  });
  it("can be paused by the admin", async () => {
    const { call } = setup();
    await call("admin/signups", { method: "PUT", body: { paused: true }, pass: ADMIN });
    expect((await call("register", { method: "POST", body: team("robo-sumo") })).status).toBe(403);
  });
});

describe("Bot Forge sign-up", () => {
  it("gives each contest its own team numbers", async () => {
    const { call } = setup();
    const a = await call("register", { method: "POST", body: team("robo-sumo") });
    const b = await call("register", { method: "POST", body: team("robo-sumo") });
    const c = await call("register", { method: "POST", body: team("shark-tank") });
    expect([a.data["code"], b.data["code"], c.data["code"]]).toEqual([
      "SUMO-01",
      "SUMO-02",
      "SHARK-01",
    ]);
  });
  it("saves nothing when the hidden field is filled", async () => {
    const { call, store } = setup();
    const r = await call("register", {
      method: "POST",
      body: { ...team("robo-race"), website: "spam" },
    });
    expect(r.data["ok"]).toBe(true);
    expect(store.list()).toHaveLength(0);
  });
  it("keeps each student to one team", async () => {
    const { call } = setup();
    const first = team("robo-sumo");
    await call("register", { method: "POST", body: first });
    const again = await call("register", {
      method: "POST",
      body: team("robo-race", { members: [first.members[0], member(next++), member(next++)] }),
    });
    expect(again.status).toBe(409);
    expect(again.data["error"]).toContain(first.members[0]!.usn);
  });
  it("refuses a team name that is taken, whatever the case", async () => {
    const { call } = setup();
    await call("register", { method: "POST", body: team("robo-sumo", { name: "Iron Bulls" }) });
    const r = await call("register", {
      method: "POST",
      body: team("robo-race", { name: "iron  BULLS" }),
    });
    expect(r.status).toBe(409);
  });
  it("checks team sizes per contest", async () => {
    const { call } = setup();
    const five = [1, 2, 3, 4, 5].map(() => member(next++));
    expect(
      (await call("register", { method: "POST", body: team("robo-sumo", { members: five }) }))
        .status,
    ).toBe(200);
    const r = await call("register", {
      method: "POST",
      body: team("shark-tank", { members: [1, 2, 3, 4, 5].map(() => member(next++)) }),
    });
    expect(r.status).toBe(400);
    expect(r.data["error"]).toMatch(/3 to 4/);
  });
  it("gives the kits to the first teams that ask, then says they ran out", async () => {
    const { call } = setup();
    const kits = botForgeInfo.contests.find((c) => c.slug === "robo-race")!.kits;
    for (let i = 0; i < kits; i++) {
      const r = await call("register", { method: "POST", body: team("robo-race", { kit: true }) });
      expect(r.data["kit"]).toBe(true);
    }
    const late = await call("register", { method: "POST", body: team("robo-race", { kit: true }) });
    expect(late.data["kit"]).toBe(false);
    expect(late.data["kitGone"]).toBe(true);
    expect(((await call("register")).data["kits"] as Record<string, number>)["robo-race"]).toBe(0);
    // Shark Tank has no kits: asking for one gives nothing.
    const shark = await call("register", {
      method: "POST",
      body: team("shark-tank", { kit: true }),
    });
    expect(shark.data["kit"]).toBe(false);
  });
});

describe("Bot Forge payment", () => {
  it("takes a UTR only with the right team number and leader number", async () => {
    const { call } = setup();
    const r = await call("register", { method: "POST", body: team("robo-sumo") });
    const code = r.data["code"] as string;
    const wrong = await call("payment", {
      method: "POST",
      body: { code, phone: "9111111111", utr: "123456789012" },
    });
    expect(wrong.status).toBe(404);
    const ok = await call("payment", {
      method: "POST",
      body: {
        code: code.toLowerCase().replace("-0", " "),
        phone: "9000000000",
        utr: "1234 5678 9012",
      },
    });
    expect(ok.data["pay"]).toBe("sent");
  });
  it("refuses a UTR used by another team", async () => {
    const { call } = setup();
    const a = (await call("register", { method: "POST", body: team("robo-sumo") })).data;
    const b = (await call("register", { method: "POST", body: team("robo-race") })).data;
    const utr = "999988887777";
    await call("payment", { method: "POST", body: { code: a["code"], phone: "9000000000", utr } });
    const r = await call("payment", {
      method: "POST",
      body: { code: b["code"], phone: "9000000000", utr },
    });
    expect(r.status).toBe(409);
  });
});

describe("Bot Forge admin", () => {
  it("needs the passcode, and says when the secret is missing", async () => {
    expect((await setup().call("admin/check", { pass: "nope" })).status).toBe(401);
    expect((await setup().call("admin/check", { pass: ADMIN })).status).toBe(200);
    expect(
      (await setup({ BOTFORGE_ADMIN_PASSCODE: "" }).call("admin/check", { pass: ADMIN })).status,
    ).toBe(503);
  });
  it("marks payments, moves kits and deletes teams", async () => {
    const { call } = setup();
    await call("register", { method: "POST", body: team("robo-sumo", { kit: true }) });
    const list = (await call("admin/list", { pass: ADMIN })).data["teams"] as { id: number }[];
    const id = list[0]!.id;
    const paid = await call(`admin/pay?id=${id}`, {
      method: "PUT",
      body: { pay: "paid" },
      pass: ADMIN,
    });
    expect((paid.data["team"] as { pay: string }).pay).toBe("paid");
    const off = await call(`admin/kit?id=${id}`, {
      method: "PUT",
      body: { on: false },
      pass: ADMIN,
    });
    expect((off.data["team"] as { kit: boolean }).kit).toBe(false);
    expect((await call(`admin/team?id=${id}`, { method: "DELETE", pass: ADMIN })).status).toBe(200);
    expect((await call("admin/list", { pass: ADMIN })).data["teams"]).toEqual([]);
  });
  it("frees a deleted team's students to join another team", async () => {
    const { call } = setup();
    const t = team("robo-sumo");
    await call("register", { method: "POST", body: t });
    const id = ((await call("admin/list", { pass: ADMIN })).data["teams"] as { id: number }[])[0]!
      .id;
    await call(`admin/team?id=${id}`, { method: "DELETE", pass: ADMIN });
    expect(
      (await call("register", { method: "POST", body: { ...t, name: "A New Name" } })).status,
    ).toBe(200);
  });
});

describe("Bot Forge spot entry", () => {
  it("lets the admin add a team at the desk on the day only, already paid", async () => {
    const { call } = setup();
    const eve = await call("admin/spot", {
      method: "POST",
      body: team("robo-race"),
      pass: ADMIN,
      now: EVE,
    });
    expect(eve.status).toBe(403);
    // Online registration is closed by then, but a spot entry still goes in.
    expect((await call("register", { now: DAY })).data["open"]).toBe(false);
    const r = await call("admin/spot", {
      method: "POST",
      body: team("robo-race", { kit: true }),
      pass: ADMIN,
      now: DAY,
    });
    expect(r.status).toBe(200);
    expect(r.data["team"]).toMatchObject({ code: "RACE-01", pay: "paid", spot: true, kit: true });
    const list = await call("admin/list", { pass: ADMIN, now: DAY });
    expect(list.data["spotOpen"]).toBe(true);
    // The public form can never make a spot entry, and the referees' passcode cannot either.
    expect(
      (
        await call("admin/spot", {
          method: "POST",
          body: team("robo-race"),
          judge: JUDGE,
          now: DAY,
        })
      ).status,
    ).toBe(401);
  });
});

describe("Bot Forge on the day", () => {
  /** Registers teams for a contest and marks them paid. Returns their ids. */
  async function paidTeams(call: ReturnType<typeof setup>["call"], contest: string, n: number) {
    const ids: number[] = [];
    for (let i = 0; i < n; i++) {
      await call("register", { method: "POST", body: team(contest) });
      const all = (await call("admin/list", { pass: ADMIN })).data["teams"] as { id: number }[];
      const id = all.at(-1)!.id;
      await call(`admin/pay?id=${id}`, { method: "PUT", body: { pay: "paid" }, pass: ADMIN });
      ids.push(id);
    }
    return ids;
  }

  it("opens the referee pages with the referee passcode or the admin passcode, not admin pages", async () => {
    const { call } = setup();
    expect((await call("judge/check", { judge: JUDGE })).status).toBe(200);
    expect((await call("judge/check", { judge: ADMIN })).status).toBe(200);
    expect((await call("judge/check", { judge: "nope" })).status).toBe(401);
    expect((await call("judge/check", { pass: JUDGE })).status).toBe(401);
    expect((await call("admin/check", { pass: JUDGE })).status).toBe(401);
    expect(
      (await setup({ BOTFORGE_JUDGE_PASSCODE: "" }).call("judge/check", { judge: ADMIN })).status,
    ).toBe(200);
    expect(
      (
        await setup({ BOTFORGE_JUDGE_PASSCODE: "", BOTFORGE_ADMIN_PASSCODE: "" }).call(
          "judge/check",
          { judge: JUDGE },
        )
      ).status,
    ).toBe(503);
  });

  it("shows the referees paid teams only, with no personal details", async () => {
    const { call } = setup();
    await paidTeams(call, "robo-sumo", 2);
    await call("register", { method: "POST", body: team("robo-sumo") });
    const day = (await call("judge/day", { judge: JUDGE })).data;
    const teams = day["teams"] as Record<string, unknown>[];
    expect(teams).toHaveLength(2);
    expect(Object.keys(teams[0]!).sort()).toEqual(["code", "contest", "id", "name"]);
    expect(JSON.stringify(day)).not.toMatch(/4MU00TS|9000000000|example\.com/);
  });

  it("runs the Robo Sumo bracket from the build check to the final", async () => {
    const { call } = setup();
    const ids = await paidTeams(call, "robo-sumo", 3);
    // Team 3 finishes first and looks best, so it gets the one bye in a bracket of 4.
    await call(`judge/build?id=${ids[2]}`, {
      method: "PUT",
      body: { done: true, look: 5 },
      judge: JUDGE,
    });
    const badLook = await call(`judge/build?id=${ids[0]}`, {
      method: "PUT",
      body: { look: 9 },
      judge: JUDGE,
    });
    expect(badLook.status).toBe(400);
    // Wrong wires and fixed code mistakes are counts, kept with the build check.
    const counted = await call(`judge/build?id=${ids[2]}`, {
      method: "PUT",
      body: { wiring: 2, fixes: 1 },
      judge: JUDGE,
    });
    expect(counted.status).toBe(200);
    expect(counted.data["build"]).toMatchObject({ look: 5, wiring: 2, fixes: 1 });
    for (const body of [{ wiring: -1 }, { fixes: 21 }, { wiring: 1.5 }]) {
      const bad = await call(`judge/build?id=${ids[0]}`, { method: "PUT", body, judge: JUDGE });
      expect(bad.status).toBe(400);
    }
    const drawn = await call("judge/sumo/draw", { method: "POST", body: {}, judge: JUDGE });
    const sumo = drawn.data["sumo"] as SumoState;
    expect(sumo.draw!.size).toBe(4);
    expect(sumo.draw!.entries.find(([, b]) => b === null)![0]).toBe(ids[2]);
    const again = await call("judge/sumo/draw", { method: "POST", body: {}, judge: JUDGE });
    expect(again.status).toBe(409);

    const real = sumoRounds(sumo)[0]!.find((m) => m.b !== "bye")!;
    const win = (key: string, winner: number | null) =>
      call("judge/sumo/winner", { method: "PUT", body: { key, winner }, judge: JUDGE });
    expect((await win(real.key, 9999)).status).toBe(409);
    const r1 = await win(real.key, real.a!);
    expect(r1.status).toBe(200);
    // Results are in, so the bracket cannot be drawn again.
    const late = await call("judge/sumo/draw", {
      method: "POST",
      body: { again: true },
      judge: JUDGE,
    });
    expect(late.status).toBe(409);
    const final = sumoRounds(r1.data["sumo"] as SumoState)[1]![0]!;
    expect((await win(final.key, ids[2]!)).status).toBe(200);
    expect((await win(real.key, null)).status).toBe(409);
    const podium = (
      (await call("admin/list", { pass: ADMIN })).data["podiums"] as PublicPodium[]
    )[0]!;
    expect(podium.contest).toBe("robo-sumo");
    expect(podium.places.map((p) => p.place)).toEqual([1, 2]);
  });

  it("saves race runs with penalties, a did not finish, and the tie-break run", async () => {
    const { call } = setup();
    const [a, b] = await paidTeams(call, "robo-race", 2);
    const run = (id: number, body: Record<string, unknown>) =>
      call(`judge/run?id=${id}`, { method: "PUT", body, judge: JUDGE });
    expect((await run(a!, { run: 1, time: "41.5", pen: { wheel: 1, cone: 3 } })).status).toBe(200);
    expect((await run(a!, { run: 3, dnf: true, pen: {} })).status).toBe(200);
    // each team gets one run: there is no run 2
    expect((await run(b!, { run: 2, time: "40", pen: {} })).status).toBe(400);
    expect((await run(b!, { run: 1, time: "abc", pen: {} })).status).toBe(400);
    expect((await run(b!, { run: 4, time: "40", pen: {} })).status).toBe(400);
    expect((await run(b!, { run: 1, time: "46.5", pen: {} })).status).toBe(200);
    const day = (await call("judge/day", { judge: JUDGE })).data;
    const runs = day["runs"] as { team: number; run: number; ms: number | null }[];
    expect(runs.find((r) => r.team === a && r.run === 1)!.ms).toBe(41500);
    expect(runs.find((r) => r.team === a && r.run === 3)!.ms).toBeNull();
    expect((await call(`judge/run?id=${a}&run=3`, { method: "DELETE", judge: JUDGE })).status).toBe(
      200,
    );
    // A Shark Tank team has no runs.
    const [shark] = await paidTeams(call, "shark-tank", 1);
    expect((await run(shark!, { run: 1, time: "40", pen: {} })).status).toBe(404);
  });

  it("keeps the results private until the admin publishes them, then shows names only", async () => {
    const { call } = setup();
    const [x, y] = await paidTeams(call, "shark-tank", 2);
    const mark = (id: number, marks: Record<string, number>) =>
      call(`judge/shark?id=${id}`, { method: "PUT", body: { marks }, judge: JUDGE });
    expect((await mark(x!, { problem: 31, feasibility: 0, impact: 0, pitch: 0 })).status).toBe(400);
    await mark(x!, { problem: 20, feasibility: 20, impact: 10, pitch: 10 });
    await mark(y!, { problem: 25, feasibility: 15, impact: 10, pitch: 10 });
    let list = (await call("admin/list", { pass: ADMIN })).data;
    expect((list["podiums"] as PublicPodium[])[2]!.unsettled).toBe(true);
    expect(
      (await call("judge/shark/tie", { method: "PUT", body: { order: [y, x] }, judge: JUDGE }))
        .status,
    ).toBe(200);
    list = (await call("admin/list", { pass: ADMIN })).data;
    expect((list["podiums"] as PublicPodium[])[2]!.unsettled).toBe(false);

    expect((await call("results")).data).toEqual({ published: false });
    expect(
      (await call("admin/publish", { method: "PUT", body: { published: true }, judge: JUDGE }))
        .status,
    ).toBe(401);
    await call("admin/publish", { method: "PUT", body: { published: true }, pass: ADMIN });
    const pub = (await call("results")).data;
    expect(pub["published"]).toBe(true);
    const shark = (pub["podiums"] as PublicPodium[]).find((p) => p.contest === "shark-tank")!;
    expect(shark.places).toHaveLength(2);
    expect(shark.places[0]!.members).toHaveLength(3);
    expect(JSON.stringify(pub)).not.toMatch(/4MU00TS|9000000000|example\.com|Computer Science/);

    // Deleting every team after the event clears the day too.
    await call("admin/all", { method: "DELETE", body: { confirm: "DELETE" }, pass: ADMIN });
    expect((await call("results")).data).toEqual({ published: false });
    expect((await call("judge/day", { judge: JUDGE })).data["shark"]).toEqual([]);
  });
});

describe("Bot Forge admin fixes", () => {
  it("moves a whole team to another event with a kit, and adds a member", async () => {
    const { call } = setup();
    await call("register", { method: "POST", body: team("shark-tank") });
    const id = ((await call("admin/list", { pass: ADMIN })).data["teams"] as { id: number }[])[0]!
      .id;
    const t = ((await call("admin/list", { pass: ADMIN })).data["teams"] as Team[])[0]!;
    const r = await call(`admin/team?id=${id}`, {
      method: "PUT",
      pass: ADMIN,
      body: { contest: "robo-sumo", members: [...t.members, member(next++)], kit: true },
    });
    expect(r.status).toBe(200);
    expect(r.data["team"]).toMatchObject({ contest: "robo-sumo", code: "SUMO-01", kit: true });
    expect((r.data["team"] as Team).members).toHaveLength(4);
    // The name, leader's number and email stay as they were.
    expect(r.data["team"]).toMatchObject({ name: t.name, phone: t.phone, email: t.email });
    // The judge passcode cannot edit teams.
    expect(
      (await call(`admin/team?id=${id}`, { method: "PUT", judge: JUDGE, body: {} })).status,
    ).toBe(401);
  });
  it("keeps each USN to one team, and gives no kit once they are all out", async () => {
    const { call } = setup();
    const kits = botForgeInfo.contests.find((c) => c.slug === "robo-race")!.kits;
    expect(kits).toBe(6);
    for (let i = 0; i < kits; i++)
      await call("register", { method: "POST", body: team("robo-race", { kit: true }) });
    const a = team("robo-sumo");
    await call("register", { method: "POST", body: a });
    const list = (await call("admin/list", { pass: ADMIN })).data["teams"] as Team[];
    const sumo = list.find((t) => t.contest === "robo-sumo")!;
    const moved = await call(`admin/team?id=${sumo.id}`, {
      method: "PUT",
      pass: ADMIN,
      body: { contest: "robo-race", members: sumo.members, kit: true },
    });
    expect(moved.data["team"]).toMatchObject({ code: "RACE-07", kit: false });
    expect(moved.data["kitGone"]).toBe(true);
    const race = list.find((t) => t.contest === "robo-race")!;
    const clash = await call(`admin/team?id=${race.id}`, {
      method: "PUT",
      pass: ADMIN,
      body: { contest: "robo-race", members: [...race.members.slice(0, 2), sumo.members[0]] },
    });
    expect(clash.status).toBe(409);
  });
  it("adds a special request team of one, paid, with no WhatsApp or email, admin only", async () => {
    const { call } = setup();
    const one = {
      contest: "shark-tank",
      name: "",
      members: [{ name: "Test Solo", usn: "", branch: "Computer Science & Design", sem: 1 }],
      phone: "",
      email: "",
      consent: true,
      utr: "111122223333",
    };
    // Not without the special request, and never from the public form.
    expect((await call("admin/add", { method: "POST", pass: ADMIN, body: one })).status).toBe(400);
    expect(
      (await call("register", { method: "POST", body: { ...one, special: true } })).status,
    ).toBe(400);
    const r = await call("admin/add", {
      method: "POST",
      pass: ADMIN,
      body: { ...one, special: true },
      now: AFTER,
    });
    expect(r.status).toBe(200);
    expect(r.data["team"]).toMatchObject({
      name: "Test Solo",
      pay: "paid",
      utr: "111122223333",
      phone: "",
      email: "",
    });
    const again = await call("admin/add", {
      method: "POST",
      pass: ADMIN,
      body: {
        ...one,
        special: true,
        name: "Other",
        members: [{ ...one.members[0], name: "Test Two" }],
      },
    });
    expect(again.status).toBe(409);
  });
});

describe("Bot Forge participant counts", () => {
  it("counts students and teams per event and in all, with numbers only in public", async () => {
    const { call } = setup();
    expect((await call("count")).data).toMatchObject({ students: 0, teams: 0 });
    await call("register", { method: "POST", body: team("robo-sumo") });
    await call("register", {
      method: "POST",
      body: team("robo-race", { members: [1, 2, 3, 4, 5].map(() => member(next++)) }),
    });
    const c = (await call("count")).data;
    expect(c).toEqual({
      students: 8,
      teams: 2,
      byContest: {
        "robo-sumo": { students: 3, teams: 1 },
        "robo-race": { students: 5, teams: 1 },
        "shark-tank": { students: 0, teams: 0 },
      },
    });
    expect(JSON.stringify(c)).not.toMatch(/Test Student|4MU00TS|9000000000|example\.com/);
    expect((await call("count", { method: "POST" })).status).toBe(405);
  });
});
