import { useQueue, Sender, Schedule } from "./Schedule";
import { Account } from "./Account";
import { Overview, Timeline, GmailHandoff } from "./Pipeline";
import { record } from "./pipeline.mjs";
import { Sync } from "./Sync";
import { newCode, sync } from "./sync.mjs";
import {
  authorize,
  loadGoogle,
  message,
  verified,
  deliver,
  validEmail,
} from "./gmail.mjs";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import Papa from "papaparse";
import {
  Send,
  Upload,
  Plus,
  Search,
  Check,
  CheckCircle2,
  MinusCircle,
  PenLine,
  X,
  Users,
  MapPin,
  Building2,
  FileText,
  ChevronDown,
  Globe,
  RotateCcw,
  Inbox,
  Target,
  MailCheck,
  Download,
} from "lucide-react";
import hubspotImage from "./docs/images/hubspot.jpg";
import salesforceImage from "./docs/images/salesforce.jpg";
import rules from "./rules.json";
import csv from "./sample.csv";
import legacyCsv from "./tests/fixtures/legacy.csv";
const live = document.documentElement.dataset.mode === "live";
const demo = live || document.documentElement.dataset.mode === "demo";
async function qualifyOnline(row, website) {
  const { company, role, city, staff, hiring, industry } = row;
  const response = await fetch("/api/qualify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      company,
      directory: true,
      findContact:
        !row.email && row.contact === "Unknown" && role === "Unknown",
      role,
      city,
      staff,
      hiring,
      industry: row.inputIndustry || industry,
      website,
    }),
    signal: AbortSignal.timeout(35000),
  });
  const out = await response.json();
  if (!response.ok)
    throw Object.assign(
      Error(out.detail || "Research unavailable. Try again later."),
      { status: response.status },
    );
  const person = out.facts?.enrichment?.person;
  const contact =
    !row.email &&
    row.contact === "Unknown" &&
    person &&
    person.role === out.role
      ? person.value
      : row.contact;
  return record(
    {
      ...row,
      ...out,
      contact,
      researchError: null,
      handedOff: null,
      approval: null,
      quote: out.quote || null,
      quoteUrl: out.quoteUrl || null,
      website,
      inputIndustry: row.inputIndustry || industry,
      draft:
        "Subject: " +
        out.subject +
        "\n\nHi " +
        (contact === "Unknown" ? "there" : contact.split(" ")[0]) +
        ",\n\n" +
        out.body,
      approved: false,
    },
    "Researched website · " + out.score + "/100",
  );
}
const fields = csv.split("\n")[0].split(",");
const storage = "leadpilot-demo-1";
const icons = [Inbox, Target, MailCheck];
function score(row, source) {
  const d = { ...row };
  if (live) {
    for (const key of ["contact", "role", "city", "industry"])
      if (!String(d[key] || "").trim()) d[key] = "Unknown";
    if (!d.hiring) d.hiring = "false";
    if (d.website?.length > 150) throw Error("Website is too long.");
  }
  if (d.email) {
    d.email = d.email.trim();
    if (!validEmail(d.email)) throw Error("Check the recipient email.");
  }
  for (const field of fields) {
    d[field] = String(d[field] ?? "").trim();
    if (live && field === "staff" && !d.staff) continue;
    if (!d[field] || d[field].length > 100) throw Error("Check " + field);
  }
  if (
    (d.staff !== "" &&
      (!/^[1-9]\d*$/.test(d.staff) || +d.staff < 1 || +d.staff > 10000000)) ||
    !/^(true|false)$/i.test(d.hiring)
  )
    throw Error("Check staff count and hiring (true or false)");
  d.staff = d.staff === "" ? null : +d.staff;
  d.hiring = d.hiring.toLowerCase() === "true";
  const evidence = rules.map(([label, p, field, regex]) => ({
    label,
    field,
    points: new RegExp(String(regex), "i").test(d[field]) ? p : 0,
  }));
  const draft =
    "Hi " +
    (d.contact === "Unknown" ? "there" : d.contact) +
    ",\n\n" +
    (d.hiring
      ? "I saw " + d.company + " is growing its sales ops team. "
      : "How does your team at " + d.company + " prioritise inbound leads? ") +
    "LeadPilot helps reps spot promising accounts and review the evidence before reaching out.\n\nWould you be open to a 15-minute walkthrough next week?";
  return {
    ...d,
    source,
    evidence,
    draft,
    id: crypto.randomUUID(),
    score: evidence.reduce((a, e) => a + e.points, 0),
    approved: false,
  };
}
function parse(raw, source) {
  const { data, errors, meta } = Papa.parse(raw, {
    header: true,
    skipEmptyLines: true,
  });
  if (
    errors.length ||
    (live
      ? !meta.fields.some((k) =>
          ["company", "company name"].includes(k.toLowerCase().trim()),
        ) || !!meta.renamedHeaders
      : meta.fields.slice().sort().join() != fields.slice().sort().join()) ||
    !data.length ||
    data.length > 500
  )
    throw Error("Use the sample headers and 1–500 valid rows.");
  return data.map((d, i) => {
    try {
      if (live) {
        const values = Object.fromEntries(
          Object.entries(d).map(([k, v]) => [
            k.trim().toLowerCase(),
            String(v).trim(),
          ]),
        );
        d = Object.fromEntries(fields.map((k) => [k, values[k] || ""]));
        d.contact ||= [values["first name"], values["last name"]]
          .filter(Boolean)
          .join(" ");
        d.company ||= values["company name"];
        d.role ||= values["job title"] || values.title;
        d.staff ||= values.employees || values["number of employees"];
        d.email = values.email || "";
        d.website = values.website || values["website url"] || "";
      }
      const row = score(d, source);
      // Attach saved evidence only to the exact offline example.
      if (
        !live &&
        demo &&
        source === "CSV" &&
        fields.every((field) => String(row[field]) === delhiveryInput[field])
      )
        return replay();
      return row;
    } catch (e) {
      throw Error("Row " + (i + 2) + ": " + e.message);
    }
  });
}
async function api(path = "", method = "GET", body?, raw = false) {
  const r = await fetch("/api/" + (raw ? "import" : "leads" + path), {
    method,
    headers: { "Content-Type": raw ? "text/csv" : "application/json" },
    body: raw ? body : JSON.stringify(body),
  });
  const v = await r.json();
  if (!r.ok)
    throw Error(
      typeof v.detail === "string" ? v.detail : "Check all input fields.",
    );
  return v;
}
const tier = (n) =>
  n >= 70 ? "Good fit" : n >= 40 ? "Possible fit" : "Low fit";
