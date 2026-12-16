import React, { useRef, useState, useEffect } from "react";
import { credentials, sync } from "../shared/sync.mjs";

export function Account({ session, enter, rows, disabled }) {
  const dialog = useRef(null),
    [register, create] = useState(false),
    [error, fail] = useState(""),
    [locked, lock] = useState(false);
  const [state, status] = useState("Saved"),
    last = useRef(rows),
    queue = useRef(Promise.resolve()),
    latest = useRef(rows);
  latest.current = rows;
  function persist(data) {
    status("Saving…");
    queue.current = queue.current
      .then(async () => {
        const next = await sync(
          session.code,
          session.revision,
          data,
          session.handle,
        );
        session.revision = next.revision;
        last.current = data;
        if (latest.current === data) {
          status("Saved");
          fail("");
        }
      })
      .catch((e) => {
        status("Unsaved");
        fail(e.message);
      });
  }
  useEffect(() => {
    if (!session || rows === last.current) return;
    status("Saving…");
    const t = setTimeout(() => persist(rows), 450);
    const warn = (e) => {
      if (last.current !== latest.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      clearTimeout(t);
      window.removeEventListener("beforeunload", warn);
    };
  }, [rows]);
  async function run(fn) {
    lock(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <button disabled={disabled} onClick={() => dialog.current.showModal()}>
        {session ? "Account · " + state : "Sign in"}
      </button>
      <dialog
        ref={dialog}
        className="desk"
        onCancel={(e) => locked && e.preventDefault()}
        onClose={(e) => e.currentTarget.querySelector("form")?.reset()}
      >
        {session ? (
          <>
            <h2>{session.name}</h2>
            <p>
              Encrypted workspace · {state}. Sign out to return to this device’s
              guest queue.
            </p>
            {state === "Unsaved" && (
              <button onClick={() => persist(rows)}>Retry save</button>
            )}
            <button
              disabled={locked || state === "Saving…"}
              onClick={() => {
                if (
                  state === "Saved" ||
                  confirm("Discard unsaved changes and sign out?")
                )
                  enter(null);
              }}
            >
              Sign out
            </button>
            <button
              disabled={locked || state !== "Saved"}
              onClick={() => {
                if (
                  confirm(
                    "Permanently delete this account and all of its leads?",
                  )
                )
                  run(async () => {
                    await sync(
                      session.code,
                      session.revision,
                      null,
                      session.handle,
                    );
                    enter(null);
                  });
              }}
            >
              Delete account
            </button>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              run(async () => {
                const auth = await credentials(
                  String(data.get("username")),
                  String(data.get("password")),
                );
                const result = register
                  ? await sync(
                      auth.code,
                      0,
                      data.has("copy") ? rows : [],
                      auth.handle,
                    )
                  : await sync(auth.code, undefined, undefined, auth.handle);
                enter({ ...auth, ...result });
              });
            }}
          >
            <h2>
              {register ? "Create private account" : "Sign in to LeadPilot"}
            </h2>
            <p>
              Your passphrase unlocks your encrypted leads. There is no password
              recovery. Sign in again after a reload.
            </p>
            <label>
              Username
              <input
                name="username"
                autoComplete="username"
                required
                minLength={4}
                maxLength={40}
              />
            </label>
            <label>
              Passphrase
              <input
                name="password"
                autoComplete={register ? "new-password" : "current-password"}
                type="password"
                minLength={12}
                maxLength={256}
                required
                placeholder="At least 12 characters"
              />
            </label>
            {register && (
              <label>
                <input type="checkbox" name="copy" /> Copy this guest queue into
                the account. The original stays on this device.
              </label>
            )}
            <button className="primary" disabled={locked}>
              {register ? "Create account" : "Unlock workspace"}
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => {
                create(!register);
                fail("");
              }}
            >
              {register ? "Existing account" : "Register"}
            </button>
          </form>
        )}
        {error && <p role="alert">{error}</p>}
        <button disabled={locked} onClick={() => dialog.current.close()}>
          Close
        </button>
      </dialog>
    </>
  );
}
