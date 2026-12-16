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
import rules from "./rules.json";
import csv from "./sample.csv";
const demo = document.documentElement.dataset.mode === "demo";
const fields = csv.split("\n")[0].split(",");
const storage = "leadpilot-demo-1";
const icons = [Inbox, Target, MailCheck];
function score(row, source) {
  const d = { ...row };
  for (const field of fields) {
    d[field] = String(row[field] ?? "").trim();
    if (!d[field] || d[field].length > 100) throw Error("Check " + field);
  }
  if (
    !/^[1-9]\d*$/.test(d.staff) ||
    +d.staff < 1 ||
    +d.staff > 10000000 ||
    !/^(true|false)$/i.test(d.hiring)
  )
    throw Error("Check staff count and hiring (true or false)");
  d.staff = +d.staff;
  d.hiring = d.hiring.toLowerCase() === "true";
  const evidence = rules.map(([label, p, field, regex]) => ({
    label,
    field,
    points: new RegExp(String(regex), "i").test(d[field]) ? p : 0,
  }));
  const draft =
    "Hi " +
    d.contact +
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
    meta.fields.slice().sort().join() != fields.slice().sort().join() ||
    !data.length ||
    data.length > 500
  )
    throw Error("Use the sample headers and 1–500 valid rows.");
  return data.map((d, i) => {
    try {
      return score(d, source);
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
function App() {
  const [rows, set] = useState<any[]>(() => {
    try {
      return demo
        ? JSON.parse(localStorage.getItem(storage)) || parse(csv, "Sample")
        : [];
    } catch {
      return parse(csv, "Sample");
    }
  });
  const [id, pick] = useState(null),
    [filter, filterBy] = useState("All leads"),
    [query, search] = useState(""),
    [editing, edit] = useState(false),
    [draft, write] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [notes, note] = useState({});
  const dialog = useRef<HTMLDialogElement>(null),
    file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!demo)
      api()
        .then(set)
        .catch((e) => fail(e.message));
  }, []);
  useEffect(() => {
    if (demo)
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
  function leave() {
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
    set([...items, ...rows]);
    pick(items[0].id);
    filterBy("All leads");
    search("");
    dialog.current.close();
  }
  function save(approved) {
    run(async () => {
      const change = {
        draft: (editing ? draft : lead.draft).trim(),
        approved,
        version: lead.version,
      };
      const next = demo
        ? { ...lead, ...change }
        : await api("/" + lead.id, "PUT", change);
      set(rows.map((l) => (l === lead ? next : l)));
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
            {demo ? "Interactive demo" : "Local workspace"}
          </span>
          <div className="grow" />
          {demo && (
            <button
              className="plain"
              onClick={() => {
                if (
                  confirm("Replace local changes with the six sample leads?")
                ) {
                  edit(false);
                  insert(parse(csv, "Sample"));
                }
              }}
            >
              <RotateCcw /> Reset demo
            </button>
          )}
          <span className="avatar">PM</span>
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
              if (leave()) {
                fail("");
                dialog.current.querySelector("form").reset();
                dialog.current.showModal();
              }
            }}
          >
            <Plus />
            Add lead
          </button>
        </section>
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
                    <strong>{l.company}</strong>
                    <span>
                      {l.contact} · {l.city}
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
                    {lead.staff} staff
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
              <section className="line">
                <h3>Score breakdown</h3>
                <small>
                  {lead.source === "Sample"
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
                  {e.points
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
                  First-touch email
                </h3>
                <small>
                  {editing
                    ? "Editing"
                    : lead.approved
                      ? "Approved"
                      : "Needs review"}
                </small>
              </section>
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
              <section className="actions">
                <span>Nothing is sent automatically.</span>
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
            </article>
          )}
        </div>
      </main>
      <dialog ref={dialog}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const d = Object.fromEntries(new FormData(e.currentTarget));
            run(async () =>
              insert([demo ? score(d, "Form") : await api("", "POST", d)]),
            );
          }}
        >
          <section>
            <h2>Add lead</h2>
            <div className="grow" />
            <button
              type="button"
              onClick={() => dialog.current.close()}
              aria-label="Close"
            >
              <X />
            </button>
          </section>
          {fields.map((field, i) => (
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
                  required
                />
              )}
            </label>
          ))}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            Qualify lead
          </button>
        </form>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
