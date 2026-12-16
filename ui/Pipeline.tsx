import React, { useRef, useState, useEffect } from "react";
import Papa from "papaparse";
import { record, crmRows, followup, metrics } from "../shared/pipeline.mjs";
import { verified, composeURL, validEmail } from "../shared/gmail.mjs";
function download(name, data, type = "text/csv") {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
export function Overview({ rows, pick, disabled, batch, progress, stop }) {
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const due = rows
    .filter((r) => r.due)
    .sort((a, b) => a.due.localeCompare(b.due));
  const candidates = rows.filter(
    (r) => r.website && !r.facts && !r.approved && !r.sent && !r.parentId,
  );
  const stats = metrics(rows);
  return (
    <details className="overview">
      <summary>
        Pipeline &amp; insights{" "}
        <span>
          {stats.Won} won · {due.filter((r) => Date.parse(r.due) <= now).length}{" "}
          due · {candidates.length} to research
        </span>
      </summary>
      <div className="figures">
        {Object.entries(stats).map(([k, v]) => (
          <div key={k}>
            {k}
            <b>{String(v)}</b>
          </div>
        ))}
      </div>
      <p>
        Conversion is won leads divided by all original leads. Stages are
        recorded manually. Replays and follow-up drafts are excluded.
      </p>
      <h3>Research queue</h3>
      <p>
        Import a CSV with company and website columns. Research fills missing
        details from official pages and may look up company names on Wikidata
        before drafting an email. Keep this tab open. Up to six lookups per
        minute.
      </p>
      <section>
        <button
          disabled={disabled || !candidates.length}
          onClick={() => batch(candidates)}
        >
          Research {candidates.length} leads
        </button>
        {progress && <button onClick={stop}>Stop after current lead</button>}
        <button
          onClick={() =>
            download(
              "research.csv",
              "company,website,contact,role,city,staff,industry,hiring\r\nDelhivery,www.delhivery.com,,Head of Sales,Gurugram,75251,Logistics,false\r\n",
            )
          }
        >
          Research CSV template
        </button>
      </section>
      <h3>Follow-up schedule</h3>
      {!due.length && <p>Set a reminder on a lead to see it here.</p>}
      {due.map((r) => (
        <button key={r.id} onClick={() => pick(r.id)} disabled={disabled}>
          {r.company} · {Date.parse(r.due) <= now ? "Due · " : ""}
          {new Date(r.due).toLocaleString()}
        </button>
      ))}
      <h3>CRM export</h3>
      <p>
        Includes contact details for original leads. Keep downloads private.
      </p>
      <section>
        {["HubSpot", "Salesforce"].map((name) => (
          <button
            key={name}
            disabled={!stats.Leads}
            onClick={() =>
              download(
                name + ".csv",
                Papa.unparse(crmRows(rows, name), { escapeFormulae: true }),
              )
            }
          >
            {name} CSV
          </button>
        ))}
      </section>
    </details>
  );
}
export function Timeline({ lead, update, insert, disabled }) {
  const [crm, setCRM] = useState("HubSpot"),
    sf = crm === "Salesforce";
  const modal = useRef(null),
    [status, note] = useState(""),
    [pending, wait] = useState(false);
  const change = (edits, action) =>
    update(record({ ...lead, ...edits }, action));
  function calendar() {
    const date = (t) =>
      new Date(t).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    const start = Date.parse(lead.due);
    download(
      "follow-up.ics",
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//LeadPilot//Follow-up//EN",
        "BEGIN:VEVENT",
        "UID:" + lead.id + "@leadpilot",
        "DTSTAMP:" + date(Date.now()),
        "DTSTART:" + date(start),
        "DTEND:" + date(start + 900000),
        "SUMMARY:Follow up with " + lead.company.replace(/[\\;,\r\n]/g, " "),
        "BEGIN:VALARM",
        "TRIGGER:PT0M",
        "ACTION:DISPLAY",
        "DESCRIPTION:LeadPilot follow-up",
        "END:VALARM",
        "END:VEVENT",
        "END:VCALENDAR",
        "",
      ].join("\r\n"),
      "text/calendar",
    );
  }
  return (
    <div className="timeline">
      <fieldset disabled={disabled || pending}>
        <section>
          <h3>Lead activity</h3>
          <div className="grow" />
          <select
            aria-label="Lead stage"
            value={lead.stage || "Open"}
            onChange={(e) =>
              change(
                {
                  stage: e.target.value,
                  replied: lead.replied || e.target.value === "Replied",
                },
                "Stage · " + e.target.value,
              )
            }
          >
            {["Open", "Contacted", "Replied", "Won", "Lost"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </section>
        <details>
          <summary>History · {(lead.history || []).length}</summary>
          {[...(lead.history || [])].reverse().map((h, i) => (
            <p key={i}>
              {h.action} · {new Date(h.at).toLocaleString()}
            </p>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const n = String(
                new FormData(e.currentTarget).get("note"),
              ).trim();
              if (n) change({}, n);
              e.currentTarget.reset();
            }}
          >
            <input
              name="note"
              maxLength={500}
              placeholder="Add a private note"
              required
            />
            <button>Save note</button>
          </form>
        </details>
        <details>
          <summary>
            Follow-up reminder{" "}
            {lead.due && "· " + new Date(lead.due).toLocaleString()}
          </summary>
          <p>
            Reminders appear in Pipeline. Download a calendar alert for use when
            the app is closed. Reminders alone never send mail.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const time = new Date(
                String(new FormData(e.currentTarget).get("date")),
              );
              if (time.getTime() <= Date.now())
                return note("Choose a future time.");
              note("");
              change(
                { due: time.toISOString() },
                "Reminder scheduled · " + time.toLocaleString(),
              );
            }}
          >
            <label>
              Local date and time
              <input type="datetime-local" name="date" required />
            </label>
            <button>Schedule reminder</button>
          </form>
          {lead.due && (
            <section>
              <button onClick={calendar}>Download calendar alert</button>
              <button onClick={() => change({ due: null }, "Reminder cleared")}>
                Clear reminder
              </button>
            </section>
          )}
        </details>
        <section>
          {lead.sent && (
            <button
              onClick={() => {
                change({ due: null }, "Follow-up created");
                insert([followup(lead)]);
              }}
            >
              Draft follow-up
            </button>
          )}
          {validEmail(lead.email || "") && (
            <>
              {["HubSpot", "Salesforce"].map((name) => (
                <button
                  key={name}
                  onClick={() => {
                    setCRM(name);
                    note("");
                    modal.current.showModal();
                  }}
                >
                  Send to {name}
                </button>
              ))}
            </>
          )}
        </section>
      </fieldset>
      {status && <p role="status">{status}</p>}
      <dialog
        ref={modal}
        className="desk"
        onCancel={(e) => pending && e.preventDefault()}
        onClose={(e) => e.currentTarget.querySelector("form").reset()}
      >
        <h2>{sf ? "Create Salesforce lead" : "Create HubSpot contact"}</h2>
        <p>
          Share {lead.contact}, {lead.email}, company, website, city and role
          with {crm}. The Worker forwards your token for this request only.
          Existing contacts are never overwritten.
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            wait(true);
            note("");
            try {
              const [firstname, ...last] = lead.contact.split(" ");
              const check = e.nativeEvent.submitter?.value === "check";
              const instance = new FormData(form).get("instance");
              const response = await fetch(
                sf ? "/api/salesforce" : "/api/hubspot",
                {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization:
                      "Bearer " +
                      String(new FormData(form).get("token")).trim(),
                  },
                  body: JSON.stringify(
                    check
                      ? { instance, check }
                      : {
                          instance,
                          email: lead.email,
                          firstname,
                          lastname: last.join(" "),
                          company: lead.company,
                          website: lead.website || "",
                          jobtitle: lead.role,
                          city: lead.city,
                        },
                  ),
                },
              );
              const out = await response.json();
              note(out.detail);
              if (response.ok && !check)
                change(
                  {},
                  sf ? "Created Salesforce lead" : "Created HubSpot contact",
                );
            } catch {
              note("Check " + crm + " before retrying.");
            } finally {
              wait(false);
              modal.current.close();
            }
          }}
        >
          {sf && (
            <label>
              My Domain
              <input
                name="instance"
                required
                placeholder="your-org.my.salesforce.com"
                autoComplete="off"
              />
            </label>
          )}
          <input
            type="password"
            name="token"
            placeholder={
              sf
                ? "Salesforce OAuth access token"
                : "HubSpot contacts write key"
            }
            autoComplete="off"
            required
          />
          <button disabled={pending}>
            {sf ? "Create lead" : "Create contact"}
          </button>
          {sf && (
            <button disabled={pending} value="check">
              Check access only
            </button>
          )}
          <button
            type="button"
            disabled={pending}
            onClick={() => modal.current.close()}
          >
            Cancel
          </button>
        </form>
      </dialog>
    </div>
  );
}
export function GmailHandoff({ lead, update, disabled, checkCurrent, run }) {
  const [error, fail] = useState("");
  return (
    <div className="handoff">
      <p>
        Review the draft in Gmail, then choose Send or Schedule send. LeadPilot
        needs no access to your Gmail account. The link includes the recipient
        and draft, which may appear in browser history.
      </p>
      <button
        className={lead.handedOff ? undefined : "primary"}
        disabled={disabled}
        onClick={() => {
          fail("");
          const popup = window.open("about:blank", "_blank");
          if (!popup) return fail("Allow pop-ups to open Gmail.");
          popup.opener = null;
          run(async () => {
            try {
              await checkCurrent(lead);
              const url = composeURL(lead);
              popup.location.replace(url);
              update(
                record({ ...lead, handedOff: true }, "Requested Gmail compose"),
              );
            } catch (e) {
              popup.close();
              fail(e.message);
            }
          });
        }}
      >
        Open in Gmail
      </button>
      {lead.handedOff && (
        <button
          disabled={disabled}
          onClick={() => {
            verified(lead);
            if (confirm("Confirm you already sent this email in Gmail?"))
              update(
                record(
                  { ...lead, sent: new Date().toISOString(), manual: true },
                  "Sent in Gmail · manually confirmed",
                ),
              );
          }}
        >
          Mark as sent
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
