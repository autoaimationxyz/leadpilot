import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseEvidence } from "../worker/agent.mjs";
const pages = [
  {
    url: "https://example.org/",
    excerpt:
      "Regional warehousing with inventory reporting and same-day dispatch.",
  },
];
const valid = {
  run: async () => ({
    tool_calls: [{ name: "read_source", arguments: { index: 0 } }],
  }),
};
test("planner distinguishes missing model, invalid calls and unavailable inference", async (t) => {
  const msgs = [];
  t.mock.method(console, "warn", (line) => msgs.push(line));
  for (const [ai, reason] of [
    [null, "no-model"],
    [{ run: async () => ({}) }, "no-tool"],
    [
      {
        run: async () => {
          throw Error("sensitive@example.org");
        },
      },
      "inference-unavailable",
    ],
    [
      { run: async () => ({ tool_calls: [{ name: "wrong" }] }) },
      "invalid-tool",
    ],
  ]) {
    const r = await chooseEvidence(ai, pages);
    assert.equal(r.reason, reason);
    assert.equal(r.calls, ai ? 1 : 0);
    assert.equal(r.pages, pages);
    assert.ok(r.durationMs >= 0);
  }
  assert.equal(msgs.length, 4);
  assert.doesNotMatch(msgs.join(""), /example.org|Regional/);
});
test("cache read, parse and write errors retain a valid tool result", async (t) => {
  const logs = [];
  t.mock.method(console, "warn", (line) =>
    logs.push(JSON.parse(line).operation),
  );
  for (const match of [
    async () => {
      throw Error();
    },
    async () => new Response("bad"),
    async () => Response.json({ name: "read_source", indexes: [-1] }),
  ]) {
    const r = await chooseEvidence(valid, pages, {
      match,
      put: async () => {
        throw Error();
      },
    });
    assert.equal(r.mode, "tool");
    assert.equal(r.calls, 1);
    assert.equal(r.cacheHits, 0);
  }
  assert.deepEqual(logs, Array(3).fill(["read-failed", "write-failed"]).flat());
});
test("two unhelpful selections fall back with a bounded reason", async () => {
  const r = await chooseEvidence(valid, [{ ...pages[0], excerpt: "short" }]);
  assert.equal(r.calls, 2);
  assert.equal(r.reason, "insufficient-evidence");
});
