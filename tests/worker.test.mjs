import assert from "node:assert/strict";
import test from "node:test";
import worker, { domain, extract, research } from "../worker/worker.mjs";
import { model, backup } from "../worker/generate.mjs";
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

import { pageInfo } from "../worker/research.mjs";
import { deliver, rawMail, message, verified } from "../shared/gmail.mjs";
import { newCode, sync } from "../shared/sync.mjs";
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
  const session = { handle: newCode(), code: newCode(), revision: 1 };
  await deliver(
    approved,
    "fake",
    async (url, opts) => {
      calls.push({ url, opts });
      return new Response("{}");
    },
    session,
  );
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "/api/dispatch");
  assert.match(calls[0].opts.headers.Authorization, /^Bearer [a-f0-9]{64}$/);
  assert.equal(calls[1].opts.headers.Authorization, "Bearer fake");
  assert.equal(calls[1].opts.headers["X-Account"], undefined);
  assert.equal(
    calls[1].url,
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
  );
  let attempts = 0;
  await assert.rejects(
    deliver(
      approved,
      "fake",
      async () => {
        attempts++;
        return new Response("{}", { status: 409 });
      },
      session,
    ),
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

import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { credentials } from "../shared/sync.mjs";
import { composeURL } from "../shared/gmail.mjs";
import {
  metrics,
  followup,
  record,
  crmRows,
  hubspot,
} from "../shared/pipeline.mjs";
import { signals } from "../worker/research.mjs";

test("account sign-in uses encrypted D1 records, rejects wrong secrets and stale writes, and deletes only its own vault", async (t) => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    readFileSync("schema.sql", "utf8").split(
      "CREATE TABLE IF NOT EXISTS accounts",
    )[0],
  );
  const DB = {
    prepare(sql) {
      return {
        bind(...args) {
          const q = db.prepare(sql);
          return {
            first: () => q.get(...args),
            run: () => ({ meta: q.run(...args) }),
          };
        },
      };
    },
  };
  t.mock.method(globalThis, "fetch", (path, opts) =>
    worker.fetch(new Request("https://app.com" + path, opts), { DB }),
  );
  const a = await credentials("demo-account", newCode());
  const b = await credentials("other-account", newCode());
  const rows = [
    { company: "Private customer", draft: "Private draft", evidence: [] },
  ];
  await sync(a.code, 0, rows, a.handle);
  await sync(b.code, 0, [], b.handle);
  assert.doesNotMatch(
    JSON.stringify(db.prepare("SELECT * FROM accounts").all()),
    /Private customer|Private draft/,
  );
  await assert.rejects(
    sync(b.code, undefined, undefined, a.handle),
    /Incorrect/,
  );
  await assert.rejects(sync(b.code, 0, [], a.handle), /unavailable/);
  await assert.rejects(sync(b.code, 1, null, a.handle), /Another device/);
  assert.deepEqual(
    (await sync(a.code, undefined, undefined, a.handle)).rows,
    rows,
  );
  await sync(a.code, 1, [], a.handle);
  await assert.rejects(sync(a.code, 1, rows, a.handle), /Another device/);
  await sync(a.code, 2, null, a.handle);
  await assert.rejects(
    sync(a.code, undefined, undefined, a.handle),
    /Incorrect/,
  );
  assert.equal(
    (await sync(b.code, undefined, undefined, b.handle)).revision,
    1,
  );
  db.close();
});
test("enriches missing fields with official evidence and retains explicit inputs", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        html +
          "<p>Headquartered in Mumbai, our logistics team has 120 employees.</p><h3>Jordan Lee</h3><p>Head of Sales</p>",
        { headers: { "content-type": "text/html" } },
      ),
  );
  const out = await research({
    ...data,
    staff: null,
    city: "Unknown",
    role: "Unknown",
    findContact: true,
    hiring: false,
  });
  assert.equal(out.facts.enrichment.person.value, "Jordan Lee");
  assert.equal(out.facts.enrichment.person.url, "https://www.acme.com/");
  assert.equal(out.score, 82);
  assert.equal(out.staff, 120);
  assert.equal(out.city, "Mumbai");
  const supplied = await research({ ...data, staff: 750, role: "Analyst" });
  assert.equal(supplied.role, "Analyst");
  assert.equal(supplied.staff, 750);
  assert.equal(supplied.city, "Pune");
  assert.deepEqual(
    signals(["Over 300 employees", "Email CEO at hello@example.com"]),
    {},
  );
});
test("Gmail compose requires the approved snapshot and preserves recipient and subject", () => {
  const u = new URL(composeURL(approved));
  assert.equal(u.origin, "https://mail.google.com");
  assert.equal(u.searchParams.get("to"), approved.email);
  assert.equal(u.searchParams.get("su"), "Café in Pune");
  for (const edit of [
    { approved: false },
    { email: "new@example.invalid" },
    { draft: "changed" },
    { sent: "yesterday" },
  ])
    assert.throws(() => composeURL({ ...approved, ...edit }));
});
test("follow-ups start unapproved and analytics exclude replays and repeat messages", () => {
  const lead = record(
    { ...approved, id: "one", contact: "Sam", stage: "Won", sent: "yesterday" },
    "Sent",
  );
  const copy = followup(lead);
  assert.equal(copy.approval, null);
  assert.equal(copy.approved, false);
  assert.equal(copy.parentId, "one");
  assert.throws(() => composeURL(copy));
  assert.throws(() => followup(approved));
  const rows = [
    lead,
    copy,
    { source: "Replay" },
    { ...lead, id: "two", stage: "Lost" },
  ];
  assert.equal(metrics(rows).Conversion, "50.0%");
  assert.equal(crmRows(rows, "HubSpot").length, 2);
  assert.equal(crmRows(rows, "Salesforce")[0].Company, "Acme");
});
test("HubSpot sends only listed contact fields to the fixed destination and never follows redirects", async () => {
  const req = new Request("https://app.com/api/hubspot", {
    headers: { Authorization: "Bearer fixture-token-only" },
  });
  const result = await hubspot(
    req,
    {
      ...data,
      email: approved.email,
      firstname: "Sam",
      lastname: "Example",
      jobtitle: "Sales",
      draft: "do not share",
    },
    async (url, opts) => {
      assert.equal(url, "https://api.hubapi.com/crm/v3/objects/contacts");
      assert.equal(opts.redirect, "error");
      assert.doesNotMatch(opts.body, /do not share|fixture-token/);
      return new Response("{}", { status: 201 });
    },
  );
  assert.equal(result.status, 201);
  assert.equal((await hubspot(req, {})).status, 422);
});

