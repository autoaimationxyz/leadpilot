import React, { useEffect, useRef, useState } from "react";
import { Cloud } from "lucide-react";
import { newCode, sync } from "../shared/sync.mjs";
const key = "leadpilot-sync-v1";
export function Sync({ rows, replace, disabled }) {
  const [state, show] = useState("Cloud sync"),
    [err, error] = useState(""),
    [locked, lock] = useState(false),
    [connected, connect] = useState(false);
  const modal = useRef(null),
    session = useRef(null),
    last = useRef(rows),
    queue = useRef(Promise.resolve()),
    latest = useRef(rows);
  latest.current = rows;
  function fault(e) {
    error(e.message);
    show("Sync paused");
  }
  function adopt(next) {
    session.current = { code: next.code, revision: next.revision };
    localStorage.setItem(key, JSON.stringify(session.current));
    last.current = next.rows;
    replace(next.rows);
    connect(true);
    show("D1 synced");
    error("");
  }
  async function run(fn) {
    lock(true);
    error("");
    try {
      await queue.current;
      await fn();
    } catch (e) {
      fault(e);
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (!saved) return;
      session.current = saved;
      connect(true);
      if (saved.dirty) {
        fault(
          Error(
            "Unsynced browser changes. Retry saving or load the cloud copy.",
          ),
        );
        return;
      }
      show("Loading D1…");
      const initial = last.current;
      queue.current = sync(saved.code)
        .then((next) => {
          if (initial !== latest.current)
            throw Error(
              "Local changes during load. Retry saving or load the cloud copy.",
            );
          adopt(next);
        })
        .catch(fault);
    } catch (e) {
      fault(e);
    }
  }, []);
  function save(rows) {
    const s = session.current;
    if (!s) return;
    localStorage.setItem(key, JSON.stringify({ ...s, dirty: true }));
    show("Saving…");
    queue.current = queue.current
      .then(async () => {
        if (session.current !== s) return;
        const next = await sync(s.code, s.revision, rows);
        s.revision = next.revision;
        localStorage.setItem(
          key,
          JSON.stringify({ ...s, dirty: latest.current !== rows }),
        );
        if (latest.current === rows) {
          show("D1 synced");
          error("");
        }
      })
      .catch(fault);
    return queue.current;
  }
  useEffect(() => {
    if (rows === last.current) return;
    last.current = rows;
    if (session.current) {
      localStorage.setItem(
        key,
        JSON.stringify({ ...session.current, dirty: true }),
      );
      if (err) return;
      show("Saving…");
      const delay = setTimeout(() => save(rows), 450);
      return () => clearTimeout(delay);
    }
  }, [rows]);
  return (
    <>
      <button
        className="plain sync"
        disabled={disabled || state === "Saving…" || state === "Loading D1…"}
        onClick={() => modal.current.showModal()}
      >
        <Cloud />
        {state}
      </button>
      <dialog className="syncBox" ref={modal}>
        <h2>Private cloud sync</h2>
        <p>
          LeadPilot encrypts your leads, recipient addresses and reviews in this
          browser before saving them to Cloudflare D1. Anyone with the sync code
          can open or change this workspace. Keep it private.
        </p>
        {err && <p role="alert">{err}</p>}
        {!connected ? (
          <>
            <button
              disabled={locked}
              className="primary"
              onClick={() =>
                run(async () => adopt(await sync(newCode(), 0, rows)))
              }
            >
              Save this workspace to D1
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const c = String(
                  new FormData(e.currentTarget).get("code"),
                ).trim();
                if (
                  confirm(
                    "Replace the leads on this device with the cloud copy?",
                  )
                )
                  run(async () => adopt(await sync(c)));
              }}
            >
              <label>
                Open an existing workspace
                <input
                  type="password"
                  autoComplete="off"
                  name="code"
                  required
                  placeholder="Private sync code"
                />
              </label>
              <button disabled={locked}>Open workspace</button>
            </form>
          </>
        ) : (
          <>
            <p>
              Copy your code to a password manager. On another device, choose
              Cloud sync and enter the code. Reload to see changes made
              elsewhere.
            </p>
            <button
              disabled={locked}
              onClick={() =>
                run(async () => {
                  await navigator.clipboard.writeText(session.current.code);
                  show("Code copied");
                })
              }
            >
              Copy private sync code
            </button>
            <button disabled={locked} onClick={() => run(() => save(rows))}>
              Save current changes
            </button>
            <button
              disabled={locked}
              onClick={() => {
                if (
                  confirm("Discard local edits and load the latest cloud copy?")
                )
                  run(async () => adopt(await sync(session.current.code)));
              }}
            >
              Load cloud copy
            </button>
            <button
              disabled={locked}
              onClick={() =>
                run(async () => {
                  localStorage.removeItem(key);
                  session.current = null;
                  connect(false);
                  show("Cloud sync");
                })
              }
            >
              Disconnect and keep local copy
            </button>
            <button
              disabled={locked}
              onClick={() => {
                if (
                  confirm(
                    "Delete this encrypted workspace from D1? Your local records will stay on this device.",
                  )
                )
                  run(async () => {
                    const s = session.current;
                    await sync(s.code, s.revision, null);
                    localStorage.removeItem(key);
                    session.current = null;
                    connect(false);
                    show("Cloud sync");
                  });
              }}
            >
              Delete cloud copy
            </button>
          </>
        )}
        <button disabled={locked} onClick={() => modal.current.close()}>
          Close
        </button>
      </dialog>
    </>
  );
}
