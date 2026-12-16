// Upgrade existing D1 installations on first account use. No guest vaults change.
const initialized = new WeakSet();
async function ensureAccounts(db) {
  if (initialized.has(db)) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS accounts (   handle TEXT PRIMARY KEY, verifier TEXT NOT NULL,   revision INTEGER NOT NULL, payload TEXT NOT NULL,   updated INTEGER NOT NULL DEFAULT (unixepoch()) ) WITHOUT ROWID;`,
    )
    .bind()
    .run();
  initialized.add(db);
}
const json = (v, status = 200) =>
  Response.json(v, { status, headers: { "Cache-Control": "no-store" } });
export async function vault(req, env, limited) {
  if (!env.DB) return json({ detail: "Cloud storage unavailable." }, 503);
  if (
    req.headers.get("origin") &&
    req.headers.get("origin") !== new URL(req.url).origin
  )
    return json({ detail: "Origin mismatch." }, 403);
  const auth = req.headers.get("Authorization") || "";
  if (!/^Bearer [a-f0-9]{64}$/.test(auth))
    return json({ detail: "Workspace code required." }, 401);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(auth),
  );
  const id = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  if (
    env.SYNC_LIMIT &&
    !(
      await env.SYNC_LIMIT.limit({
        key: req.headers.get("cf-connecting-ip") || "anonymous",
      })
    ).success
  )
    return json({ detail: "Please wait a minute before syncing." }, 429);
  const account = new URL(req.url).pathname === "/api/account";
  const handle = req.headers.get("X-Account");
  if (account && !/^[a-f0-9]{64}$/.test(handle || ""))
    return json({ detail: "Invalid account." }, 400);
  if (account) await ensureAccounts(env.DB);
  if (account && req.method === "GET") {
    const row = await env.DB.prepare(
      "SELECT revision,payload FROM accounts WHERE handle=? AND verifier=?",
    )
      .bind(handle, id)
      .first();
    return row
      ? json(row)
      : json({ detail: "Incorrect username or passphrase." }, 401);
  }
  if (req.method === "GET") {
    const row = await env.DB.prepare(
      "SELECT revision,payload FROM vaults WHERE id=?",
    )
      .bind(id)
      .first();
    return row
      ? json(row)
      : json({ detail: "Workspace not found. Check your code." }, 404);
  }
  if (!["PUT", "DELETE"].includes(req.method)) return json({}, 405);
  const rev = Number(req.headers.get("If-Match"));
  if (!req.headers.has("If-Match") || !Number.isSafeInteger(rev) || rev < 0)
    return json({ detail: "Revision required." }, 428);
  let statement;
  if (account && req.method === "DELETE")
    statement = env.DB.prepare(
      "DELETE FROM accounts WHERE handle=? AND verifier=? AND revision=?",
    ).bind(handle, id, rev);
  else if (req.method === "DELETE")
    statement = env.DB.prepare(
      "DELETE FROM vaults WHERE id=? AND revision=?",
    ).bind(id, rev);
  else {
    const payload = await limited(req.body, 1600000);
    if (payload.length < 40 || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload))
      return json({ detail: "Invalid encrypted data." }, 400);
    if (account)
      statement =
        rev === 0
          ? env.DB.prepare(
              "INSERT OR IGNORE INTO accounts(handle,verifier,revision,payload) VALUES(?,?,1,?)",
            ).bind(handle, id, payload)
          : env.DB.prepare(
              "UPDATE accounts SET payload=?,revision=revision+1,updated=unixepoch() WHERE handle=? AND verifier=? AND revision=?",
            ).bind(payload, handle, id, rev);
    else
      statement =
        rev === 0
          ? env.DB.prepare(
              "INSERT OR IGNORE INTO vaults(id,revision,payload) VALUES(?,1,?)",
            ).bind(id, payload)
          : env.DB.prepare(
              "UPDATE vaults SET payload=?,revision=revision+1,updated=unixepoch() WHERE id=? AND revision=?",
            ).bind(payload, id, rev);
  }
  const r = await statement.run();
  return r.meta.changes === 1
    ? json({ revision: rev + 1 })
    : json(
        {
          detail:
            account && rev === 0
              ? "Username unavailable."
              : "Another device changed this workspace. Load the latest copy before editing.",
        },
        409,
      );
}
