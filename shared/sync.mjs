const enc = new TextEncoder();
export function b64(bytes) {
  let data = "";
  for (let i = 0; i < bytes.length; i += 8192)
    data += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(data);
}
const hex = (bytes) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const newCode = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export async function keys(code) {
  if (!/^[0-9a-f]{64}$/.test(code))
    throw Error("Enter the complete 64-character sync code.");
  const digest = async (purpose) =>
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", enc.encode(purpose + code)),
    );
  return {
    auth: hex(await digest("vault:")),
    key: await crypto.subtle.importKey(
      "raw",
      await digest("key:"),
      "AES-GCM",
      false,
      ["encrypt", "decrypt"],
    ),
  };
}
export async function credentials(username, password) {
  const name = username.trim().toLowerCase();
  if (
    !/^[a-z0-9_-]{4,40}$/.test(name) ||
    password.length < 12 ||
    password.length > 256
  )
    throw Error(
      "Use 4–40 letters, numbers, underscores or hyphens and a passphrase of at least 12 characters.",
    );
  const salt = enc.encode("leadpilot:account:v1:" + name);
  const handle = hex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", salt)),
  );
  const secret = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const code = hex(
    new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
        secret,
        256,
      ),
    ),
  );
  return { handle, code, name };
}
export async function sync(code, rev, rows, handle) {
  const { auth, key } = await keys(code);
  const headers = { Authorization: "Bearer " + auth };
  if (handle) headers["X-Account"] = handle;
  const method = rows === undefined ? "GET" : rows === null ? "DELETE" : "PUT";
  let body;
  if (method !== "GET") headers["If-Match"] = String(rev);
  if (method === "PUT") {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: enc.encode(String(rev + 1)) },
      key,
      enc.encode(JSON.stringify(rows)),
    );
    const bytes = new Uint8Array(data.byteLength + 12);
    bytes.set(iv);
    bytes.set(new Uint8Array(data), 12);
    body = b64(bytes);
    if (body.length > 1600000)
      throw Error(
        "Workspace exceeds the sync limit. The local copy is unchanged.",
      );
  }
  const r = await fetch(handle ? "/api/account" : "/api/workspace", {
    method,
    headers,
    body,
    signal: AbortSignal.timeout(18000),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.detail || "Sync failed.");
  if (method === "GET") {
    const raw = Uint8Array.from(atob(result.payload), (s) => s.charCodeAt(0));
    const plain = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: raw.slice(0, 12),
        additionalData: enc.encode(String(result.revision)),
      },
      key,
      raw.slice(12),
    );
    rows = JSON.parse(new TextDecoder().decode(plain));
    if (
      !Array.isArray(rows) ||
      rows.some(
        (r) =>
          !r?.company ||
          !Array.isArray(r.evidence) ||
          typeof r.draft !== "string" ||
          [
            r.facts?.url,
            r.quoteUrl,
            ...Object.values(r.facts?.enrichment || {}).map((s) => s?.url),
            ...(r.facts?.sources || []).map((s) => s.url),
          ].some((url) => url && !/^https:\/\//i.test(url)),
      )
    )
      throw Error("Invalid workspace data.");
  }
  return { code, revision: result.revision, rows };
}
