import { b64 } from "./sync.mjs";
const clientId =
  "203342215289-s1j5tmombhrp4eu4cknhukp0poo5fq8u.apps.googleusercontent.com";
const scope = "https://www.googleapis.com/auth/gmail.send";
const encode = (s) => b64(new TextEncoder().encode(s));
export const validEmail = (value) =>
  typeof value === "string" &&
  value.length <= 254 &&
  /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/.test(value) &&
  !value.includes("..");
export function message(lead) {
  const recipient = lead.email?.trim() || "";
  if (!validEmail(recipient))
    throw Error("Enter one valid recipient before approving.");
  const draft = lead.draft.trim();
  const found = draft.match(/^Subject:[ \t]*([^\r\n]*)\r?\n/i);
  const subject = (found ? found[1] : "A question for " + lead.company).trim();
  const body = draft.slice(found?.[0].length || 0).trim();
  if (!body || !subject || subject.length > 150 || /[\x00-\x1f]/.test(subject))
    throw Error("Check the subject and message body.");
  return { recipient, subject, body };
}
export function verified(lead) {
  const m = message(lead);
  if (
    !lead.approved ||
    lead.sent ||
    lead.pending ||
    !lead.approval?.id ||
    lead.approval.snapshot !== JSON.stringify(m)
  )
    throw Error("The message must be reviewed and approved again.");
  return m;
}
export function rawMail(lead) {
  const { recipient, subject, body } = verified(lead);
  const header = Array.from(subject)
    .reduce(
      (list, c) => {
        if (encode(list.at(-1) + c).length > 60) list.push("");
        list[list.length - 1] += c;
        return list;
      },
      [""],
    )
    .map((x) => "=?UTF-8?B?" + encode(x) + "?=")
    .join("\r\n ");
  const mime = [
    "To: " + recipient,
    "Subject: " + header,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    encode(body)
      .match(/.{1,76}/g)
      .join("\r\n"),
  ].join("\r\n");
  return encode(mime)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
let ready;
export function loadGoogle() {
  if (!ready)
    ready = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => {
        ready = null;
        reject(
          Error(
            "Google sign-in could not load. Allow Google sign-in and retry.",
          ),
        );
      };
      document.head.appendChild(script);
    });
  return ready;
}
export function authorize() {
  return new Promise((resolve, reject) => {
    const failed = () =>
      reject(Error("Gmail access was not granted. Nothing was sent."));
    const oauth = window.google.accounts.oauth2;
    oauth
      .initTokenClient({
        client_id: clientId,
        scope,
        include_granted_scopes: false,
        prompt: "select_account",
        callback: (r) =>
          r.access_token && oauth.hasGrantedAllScopes(r, scope)
            ? resolve(r.access_token)
            : failed(),
        error_callback: failed,
      })
      .requestAccessToken();
  });
}
import { keys } from "./sync.mjs";
export async function deliver(lead, accessToken, request = fetch, session) {
  const raw = rawMail(lead);
  if (!session?.handle) throw Error("Sign in to send.");
  const { auth } = await keys(session.code);
  const reservation = await request("/api/dispatch", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + auth,
      "X-Account": session.handle,
    },
    redirect: "error",
    body: JSON.stringify({ id: lead.approval.id, revision: session.revision }),
  });
  if (!reservation.ok)
    throw Error(
      reservation.status === 409
        ? "This approval has already been used. Check Gmail Sent before approving again."
        : "Could not reserve delivery. Nothing sent.",
    );
  let response;
  try {
    response = await request(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + accessToken,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ raw }),
        signal: AbortSignal.timeout(20000),
      },
    );
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: "integration-error",
        service: "Gmail",
        kind: error?.name === "TimeoutError" ? "timeout" : "request-failed",
      }),
    );
    throw Error("Delivery uncertain. Check Gmail Sent before approving again.");
  }
  if (!response.ok)
    throw Error(
      "Gmail did not confirm delivery. Check Gmail Sent and reopen before retrying.",
    );
  return true;
}

export function composeURL(lead) {
  const { recipient, subject, body } = verified(lead);
  const params = new URLSearchParams({
    view: "cm",
    fs: "1",
    to: recipient,
    su: subject,
    body,
  });
  return "https://mail.google.com/mail/?" + params;
}
