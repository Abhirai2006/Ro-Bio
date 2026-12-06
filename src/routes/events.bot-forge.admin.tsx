import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  blankMember,
  Member,
  TeamForm,
  type MemberForm,
  type Saved,
} from "@/components/site/BotForgeTeamForm";
import type { ResultPlace } from "@/components/site/BotForge";
import {
  botForgeApi,
  PAY_LABEL,
  participantCounts,
  teamsSheet,
  totalsRows,
  type PayStatus,
  type Team,
} from "@/lib/bot-forge";
import type { Reveal } from "@/lib/bot-forge-stage";
import { xlsxFile } from "@/lib/xlsx";
import { botForge, botForgeInfo, contestBySlug, eventDate, type ContestSlug } from "@/lib/site";

export const Route = createFileRoute("/events/bot-forge/admin")({
  head: () => ({
    meta: [{ title: "Bot Forge admin | RO-BIO" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: AdminPage,
});

const KEY = "robio-botforge-admin";
const readPass = () => {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};
const savePass = (p: string) => {
  try {
    if (p) sessionStorage.setItem(KEY, p);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the admin types it again next time */
  }
};

const input = "mt-1 block w-full border-2 border-border bg-background px-3 py-2";
const primary =
  "border-2 border-border bg-primary px-4 py-2 font-bold text-primary-foreground shadow-hard disabled:opacity-60";
const plain = "border-2 border-border bg-card px-3 py-1.5 text-sm font-bold disabled:opacity-60";
const th =
  "border-b-2 border-border bg-secondary px-2 py-1.5 text-left font-pixel text-[10px] tracking-wider";
const td = "border-b border-input px-2 py-1.5 align-top";

type Note = { kind: "ok" | "err"; text: string } | null;
type List = {
  teams: Team[];
  kits: Record<string, number>;
  paused: boolean;
  reason: string;
  spotOpen: boolean;
  published: boolean;
  podiums: { contest: ContestSlug; places: ResultPlace[]; unsettled: boolean }[];
  /** The prize reveal on the stage screens, while it runs. */
  reveal?: Reveal | null;
};

function AdminPage() {
  const [pass, setPass] = useState<string | null>(null);
  useEffect(() => setPass(readPass()), []);
  if (pass === null)
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 font-pixel text-sm text-primary">LOADING…</div>
    );
  if (!pass)
    return (
      <Gate
        onIn={(p) => {
          savePass(p);
          setPass(p);
        }}
      />
    );
  return (
    <Admin
      pass={pass}
      onOut={() => {
        savePass("");
        setPass("");
      }}
    />
  );
}

function Gate({ onIn }: { onIn: (p: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const p = String(new FormData(e.currentTarget).get("passcode") ?? "").trim();
    if (!p) return setError("Type the passcode.");
    setBusy(true);
    setError("");
    try {
      await botForgeApi("admin/check", {}, p);
      onIn(p);
    } catch (err) {
      setError((err as Error).message || "Could not reach the server. Check your internet.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mx-auto max-w-md px-4 py-14">
      <p className="font-pixel text-xs text-primary">BOT FORGE / ADMIN ONLY</p>
      <h1 className="mt-3 text-4xl font-black">Bot Forge admin</h1>
      <p className="mt-3 text-muted-foreground">
        Enter the admin passcode. It stays in this tab only, until you close it.
      </p>
      <form
        onSubmit={(e) => void submit(e)}
        className="mt-8 space-y-5 border-2 border-border bg-card p-5 shadow-hard"
      >
        <label className="block">
          <span className="font-bold">Passcode</span>
          <input
            name="passcode"
            type="password"
            autoComplete="current-password"
            className={input}
          />
        </label>
        {error && (
          <p role="alert" className="font-bold text-destructive">
            {error}
          </p>
        )}
        <button type="submit" className={primary} disabled={busy}>
          {busy ? "Checking..." : "Open"}
        </button>
      </form>
    </section>
  );
}

function download(name: string, data: Uint8Array<ArrayBuffer>) {
  const url = URL.createObjectURL(
    new Blob([data], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function Admin({ pass, onOut }: { pass: string; onOut: () => void }) {
  const [list, setList] = useState<List | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [show, setShow] = useState<ContestSlug | "all">("all");
  const [find, setFind] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);

  const call = useCallback(
    <T,>(path: string, init: RequestInit = {}) => botForgeApi<T>(path, init, pass),
    [pass],
  );
  const load = useCallback(async () => {
    try {
      setList(await call<List>("admin/list"));
    } catch (err) {
      const m = (err as Error).message;
      if (/passcode/i.test(m)) onOut();
      setNote({ kind: "err", text: m });
    }
  }, [call, onOut]);
  useEffect(() => void load(), [load]);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setNote(null);
    try {
      await fn();
      await load();
      setNote({ kind: "ok", text: ok });
    } catch (err) {
      setNote({ kind: "err", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const teams = useMemo(() => {
    const q = find.trim().toLowerCase();
    return (list?.teams ?? []).filter(
      (t) =>
        (show === "all" || t.contest === show) &&
        (!q ||
          [t.code, t.name, t.phone, t.email, t.utr, ...t.members.flatMap((m) => [m.name, m.usn])]
            .join(" ")
            .toLowerCase()
            .includes(q)),
    );
  }, [list, show, find]);

  if (!list)
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <p className="font-pixel text-sm text-primary">LOADING…</p>
        {note && <p className="mt-4 font-bold text-destructive">{note.text}</p>}
      </div>
    );
  const all = list.teams;
  const tally = participantCounts(all);

  return (
    <section className="mx-auto max-w-7xl px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-pixel text-xs text-primary">BOT FORGE / ADMIN</p>
          <h1 className="mt-2 text-4xl font-black">Teams</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={plain} onClick={() => void load()}>
            Reload
          </button>
          <button type="button" className={plain} onClick={onOut}>
            Lock this tab
          </button>
        </div>
      </div>

      <div className="mt-6 border-2 border-border bg-ink p-4 text-paper shadow-hard-violet">
        <p className="font-pixel text-[10px] text-lens">PARTICIPANTS, ALL EVENTS</p>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <span>
            <span className="text-4xl font-black">{tally.total.students}</span> students
          </span>
          <span>
            <span className="text-2xl font-black">{tally.total.teams}</span> teams
          </span>
          <span>
            <span className="text-2xl font-black text-lilac">{tally.total.paidStudents}</span>{" "}
            students in {tally.total.paidTeams} paid teams
          </span>
        </p>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {botForgeInfo.contests.map((c) => {
          const n = tally.byContest[c.slug];
          return (
            <div key={c.slug} className="border-2 border-border bg-card p-4 shadow-hard">
              <p className="font-pixel text-[10px] text-primary">{c.title.toUpperCase()}</p>
              <p className="mt-1 text-3xl font-black">{n.teams}</p>
              <p className="text-sm">
                teams, {n.paidTeams} paid
                {c.kits > 0 && `, ${list.kits[c.slug] ?? 0} of ${c.kits} kits left`}
              </p>
              <p className="mt-1 text-sm font-bold">
                {n.students} students, {n.paidStudents} in paid teams
              </p>
            </div>
          );
        })}
        <div className="border-2 border-border bg-card p-4 shadow-hard">
          <p className="font-pixel text-[10px] text-primary">REGISTRATION</p>
          <p className="mt-1 font-bold">
            {list.reason ? list.reason : "Open: the form is taking teams."}
          </p>
          <button
            type="button"
            className={`${plain} mt-2`}
            disabled={busy}
            onClick={() =>
              void act(
                () =>
                  call("admin/signups", {
                    method: "PUT",
                    body: JSON.stringify({ paused: !list.paused }),
                  }),
                list.paused ? "Registration resumed." : "Registration paused.",
              )
            }
          >
            {list.paused ? "Resume registration" : "Pause registration"}
          </button>
        </div>
      </div>

      <ResultsBox list={list} busy={busy} act={act} call={call} />

      <RevealBox list={list} busy={busy} act={act} call={call} />

      <SpotEntry
        list={list}
        call={call}
        onAdded={(text) => void load().then(() => setNote({ kind: "ok", text }))}
      />

      <AddTeam
        list={list}
        call={call}
        onAdded={(text) => void load().then(() => setNote({ kind: "ok", text }))}
      />

      <div className="mt-6 flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="text-sm font-bold">Contest</span>
          <select
            className={input}
            value={show}
            onChange={(e) => setShow(e.target.value as ContestSlug | "all")}
          >
            <option value="all">All events</option>
            {botForgeInfo.contests.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
        <label className="block min-w-[14rem] flex-1">
          <span className="text-sm font-bold">Find</span>
          <input
            className={input}
            placeholder="Team, name, USN, phone or UTR"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
        </label>
        <button
          type="button"
          className={primary}
          disabled={!all.length}
          onClick={() =>
            download(
              "bot-forge-teams.xlsx",
              xlsxFile(
                [...teamsSheet(all), ...totalsRows(all)],
                "Bot Forge teams",
                [12, 12, 22, 26, 16, 34, 14, 28, 9, 11, 15, 24, 20],
              ),
            )
          }
        >
          Download Excel
        </button>
        <button
          type="button"
          className={plain}
          disabled={!all.length}
          onClick={() => {
            void navigator.clipboard
              ?.writeText([...new Set(all.map((t) => t.email))].join(", "))
              .then(() => setNote({ kind: "ok", text: "Leaders' emails copied." }));
          }}
        >
          Copy leaders' emails
        </button>
      </div>

      {note && (
        <p
          role={note.kind === "err" ? "alert" : "status"}
          className={`mt-4 border-2 p-3 text-sm font-bold ${note.kind === "err" ? "border-destructive bg-destructive/10" : "border-border bg-secondary"}`}
        >
          {note.text}
        </p>
      )}

      <div className="mt-6 overflow-x-auto border-2 border-border bg-card">
        <table className="w-full min-w-[980px] border-collapse text-sm">
          <thead>
            <tr>
              {["TEAM", "MEMBERS", "LEADER", "KIT", "PAYMENT", ""].map((h) => (
                <th key={h} className={th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {teams.map((t) => {
              const c = contestBySlug(t.contest);
              return (
                <Fragment key={t.id}>
                  <tr>
                    <td className={td}>
                      <b className="font-mono">{t.code}</b>
                      <span className="block font-bold">{t.name}</span>
                      <span className="block text-muted-foreground">{c?.title}</span>
                      {t.spot && (
                        <span className="mt-1 inline-block border-2 border-border bg-lens px-1.5 text-xs font-bold text-ink">
                          SPOT ENTRY
                        </span>
                      )}
                    </td>
                    <td className={td}>
                      <ol className="list-decimal pl-4">
                        {t.members.map((m) => (
                          <li key={m.name + m.usn}>
                            {m.name}{" "}
                            <span className="font-mono text-muted-foreground">
                              {m.usn || "no USN yet"}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {m.branch}, sem {m.sem}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </td>
                    <td className={td}>
                      <a href={`tel:+91${t.phone}`} className="font-mono underline">
                        {t.phone}
                      </a>
                      <span className="block break-all">{t.email}</span>
                    </td>
                    <td className={td}>
                      {c?.kits ? (
                        <button
                          type="button"
                          className={plain}
                          disabled={busy}
                          onClick={() =>
                            void act(
                              () =>
                                call(`admin/kit?id=${t.id}`, {
                                  method: "PUT",
                                  body: JSON.stringify({ on: !t.kit }),
                                }),
                              t.kit ? `Kit taken back from ${t.code}.` : `Kit given to ${t.code}.`,
                            )
                          }
                        >
                          {t.kit ? "Has a kit: take back" : "No kit: give one"}
                        </button>
                      ) : (
                        <span className="text-muted-foreground">None needed</span>
                      )}
                    </td>
                    <td className={td}>
                      <span className="block font-mono">{t.utr || "no UTR yet"}</span>
                      <select
                        className="mt-1 border-2 border-border bg-background px-2 py-1"
                        value={t.pay}
                        disabled={busy}
                        aria-label={`Payment for ${t.code}`}
                        onChange={(e) =>
                          void act(
                            () =>
                              call(`admin/pay?id=${t.id}`, {
                                method: "PUT",
                                body: JSON.stringify({ pay: e.target.value as PayStatus }),
                              }),
                            `${t.code}: ${PAY_LABEL[e.target.value as PayStatus]}.`,
                          )
                        }
                      >
                        {(Object.keys(PAY_LABEL) as PayStatus[]).map((p) => (
                          <option key={p} value={p}>
                            {PAY_LABEL[p]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className={td}>
                      <button
                        type="button"
                        className={`${plain} mb-2 block`}
                        disabled={busy}
                        aria-expanded={editing === t.id}
                        onClick={() => setEditing(editing === t.id ? null : t.id)}
                      >
                        {editing === t.id ? "Close" : "Edit"}
                      </button>
                      <button
                        type="button"
                        className={`${plain} text-destructive`}
                        disabled={busy}
                        onClick={() => {
                          if (
                            !window.confirm(`Delete ${t.code} (${t.name})? This cannot be undone.`)
                          )
                            return;
                          void act(
                            () => call(`admin/team?id=${t.id}`, { method: "DELETE" }),
                            `${t.code} deleted.`,
                          );
                        }}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                  {editing === t.id && (
                    <tr>
                      <td className={`${td} bg-secondary`} colSpan={6}>
                        <EditTeam
                          team={t}
                          kits={list.kits}
                          call={call}
                          onSaved={(text) => {
                            setEditing(null);
                            void load().then(() => setNote({ kind: "ok", text }));
                          }}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {!teams.length && (
              <tr>
                <td className={td} colSpan={6}>
                  {all.length ? "No team matches." : "No teams yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <details className="mt-10 border-2 border-dashed border-destructive p-4">
        <summary className="cursor-pointer font-bold text-destructive">
          After Bot Forge: delete every team
        </summary>
        <form
          className="mt-3 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const confirm = String(new FormData(e.currentTarget).get("confirm") ?? "");
            void act(
              () => call("admin/all", { method: "DELETE", body: JSON.stringify({ confirm }) }),
              "Every team deleted.",
            );
          }}
        >
          <label className="block">
            <span className="text-sm">Download the Excel file first. Then type DELETE:</span>
            <input name="confirm" className={input} autoComplete="off" />
          </label>
          <button type="submit" className={`${plain} text-destructive`} disabled={busy}>
            Delete everything
          </button>
        </form>
      </details>
    </section>
  );
}

type Call = <T>(path: string, init?: RequestInit) => Promise<T>;

/** What the results page will show, and the switch that publishes it. */
function ResultsBox({
  list,
  busy,
  act,
  call,
}: {
  list: List;
  busy: boolean;
  act: (fn: () => Promise<unknown>, ok: string) => Promise<void>;
  call: Call;
}) {
  return (
    <div className="mt-6 border-2 border-border bg-card p-4 shadow-hard">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-pixel text-[10px] text-primary">RESULTS PAGE</p>
          <p className="mt-1 font-bold">
            {list.published
              ? "Published: everyone can see the winners now."
              : "Private: the results page says they are coming soon."}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            The referees and the judge record results on the{" "}
            <Link to="/events/bot-forge/referee" className="underline">
              referee page
            </Link>{" "}
            and the{" "}
            <Link to="/events/bot-forge/judge" className="underline">
              Shark Tank judge page
            </Link>
            . This is what the{" "}
            <Link to="/events/bot-forge/results" className="underline">
              results page
            </Link>{" "}
            will show.
          </p>
        </div>
        <button
          type="button"
          className={list.published ? plain : primary}
          disabled={busy}
          onClick={() => {
            if (
              !list.published &&
              !window.confirm("Publish the results? Everyone can see the winners and their names.")
            )
              return;
            void act(
              () =>
                call("admin/publish", {
                  method: "PUT",
                  body: JSON.stringify({ published: !list.published }),
                }),
              list.published ? "Results hidden again." : "Results published.",
            );
          }}
        >
          {list.published ? "Hide the results" : "Publish the results"}
        </button>
      </div>
      <ul className="mt-4 grid gap-3 md:grid-cols-3">
        {list.podiums.map((p) => (
          <li key={p.contest} className="border-2 border-border bg-background p-3">
            <p className="font-bold">{contestBySlug(p.contest)?.title}</p>
            {p.places.length ? (
              <ol className="mt-1 list-decimal pl-5">
                {p.places.map((pl) => (
                  <li key={pl.place}>{pl.name}</li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">No result yet.</p>
            )}
            {p.unsettled && (
              <p className="mt-1 text-sm font-bold text-destructive">
                A tie for a prize is not settled yet.
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const STEPS = ["Title", "2nd place", "1st place"] as const;

/**
 * The prize reveal on all three stage screens at prize distribution, one event at a time: the event's title, then
 * 2nd place, then a drumroll and 1st place. Team names and members' names only. It does not publish the results.
 */
function RevealBox({
  list,
  busy,
  act,
  call,
}: {
  list: List;
  busy: boolean;
  act: (fn: () => Promise<unknown>, ok: string) => Promise<void>;
  call: Call;
}) {
  const r = list.reveal ?? null;
  const send = (body: object, ok: string) =>
    void act(() => call("admin/reveal", { method: "PUT", body: JSON.stringify(body) }), ok);
  return (
    <div className="mt-6 border-2 border-border bg-card p-4 shadow-hard">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-pixel text-[10px] text-primary">PRIZE REVEAL ON THE STAGE SCREENS</p>
          <p className="mt-1 font-bold">
            {r
              ? `On every screen now: ${contestBySlug(r.contest)?.title}, ${STEPS[r.step].toLowerCase()}.`
              : "Off. The screens show what they normally do."}
          </p>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            At prize distribution, go one event at a time: Title, then 2nd place, then 1st place
            (with a drumroll). All three screens follow together. It shows team names and members'
            names only, and does not publish the results page.
          </p>
        </div>
        {r && (
          <button
            type="button"
            className={plain}
            disabled={busy}
            onClick={() => send({ off: true }, "Reveal ended. The screens are back to normal.")}
          >
            End the reveal
          </button>
        )}
      </div>
      <ul className="mt-4 grid gap-3 md:grid-cols-3">
        {list.podiums.map((p) => {
          const title = contestBySlug(p.contest)?.title ?? p.contest;
          const has = (n: number) => p.places.some((x) => x.place === n);
          return (
            <li key={p.contest} className="border-2 border-border bg-background p-3">
              <p className="font-bold">{title}</p>
              {p.unsettled && (
                <p className="mt-1 text-sm font-bold text-destructive">
                  Settle the tie for a prize first.
                </p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {STEPS.map((label, step) => {
                  const on = r?.contest === p.contest && r.step === step;
                  const ready = !p.unsettled && (step === 0 || has(step === 1 ? 2 : 1));
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={on}
                      className={on ? primary : plain}
                      disabled={busy || !ready}
                      onClick={() =>
                        send(
                          { contest: p.contest, step },
                          `${title}: ${label.toLowerCase()} on every screen.`,
                        )
                      }
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A team that registers at the desk on the day. It pays there, so it is saved as paid. */
function SpotEntry({
  list,
  call,
  onAdded,
}: {
  list: List;
  call: Call;
  onAdded: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(0);
  return (
    <details
      className="mt-6 border-2 border-border bg-card p-4 shadow-hard"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer font-bold">
        Spot entry at the venue{" "}
        <span className="font-normal text-muted-foreground">
          ({list.spotOpen ? "open today" : `only on ${eventDate(botForge)}`})
        </span>
      </summary>
      {!list.spotOpen ? (
        <p className="mt-3 text-muted-foreground">
          Spot entries open on the day of Bot Forge, {eventDate(botForge)}. They work even after
          online registration closes.
        </p>
      ) : (
        <div className="mt-4">
          <TeamForm
            key={form}
            spot
            kits={list.kits}
            send={async (body) => {
              const r = await call<{ team: Team; kitGone: boolean }>("admin/spot", {
                method: "POST",
                body: JSON.stringify(body),
              });
              const saved: Saved = {
                code: r.team.code,
                name: r.team.name,
                contest: r.team.contest,
                kit: r.team.kit,
                kitGone: r.kitGone,
              };
              return saved;
            }}
            onDone={(d) => {
              setForm((n) => n + 1);
              onAdded(
                `${d.code} ${d.name} added as a paid spot entry${d.kit ? ", with a club kit" : d.kitGone ? ". No kits were left" : ""}.`,
              );
            }}
          />
        </div>
      )}
    </details>
  );
}

/** A team the club adds by hand on any day, once it has paid: for example a special request. */
function AddTeam({
  list,
  call,
  onAdded,
}: {
  list: List;
  call: Call;
  onAdded: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(0);
  return (
    <details
      className="mt-6 border-2 border-border bg-card p-4 shadow-hard"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer font-bold">
        Add a team by hand{" "}
        <span className="font-normal text-muted-foreground">
          (any day, saved as paid; tick special request for a smaller team)
        </span>
      </summary>
      <div className="mt-4">
        <TeamForm
          key={form}
          byAdmin
          kits={list.kits}
          send={async (body) => {
            const r = await call<{ team: Team; kitGone: boolean }>("admin/add", {
              method: "POST",
              body: JSON.stringify(body),
            });
            return {
              code: r.team.code,
              name: r.team.name,
              contest: r.team.contest,
              kit: r.team.kit,
              kitGone: r.kitGone,
            };
          }}
          onDone={(d) => {
            setForm((n) => n + 1);
            onAdded(`${d.code} ${d.name} added, marked paid.`);
          }}
        />
      </div>
    </details>
  );
}

const toForm = (m: Team["members"][number]): MemberForm => ({
  name: m.name,
  usn: m.usn,
  branch: m.branch,
  sem: String(m.sem),
});

/**
 * Fixes a team: moves it to another event (it gets a new team number there; its payment stays), changes its
 * members, and gives or takes back its club kit. Its name, leader's number and email stay as they are.
 */
function EditTeam({
  team,
  kits,
  call,
  onSaved,
}: {
  team: Team;
  kits: Record<string, number>;
  call: Call;
  onSaved: (text: string) => void;
}) {
  const [contest, setContest] = useState<ContestSlug>(team.contest);
  const [members, setMembers] = useState<MemberForm[]>(() => team.members.map(toForm));
  const [kit, setKit] = useState(team.kit);
  const c = contestBySlug(contest)!;
  const [special, setSpecial] = useState(team.members.length < c.team[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const least = special ? 1 : c.team[0];
  const moved = contest !== team.contest;
  // Kits free in the chosen event, counting the one this team holds there now.
  const free = (kits[contest] ?? 0) + (!moved && team.kit ? 1 : 0);
  const setMember = (i: number, k: keyof MemberForm, v: string) =>
    setMembers((all) => all.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await call<{ team: Team; kitGone: boolean }>(`admin/team?id=${team.id}`, {
        method: "PUT",
        body: JSON.stringify({
          contest,
          members: members.map((m) => ({ ...m, sem: Number(m.sem) })),
          kit: c.kits > 0 && kit,
          special,
        }),
      });
      onSaved(
        `${team.code} saved${r.team.code !== team.code ? `: it is now ${r.team.code} in ${c.title}` : ""}${r.team.kit ? ", with a club kit" : r.kitGone ? ". No kit was left" : ""}.`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={(e) => void save(e)} className="space-y-4 p-2">
      <p className="font-bold">
        Edit {team.code} {team.name}
      </p>
      <label className="block max-w-xs">
        <span className="text-sm font-bold">Event</span>
        <select
          className={input}
          value={contest}
          onChange={(e) => {
            const next = contestBySlug(e.target.value)!;
            setContest(next.slug);
            if (!next.kits) setKit(false);
            setMembers((all) => all.slice(0, next.team[1]));
          }}
        >
          {botForgeInfo.contests.map((o) => (
            <option key={o.slug} value={o.slug}>
              {o.title}
            </option>
          ))}
        </select>
        {moved && (
          <span className="mt-1 block text-sm text-muted-foreground">
            It gets a new {c.title} team number. Its payment stays as it is.
          </span>
        )}
      </label>
      <div className="space-y-3">
        {members.map((m, i) => (
          <Member key={i} i={i} m={m} set={setMember}>
            {members.length > least && i > 0 && (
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
        {members.length < c.team[1] && (
          <button
            type="button"
            className={plain}
            onClick={() => setMembers((all) => [...all, blankMember()])}
          >
            Add a member
          </button>
        )}
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 h-5 w-5"
          checked={special}
          onChange={(e) => setSpecial(e.target.checked)}
        />
        <span>
          <b>Special request:</b> allow fewer than {c.team[0]} members.
        </span>
      </label>
      {c.kits > 0 && (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5"
            checked={kit}
            disabled={!kit && free <= 0}
            onChange={(e) => setKit(e.target.checked)}
          />
          <span>
            <b>Club kit</b> ({free > 0 ? `${free} of ${c.kits} free for this team` : "none left"})
          </span>
        </label>
      )}
      {error && (
        <p role="alert" className="font-bold text-destructive">
          {error}
        </p>
      )}
      <button type="submit" className={primary} disabled={busy}>
        {busy ? "Saving..." : "Save the changes"}
      </button>
    </form>
  );
}
