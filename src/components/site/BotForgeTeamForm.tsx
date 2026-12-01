// The Bot Forge team form, shared by the register page and the admin page (spot entries on the day, and teams
// the admin adds by hand after they have paid).
import { Link } from "@tanstack/react-router";
import { useState, type FormEvent, type ReactNode } from "react";
import { bigBtn } from "@/components/site/BotForge";
import { BF_SEMS } from "@/lib/bot-forge";
import { BRANCHES } from "@/lib/certificates";
import { botForgeInfo, contestBySlug, rupees, type ContestSlug } from "@/lib/site";

export const field = "mt-1 block w-full border-2 border-border bg-background px-3 py-2.5 text-base";
const choice = (on: boolean) =>
  `flex cursor-pointer items-start gap-3 border-2 border-border p-4 ${on ? "bg-primary text-primary-foreground" : "bg-background"}`;

export type MemberForm = { name: string; usn: string; branch: string; sem: string };
export const blankMember = (): MemberForm => ({ name: "", usn: "", branch: "", sem: "" });

/** What the server says back about a team it saved. */
export type Saved = {
  code: string;
  name: string;
  contest: ContestSlug;
  kit: boolean;
  kitGone: boolean;
};

/**
 * The team form. The public register page sends it to /api/bot-forge/register; the admin page uses it for
 * spot entries at the venue on the day (`spot`) and for teams it adds by hand after they have paid (`byAdmin`,
 * with a UTR box and a special-request tick that allows a smaller team and no WhatsApp or email).
 */
