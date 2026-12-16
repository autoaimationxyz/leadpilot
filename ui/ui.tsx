import { LeadForm } from "./LeadForm";
import { LeadQueue } from "./LeadQueue";
import { ScoreBreakdown } from "./ScoreBreakdown";
import { Research } from "./Research";
import { useQueue, Sender, Schedule } from "./Schedule";
import { Account } from "./Account";
import { Overview, Timeline, GmailHandoff } from "./Pipeline";
import { record } from "../shared/pipeline.mjs";
import { Sync } from "./Sync";
import { newCode, sync } from "../shared/sync.mjs";
import {
  authorize,
  loadGoogle,
  message,
  verified,
  deliver,
  validEmail,
} from "../shared/gmail.mjs";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";

import {
  Send,
  Upload,
  Plus,
  Check,
  PenLine,
  X,
  Users,
  MapPin,
  Building2,
  FileText,
  Globe,
  RotateCcw,
  Inbox,
  Target,
  MailCheck,
} from "lucide-react";
import { CrmReplay } from "./CrmReplay";
import {
  live,
  demo,
  qualifyOnline,
  storage,
  score,
  parse,
  api,
  tier,
  delhiveryInput,
  replay,
  initialRows,
} from "./leads";
const icons = [Inbox, Target, MailCheck];
function ApprovedCopy({ lead }) {
  try {
    const m = verified(lead);
    return <>{"Subject: " + m.subject + "\n\n" + m.body}</>;
  } catch {
    return (
      <span role="alert">
        Reopen the draft and approve the current version.
      </span>
    );
  }
}
function Root() {
  const [session, enter] = useState(null);
  return (
    <App key={session?.handle || "guest"} session={session} enter={enter} />
  );
}
function App({ session, enter }) {
  const [rows, set] = useState<any[]>(() => {
    try {
      return session ? session.rows : demo ? initialRows() : [];
    } catch {
      return [replay()];
    }
  });
  const [mailReady, readyMail] = useState(false),
    [deliveryError, mailError] = useState("");
  const dispatchDialog = useRef<HTMLDialogElement>(null),
    sending = useRef(false);
  function updateRow(row) {
    set((prev) => prev.map((l) => (l.id === row.id ? row : l)));
  }
  const [gmailConnected, connectedMail] = useState(false);
  const gmailToken = useRef(null);
  function disconnectMail() {
    gmailToken.current = null;
    connectedMail(false);
  }
  async function connectMail() {
    wait(true);
    mailError("");
    try {
      gmailToken.current = await authorize();
      connectedMail(true);
    } catch (e) {
      mailError(e.message);
    } finally {
      wait(false);
    }
  }
  function preview() {
    disconnectMail();
    try {
      verified(lead);
      mailError("");
      readyMail(false);
      dispatchDialog.current.showModal();
      loadGoogle()
        .then(() => readyMail(true))
        .catch((e) => mailError(e.message));
    } catch (e) {
      fail(e.message);
    }
  }
  async function dispatch() {
    if (sending.current) return;
    sending.current = true;
    wait(true);
    mailError("");
    try {
      verified(lead);
      const token = gmailToken.current;
      if (!token) throw Error("Connect Gmail first.");
      await checkCurrent(lead);
      await deliver(lead, token, fetch, session);
      updateRow(
        record({ ...lead, sent: new Date().toISOString() }, "Sent via Gmail"),
      );
      dispatchDialog.current.close();
    } catch (e) {
      mailError(e.message);
    } finally {
      disconnectMail();
      sending.current = false;
      wait(false);
    }
  }
  async function checkCurrent(lead) {
    if (session) {
      const remote = await sync(
        session.code,
        undefined,
        undefined,
        session.handle,
      );
      const copy = remote.rows.find((r) => r.id === lead.id);
      if (
        !copy ||
        remote.revision !== session.revision ||
        copy.approval?.id !== lead.approval.id ||
        JSON.stringify(verified(copy)) !== JSON.stringify(verified(lead))
      )
        throw Error(
          "Wait for the account to save or sign in again to load changes.",
        );
    } else {
      const saved = JSON.parse(
        localStorage.getItem("leadpilot-sync-v1") || "null",
      );
      if (saved) {
        if (saved.dirty) throw Error("Wait for D1 sync before sending.");
        const remote = await sync(saved.code);
        const copy = remote.rows.find((l) => l.id === lead.id);
        if (
          !copy ||
          remote.revision !== saved.revision ||
          copy.approval?.id !== lead.approval.id ||
          JSON.stringify(verified(copy)) !== JSON.stringify(verified(lead))
        )
          throw Error("The cloud copy changed. Reload before sending.");
      }
      const current = JSON.parse(localStorage.getItem(storage) || "[]").find(
        (l) => l.id === lead.id,
      );
      if (
        !current ||
        current.approval?.id !== lead.approval.id ||
        JSON.stringify(verified(current)) !== JSON.stringify(verified(lead))
      )
        throw Error("The local copy changed. Reload before sending.");
    }
  }
  const [id, pick] = useState(null),
    [filter, filterBy] = useState("All leads"),
    [query, search] = useState(""),
    [editing, edit] = useState(false),
    [draft, write] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [notes, note] = useState({}),
    [target, targetLead] = useState(null);
  function openForm(existing = null) {
    if (!leave()) return;
    fail("");
    targetLead(existing);
    dialog.current.querySelector("form").reset();
    dialog.current.showModal();
  }
  function example() {
    if (!leave()) return;
    run(async () => {
      const row = score(
        { ...delhiveryInput, industry: "Unknown", contact: "Sam" },
        "Example",
      );
      insert([await qualifyOnline(row, "www.delhivery.com")]);
    });
  }
  const dialog = useRef<HTMLDialogElement>(null),
    file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!demo)
      api()
        .then(set)
        .catch((e) => fail(e.message));
  }, []);
  useEffect(() => {
    if (demo && !session)
      try {
        localStorage.setItem(storage, JSON.stringify(rows));
      } catch {
        fail("Browser storage unavailable. Changes last for this session.");
      }
  }, [rows]);
  const visible = rows
    .filter(
      (l) =>
        (filter === "All leads" ||
          tier(l.score) === filter ||
          (filter === "Approved"
            ? l.approved
            : filter === "Pending" && !l.approved)) &&
        [l.company, l.contact, l.city]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) => b.score - a.score);
  const lead = visible.find((l) => l.id === id) || visible[0];
  const isReplay = lead?.source === "Replay";
  const queue = useQueue(session, set);
  const job = queue.jobs.find((j) => j.id === lead?.approval?.id);
  const locked = !!(session && lead?.approval && (!queue.loaded || job));
  function showLead(key) {
    if (!leave()) return;
    pick(key);
    search("");
    filterBy("All leads");
    requestAnimationFrame(() =>
      document.querySelector("article")?.scrollIntoView(),
    );
  }
  function leave() {
    if (sending.current) return false;
    if (editing && draft !== lead?.draft && !confirm("Discard draft changes?"))
      return false;
    edit(false);
    return true;
  }
  async function run(fn) {
    wait(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  function insert(items) {
    set((prev) => [
      ...items.map((r) =>
        live && r.source !== "Replay" && !r.history
          ? record(r, r.source === "CSV" ? "Imported from CSV" : "Lead added")
          : r,
      ),
      ...prev,
    ]);
    pick(items[0].id);
    filterBy("All leads");
    search("");
    dialog.current.close();
  }
  const [progress, report] = useState(""),
    [summary, result] = useState("");
  const stopped = useRef(false);
  async function batch(items) {
    stopped.current = false;
    let done = 0,
      errors = 0;
    result("");
    try {
      let start = Date.now();
      for (let i = 0; i < items.length && !stopped.current; i++) {
        if (i && i % 6 === 0) {
          report("Waiting for the next free research window…");
          while (Date.now() - start < 61500 && !stopped.current)
            await new Promise((resolve) => setTimeout(resolve, 500));
          start = Date.now();
        }
        if (stopped.current) break;
        const row = items[i];
        report(
          "Researching " +
            (i + 1) +
            " of " +
            items.length +
            " · " +
            row.company,
        );
        try {
          updateRow(await qualifyOnline(row, row.website));
          done++;
        } catch (e) {
          updateRow(
            record(
              { ...row, researchError: e.message },
              "Research failed · " + e.message,
            ),
          );
          errors++;
          if (e.status === 429) break;
        }
      }
    } finally {
      report("");
      result(
        done +
          " researched · " +
          errors +
          " failed · " +
          (items.length - done - errors) +
          " remaining. Failed leads can be retried in Pipeline.",
      );
    }
  }
  function save(approved) {
    run(async () => {
      const change = {
        draft: (editing ? draft : lead.draft).trim(),
        approved,
        version: lead.version,
      };
      if (live && lead.sent) throw Error("This message was already sent.");
      if (live)
        Object.assign(change, {
          approval:
            approved && !isReplay && lead.email
              ? {
                  id: newCode(),
                  snapshot: JSON.stringify(message({ ...lead, ...change })),
                }
              : null,
        });
      const next = demo
        ? { ...lead, ...change }
        : await api("/" + lead.id, "PUT", change);
      set(
        rows.map((l) =>
          l !== lead
            ? l
            : live
              ? record(
                  { ...next, handedOff: null },
                  editing ? "Draft edited" : approved ? "Approved" : "Reopened",
                )
              : next,
        ),
      );
      edit(false);
    });
  }
  return (
    <>
      <header>
        <nav>
          <div className="brand">
            <b>
              <Send size={19} />
            </b>
            LeadPilot
          </div>
          <span className="mode">
            {live
              ? "Cloudflare Workers AI"
              : demo
                ? "Offline demo"
                : "Local workspace"}
          </span>
          <div className="grow" />
          {live && (
            <Account
              session={session}
              enter={enter}
              rows={rows}
              disabled={busy || editing}
            />
          )}
          {live && !session && (
            <Sync
              rows={rows}
              replace={(items) => {
                set(items);
                edit(false);
                pick(null);
                search("");
                filterBy("All leads");
              }}
              disabled={busy || editing}
            />
          )}
          {demo && !session && (
            <button
              disabled={busy}
              className="plain"
              onClick={() => {
                if (
                  confirm(
                    live
                      ? "Replace all leads, including any synced cloud copy, with the Delhivery replay?"
                      : "Replace all leads with the Delhivery replay?",
                  )
                ) {
                  edit(false);
                  set([replay()]);
                  pick(null);
                  filterBy("All leads");
                  search("");
                  fail("");
                }
              }}
            >
              <RotateCcw /> Reset demo
            </button>
          )}
        </nav>
      </header>
      <main>
        <section className="top">
          <h1>Lead review</h1>
          <div className="grow" />
          <input
            type="file"
            ref={file}
            hidden
            accept=".csv"
            onChange={(e) => {
              const f = e.target.files[0];
              e.target.value = "";
              if (f)
                run(async () => {
                  if (f.size > 500000) throw Error("CSV exceeds 500 KB");
                  const raw = await f.text();
                  const items = parse(raw, "CSV");
                  insert(demo ? items : await api("", "POST", raw, true));
                  const queued = items.filter((r) => r.website);
                  if (
                    live &&
                    queued.length &&
                    confirm(
                      "Research " +
                        queued.length +
                        " imported websites and generate drafts now? This shares company details and roles with Cloudflare and may look up company names on Wikidata. No email will be sent.",
                    )
                  )
                    await batch(
                      queued.map((r) => record(r, "Imported from CSV")),
                    );
                });
            }}
          />
          <button
            disabled={busy}
            onClick={() => leave() && file.current.click()}
          >
            <Upload />
            Import CSV
          </button>
          <button
            disabled={busy}
            className="primary"
            onClick={() => {
              openForm();
            }}
          >
            <Plus />
            Add lead
          </button>
        </section>
        {demo && (
          <section className="intro">
            <div className="grow">
              <h3>
                <Globe />
                Delhivery · 16 Dec 2026
              </h3>
              <p>
                Review the sources, the 43/100 score and the edited email. The
                original test reached a private inbox. No message went to
                Delhivery.
              </p>
            </div>
            <CrmReplay />
            {!isReplay && (
              <button
                disabled={busy}
                onClick={() => {
                  if (!leave()) return;
                  const existing = rows.find((r) => r.source === "Replay");
                  if (!existing) insert([replay()]);
                  else {
                    pick(existing.id);
                    search("");
                    filterBy("All leads");
                  }
                }}
              >
                View replay
              </button>
            )}
            {live && (
              <button disabled={busy} onClick={example}>
                {busy ? "Working…" : "Run fresh research"}
              </button>
            )}
          </section>
        )}
        {live && (
          <>
            {session && (
              <Sender
                queue={queue}
                run={run}
                disabled={busy || editing}
                pick={showLead}
                rows={rows}
              />
            )}
            <Overview
              rows={rows}
              disabled={busy || editing}
              progress={progress}
              stop={() => (stopped.current = true)}
              batch={(items) => run(() => batch(items))}
              pick={(key) => {
                pick(key);
                search("");
                filterBy("All leads");
                requestAnimationFrame(() =>
                  document.querySelector("article")?.scrollIntoView(),
                );
              }}
            />
            {(progress || summary) && (
              <section className="batch" role="status">
                {progress || summary}
                {progress ? (
                  <button onClick={() => (stopped.current = true)}>
                    Stop batch
                  </button>
                ) : (
                  <button onClick={() => result("")}>Dismiss</button>
                )}
              </section>
            )}
          </>
        )}
        <section className="stats">
          {["Total leads", "Good fit", "Approved"].map((name, i) => {
            let Icon = icons[i];
            return (
              <button
                key={name}
                onClick={() => {
                  if (leave()) {
                    filterBy(i ? name : "All leads");
                    search("");
                  }
                }}
              >
                <b>
                  <Icon />
                </b>
                <div>
                  {name}
                  <strong>
                    {
                      [
                        rows.length,
                        rows.filter((l) => l.score >= 70).length,
                        rows.filter((l) => l.approved).length,
                      ][i]
                    }
                  </strong>
                </div>
              </button>
            );
          })}
        </section>
        {error && <p role="alert">{error}</p>}
        <div className="layout">
          <LeadQueue
            visible={visible}
            lead={lead}
            filter={filter}
            leave={leave}
            filterBy={filterBy}
            query={query}
            search={search}
            pick={pick}
          />

          {!lead ? (
            <article>
              No matching leads. Try another filter or add a lead.
            </article>
          ) : (
            <article>
              <section className="profile">
                <div className="grow">
                  <h2>{lead.company}</h2>
                  <p>
                    {lead.contact} · {lead.role}
                  </p>
                  <div className="facts">
                    <Building2 />
                    {lead.industry}
                    <Users />
                    {lead.staff == null ? "Unknown" : Number(lead.staff).toLocaleString("en-US")} staff
                    <MapPin />
                    {lead.city}
                  </div>
                </div>
                <div className="meter" data-fit={tier(lead.score)}>
                  <div
                    style={{
                      background:
                        "conic-gradient(currentColor " +
                        lead.score +
                        "%, #edf0f4 0)",
                    }}
                  >
                    <b>{lead.score}</b>
                  </div>
                  {tier(lead.score)}
                </div>
              </section>
              {lead.researchError && <p role="alert">{lead.researchError}</p>}
              {(live || isReplay) && (
                <Research
                  lead={lead}
                  isReplay={isReplay}
                  busy={busy}
                  editing={editing}
                  openForm={openForm}
                />
              )}
              <ScoreBreakdown lead={lead} />

              {!demo && document.documentElement.dataset.research === "on" && (
                <>
                  <button
                    className="plain"
                    disabled={busy}
                    onClick={() =>
                      run(async () =>
                        note({
                          ...notes,
                          [lead.id]: await api(
                            "/" + lead.id + "/research",
                            "POST",
                          ),
                        }),
                      )
                    }
                  >
                    <Globe />
                    Research company
                  </button>
                  {notes[lead.id] && (
                    <p>
                      {notes[lead.id].summary}{" "}
                      {notes[lead.id].links.map((url, i) => (
                        <a
                          key={url}
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Source {i + 1}
                        </a>
                      ))}
                    </p>
                  )}
                </>
              )}
              <section className="line draft">
                <h3>
                  <FileText />
                  {isReplay
                    ? "Email replay"
                    : lead.parentId
                      ? "Follow-up email"
                      : lead.facts && lead.engine !== "template"
                        ? "AI email draft"
                        : "First-touch email"}
                </h3>
                <small>
                  {lead.sent
                    ? lead.manual
                      ? "Marked sent"
                      : "Sent via Gmail"
                    : editing
                      ? "Editing"
                      : lead.approved
                        ? "Approved"
                        : "Needs review"}
                </small>
              </section>
              {isReplay && (
                <p className="replay-note">
                  The original email was edited, approved and sent via Gmail.
                  Personal details are omitted. You can edit and approve this
                  copy without sending it.
                </p>
              )}
              {live && !isReplay && (
                <label className="recipient">
                  Recipient email
                  <input
                    type="email"
                    placeholder="Add before approval to enable Gmail"
                    maxLength={254}
                    disabled={busy || lead.approved || editing}
                    value={lead.email || ""}
                    onChange={(e) =>
                      updateRow({
                        ...lead,
                        email: e.target.value,
                        approval: null,
                        approved: false,
                      })
                    }
                  />
                </label>
              )}
              {editing ? (
                <textarea
                  aria-label="Email draft"
                  autoFocus
                  maxLength={3000}
                  value={draft}
                  onChange={(e) => write(e.target.value)}
                />
              ) : (
                <div className="copy">{lead.draft}</div>
              )}
              {lead.sent ? (
                <p role="status">
                  {lead.manual ? "Marked sent to" : "Sent to"} {lead.email} on{" "}
                  {new Date(lead.sent).toLocaleString()}
                </p>
              ) : locked ? (
                <div className="handoff">
                  <p>
                    {job
                      ? "Scheduled mail · " +
                        job.state +
                        " · " +
                        new Date(job.due).toLocaleString()
                      : "Checking schedule. Refresh sender if this persists."}
                  </p>
                  {job?.state === "queued" && (
                    <p>
                      Cancel under Scheduled mail before editing or sending
                      another copy.
                    </p>
                  )}
                  {["claimed", "uncertain"].includes(job?.state) && (
                    <p>
                      Check the sending account before retrying. This message
                      will not be sent again automatically.
                    </p>
                  )}
                  <button onClick={queue.refresh}>Refresh delivery</button>
                </div>
              ) : (
                <section className="actions">
                  <span>
                    {isReplay
                      ? "Sending is disabled for this replay."
                      : live && lead.approved && !lead.approval
                        ? "Reopen and enter a recipient before approving for Gmail."
                        : "Nothing is sent automatically."}
                  </span>
                  <div className="grow" />
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (editing) edit(false);
                      else {
                        write(lead.draft);
                        edit(true);
                      }
                    }}
                  >
                    {editing ? (
                      <>
                        <X />
                        Cancel
                      </>
                    ) : (
                      <>
                        <PenLine />
                        Edit
                      </>
                    )}
                  </button>
                  <button
                    className="primary"
                    disabled={busy || (editing && !draft.trim())}
                    onClick={() => save(!editing && !lead.approved)}
                  >
                    <Check />
                    {editing
                      ? "Save draft"
                      : lead.approved
                        ? "Reopen"
                        : "Approve"}
                  </button>
                </section>
              )}
              {live &&
                !isReplay &&
                lead.approved &&
                lead.approval &&
                !editing &&
                !lead.sent &&
                !locked && (
                  <>
                    <GmailHandoff
                      key={lead.approval.id}
                      checkCurrent={checkCurrent}
                      run={run}
                      lead={lead}
                      update={updateRow}
                      disabled={busy}
                    />
                    {session && !lead.handedOff && (
                      <Schedule
                        key={"schedule" + lead.approval.id}
                        queue={queue}
                        run={run}
                        checkCurrent={checkCurrent}
                        lead={lead}
                        disabled={busy}
                      />
                    )}
                    {session && !lead.handedOff && (
                      <details
                        className="handoff"
                        key={"direct-" + lead.approval.id}
                      >
                        <summary>Optional direct sending</summary>
                        <p>
                          Send from LeadPilot with Gmail’s send-only permission.
                          Google may show an unverified app warning or limit
                          access.
                        </p>
                        <button disabled={busy} onClick={preview}>
                          <Send /> Review direct send
                        </button>
                      </details>
                    )}
                  </>
                )}
              {live && !isReplay && (
                <Timeline
                  key={lead.id}
                  lead={lead}
                  disabled={busy || editing}
                  update={updateRow}
                  insert={insert}
                />
              )}
            </article>
          )}
        </div>
        {live && (
          <footer>
            <span>
              LeadPilot · Review company research and approve personalised
              outreach.
            </span>
            <a href="/privacy" target="_blank" rel="noreferrer">
              Privacy
            </a>
            <a href="/terms" target="_blank" rel="noreferrer">
              Terms
            </a>
          </footer>
        )}
      </main>
      {live && (
        <dialog
          ref={dispatchDialog}
          onClose={disconnectMail}
          className="sendBox"
          onCancel={(e) => {
            if (busy) e.preventDefault();
          }}
        >
          <h2>Confirm Gmail delivery</h2>
          <p>
            To <strong>{lead?.email}</strong>
          </p>
          <div className="copy">
            {lead?.approval && lead.email && validEmail(lead.email) ? (
              <ApprovedCopy lead={lead} />
            ) : null}
          </div>
          <p>
            {gmailConnected
              ? "Gmail connected. Send this exact message from the account you just chose?"
              : "Direct sending uses an unverified Google permission. To avoid granting access, cancel and choose Open in Gmail. Nothing sends until you select Send now."}
          </p>
          {deliveryError && <p role="alert">{deliveryError}</p>}
          <section>
            <button
              disabled={busy}
              onClick={() => dispatchDialog.current.close()}
            >
              Cancel
            </button>
            <button
              className="primary"
              disabled={!mailReady || busy}
              onClick={gmailConnected ? dispatch : connectMail}
            >
              {busy
                ? "Waiting for Gmail…"
                : gmailConnected
                  ? "Send now"
                  : "Connect Gmail"}
            </button>
          </section>
        </dialog>
      )}
      <LeadForm
        dialog={dialog}
        busy={busy}
        target={target}
        run={run}
        insert={insert}
        set={set}
        filterBy={filterBy}
        pick={pick}
        error={error}
      />
    </>
  );
}
createRoot(document.getElementById("root")).render(<Root />);
