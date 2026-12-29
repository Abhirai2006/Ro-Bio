import { describe, expect, it } from "vitest";
import { byRank, coreTeam, coreTeamSize, currentSem, memberCount, ordinal } from "./site";
import { memberThought } from "./robo-talk";

describe("core team", () => {
  it("moves everyone up one semester", () => {
    expect(currentSem(4)).toBe(5);
    expect(currentSem(6)).toBe(7);
  });
  it("never shows 9th sem", () => {
    const all = coreTeam.flatMap((s) => s.members);
    expect(Math.max(...all.map((x) => currentSem(x.sem)))).toBeLessThan(9);
  });
  it("has no fundraising squad and counts the team from the list", () => {
    expect(coreTeam.some((s) => s.title === "Fundraising")).toBe(false);
    expect(coreTeamSize).toBe(35);
  });
  it("Abhishek Rai A is Secretary, in the office bearers only, 5th sem AIML", () => {
    const top = coreTeam.find((s) => s.title === "Office Bearers")!;
    const ab = top.members.find((x) => x.name === "Abhishek Rai A")!;
    expect(ab).toMatchObject({ dept: "AIML", role: "Secretary" });
    expect(currentSem(ab.sem)).toBe(5);
    const all = coreTeam.flatMap((s) => s.members.map((x) => x.name));
    expect(all.filter((n) => n === "Abhishek Rai A")).toHaveLength(1);
  });
  it("Deekshitha H and Amina Aslam are no longer on the core team", () => {
    const all = coreTeam.flatMap((s) => s.members.map((x) => x.name));
    expect(all).not.toContain("Deekshitha H");
    expect(all).not.toContain("Amina Aslam");
  });
  it("Thushar K L is president", () => {
    expect(coreTeam[0]!.members[0]!).toMatchObject({ name: "Thushar K L", role: "President" });
  });
});

describe("supporting members", () => {
  const all = coreTeam.flatMap((s) => s.members.map((x) => ({ ...x, squad: s })));
  const supporting = all.filter((x) => x.supporting);

  it("sit on a squad page, never with the office bearers, and have no head or role", () => {
    expect(supporting.length).toBeGreaterThan(0);
    for (const x of supporting) {
      expect(x.squad.slug, x.name).toBeDefined();
      expect(x.head, x.name).toBeFalsy();
      expect(x.role, x.name).toBeUndefined();
    }
  });
  it("are not counted as core members, and the count line says both", () => {
    expect(coreTeamSize).toBe(all.length - supporting.length);
    const withSupport = coreTeam.find((s) => s.members.some((x) => x.supporting))!;
    const n = withSupport.members.filter((x) => x.supporting).length;
    expect(memberCount(withSupport)).toBe(
      `${withSupport.members.length - n} core + ${n} supporting`,
    );
    const without = coreTeam.find((s) => s.members.every((x) => !x.supporting))!;
    expect(memberCount(without)).toBe(`${without.members.length} members`);
  });
  it("come after the head and the core members on a squad page", () => {
    for (const s of coreTeam.filter((q) => q.members.some((x) => x.supporting))) {
      const ranked = [...s.members].sort(byRank);
      const firstSupporting = ranked.findIndex((x) => x.supporting);
      expect(ranked.slice(firstSupporting).every((x) => x.supporting)).toBe(true);
      expect(ranked[0]!.head).toBe(true);
    }
  });
  it("show the semester they are in now, because currentSem adds one", () => {
    for (const x of all.filter((a) => a.sem === 0 || a.sem === 2))
      expect([1, 3]).toContain(currentSem(x.sem));
  });
  it("get a line from Robo that says they are supporting", () => {
    const x = supporting[0]!;
    expect(memberThought(x, x.squad.title)).toContain("supporting member");
  });
});

describe("ordinal", () => {
  it("says 1st, 2nd, 3rd and 4th, not 1th", () => {
    expect([1, 2, 3, 4, 5, 7, 11, 12, 13, 21].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "5th",
      "7th",
      "11th",
      "12th",
      "13th",
      "21st",
    ]);
  });
});
