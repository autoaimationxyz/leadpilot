import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { chooseEvidence } from "../worker/agent.mjs";
import worker from "../worker/worker.mjs";
import { hash } from "../shared/queue.mjs";
const pages = [
  "Our solar panels power thousands of homes.",
  "Battery storage for industrial installations.",
].map((excerpt, i) => ({ url: "https://example.org/" + i, excerpt }));
const ai = (name, args) => ({
  run: async () => ({ tool_calls: [{ name, arguments: args }] }),
});
test("native function selection limits the model context to a retrieved page", async () => {
  const r = await chooseEvidence(ai("read_source", { index: 1 }), pages);
  assert.deepEqual(r.pages, [pages[1]]);
  assert.equal(r.mode, "tool");
});
test("OpenAI-compatible nested arguments perform a literal phrase search", async () => {
  const result = await chooseEvidence(
    {
      run: async (_, input) => {
        assert.deepEqual(
          input.tools.map((t) => t.function.name),
          ["read_source", "find_passages"],
        );
        return {
          choices: [
            {
              message: {
                tool_calls: [
                  {
                    function: {
                      name: "find_passages",
                      arguments: '{"phrase":"SOLAR"}',
                    },
                  },
                ],
              },
            },
          ],
        };
      },
    },
    pages,
  );
  assert.deepEqual(result.pages, [pages[0]]);
});
test("empty results allow only one more selection", async () => {
  let calls = 0;
  const r = await chooseEvidence(
    {
      run: async () => {
        calls++;
        return ai("find_passages", { phrase: "absent" }).run();
      },
    },
    pages,
  );
  assert.equal(calls, 2);
  assert.equal(r.mode, "all-sources");
});
test("invalid indexes, extra keys, malformed calls and side effects are rejected", async () => {
  for (const model of [
    null,
    ai("read_source", { index: 2 }),
    ai("read_source", { index: 1, url: "https://evil.example" }),
    ai("send_mail", { index: 1 }),
    ai("find_passages", { phrase: ".*" }),
    ai("read_source", "{"),
    {
      run: async () => {
        throw Error();
      },
    },
  ])
    assert.equal((await chooseEvidence(model, pages)).mode, "all-sources");
});
test("only identical public inputs reuse the cached decision", async () => {
  const map = new Map();
  const cache = {
    match: async (k) => map.get(k.url)?.clone(),
    put: async (k, v) => map.set(k.url, v),
  };
  await chooseEvidence(ai("read_source", { index: 1 }), pages, cache);
  assert.equal(
    (await chooseEvidence(ai("read_source", { index: 0 }), pages, cache))
      .trace[0].cached,
    true,
  );
  assert.equal(
    (
      await chooseEvidence(
        ai("read_source", { index: 0 }),
        pages.slice().reverse(),
        cache,
      )
    ).trace[0].cached,
    false,
  );
});
test("direct reservations require a valid, current account and cannot be replayed", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("schema.sql", "utf8"));
  const DB = {
    prepare: (sql) => ({
      bind: (...args) => ({
        first: () => db.prepare(sql).get(...args),
        run: () => ({ meta: db.prepare(sql).run(...args) }),
      }),
    }),
  };
  const owner = "a".repeat(64),
    auth = "Bearer " + "b".repeat(64);
  db.prepare(
    "INSERT INTO accounts(handle,verifier,revision,payload) VALUES(?,?,1,?)",
  ).run(owner, await hash(auth), "test");
  const post = async (key, revision = 1) =>
    (
      await worker.fetch(
        new Request("https://example.org/api/dispatch", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Account": owner,
            Authorization: key,
          },
          body: JSON.stringify({ id: "c".repeat(64), revision }),
        }),
        { DB },
      )
    ).status;
  assert.equal(await post(""), 401);
  assert.equal(await post("Bearer " + "d".repeat(64)), 401);
  assert.equal(await post(auth, 2), 412);
  assert.equal(await post(auth), 201);
  assert.equal(await post(auth), 409);
  db.close();
});
