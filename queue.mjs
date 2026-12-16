import { validEmail } from "./gmail.mjs";
import { b64 } from "./sync.mjs";
const enc = new TextEncoder();
export async function hash(value) {
  const bytes = await crypto.subtle.digest("SHA-256", enc.encode(value));
  return Array.from(new Uint8Array(bytes), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
const ready = new WeakSet();
async function init(db) {
  if (ready.has(db)) return;
  for (const sql of [
    "CREATE TABLE IF NOT EXISTS senders (owner TEXT PRIMARY KEY REFERENCES accounts(handle) ON DELETE CASCADE, salt TEXT NOT NULL, fingerprint TEXT UNIQUE NOT NULL, seen INTEGER DEFAULT 0)",
    "CREATE TABLE IF NOT EXISTS outbox (id TEXT PRIMARY KEY, owner TEXT REFERENCES accounts(handle) ON DELETE CASCADE, due INTEGER NOT NULL, state TEXT NOT NULL, payload TEXT, changed INTEGER NOT NULL)",
    "CREATE INDEX IF NOT EXISTS outbox_due ON outbox(owner,state,due)",
  ])
    await db.prepare(sql).bind().run();
  ready.add(db);
}
const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const error = (detail, status = 400) => json({ detail }, status);
const valid = (s) => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
async function cipher(secret) {
  return crypto.subtle.importKey(
    "raw",
    await crypto.subtle.digest("SHA-256", enc.encode("mail:" + secret)),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(secret, id, due, message) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(id + ":" + due) },
    await cipher(secret),
    enc.encode(JSON.stringify(message)),
  );
  return b64(iv) + b64(new Uint8Array(bytes));
}
async function open(secret, row) {
  const raw = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
  const plain = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: raw(row.payload.slice(0, 16)),
      additionalData: enc.encode(row.id + ":" + row.due),
    },
    await cipher(secret),
    raw(row.payload.slice(16)),
  );
  const m = JSON.parse(new TextDecoder().decode(plain));
  if (
    !validEmail(m.recipient) ||
    !m.subject ||
    m.subject.length > 150 ||
    /[\r\n]/.test(m.subject) ||
    typeof m.body !== "string" ||
    !m.body.trim() ||
    m.body.length > 3000
  )
    throw Error("Invalid scheduled email.");
  return m;
}
export async function queue(req, env, limited, now = Date.now()) {
  const db = env.DB;
  if (
    req.method !== "POST" ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return error("Expected a JSON request.", 415);
  if (
    req.headers.has("origin") &&
    req.headers.get("origin") !== new URL(req.url).origin
  )
    return error("Origin mismatch.", 403);
  const auth = req.headers.get("Authorization") || "";
  if (!/^Bearer [a-f0-9]{64}$/.test(auth)) return error("Sign in first.", 401);
  if (
    env.SYNC_LIMIT &&
    !(
      await env.SYNC_LIMIT.limit({
        key: "mail:" + (req.headers.get("cf-connecting-ip") || "unknown"),
      })
    ).success
  )
    return error("Try again in one minute.", 429);
  const data = JSON.parse(await limited(req.body, 26000));
  const { action, id } = data;
  const sql = (s, ...args) => db.prepare(s).bind(...args);
  await init(db);
  if (["poll", "complete", "hello"].includes(action)) {
    const secret = auth.slice(7);
    const sender = await sql(
      "SELECT owner,seen FROM senders WHERE fingerprint=?",
      await hash("sender:" + secret),
    ).first();
    if (!sender) return error("Sender is disconnected.", 401);
    const { owner } = sender;
    if (action === "complete") {
      if (!valid(id) || !["sent", "uncertain"].includes(data.result))
        return error("Invalid result.");
      const r = await sql(
        "UPDATE outbox SET state=?,changed=? WHERE owner=? AND id=? AND state='claimed'",
        data.result,
        now,
        owner,
        id,
      ).run();
      return r.meta.changes
        ? json({ ok: true })
        : error("Already handled.", 409);
    }
    if (action === "hello" || now - sender.seen > 240000)
      await sql("UPDATE senders SET seen=? WHERE owner=?", now, owner).run();
    if (action === "hello") return json({ ok: true });
    const row = await sql(
      "SELECT id,due,payload FROM outbox WHERE owner=? AND state='queued' AND due BETWEEN ? AND ? ORDER BY due LIMIT 1",
      owner,
      now - 3600000,
      now,
    ).first();
    if (!row) return json({ job: null });
    const message = await open(secret, row);
    const r = await sql(
      "UPDATE outbox SET state='claimed',payload=NULL,changed=? WHERE id=? AND owner=? AND state='queued'",
      now,
      row.id,
      owner,
    ).run();
    return json({ job: r.meta.changes ? { id: row.id, ...message } : null });
  }
  const owner = req.headers.get("X-Account");
  if (!valid(owner)) return error("Account required.", 401);
  const account = await sql(
    "SELECT revision FROM accounts WHERE handle=? AND verifier=?",
    owner,
    await hash(auth),
  ).first();
  if (!account) return error("Sign in again.", 401);
  const sender = await sql(
    "SELECT salt,seen,fingerprint FROM senders WHERE owner=?",
    owner,
  ).first();
  if (action === "status") {
    await sql(
      "UPDATE outbox SET state='uncertain',changed=? WHERE owner=? AND state='claimed' AND changed<?",
      now,
      owner,
      now - 900000,
    ).run();
    await sql(
      "UPDATE outbox SET state='expired',payload=NULL,changed=? WHERE owner=? AND state='queued' AND due<?",
      now,
      owner,
      now - 3600000,
    ).run();
    const jobs = await sql(
      "SELECT id,due,state,changed FROM outbox WHERE owner=? ORDER BY changed DESC",
      owner,
    ).all();
    return json({
      jobs: jobs.results,
      sender: sender ? { salt: sender.salt, seen: sender.seen } : null,
    });
  }
  if (action === "pair") {
    if (!valid(data.salt) || !valid(data.fingerprint))
      return error("Invalid pairing.");
    const r = await sql(
      "INSERT OR IGNORE INTO senders(owner,salt,fingerprint) VALUES(?,?,?)",
      owner,
      data.salt,
      data.fingerprint,
    ).run();
    return r.meta.changes
      ? json({ ok: true })
      : error("Already paired. Refresh status.", 409);
  }
  if (action === "disconnect") {
    const r = await sql(
      "DELETE FROM senders WHERE owner=? AND NOT EXISTS (SELECT 1 FROM outbox WHERE owner=? AND state IN ('queued','claimed'))",
      owner,
      owner,
    ).run();
    return r.meta.changes
      ? json({ ok: true })
      : error("Cancel queued messages or wait for dispatch to finish.", 409);
  }
  if (!valid(id)) return error("Check approval ID.");
  if (action === "cancel") {
    const r = await sql(
      "UPDATE outbox SET state='cancelled',payload=NULL,changed=? WHERE id=? AND owner=? AND state='queued'",
      now,
      id,
      owner,
    ).run();
    return r.meta.changes
      ? json({ ok: true })
      : error("Cannot cancel. Refresh status before retrying.", 409);
  }
  if (
    action !== "schedule" ||
    !sender ||
    !sender.seen ||
    now - sender.seen > 900000
  )
    return error("Connect your sender and check its heartbeat first.", 409);
  if (account.revision !== data.revision)
    return error("Workspace changed. Reload first.", 409);
  if (
    !Number.isSafeInteger(data.due) ||
    data.due < now - 30000 ||
    data.due > now + 90 * 86400000 ||
    !/^[A-Za-z0-9+/]{60,24000}={0,2}$/.test(data.payload)
  )
    return error("Choose a time in the next 90 days and check your draft.");
  const used = await sql(
    "INSERT OR IGNORE INTO dispatches(id) VALUES(?)",
    id,
  ).run();
  if (!used.meta.changes)
    return error("Approval already reserved. Refresh status.", 409);
  const r = await sql(
    "INSERT INTO outbox(id,owner,due,state,payload,changed) SELECT ?,?,?,'queued',?,? WHERE EXISTS(SELECT 1 FROM senders WHERE owner=? AND fingerprint=?) AND EXISTS(SELECT 1 FROM accounts WHERE handle=? AND revision=?)",
    id,
    owner,
    data.due,
    data.payload,
    now,
    owner,
    sender.fingerprint,
    owner,
    data.revision,
  ).run();
  return r.meta.changes
    ? json({ ok: true })
    : error("Account changed. Review and approve again.", 409);
}
