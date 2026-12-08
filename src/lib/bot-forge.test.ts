import { describe, expect, it } from "vitest";
import {
  cleanTeamCode,
  cleanUtr,
  contestRules,
  generalRules,
  teamsSheet,
  upiLink,
  validateTeam,
  type Team,
} from "./bot-forge";
import { botForgeInfo, rupees } from "./site";

const member = (n: number, extra: Record<string, unknown> = {}) => ({
  name: `test student ${n}`,
  usn: `4mu00ts0${n}`,
  branch: "Computer Science & Design",
  sem: 3,
  ...extra,
});
const form = (extra: Record<string, unknown> = {}) => ({
  contest: "robo-sumo",
  name: "  Iron   Bulls ",
  members: [member(1), member(2), member(3)],
  phone: "+91 90000 00000",
  email: "Leader@Example.com",
  kit: true,
  consent: true,
  ...extra,
});
const withFirst = (extra: Record<string, unknown>) =>
  form({ members: [member(1, extra), member(2), member(3)] });

describe("Bot Forge team form", () => {
  it("tidies a good team", () => {
    const v = validateTeam(form());
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.value.name).toBe("Iron Bulls");
    expect(v.value.phone).toBe("9000000000");
    expect(v.value.email).toBe("leader@example.com");
    expect(v.value.members[0]).toEqual({
      name: "Test Student 1",
      usn: "4MU00TS01",
      branch: "Computer Science & Design",
      sem: 3,
    });
    expect(v.value.kit).toBe(true);
  });
  it("never gives a Shark Tank team a kit", () => {
    const v = validateTeam(form({ contest: "shark-tank" }));
    expect(v.ok && v.value.kit).toBe(false);
  });
  it("lets a 1st semester student leave the USN blank, nobody else", () => {
    expect(validateTeam(withFirst({ usn: "", sem: 1 })).ok).toBe(true);
    expect(validateTeam(withFirst({ usn: "" })).ok).toBe(false);
  });
  it("refuses the same USN twice in one team", () => {
    const v = validateTeam(form({ members: [member(1), member(1), member(3)] }));
    expect(!v.ok && v.error).toMatch(/twice/);
  });
  it("needs the consent tick, a real branch and a semester from 1 to 8", () => {
    expect(validateTeam(form({ consent: false })).ok).toBe(false);
    expect(validateTeam(withFirst({ branch: "Arts" })).ok).toBe(false);
    expect(validateTeam(withFirst({ sem: 9 })).ok).toBe(false);
  });
  it("reads team numbers and UTRs however they are typed", () => {
    expect(cleanTeamCode("sumo 7")).toBe("SUMO-07");
    expect(cleanTeamCode("SHARK-12")).toBe("SHARK-12");
    expect(cleanTeamCode("FOO-01")).toBe("");
    expect(cleanUtr("1234 5678 9012")).toBe("123456789012");
    expect(cleanUtr("12345")).toBe("");
  });
});

