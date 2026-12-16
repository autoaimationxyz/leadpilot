import { DatabaseSync } from "node:sqlite";
import http from "node:http";
import fs from "node:fs";
import worker from "../dist/index.mjs";
const db = new DatabaseSync(":memory:");
db.exec(fs.readFileSync("schema.sql", "utf8"));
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
globalThis.fetch = async (input) =>
  new Response(
    "<title>Acme Freight and international shipping</title><p>We offer refrigerated freight forwarding for global shipping.</p><p>Headquartered in Mumbai, our company has 120 employees.</p><h3>Jordan Lee</h3><p>Head of Sales</p>",
    { headers: { "content-type": "text/html" } },
  );
http
  .createServer(async (req, res) => {
    let body = "";
    for await (const b of req) body += b;
    let r = await worker.fetch(
      new Request("http://localhost:18743" + req.url, {
        method: req.method,
        headers: req.headers,
        body: body || undefined,
      }),
      { DB },
    );
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(await r.text());
  })
  .listen(18743, "127.0.0.1");