export function TeamForm({
  start,
  kits,
  spot = false,
  byAdmin = false,
  send,
  onDone,
}: {
  start?: ContestSlug | undefined;
  kits: Record<string, number>;
  spot?: boolean;
  byAdmin?: boolean;
  send: (body: Record<string, unknown>) => Promise<Saved>;
  onDone: (d: Saved & { phone: string }) => void;
}) {
  const [contest, setContest] = useState<ContestSlug | "">(start ?? "");
  const c = contest ? contestBySlug(contest) : undefined;
  const [name, setName] = useState("");
  const [members, setMembers] = useState<MemberForm[]>(() =>
    Array.from({ length: (start && contestBySlug(start)?.team[0]) || 3 }, blankMember),
  );
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [kit, setKit] = useState(false);
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [special, setSpecial] = useState(false);
  const [utr, setUtr] = useState("");
  const staff = spot || byAdmin;
  const least = c ? (special ? 1 : c.team[0]) : 1;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const kitsLeft = c && c.kits ? (kits[c.slug] ?? 0) : 0;

  // A new contest: keep the members typed so far, within that contest's team size.
  const pick = (slug: ContestSlug) => {
    const next = contestBySlug(slug)!;
    setContest(slug);
    setKit(false);
    setMembers((m) => {
      const kept = m.slice(0, next.team[1]);
      while (kept.length < next.team[0]) kept.push(blankMember());
      return kept;
    });
  };
  const setMember = (i: number, k: keyof MemberForm, v: string) =>
    setMembers((m) => m.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!c) return setError("Pick the event your team enters.");
    setBusy(true);
    setError("");
    try {
      const r = await send({
        contest: c.slug,
        name,
        members: members.map((m) => ({ ...m, sem: Number(m.sem) })),
        phone,
        email,
        kit,
        consent,
        ...(staff ? {} : { website }),
        ...(byAdmin ? { special, utr } : {}),
      });
      onDone({ ...r, phone });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="relative space-y-6 border-2 border-border bg-card p-5 shadow-hard"
    >
      <p className="text-sm text-muted-foreground">Everything marked * is needed.</p>
      <fieldset>
        <legend className="font-bold">Which event? *</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          {botForgeInfo.contests.map((o) => (
            <label key={o.slug} className={choice(contest === o.slug)}>
              <input
                type="radio"
                name="contest"
                required
                checked={contest === o.slug}
                onChange={() => pick(o.slug)}
                className="mt-1.5"
              />
              <span>
                <b className="block font-display text-lg">{o.title}</b>
                <span className="block text-sm">
                  Teams of {o.team[0]} to {o.team[1]}
                </span>
                <span className="block text-sm">
                  {rupees(o.prizes[0])} + {rupees(o.prizes[1])} prizes
                </span>
              </span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          A team enters one event only.{" "}
          {c && (
            <Link
              to="/events/bot-forge/$contest"
              params={{ contest: c.slug }}
              className="underline"
            >
              Read the {c.title} rules
            </Link>
          )}
        </p>
      </fieldset>

      <label className="block">
        <span className="font-bold">Team name {special ? "(blank: the leader's name)" : "*"}</span>
        <input
          id="bf-team"
          required={!special}
          minLength={2}
          maxLength={40}
          className={field}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>

      <fieldset className="space-y-4">
        <legend className="font-bold">
          Team members *{" "}
          {c && (
            <span className="font-normal text-muted-foreground">
              ({least} to {c.team[1]}, the team leader first)
            </span>
          )}
        </legend>
        {members.map((m, i) => (
          <Member key={i} i={i} m={m} set={setMember}>
            {c && members.length > least && i > 0 && (
              <button
                type="button"
                className="text-sm font-bold text-destructive underline"
                onClick={() => setMembers((all) => all.filter((_, j) => j !== i))}
              >
                Remove member {i + 1}
              </button>
            )}
          </Member>
        ))}
        {(!c || members.length < c.team[1]) && (
          <button
            type="button"
            className="border-2 border-border bg-secondary px-4 py-2 font-bold"
            onClick={() => setMembers((all) => [...all, blankMember()])}
            disabled={!c}
          >
            {c ? "Add a member" : "Pick an event to add members"}
          </button>
        )}
      </fieldset>

      {byAdmin && (
        <div className="space-y-4 border-2 border-dashed border-border p-4">
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5 shrink-0"
              checked={special}
              onChange={(e) => setSpecial(e.target.checked)}
            />
            <span>
              <b>Special request</b>
              <span className="block text-sm text-muted-foreground">
                The team may be smaller than the event's smallest team, down to one student, and the
                WhatsApp number and email may be left blank. Only for teams the club has agreed to.
              </span>
            </span>
          </label>
          <label className="block">
            <span className="font-bold">UPI transaction number (UTR)</span>
            <input
              id="bf-utr"
              inputMode="numeric"
              maxLength={16}
              placeholder="12 digits, blank if paid in cash"
              className={field}
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
            />
          </label>
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block">
          <span className="font-bold">
            Team leader's WhatsApp number {special ? "(optional)" : "*"}
          </span>
          <input
            id="bf-phone"
            type="tel"
            inputMode="tel"
            required={!special}
            maxLength={16}
            autoComplete="tel"
            placeholder="10 digits"
            className={field}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="font-bold">Team leader's email {special ? "(optional)" : "*"}</span>
          <input
            id="bf-email"
            type="email"
            required={!special}
            maxLength={120}
            autoComplete="email"
            className={field}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
      </div>

      {c && c.kits > 0 && (
        <label className="flex items-start gap-3 border-2 border-dashed border-border p-4">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0"
            checked={kit}
            disabled={kitsLeft <= 0}
            onChange={(e) => setKit(e.target.checked)}
          />
          <span>
            <b>We want a club kit</b>{" "}
            <span className="text-sm">
              ({kitsLeft > 0 ? `${kitsLeft} of ${c.kits} left` : "all kits are taken"})
            </span>
            <span className="block text-sm text-muted-foreground">
              First come, first served. If your team damages any part of the kit, your team pays for
              it. {kitsLeft <= 0 && "Bring your own components and materials."}
            </span>
          </span>
        </label>
      )}

      {/* People never see this box. Bots fill it in, and the server then saves nothing. */}
      {!staff && (
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label>
            Website
            <input
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </label>
        </div>
      )}

      <label className="flex items-start gap-3">
        <input
          id="bf-consent"
          type="checkbox"
          required
          className="mt-1 h-5 w-5 shrink-0"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        <span className="text-sm">
          {staff && <b>Read this to the team, then tick it if they agree. </b>}I agree that RO-BIO
          may use these details only to run Bot Forge: to check our team in, contact our team leader
          and make our certificates. If our team wins, our team name and our members' names will be
          shown on the Bot Forge results page. Every member has agreed to this.{" "}
          <Link to="/privacy" className="underline">
            Privacy Policy
          </Link>
        </span>
      </label>

      {error && (
        <p role="alert" className="border-2 border-destructive bg-destructive/10 p-3 font-bold">
          {error}
        </p>
      )}
      <button type="submit" className={bigBtn} disabled={busy}>
        {busy
          ? "Sending..."
          : spot
            ? "Add this spot entry"
            : byAdmin
              ? "Add this team"
              : "Register our team"}
      </button>
      <p className="text-sm text-muted-foreground">
        {spot
          ? `A spot entry is saved as paid. Take the ${rupees(botForgeInfo.fee)} fee at the desk first.`
          : byAdmin
            ? "The team is saved as paid. Add it only once you have its fee."
            : `Next you pay ${rupees(botForgeInfo.fee)} by UPI and send us the transaction number.`}
      </p>
    </form>
  );
}

export function Member({
  i,
  m,
  set,
  children,
}: {
  i: number;
  m: MemberForm;
  set: (i: number, k: keyof MemberForm, v: string) => void;
  children?: ReactNode;
}) {
  const id = (k: string) => `bf-m${i}-${k}`;
  return (
    <div className="border-2 border-border bg-background p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-pixel text-[10px] text-primary">
          {i === 0 ? "TEAM LEADER" : `MEMBER ${i + 1}`}
        </p>
        {children}
      </div>
      <div className="mt-2 grid gap-4 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="text-sm font-bold">Full name *</span>
          <input
            id={id("name")}
            required
            maxLength={60}
            className={field}
            value={m.name}
            onChange={(e) => set(i, "name", e.target.value)}
          />
        </label>
        <label className="block">
          <span className="text-sm font-bold">Semester *</span>
          <select
            id={id("sem")}
            required
            className={field}
            value={m.sem}
            onChange={(e) => set(i, "sem", e.target.value)}
          >
            <option value="">Pick</option>
            {BF_SEMS.map((s) => (
              <option key={s} value={s}>
                Semester {s}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-bold">USN{m.sem && m.sem !== "1" ? " *" : ""}</span>
          <input
            id={id("usn")}
            required={!!m.sem && m.sem !== "1"}
            maxLength={20}
            autoCapitalize="characters"
            placeholder={m.sem === "1" ? "Blank if you have none yet" : ""}
            className={`${field} uppercase`}
            value={m.usn}
            onChange={(e) => set(i, "usn", e.target.value)}
          />
        </label>
        <label className="block sm:col-span-2">
          <span className="text-sm font-bold">Branch *</span>
          <select
            id={id("branch")}
            required
            className={field}
            value={m.branch}
            onChange={(e) => set(i, "branch", e.target.value)}
          >
            <option value="">Pick the branch</option>
            {BRANCHES.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
