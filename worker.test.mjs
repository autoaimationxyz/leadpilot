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