import { hash, queue, seal } from "../shared/queue.mjs";
import { salesforce } from "../shared/pipeline.mjs";
import { matchEntity } from "../worker/directory.mjs";
test("scheduled delivery requires pairing, binds approval and time, isolates senders and claims only once", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("schema.sql", "utf8"));
  const DB = {
    prepare(sql) {
      return {
        bind(...args) {
          const q = db.prepare(sql);
          return {
            first: () => q.get(...args),
            all: () => ({ results: q.all(...args) }),
            run: () => ({ meta: q.run(...args) }),
          };
        },
      };
    },
  };
  const owner = newCode(),
    access = newCode(),
    secret = newCode(),
    now = Date.now(),
    due = now + 300000;
  db.prepare(
    "INSERT INTO accounts(handle,verifier,revision,payload) VALUES(?,?,1,?)",
  ).run(owner, await hash("Bearer " + access), "fixture");
  const call = (action, body = {}, key = access, time = now) =>
    queue(
      new Request("https://app.example/api/queue", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + key,
          "X-Account": owner,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action, ...body }),
      }),
      { DB },
      (stream) => new Response(stream).text(),
      time,
    );
  const job = async (id = newCode()) => ({
    id,
    due,
    revision: 1,
    payload: await seal(secret, id, due, message(approved)),
  });
  const first = await job();
  assert.equal((await call("schedule", first)).status, 409);
  assert.equal(
    (
      await call("pair", {
        salt: newCode(),
        fingerprint: await hash("sender:" + secret),
      })
    ).status,
    200,
  );
  assert.equal((await call("hello", {}, secret)).status, 200);
  assert.equal((await call("schedule", { ...first, revision: 2 })).status, 409);
  assert.equal((await call("schedule", first)).status, 200);
  assert.equal((await call("schedule", first)).status, 409);
  assert.equal((await call("poll", {}, newCode(), due)).status, 401);
  assert.equal((await call("status", {}, secret)).status, 401);
  assert.equal((await (await call("poll", {}, secret)).json()).job, null);
  assert.doesNotMatch(
    db.prepare("SELECT payload FROM outbox").get().payload,
    /example|Café/,
  );
  const claims = await Promise.all(
    [1, 2].map(
      async () => (await (await call("poll", {}, secret, due)).json()).job,
    ),
  );
  assert.deepEqual(claims.filter(Boolean), [
    { id: first.id, ...message(approved) },
  ]);
  assert.equal((await call("cancel", first)).status, 409);
  assert.equal(
    (await call("complete", { id: first.id, result: "sent" }, secret, due))
      .status,
    200,
  );
  const second = await job();
  await call("schedule", second);
  assert.equal((await call("cancel", second)).status, 200);
  assert.equal((await (await call("poll", {}, secret, due)).json()).job, null);
  const third = await job();
  await call("schedule", third);
  const status = await (await call("status", {}, access, due + 3700000)).json();
  assert.deepEqual(status.jobs.map((j) => j.state).sort(), [
    "cancelled",
    "expired",
    "sent",
  ]);
  assert.equal(
    db.prepare("SELECT COUNT(*) n FROM outbox WHERE payload IS NOT NULL").get()
      .n,
    0,
  );
  db.prepare("DELETE FROM accounts WHERE handle=?").run(owner);
  assert.equal((await call("poll", {}, secret)).status, 401);
  db.close();
});
test("Salesforce checks access without writing and limits writes to a My Domain Lead endpoint", async () => {
  const req = new Request("https://app.example/api/salesforce", {
    headers: { Authorization: "Bearer fixture-token-only" },
  });
  const contact = {
    ...data,
    instance: "demo.my.salesforce.com",
    firstname: "A",
    lastname: "Sample",
    email: "qa@example.invalid",
    jobtitle: "Sales",
    notes: "secret",
  };
  for (const instance of [
    "demo.my.salesforce.com.example.org",
    "demo.trailblaze.my.salesforce.com.example.org",
    "demo.untrusted.my.salesforce.com",
    "localhost",
    "user@demo.my.salesforce.com",
    "demo.my.salesforce.com/other",
  ])
    assert.equal(
      (await salesforce(req, { ...contact, instance }, () => assert.fail()))
        .status,
      422,
    );
  assert.equal(
    (
      await salesforce(
        req,
        { instance: contact.instance, check: true },
        async (url, opt) => {
          assert.equal(opt.method, "GET");
          assert.equal(opt.body, undefined);
          return Response.json({ createable: true });
        },
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await salesforce(req, contact, async (url, opt) => {
        assert.equal(
          url,
          "https://demo.my.salesforce.com/services/data/v64.0/sobjects/Lead/",
        );
        assert.equal(opt.redirect, "error");
        assert.doesNotMatch(opt.body, /secret/);
        return Response.json({ id: "fixture", success: true });
      })
    ).status,
    201,
  );
});
test("additional enrichment requires a unique matching official domain and excludes former CEOs", () => {
  const item = {
    id: "Q12",
    claims: {
      P856: [{ mainsnak: { datavalue: { value: "https://www.acme.com/" } } }],
      P169: [
        {
          qualifiers: { P582: [{}] },
          mainsnak: { datavalue: { value: { id: "Q10" } } },
        },
        { mainsnak: { datavalue: { value: { id: "Q13" } } } },
      ],
    },
  };
  assert.equal(matchEntity([item], "https://acme.com").person, "Q13");
  assert.equal(matchEntity([item], "https://acme.org"), undefined);
  assert.equal(matchEntity([item, item], "https://acme.com"), undefined);
});

import { runInNewContext } from "node:vm";
test("personal sender respects quota and reports uncertain results without retrying", () => {
  const code = readFileSync("Sender.gs", "utf8");
  for (const quota of [0, 1]) {
    const calls = [],
      sent = [];
    const sandbox = {
      LockService: {
        getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }),
      },
      PropertiesService: {
        getScriptProperties: () => ({ getProperty: () => newCode() }),
      },
      MailApp: {
        getRemainingDailyQuota: () => quota,
        sendEmail: (...args) => {
          sent.push(args);
          throw Error("uncertain");
        },
      },
      UrlFetchApp: {
        fetch: (url, opts) => {
          const payload = JSON.parse(opts.payload);
          calls.push(payload);
          return {
            getResponseCode: () => 200,
            getContentText: () =>
              JSON.stringify({ job: { id: "fixture", ...message(approved) } }),
          };
        },
      },
    };
    runInNewContext(code, sandbox);
    if (!quota) {
      sandbox.runLeadPilot();
      assert.equal(calls.length, 0);
    } else {
      assert.throws(() => sandbox.runLeadPilot(), /uncertain/);
      assert.equal(sent.length, 1);
      assert.equal(calls[1].result, "uncertain");
    }
  }
});

test("Salesforce Trailhead accepts a partitioned My Domain without following redirects", async () => {
  const instance = "qa-dev-ed.trailblaze.my.salesforce.com";
  const req = new Request("https://app.example/api/salesforce", {
    headers: { Authorization: "Bearer fixture-token-only" },
  });
  const res = await salesforce(
    req,
    { instance, check: true },
    async (url, opt) => {
      assert.equal(
        url,
        "https://" + instance + "/services/data/v64.0/sobjects/Lead/describe",
      );
      assert.equal(opt.redirect, "error");
      assert.equal(opt.method, "GET");
      return Response.json({ createable: true });
    },
  );
  assert.equal(res.status, 200);
});
