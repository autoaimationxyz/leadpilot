import assert from "node:assert/strict";
import test from "node:test";
import worker, { domain, extract, research } from "./worker.mjs";
import { model, backup } from "./generate.mjs";
const data = {
  company: "Acme",
  website: "www.acme.com",
  industry: "Unknown",
  role: "Head of Sales",
  city: "Pune",
  staff: 120,
  hiring: true,
};
const html =
  '<title>Acme Freight</title><meta content="Ocean freight forwarding &amp; logistics services for retailers." name="description">';
const output = {
  quote: "freight forwarding",
  industry: "Freight",
  subject: "Freight leads at Acme",
  body: "For freight forwarding enquiries, does your team prioritise volume or shipping routes?",
};
const page = () =>
  new Response(html, { headers: { "content-type": "text/html" } });
test("rejects local hosts, IPs, credentials, paths and ports", () => {
  for (const input of [
    "localhost",
    "127.0.0.1",
    "https://one.test",
    "https://example.com:23",
    "a.com/x",
    "a@b.com",
    "[::1]",
  ])
    assert.throws(() => domain(input));
  assert.equal(domain("HTTPS://WWW.ACME.COM/"), "www.acme.com");
});
test("extracts public metadata without page scripts", () =>
  assert.equal(
    extract(html).description,
    "Ocean freight forwarding & logistics services for retailers.",
  ));
test("uses grounded AI output and input facts for an explainable score", async (t) => {
  t.mock.method(globalThis, "fetch", page);
  const result = await research(data, {
    run: async () => ({ response: output }),
  });
  assert.equal(result.engine, model);
  assert.equal(result.score, 86);
  assert.equal(result.evidence[0].source, "Website inference");
  assert.ok(result.body.startsWith(output.body));
  assert.match(result.body, /LeadPilot/);
});
test("rejects an invented quote then handles alternate provider response format", async (t) => {
  t.mock.method(globalThis, "fetch", page);
  const r = await research(data, {
    run: async (m) =>
      m === model
        ? { response: { ...output, quote: "unrelated software" } }
        : { choices: [{ message: { content: JSON.stringify(output) } }] },
  });
  assert.equal(r.engine, backup);
});
test("falls back visibly on provider failure", async (t) => {
  t.mock.method(globalThis, "fetch", page);
  const result = await research(data, {
    run: async () => {
      throw Error("unavailable");
    },
  });
  assert.equal(result.engine, "template");
  assert.match(result.body, /Acme/);
});
test("rejects mismatched names and off-domain redirects before inference", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", page);
  await assert.rejects(
    research({ ...data, company: "Other brand" }),
    /confirm/,
  );
  mock.mock.mockImplementation(() => Response.redirect("https://other.com"));
  await assert.rejects(research(data), /redirects/);
});
test("rejects invalid payloads, cross-origin requests and exhausted limits", async () => {
  const post = (body, origin = "https://app.com", env = {}) =>
    worker.fetch(
      new Request("https://app.com/api/qualify", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body,
      }),
      env,
    );
  assert.equal((await post("{")).status, 400);
  assert.equal((await post("x".repeat(5000))).status, 413);
  assert.equal((await post("{}", "https://foreign.com")).status, 403);
  assert.equal(
    (
      await post("{}", undefined, {
        VISITOR_LIMIT: { limit: async () => ({ success: false }) },
      })
    ).status,
    429,
  );
});

import { pageInfo } from "./research.mjs";
import { deliver, rawMail, message, verified } from "./gmail.mjs";
import { newCode, sync } from "./sync.mjs";
test("extracts useful same-origin pages and excludes unrelated links and scripts", () => {
  const info = pageInfo(
    '<script>secret</script><p>We move refrigerated goods across India safely.</p><a href="/company/contact">Contact</a><a href="/aboutus.html?from=menu">About</a><a href="https://other.com/jobs">Jobs</a><a href="/services">Services</a>',
    new URL("https://brand.com"),
  );
  assert.deepEqual(
    [...info.links.values()],
    ["https://brand.com/aboutus.html", "https://brand.com/services"],
  );
  assert.match(info.excerpt, /refrigerated/);
  assert.doesNotMatch(info.excerpt, /secret/);
});
test("grounds the quote in a linked service page", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async (input) =>
      new Response(
        String(input).endsWith("/services")
          ? "<p>Our refrigerated freight forwarding service covers all major ports.</p>"
          : '<title>Acme | Shipping services for India</title><a href="/services">See services</a>',
        { headers: { "content-type": "text/html" } },
      ),
  );
  const r = await research(data, { run: async () => ({ response: output }) });
  assert.equal(r.quoteUrl, "https://www.acme.com/services");
});
const approved = {
  company: "Acme",
  email: "qa@example.invalid",
  approved: true,
  draft: "Subject: Café in Pune\n\nHi Sam,\nReady to talk?",
};
approved.approval = {
  id: newCode(),
  snapshot: JSON.stringify(message(approved)),
};
test("never contacts Gmail for unapproved, modified or previously sent drafts", async () => {
  for (const edit of [
    { approved: false },
    { sent: "today" },
    { email: "other@example.invalid" },
    { draft: "changed" },
    { email: "user@example.org\r\nCc: hidden@example.net" },
    { approval: null },
  ]) {
    let called = false;
    await assert.rejects(
      deliver({ ...approved, ...edit }, "test", () => {
        called = true;
      }),
    );
    assert.equal(called, false);
  }
});
test("message is encoded for exactly one recipient, with unicode intact", () => {
  const mime = Buffer.from(rawMail(approved), "base64url").toString();
  assert.match(mime, /^To: qa@example.invalid\r\nSubject: =\?UTF-8/);
  assert.equal(
    Buffer.from(mime.split("\r\n\r\n")[1], "base64").toString(),
    verified(approved).body,
  );
});
test("mock Gmail transport receives a token only after one-time reservation", async () => {
  const calls = [];
  await deliver(approved, "fake", async (url, opts) => {
    calls.push({ url, opts });
    return new Response("{}");
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "/api/dispatch");
  assert.equal(calls[0].opts.headers.Authorization, undefined);
  assert.equal(
    calls[1].url,
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
  );
  let attempts = 0;
  await assert.rejects(
    deliver(approved, "fake", async () => {
      attempts++;
      return new Response("{}", { status: 409 });
    }),
    /already/,
  );
  assert.equal(attempts, 1);
});
test("sync encrypts messages and authenticates both payload and revision", async (t) => {
  const code = newCode();
  let payload,
    revision = 1;
  t.mock.method(globalThis, "fetch", async (_, options) => {
    assert.ok(!options.headers.Authorization.includes(code));
    if (options.body) payload = options.body;
    return Response.json({ revision, payload });
  });
  const rows = [{ ...approved, evidence: [] }];
  await sync(code, 0, rows);
  assert.ok(!payload.includes(approved.email));
  assert.deepEqual((await sync(code)).rows, rows);
  await assert.rejects(sync(newCode()));
  revision = 2;
  await assert.rejects(sync(code));
});
