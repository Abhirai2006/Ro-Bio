// The stage screens' side of /api/bot-forge: what the screens read, and the referees', coordinators' and
// admin's calls that drive them. Every name here is made up.
import { describe, expect, it } from "vitest";
import { handleBotForgeApi, type BotForgeEnv } from "./botforge-api";
import { BotForgeStore } from "./botforge-store";
import { sqliteState } from "@/test/sqlite-state";
import { botForge, botForgeInfo, type ContestSlug } from "@/lib/site";
import { HOLD_MS, stageView, type StageData } from "@/lib/bot-forge-stage";

const ADMIN = "admin-pass";
const JUDGE = "judge-pass";
const T = Date.parse(`${botForge.date}T14:00:00+05:30`);

function setup() {
  const store = new BotForgeStore(sqliteState(), {});
  const env: BotForgeEnv = {
    BOTFORGE_STORE: {
      idFromName: () => ({ toString: () => "bot-forge-2026" }),
      get: () => store as never,
    },
    BOTFORGE_ADMIN_PASSCODE: ADMIN,
    BOTFORGE_JUDGE_PASSCODE: JUDGE,
  };
  const call = async (
    path: string,
    init: { method?: string; body?: unknown; pass?: string; judge?: string; now?: number } = {},
  ) => {
    const res = await handleBotForgeApi(
      new Request(`https://x.test/api/bot-forge/${path}`, {
        method: init.method ?? "GET",
        headers: {
          "content-type": "application/json",
          ...(init.pass !== undefined ? { "x-admin-passcode": init.pass } : {}),
          ...(init.judge !== undefined ? { "x-judge-passcode": init.judge } : {}),
          "cf-connecting-ip": "2.2.2.2",
        },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      }),
      env,
      init.now ?? T,
    );
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  let n = 0;
  /** Paid teams of an event, added as the admin adds them by hand. */
  const paid = (contest: ContestSlug, count: number) =>
    Array.from({ length: count }, () => {
      n++;
      const r = store.register(
        {
          contest,
          name: `Made Up Team ${n}`,
          members: [1, 2, 3].map((m) => ({
            name: `Pretend Person ${n}${m}`,
            usn: `4MU00ZZ${String(n * 10 + m).padStart(3, "0")}`,
            branch: "Computer Science & Design",
            sem: 3,
          })),
          phone: "9000000001",
          email: "pretend@example.com",
          kit: false,
        },
        { byAdmin: true },
      );
      if (!("team" in r)) throw new Error("not saved");
      return r.team.id;
    });
  const screen = async (now = T) =>
    (await call("judge/screen", { judge: JUDGE, now })).data as unknown as StageData;
  return { store, call, paid, screen };
}

describe("the stage screens' data", () => {
  it("needs the referee or admin passcode, and counts wrong ones", async () => {
    const { call } = setup();
    expect((await call("judge/screen")).status).toBe(401);
    expect((await call("judge/screen", { judge: ADMIN })).status).toBe(200);
    for (let i = 0; i < 20; i++) await call("judge/screen", { judge: "nope" });
    expect((await call("judge/screen", { judge: JUDGE })).status).toBe(429);
  });

  it("never carries Shark Tank marks, contact details or USNs", async () => {
    const { call, paid, screen } = setup();
    const [s] = paid("shark-tank", 1);
    await call(`judge/shark?id=${s}`, {
      method: "PUT",
      judge: JUDGE,
      body: { marks: { problem: 27, feasibility: 26, impact: 17, pitch: 18 } },
    });
    const d = await screen();
    const text = JSON.stringify(d);
    expect(text).not.toMatch(/marks|feasibility|4MU00ZZ|9000000001|example\.com|Pretend/);
    expect(d.teams).toHaveLength(1);
    expect(d.count).toEqual({ students: 3, teams: 1 });
    expect(d.now).toBe(T);
  });

  it("counts paid teams only", async () => {
    const { store, paid, screen } = setup();
    paid("robo-race", 2);
    const id = paid("robo-race", 1)[0]!;
    store.setPay(id, "unpaid");
    expect((await screen()).count).toEqual({ students: 6, teams: 2 });
  });
});

describe("Robo Sumo on the stage", () => {
  async function drawn() {
    const s = setup();
    s.paid("robo-sumo", 4);
    await s.call("judge/sumo/draw", { method: "POST", body: {}, judge: JUDGE });
    return s;
  }

  it("starts a match on the ring and ends it with the winner", async () => {
    const { call, screen } = await drawn();
    let d = await screen();
    expect(stageView("robo-sumo", d, T)).toBe("attract");
    const r = await call("judge/live/sumo", { method: "PUT", judge: JUDGE, body: { key: "1-0" } });
    expect(r.status).toBe(200);
    d = await screen(T + 1000);
    expect(d.live.sumo).toMatchObject({ key: "1-0", startedAt: T, restarts: 0, endedAt: null });
    expect(stageView("robo-sumo", d, T + 1000)).toBe("live");
    const a = d.sumo.draw!.entries[0]![0];
    await call("judge/sumo/winner", {
      method: "PUT",
      judge: JUDGE,
      body: { key: "1-0", winner: a },
      now: T + 50000,
    });
    d = await screen(T + 50000);
    expect(d.live.sumo!.endedAt).toBe(T + 50000);
    expect(stageView("robo-sumo", d, T + 50000 + HOLD_MS.sumo - 1)).toBe("live");
    expect(stageView("robo-sumo", d, T + 50000 + HOLD_MS.sumo)).toBe("attract");
  });

  it("refuses a match that cannot start, and allows only the sudden death restarts in site.ts", async () => {
    const { call } = await drawn();
    const later = await call("judge/live/sumo", {
      method: "PUT",
      judge: JUDGE,
      body: { key: "2-0" },
    });
    expect(later.status).toBe(409);
    const early = await call("judge/live/sumo", {
      method: "PUT",
      judge: JUDGE,
      body: { key: "1-1", restart: true },
    });
    expect(early.status).toBe(409);
    await call("judge/live/sumo", { method: "PUT", judge: JUDGE, body: { key: "1-1" } });
    for (let i = 0; i < botForgeInfo.clocks.sumoSuddenDeaths; i++) {
      const r = await call("judge/live/sumo", {
        method: "PUT",
        judge: JUDGE,
        body: { key: "1-1", restart: true },
        now: T + (i + 1) * 130000,
      });
      expect(r.status).toBe(200);
    }
    const tooMany = await call("judge/live/sumo", {
      method: "PUT",
      judge: JUDGE,
      body: { key: "1-1", restart: true },
    });
    expect(tooMany.status).toBe(409);
    const off = await call("judge/live/sumo", { method: "PUT", judge: JUDGE, body: { key: null } });
    expect((off.data["live"] as { sumo: unknown }).sumo).toBeNull();
  });
});

describe("Robo Race on the stage", () => {
  it("runs the stopwatch from the server's start time, and shows the run once it is saved", async () => {
    const { call, paid, screen } = setup();
    const [a, b] = paid("robo-race", 2);
    const start = await call("judge/live/race", {
      method: "POST",
      judge: JUDGE,
      body: { action: "start", team: a, run: 1 },
    });
    expect(start.status).toBe(200);
    const busy = await call("judge/live/race", {
      method: "POST",
      judge: JUDGE,
      body: { action: "start", team: b, run: 1 },
    });
    expect(busy.status).toBe(409);
    const stop = await call("judge/live/race", {
      method: "POST",
      judge: JUDGE,
      body: { action: "stop" },
      now: T + 42370,
    });
    expect(stop.data["ms"]).toBe(42370);
    // stopped but not saved yet: the next run waits
    expect(
      (
        await call("judge/live/race", {
          method: "POST",
          judge: JUDGE,
          body: { action: "start", team: b, run: 1 },
        })
      ).status,
    ).toBe(409);
    await call(`judge/run?id=${a}`, {
      method: "PUT",
      judge: JUDGE,
      body: { run: 1, time: "42.37", pen: { wheel: 1 } },
      now: T + 60000,
    });
    const d = await screen(T + 60000);
    expect(d.live.race).toMatchObject({
      team: a,
      run: 1,
      startedAt: T,
      stoppedAt: T + 42370,
      savedAt: T + 60000,
      dnf: false,
    });
    expect(d.runs).toHaveLength(1);
    expect(stageView("robo-race", d, T + 60000 + HOLD_MS.race)).toBe("attract");
    // the next run can start now
    expect(
      (
        await call("judge/live/race", {
          method: "POST",
          judge: JUDGE,
          body: { action: "start", team: b, run: 1 },
          now: T + 70000,
        })
      ).status,
    ).toBe(200);
  });

  it("saves did not finish at once, and cancel takes a false start away", async () => {
    const { call, paid, screen } = setup();
    const [a] = paid("robo-race", 1);
    await call("judge/live/race", {
      method: "POST",
      judge: JUDGE,
      body: { action: "start", team: a, run: 3 },
    });
    await call("judge/live/race", { method: "POST", judge: JUDGE, body: { action: "cancel" } });
    expect((await screen()).live.race).toBeNull();
    await call("judge/live/race", {
      method: "POST",
      judge: JUDGE,
      body: { action: "start", team: a, run: 3 },
    });
    await call("judge/live/race", {
      method: "POST",
      judge: JUDGE,
      body: { action: "dnf" },
      now: T + 9000,
    });
    const d = await screen(T + 9000);
    expect(d.live.race).toMatchObject({ dnf: true, savedAt: T + 9000 });
    expect(d.runs[0]).toMatchObject({ team: a, run: 3, ms: null });
  });

  it("only starts a paid Robo Race team", async () => {
    const { call, paid } = setup();
    const [s] = paid("robo-sumo", 1);
    const r = await call("judge/live/race", {
      method: "POST",
      judge: JUDGE,
      body: { action: "start", team: s, run: 1 },
    });
    expect(r.status).toBe(409);
    // each team gets one run: run 2 is refused
    const [c] = paid("robo-race", 1);
    const two = await call("judge/live/race", {
      method: "POST",
      judge: JUDGE,
      body: { action: "start", team: c, run: 2 },
    });
    expect(two.status).toBe(400);
  });
});

describe("Shark Tank on the stage", () => {
  it("goes through the teams in order with the pitch and question clocks", async () => {
    const { call, paid, screen } = setup();
    const [a, b] = paid("shark-tank", 2);
    const send = (body: Record<string, unknown>, now = T) =>
      call("judge/live/shark", { method: "POST", judge: JUDGE, body, now });
    expect((await send({ action: "pitch" })).status).toBe(409);
    await send({ action: "next" });
    expect((await screen()).live.shark).toMatchObject({ team: a, phase: "ready" });
    await send({ action: "pitch" });
    const pitchMs = botForgeInfo.clocks.sharkPitch * 1000;
    expect((await screen()).live.shark).toMatchObject({ phase: "pitch", endsAt: T + pitchMs });
    await send({ action: "pause" }, T + 60000);
    expect((await screen()).live.shark).toMatchObject({ endsAt: null, left: pitchMs - 60000 });
    await send({ action: "resume" }, T + 90000);
    expect((await screen()).live.shark).toMatchObject({ endsAt: T + 30000 + pitchMs });
    await send({ action: "questions" }, T + 400000);
    expect((await screen()).live.shark).toMatchObject({
      phase: "questions",
      endsAt: T + 400000 + botForgeInfo.clocks.sharkQuestions * 1000,
    });
    await send({ action: "next" });
    expect((await screen()).live.shark).toMatchObject({ team: b, phase: "ready", endsAt: null });
    expect((await send({ action: "next" })).status).toBe(409);
    await send({ action: "team", team: a });
    expect((await screen()).live.shark.team).toBe(a);
  });
});

describe("screen modes and the prize reveal", () => {
  it("lets a coordinator hold a screen on attract or live", async () => {
    const { call, screen } = setup();
    await call("judge/screen/mode", {
      method: "PUT",
      judge: JUDGE,
      body: { screen: "robo-race", mode: "live" },
    });
    await call("judge/screen/mode", { method: "PUT", judge: JUDGE, body: { shark3d: false } });
    const d = await screen();
    expect(d.modes).toEqual({ "robo-sumo": "auto", "robo-race": "live", "shark-tank": "auto" });
    expect(d.shark3d).toBe(false);
    expect(stageView("robo-race", d, T)).toBe("live");
    const bad = await call("judge/screen/mode", {
      method: "PUT",
      judge: JUDGE,
      body: { screen: "robo-race", mode: "party" },
    });
    expect(bad.status).toBe(400);
  });

  it("reveals 2nd, then 1st, with names only, from the admin page only", async () => {
    const { call, paid, screen } = setup();
    const [a, b] = paid("robo-sumo", 2);
    await call("judge/sumo/draw", { method: "POST", body: {}, judge: JUDGE });
    const early = await call("admin/reveal", {
      method: "PUT",
      pass: ADMIN,
      body: { contest: "robo-sumo", step: 1 },
    });
    expect(early.status).toBe(409);
    await call("judge/sumo/winner", {
      method: "PUT",
      judge: JUDGE,
      body: { key: "1-0", winner: b },
    });
    expect(
      (
        await call("admin/reveal", {
          method: "PUT",
          judge: JUDGE,
          body: { contest: "robo-sumo", step: 1 },
        })
      ).status,
    ).toBe(401);
    await call("admin/reveal", {
      method: "PUT",
      pass: ADMIN,
      body: { contest: "robo-sumo", step: 1 },
    });
    let d = await screen();
    expect(stageView("shark-tank", d, T)).toBe("reveal");
    expect(d.reveal!.places.map((p) => p.place)).toEqual([2]);
    expect(d.reveal!.places[0]!.name).toBe(`Made Up Team ${a}`);
    await call("admin/reveal", {
      method: "PUT",
      pass: ADMIN,
      body: { contest: "robo-sumo", step: 2 },
    });
    d = await screen();
    expect(d.reveal!.places.map((p) => p.place).sort()).toEqual([1, 2]);
    expect(Object.keys(d.reveal!.places[0]!).sort()).toEqual(["members", "name", "place"]);
    expect(JSON.stringify(d.reveal)).not.toMatch(/4MU00ZZ|9000000001|example\.com/);
    // revealing does not publish the results page
    expect((await call("results")).data["published"]).toBe(false);
    await call("admin/reveal", { method: "PUT", pass: ADMIN, body: { off: true } });
    expect((await screen()).reveal).toBeNull();
  });
});
