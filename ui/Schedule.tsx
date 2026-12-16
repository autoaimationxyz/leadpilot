import React, { useEffect, useState, useRef } from "react";
import { hash, seal } from "../shared/queue.mjs";
import { keys, newCode } from "../shared/sync.mjs";
import { verified } from "../shared/gmail.mjs";
import { record } from "../shared/pipeline.mjs";

const relay = (session, salt) => hash("relay:" + session.code + ":" + salt);
async function request(session, action, data = {}) {
  const { auth } = await keys(session.code);
  const response = await fetch("/api/queue", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Account": session.handle,
      Authorization: "Bearer " + auth,
    },
    body: JSON.stringify({ action, ...data }),
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.detail || "Check sender settings.");
  return result;
}
export function useQueue(session, setRows) {
  const [state, show] = useState({ sender: null, jobs: [], loaded: false }),
    [error, fail] = useState("");
  const latest = useRef(0);
  async function refresh() {
    if (!session) return;
    const n = ++latest.current;
    try {
      const next = await request(session, "status");
      if (n !== latest.current) return;
      show({ ...next, loaded: true });
      fail("");
      setRows((prev) => {
        let changed = false;
        const rows = prev.map((row) => {
          const job = next.jobs.find((j) => j.id === row.approval?.id);
          if (!job || row.sent) return row;
          if (job.state === "sent") {
            changed = true;
            return record(
              { ...row, sent: new Date(job.changed).toISOString() },
              "Scheduled message sent by Google Mail",
            );
          }
          if (["cancelled", "expired"].includes(job.state)) {
            changed = true;
            return record(
              { ...row, approved: false, approval: null },
              "Schedule " + job.state + " · review again",
            );
          }
          return row;
        });
        return changed ? rows : prev;
      });
    } catch (e) {
      if (n === latest.current) {
        fail(e.message);
        show((prev) => ({ ...prev, loaded: false }));
      }
    }
  }
  useEffect(() => {
    if (!session) return;
    refresh();
    const t = setInterval(() => {
      if (!document.hidden) refresh();
    }, 60000);
    return () => {
      clearInterval(t);
      latest.current++;
    };
  }, []);
  return { ...state, refresh, error, session };
}
export function Sender({ queue: q, run, disabled, pick, rows }) {
  const [notice, tell] = useState("");
  const active = q.jobs.filter((j) =>
    ["queued", "claimed", "uncertain"].includes(j.state),
  );
  return (
    <details className="overview">
      <summary>
        Scheduled mail{" "}
        <span>
          {active.length} active ·{" "}
          {q.sender?.seen
            ? "Last contact " + new Date(q.sender.seen).toLocaleString()
            : "Connect Google Mail"}
        </span>
      </summary>
      <p>
        Use your own private Google Apps Script to send approved messages when
        this tab is closed. Keep the project and key private. The sender can
        read due messages. It has no inbox access. Connect only one sending
        account per workspace.
      </p>
      <ol>
        <li>
          Copy the{" "}
          <a
            href="https://github.com/autoaimationxyz/leadpilot/blob/main/Sender.gs"
            target="_blank"
            rel="noreferrer"
          >
            sender code
          </a>{" "}
          into a{" "}
          <a
            href="https://script.google.com/home/projects/create"
            target="_blank"
            rel="noreferrer"
          >
            new Apps Script project
          </a>{" "}
          in the sending account.
        </li>
        <li>
          In Project Settings, add a script property named <b>LEADPILOT_KEY</b>.
          Paste the private key from this button.
          <button
            disabled={!q.loaded || disabled}
            onClick={() =>
              run(async () => {
                const salt = q.sender?.salt || newCode(),
                  secret = await relay(q.session, salt);
                if (!q.sender)
                  await request(q.session, "pair", {
                    salt,
                    fingerprint: await hash("sender:" + secret),
                  });
                await q.refresh();
                await navigator.clipboard.writeText(secret);
                tell(
                  "Key copied. Store it only in your private script properties.",
                );
              })
            }
          >
            Copy private sender key
          </button>
        </li>
        <li>
          Run <b>installLeadPilot</b> once and consent in Google. Refresh the
          connection here, then select an approved draft to schedule it. Run{" "}
          <b>stopLeadPilot</b> to stop the timer.
        </li>
      </ol>
      <button onClick={q.refresh} disabled={disabled}>
        Refresh sender
      </button>
      {q.sender && (
        <button
          disabled={disabled}
          onClick={() =>
            run(async () => {
              await request(q.session, "disconnect");
              tell("Disconnected. Stop the timer in Google.");
              await q.refresh();
            })
          }
        >
          Disconnect sender
        </button>
      )}
      {notice && <p>{notice}</p>}
      {q.error && <p role="alert">{q.error}</p>}
      {active.map((j) => {
        const row = rows.find((r) => r.approval?.id === j.id);
        return (
          <section key={j.id}>
            <button disabled={disabled || !row} onClick={() => pick(row.id)}>
              {row?.company || "Message"} · {j.state} ·{" "}
              {new Date(j.due).toLocaleString()}
            </button>
            {j.state === "queued" && (
              <button
                disabled={disabled}
                onClick={() =>
                  run(async () => {
                    await request(q.session, "cancel", { id: j.id });
                    await q.refresh();
                  })
                }
              >
                Cancel scheduled email
              </button>
            )}
          </section>
        );
      })}
    </details>
  );
}
export function Schedule({ queue: q, lead, run, checkCurrent, disabled }) {
  const [time, when] = useState("");
  return (
    <details className="handoff">
      <summary>Schedule approved email</summary>
      <p>
        The private sender checks every five minutes. Jobs over an hour late
        expire. Cancel before dispatch to change the draft. Replies do not
        automatically cancel queued mail.
      </p>
      {!q.sender?.seen ? (
        <p>Connect a Google account under Scheduled mail first.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const due = new Date(time).getTime();
              if (!Number.isFinite(due) || due < Date.now())
                throw Error("Select a future time.");
              const message = verified(lead),
                id = lead.approval.id;
              if (
                !confirm(
                  "Send this approved message to " +
                    message.recipient +
                    " on " +
                    new Date(due).toLocaleString() +
                    " using the connected Google account?",
                )
              )
                return;
              await checkCurrent(lead);
              const payload = await seal(
                await relay(q.session, q.sender.salt),
                id,
                due,
                message,
              );
              try {
                await request(q.session, "schedule", {
                  id,
                  due,
                  payload,
                  revision: q.session.revision,
                });
              } finally {
                await q.refresh();
              }
            });
          }}
        >
          <label>
            Send time on this device
            <input
              type="datetime-local"
              required
              value={time}
              onChange={(e) => when(e.target.value)}
            />
          </label>
          <button disabled={disabled || !q.loaded}>Confirm schedule</button>
        </form>
      )}
    </details>
  );
}