describe("Bot Forge rules and payment", () => {
  it("takes its numbers from site.ts and uses no em or en dashes", () => {
    const all = [
      ...generalRules(),
      ...botForgeInfo.contests.flatMap((c) =>
        contestRules(c.slug).flatMap((s) => [s.title, ...s.points]),
      ),
    ].join(" ");
    expect(all).not.toMatch(/[\u2013\u2014]/);
    expect(generalRules().join(" ")).toContain(rupees(botForgeInfo.fee));
    expect(generalRules().join(" ")).toContain(
      "valuable goodies along with a participation certificate",
    );
    const sumo = botForgeInfo.contests.find((c) => c.slug === "robo-sumo")!;
    expect(
      contestRules("robo-sumo")
        .flatMap((s) => s.points)
        .join(" "),
    ).toContain(`${sumo.kits} kits`);
    expect(
      contestRules("shark-tank")
        .flatMap((s) => s.points)
        .join(" "),
    ).toMatch(/5 minutes to pitch, then 2 minutes/);
  });
  it("is final, with the kit, the shell, the weight limits and no size limit", () => {
    expect(botForgeInfo.rulesDraft).toBe(false);
    const text = (slug: "robo-sumo" | "robo-race") =>
      contestRules(slug)
        .flatMap((s) => s.points)
        .join(" ");
    expect(text("robo-sumo")).toContain("3 kg or less");
    expect(text("robo-race")).toContain("1.5 kg or less");
    for (const slug of ["robo-sumo", "robo-race"] as const) {
      expect(text(slug)).toContain("There is no size limit");
      expect(text(slug)).not.toMatch(/\d+ x \d+ x \d+ cm/);
      expect(text(slug)).toContain("TB6612FNG");
      expect(text(slug)).toContain("except metal");
      expect(text(slug)).toContain("Give the kit back");
      expect(text(slug)).toContain("Arduino IDE");
    }
    expect(text("robo-sumo")).toMatch(/byes go to the best build scores/);
    expect(text("robo-race")).toContain("5, 2 and 1 seconds off");
    expect(text("robo-race")).toContain(
      "Look marks are given and noted, but they do not change your time.",
    );
    expect(text("robo-race")).not.toContain("Every look mark takes");
    expect(text("robo-race")).toContain("2 seconds each time: the robot's code goes wrong");
    expect(text("robo-race")).toContain(
      "Every wrong wire found at the build check adds 0.5 seconds.",
    );
    expect(text("robo-race")).toContain("found and fixed before your run takes 10 seconds off");
    expect(text("robo-sumo")).toContain("Every wrong wire takes 1 build point off");
    expect(text("robo-sumo")).toContain("The coordinators never put mistakes in your code.");
    expect(generalRules().join(" ")).not.toMatch(/may change these rules/);
  });
  it("gives Robo Race one run, the cone and Dual-Line rules, and every obstacle covered", () => {
    const race = contestRules("robo-race");
    const text = race.flatMap((s) => s.points).join(" ");
    expect(text).toContain("Each team gets 1 run.");
    expect(text).toContain("There is no second chance.");
    expect(text).not.toMatch(/2 runs|faster run/);
    expect(text).toContain("Your robot must cover every obstacle on the track.");
    expect(text).toContain(
      "The Dual-Line Challenge is a stretch of the track marked by two lines.",
    );
    const pens = race.find((s) => s.title === "Penalties, added to your time")!.points;
    expect(pens).toContain("3 seconds each time: one wheel goes off the track.");
    expect(pens.join(" ")).toContain("5 seconds: every 2 cones the robot touches or knocks over.");
    const back = race.find((s) => s.title === "Going back, with the clock running")!.points;
    expect(back.join(" ")).toMatch(
      /fails the Dual-Line Challenge\. It goes back to the checkpoint/,
    );
    expect(back.join(" ")).toMatch(/skips an obstacle\. It goes back and does that obstacle/);
  });
  it("builds a UPI link with the fee and the team number in the note", () => {
    const link = upiLink("SUMO-07");
    expect(link.startsWith("upi://pay?")).toBe(true);
    expect(link).toContain(`am=${botForgeInfo.fee}.00`);
    expect(link).toContain("tn=Bot%20Forge%20SUMO-07");
    expect(link).toContain(`pa=${botForgeInfo.upi.id}&`);
  });
  it("puts one team on each row of the Excel file", () => {
    const t: Team = {
      id: 1,
      code: "SUMO-01",
      contest: "robo-sumo",
      name: "Iron Bulls",
      members: [{ name: "Test Student", usn: "", branch: "Computer Science & Design", sem: 1 }],
      phone: "9000000000",
      email: "leader@example.com",
      kit: true,
      utr: "",
      pay: "unpaid",
      addedAt: 0,
      spot: true,
    };
    const rows = teamsSheet([t]);
    expect(rows).toHaveLength(2);
    expect(rows[1]![4]).toBe("no USN yet");
    expect(rows[1]![rows[0]!.indexOf("Entry")]).toBe("Spot entry");
  });
});

describe("participant counts", () => {
  it("adds up all students and the ones in paid teams", async () => {
    const { participantCounts, totalsRows } = await import("./bot-forge");
    const m = { name: "Test Student", usn: "", branch: "Computer Science & Design", sem: 1 };
    const teams = [
      { contest: "robo-sumo" as const, pay: "paid" as const, members: [m, m, m] },
      { contest: "robo-sumo" as const, pay: "unpaid" as const, members: [m, m, m, m] },
      { contest: "shark-tank" as const, pay: "paid" as const, members: [m] },
    ];
    const { total, byContest } = participantCounts(teams);
    expect(total).toEqual({ teams: 3, students: 8, paidTeams: 2, paidStudents: 4 });
    expect(byContest["robo-sumo"]).toEqual({
      teams: 2,
      students: 7,
      paidTeams: 1,
      paidStudents: 3,
    });
    expect(byContest["robo-race"].teams).toBe(0);
    const rows = totalsRows(teams as never);
    expect(rows.at(-1)).toEqual([
      "All of Bot Forge",
      "",
      "3 teams, 2 paid",
      "8 students, 4 in paid teams",
    ]);
  });
});