function ApprovedCopy({ lead }) {
  try {
    const m = verified(lead);
    return <>{"Subject: " + m.subject + "\n\n" + m.body}</>;
  } catch {
    return null;
  }
}
const delhiveryInput = Papa.parse(csv, { header: true, skipEmptyLines: true })
  .data[0];
function replay() {
  const quoteUrl = "https://www.delhivery.com/careers";
  return {
    ...score(delhiveryInput, "Replay"),
    prediction: "Logistics",
    quote: "international freight solutions",
    quoteUrl,
    facts: {
      url: "https://www.delhivery.com/",
      checkedAt: "2026-12-16",
      description:
        "Delhivery, India's largest integrated logistics provider, express parcel, freight, warehousing, cross-border shipping, courier & supply chain for B2B, D2C & personal use.",
      sources: [
        {
          kind: "About",
          title: "About Us | Delhivery | Integrated logistics",
          url: "https://www.delhivery.com/about-us",
        },
        {
          kind: "Careers",
          title: "Build Your Career with Delhivery",
          url: quoteUrl,
          excerpt:
            "At Delhivery, we're redefining global shipping and logistics through innovation and dedication. We offer a dynamic work environment where your ideas can make a real impact. Join our team to grow professionally, tackle exciting challenges, and contribute to cost-effective international freight solutions. Your future in logistics starts here.",
        },
      ],
    },
    draft: `When a new international freight enquiry comes in at Delhivery, what helps your team decide who to call first — the shipment size or the destination country?

LeadPilot checks each prospect’s website against your sales criteria and shows reps what looks promising and what they still need to ask.

Would you like to see a sample review for a prospective shipper?`,
  };
}
function initialRows() {
  const saved = JSON.parse(localStorage.getItem(storage) || "null");
  if (!saved) return [replay()];
  // Upgrade only untouched starter queues. Preserve edits and synced workspaces.
  if (!localStorage.getItem("leadpilot-sync-v1") && saved.length === 6) {
    const samples = parse(legacyCsv, "Sample");
    if (
      saved.every(
        (row, i) =>
          JSON.stringify(row) === JSON.stringify({ ...samples[i], id: row.id }),
      )
    )
      return [replay()];
  }
  return saved;
}
function Root() {
  const [session, enter] = useState(null);
  return (
    <App key={session?.handle || "guest"} session={session} enter={enter} />
  );
}
function CrmReplay() {
  const panel = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const update = () => {
      const el = panel.current;
      if (!el) return;
      if (location.hash === "#crm" && !el.open) el.showModal();
      if (location.hash !== "#crm" && el.open) el.close();
    };
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return (
    <>
      <button ref={trigger} aria-haspopup="dialog" onClick={() => panel.current.showModal()}>
        <CheckCircle2 size={17} /> HubSpot &amp; Salesforce
      </button>
      <dialog
        ref={panel}
        className="crm-proof"
        aria-labelledby="crm-proof-title"
        onClose={() => {
          if (location.hash === "#crm")
            history.replaceState(history.state, "", location.pathname + location.search);
          trigger.current?.focus({ preventScroll: true });
        }}
      >
        <div className="crm-proof-head">
          <strong>Verified live · 16 Dec 2026</strong>
          <button aria-label="Close CRM walkthrough" onClick={() => panel.current.close()}><X size={18} /></button>
        </div>
        <h2 id="crm-proof-title">One test contact, two CRMs</h2>
        <p>We used the same fictional contact for both tests. This read-only replay shows the saved records and makes no changes to either CRM.</p>
        <div className="crm-proof-grid">
          <div>
            <h3>HubSpot Free</h3>
            <p>From Lead activity, we chose <b>Send to HubSpot</b>, reviewed the fields and selected <b>Create contact</b>.</p>
            <figure><img src={hubspotImage} width="246" height="126" alt="HubSpot Contacts showing Test LeadPilot in the CRM Test role" /></figure>
            <p><b>1 contact found.</b> We matched the email, name, company and role, then revoked the test key.</p>
          </div>
          <div>
            <h3>Salesforce Developer Edition</h3>
            <p>LeadPilot checked permission to create leads, then sent the test record to a Trailhead playground through the live API.</p>
            <figure><img src={salesforceImage} width="322" height="165" alt="Salesforce lead Test LeadPilot with the CRM Test title and test company" /></figure>
            <p><b>0 → 1 matching lead.</b> We read back the first name, last name, email, company, title and city. All six matched.</p>
          </div>
        </div>
      </dialog>
    </>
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
      await deliver(lead, token);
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
          <aside>
            <section>
              <h2>
                Lead queue <small>{visible.length}</small>
              </h2>
              <div className="grow" />
              <label className="filter">
                <select
                  aria-label="Filter leads"
                  value={filter}
                  onChange={(e) => leave() && filterBy(e.target.value)}
                >
                  {[
                    "All leads",
                    "Good fit",
                    "Possible fit",
                    "Low fit",
                    "Pending",
                    "Approved",
                  ].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
                <ChevronDown />
              </label>
            </section>
            <label className="search">
              <Search />
              <input
                placeholder="Search leads"
                value={query}
                onChange={(e) => leave() && search(e.target.value)}
              />
            </label>
            <div className="queue">
              {visible.map((l) => (
                <button
                  key={l.id}
                  className={l === lead ? "selected" : ""}
                  onClick={() => {
                    if (leave()) {
                      pick(l.id);
                      if (innerWidth <= 820)
                        requestAnimationFrame(() =>
                          document.querySelector("article").scrollIntoView(),
                        );
                    }
                  }}
                >
                  <b className={"logo c" + (l.company.charCodeAt(0) % 6)}>
                    {l.company
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((w) => w[0])
                      .join("")
                      .toUpperCase()}
                  </b>
                  <div className="grow">
                    <strong>
                      {l.company}
                      {l.parentId ? " · Follow-up" : ""}
                    </strong>
                    <span>
                      {l.researchError
                        ? "Research failed"
                        : l.contact + " · " + l.city}
                      {l.stage && l.stage !== "Open" ? " · " + l.stage : ""}
                    </span>
                  </div>
                  {l.approved && <CheckCircle2 color="teal" />}
                  <em data-fit={tier(l.score)}>{l.score}</em>
                </button>
              ))}
            </div>
            <a
              download="sample.csv"
              href={"data:text/csv;charset=utf-8," + encodeURIComponent(csv)}
            >
              <Download />
              Sample CSV
            </a>
          </aside>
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
                    {lead.staff ?? "Unknown"} staff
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
                <div className="research">
                  <section>
                    <h3>
                      <Globe />
                      {lead.facts ? "Company research" : "Website research"}
                    </h3>
                    <div className="grow" />
                    {isReplay ? (
                      <small>Saved research</small>
                    ) : (
                      <button
                        disabled={
                          busy ||
                          editing ||
                          lead.approved ||
                          !!lead.parentId ||
                          lead.source === "Sample"
                        }
                        onClick={() => openForm(lead)}
                      >
                        {lead.facts ? "Research again" : "Research lead"}
                      </button>
                    )}
                  </section>
                  {lead.facts ? (
                    <>
                      <p>{lead.facts.description || lead.facts.title}</p>
                      <a href={lead.facts.url} target="_blank" rel="noreferrer">
                        {new URL(lead.facts.url).hostname}
                      </a>{" "}
                      ·{" "}
                      {isReplay
                        ? "16 Dec 2026"
                        : new Date(lead.facts.checkedAt).toLocaleDateString()}
                      <p>
                        {lead.prediction === "Unknown"
                          ? "Industry unclear. Using supplied industry."
                          : "Inferred industry: " + lead.prediction + ". "}
                        {lead.facts.enrichment
                          ? "Missing fields earn no points."
                          : "Other factors come from lead details."}
                      </p>
                      {Object.entries(lead.facts.enrichment || {}).map(
                        ([k, v]: any) => (
                          <p key={k}>
                            <b>
                              {k === "person"
                                ? "Leadership"
                                : k === "staff"
                                  ? "Team size"
                                  : "Location"}{" "}
                              ·{" "}
                            </b>
                            {v.line}{" "}
                            <a href={v.url} target="_blank" rel="noreferrer">
                              Check source
                            </a>
                          </p>
                        ),
                      )}
                      {lead.facts.directory && (
                        <p>
                          Wikidata · {lead.facts.directory}. Check current
                          details before outreach.
                        </p>
                      )}
                      {lead.facts.excerpt && (
                        <details>
                          <summary>Homepage highlights</summary>
                          <p>{lead.facts.excerpt}</p>
                        </details>
                      )}
                      {lead.facts.sources?.map((src) => (
                        <details
                          key={src.url}
                          open={isReplay && src.url === lead.quoteUrl}
                        >
                          <summary>
                            {src.kind} ·{" "}
                            {src.title || new URL(src.url).pathname}
                          </summary>
                          {src.excerpt && <p>{src.excerpt}</p>}
                          <a href={src.url} target="_blank" rel="noreferrer">
                            Read original page
                          </a>
                        </details>
                      ))}
                      {lead.quote && (
                        <p>
                          Draft evidence ·{" "}
                          <a
                            href={lead.quoteUrl || lead.facts.url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            “{lead.quote}”
                          </a>
                        </p>
                      )}
                      {lead.engine === "template" && !lead.parentId && (
                        <p>
                          AI draft unavailable or unverified. Review the
                          template below.
                        </p>
                      )}
                    </>
                  ) : (
                    <p>
                      {lead.source === "Sample"
                        ? "Fictional lead. Use Add lead to research a real company."
                        : "Add a website to check the company and personalise this draft."}
                    </p>
                  )}
                </div>
              )}
              <section className="line">
                <h3>Score breakdown</h3>
                <small>
                  {lead.facts
                    ? "Website + input"
                    : lead.source === "Sample"
                      ? "Sample data"
                      : lead.source + " input"}
                </small>
              </section>
              {lead.evidence.map((e) => (
                <section
                  className={"reason " + (!e.points ? "miss" : "")}
                  key={e.field}
                >
                  {e.points ? <CheckCircle2 /> : <MinusCircle />}
                  {lead[e.field] === null || lead[e.field] === "Unknown"
                    ? "Unknown " + e.field
                    : e.points
                      ? e.label
                      : [
                          "Industry outside target",
                          "Outside 50–250 staff",
                          "No hiring signal supplied",
                          "Role outside target",
                          "Outside target metros",
                        ][lead.evidence.indexOf(e)]}
                  <b>+{e.points}</b>
                </section>
              ))}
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
                    {!session && (
                      <p className="replay-note">
                        Sign in to connect a private sender for scheduled mail.
                      </p>
                    )}
                    <GmailHandoff
                      key={lead.approval.id}
                      checkCurrent={checkCurrent}
                      run={run}
                      lead={lead}
                      update={updateRow}
                      disabled={busy}
                    />
                    <button
                      disabled={busy || !!lead.handedOff}
                      className="primary mail"
                      onClick={preview}
                    >
                      <Send />
                      Review &amp; send with Gmail
                    </button>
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
              : "Choose your Google account and grant send-only access. Nothing sends until you select Send now. Google verification is pending. Google may show an unverified app notice or limit access. You can also use Open in Gmail."}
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
      <dialog
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const d = Object.fromEntries(new FormData(e.currentTarget));
            run(async () => {
              if (!live)
                return insert([
                  demo ? score(d, "Form") : await api("", "POST", d),
                ]);
              const row =
                target ||
                score(
                  {
                    ...d,
                    industry: String(d.industry || "").trim() || "Unknown",
                  },
                  "Form",
                );
              const updated = d.website
                ? await qualifyOnline(row, d.website)
                : row;
              if (target) {
                set((prev) =>
                  prev.map((item) => (item.id === target.id ? updated : item)),
                );
                filterBy("All leads");
                pick(target.id);
                dialog.current.close();
              } else insert([updated]);
            });
          }}
        >
          <section>
            <h2>{target ? "Research " + target.company : "Add lead"}</h2>
            <div className="grow" />
            <button
              type="button"
              disabled={busy}
              onClick={() => dialog.current.close()}
              aria-label="Close"
            >
              <X />
            </button>
          </section>
          {live && (
            <>
              <label>
                Company website
                <input
                  key={target?.id || "new"}
                  name="website"
                  defaultValue={target?.website || ""}
                  placeholder="www.flexport.com"
                  required={!!target}
                  maxLength={150}
                />
              </label>
              <p>
                {target
                  ? "This replaces the current draft and recalculates the score. "
                  : "Only company is required. Add a website to look for industry, staff, location and a named leader. Leave contact and role blank to discover both. "}
                Research sends company details and role to Cloudflare. Missing
                fields may trigger a Wikidata lookup by company name. Research
                does not submit your contact name or email. Review inferred
                details before outreach.
              </p>
            </>
          )}
          {live && !target && (
            <label>
              Recipient email (optional)
              <input name="email" type="email" maxLength={254} />
            </label>
          )}
          {!target &&
            fields.map((field, i) => (
              <label key={field}>
                {
                  [
                    "Company",
                    "First name",
                    "Role",
                    "City",
                    "Staff count",
                    "Industry",
                    "Hiring for sales ops this month?",
                  ][i]
                }
                {field === "hiring" ? (
                  <select name={field}>
                    <option value="false">No</option>
                    <option value="true">Yes</option>
                  </select>
                ) : (
                  <input
                    name={field}
                    type={field === "staff" ? "number" : "text"}
                    min="1"
                    max="10000000"
                    maxLength={100}
                    placeholder={
                      live && field === "industry" ? "Infer from website" : ""
                    }
                    required={!live || field === "company"}
                  />
                )}
              </label>
            ))}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy
              ? "Researching company…"
              : target
                ? "Research and redraft"
                : "Qualify lead"}
          </button>
        </form>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")).render(<Root />);
