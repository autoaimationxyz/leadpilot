import { chooseEvidence } from "./agent.mjs";
import { policy } from "./policy.mjs";
import { directory } from "./directory.mjs";
import { queue, hash } from "../shared/queue.mjs";
import { hubspot, salesforce } from "../shared/pipeline.mjs";
import { vault } from "./vault.mjs";
import { deeper } from "./research.mjs";
import { generate, model, backup } from "./generate.mjs";
import rules from "../rules.json" with { type: "json" };
import { classify, compose } from "./model.mjs";
const invalid = (message, status = 422) => {
  throw Object.assign(new Error(message), { status });
};
export function domain(value) {
  const host = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/$/, "");
  if (
    host.length > 150 ||
    !/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(host) ||
    /(^|\.)(internal|localhost|local|test|invalid|example|home|arpa|onion|lan|workers\.dev|chatgpt\.site)$/.test(
      host,
    )
  )
    invalid(
      "Enter a public company domain without a path, e.g. www.flexport.com.",
    );
  return host;
}
async function limited(stream, max, truncate = false) {
  if (!stream) invalid("Empty response.");
  const r = stream.getReader(),
    d = new TextDecoder();
  let size = 0,
    out = "";
  try {
    while (true) {
      const { done, value } = await r.read();
      if (done) break;
      size += value.length;
      if (size > max && !truncate) invalid("Request too large.", 413);
      out += d.decode(
        value.subarray(0, Math.min(value.length, max - size + value.length)),
        { stream: true },
      );
      if (size >= max && truncate) break;
    }
    return out + d.decode();
  } finally {
    // The read is over. Cancellation cannot change its result.
    r.cancel().catch(() => console.warn('{"event":"stream-cancel-failed"}'));
  }
}
const clean = (s) =>
  s
    .replace(/&amp;|&#38;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
export function extract(html) {
  const head = html.split(/<\/head\s*>/i)[0].slice(0, 160000);
  const title = clean(head.match(/<title[^>]*>([^<]{1,400})</i)?.[1] || "");
  let description = "";
  for (const [tag] of head.matchAll(/<meta\s[^>]{1,1600}>/gi)) {
    if (!/(?:name|property)\s*=\s*["'](?:og:)?description["']/i.test(tag))
      continue;
    const hit = tag.match(/\bcontent\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    if (hit) {
      description = clean(hit[1] || hit[2]).slice(0, 500);
      break;
    }
  }
  return { title, description };
}
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
async function inspect(host, company) {
  const root = host.replace(/^www\./, "");
  if (root.split(".").length > 4) invalid("Use the main company domain.");
  const name = norm(
    company.replace(
      /\s+(?:inc\.?|limited|ltd\.?|llc|corp\.?|pvt\.?|private)\b/gi,
      "",
    ),
  );
  if (name.length < 2) invalid("Enter the full company name.");
  let url = new URL("https://" + host + "/");
  for (let i = 0; i < 4; i++) {
    const res = await fetch(url.href, {
      redirect: "manual",
      signal: AbortSignal.timeout(6500),
      headers: {
        Accept: "text/html",
        "User-Agent":
          "LeadPilot/1.0 (+https://github.com/autoaimationxyz/leadpilot)",
      },
      cf: { cacheTtl: 1800, cacheEverything: true },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      const next = new URL(res.headers.get("location"), url);
      if (
        next.protocol !== "https:" ||
        next.username ||
        next.password ||
        next.port ||
        next.hostname.replace(/^www\./, "") !== root
      )
        invalid(
          "Use the final official company domain. Cross-domain redirects are blocked.",
        );
      url = next;
      continue;
    }
    if (!res.ok || !res.headers.get("content-type")?.includes("text/html"))
      break;
    const html = await limited(res.body, 420000, true);
    const facts = extract(html),
      text = facts.title + " " + facts.description;
    if (
      text.length < 25 ||
      /just a moment|captcha|access denied|checking your browser/i.test(text)
    )
      break;
    if (!norm(text).includes(name))
      invalid(
        "The homepage did not confirm this company name. Check the brand and domain.",
      );
    return {
      ...facts,
      ...(await deeper(html, url, limited, extract)),
      url: url.href,
      checkedAt: new Date().toISOString(),
    };
  }
  invalid(
    "Could not read a company description. Check the domain or try another company.",
    424,
  );
}
const requests = new Map();
function limit(key) {
  const minute = Math.floor(Date.now() / 60000);
  if (requests.size > 2048) requests.clear();
  const prev = requests.get(key);
  const count = prev?.minute === minute ? prev.count + 1 : 1;
  requests.set(key, { minute, count });
  if (count > 12)
    invalid("Please wait a minute before researching more companies.", 429);
}
export async function research(data, ai, cache) {
  if (!data || typeof data !== "object") invalid("Expected a lead.");
  const { company, hiring, industry } = data;
  let { role, city, staff } = data;
  if (
    ![company, role, city, industry].every(
      (s) =>
        typeof s === "string" &&
        s.trim() &&
        s.length <= 100 &&
        !/[\x00-\x1f]/.test(s),
    ) ||
    typeof hiring !== "boolean" ||
    (staff !== null &&
      (!Number.isInteger(staff) || staff < 1 || staff > 10000000))
  )
    invalid("Check lead details.");
  const start = Date.now();
  const facts = await inspect(domain(data.website), company);
  const enriched = facts.enrichment;
  if (
    data.directory === true &&
    ((staff === null && !enriched.staff) ||
      (city === "Unknown" && !enriched.city) ||
      (data.findContact && !enriched.person))
  ) {
    try {
      const extra = await directory(company, facts.url, limited);
      for (const [key, value] of Object.entries(extra)) enriched[key] ??= value;
      facts.directory = Object.keys(extra).length
        ? "matched"
        : "no matching details";
    } catch {
      facts.directory = "unavailable";
    }
  }
  if (role === "Unknown" && data.findContact && enriched.person)
    role = enriched.person.role;
  if (city === "Unknown" && enriched.city) city = enriched.city.value;
  if (staff === null && enriched.staff) staff = enriched.staff.value;
  const text = facts.title + " " + facts.description;
  const pages = [
    { url: facts.url, excerpt: text + " " + facts.excerpt },
    ...facts.sources,
  ];
  const selectedEvidence = await chooseEvidence(ai, pages, cache);
  const context = selectedEvidence.pages.map((p) => p.excerpt).join("\n");
  let result = null,
    reason = "no-model";
  let draftCalls = 0;
  if (ai)
    for (const selected of [model, backup]) {
      try {
        draftCalls++;
        result = await generate(ai, company, role, context, selected);
        if (
          result &&
          selectedEvidence.pages.some((p) =>
            p.excerpt.toLowerCase().includes(result.quote.toLowerCase()),
          )
        )
          break;
        result = null;
        throw Error("evidence");
      } catch (error) {
        reason = ["unsafe", "shape", "evidence"].includes(error.message)
          ? "evidence-check"
          : "inference-unavailable";
      }
    }
  const { pages: usedPages, ...agent } = selectedEvidence;
  console.info(
    JSON.stringify({
      event: "research-complete",
      durationMs: Date.now() - start,
      planner: agent.mode,
      draftCalls,
      sourceCount: usedPages.length,
      draft: result ? (draftCalls === 1 ? "primary" : "backup") : "template",
      fallbackReason: result ? null : reason,
    }),
  );
  const local = classify(text);
  const prediction = local === "Unknown" ? result?.industry || local : local;
  const values = {
    company,
    role,
    city,
    staff,
    hiring,
    industry: prediction === "Unknown" ? industry : prediction,
  };
  const evidence = evaluateFit(values, data, prediction, enriched);
  return {
    facts,
    role,
    staff,
    city,
    prediction,
    agent,
    modelIndustry: result?.industry ?? null,
    industry: values.industry,
    evidence,
    score: evidence.reduce((s, e) => s + e.points, 0),
    ...(result
      ? {
          body: result.body,
          subject: result.subject,
          quote: result.quote,
          quoteUrl:
            selectedEvidence.pages.find((p) =>
              p.excerpt.toLowerCase().includes(result.quote.toLowerCase()),
            )?.url || facts.url,
          engine: result.engine,
        }
      : { ...compose(values, text), engine: "template", reason }),
  };
}
export function evaluateFit(
  values,
  data = values,
  prediction = "Unknown",
  enriched = {},
) {
  const evidence = rules.map(([label, points, field, regex]) => ({
    label,
    field,
    points: new RegExp(regex, "i").test(String(values[field])) ? points : 0,
    source:
      field === "industry" && prediction !== "Unknown"
        ? "Website inference"
        : values[field] !== data[field]
          ? enriched[field === "role" ? "person" : field]?.url?.startsWith(
              "https://www.wikidata.org/",
            )
            ? "Wikidata"
            : "Company website"
          : values[field] === null || values[field] === "Unknown"
            ? "Unknown"
            : "Lead input",
  }));
  return evidence;
}
export default {
  async fetch(req, env = {}) {
    const url = new URL(req.url);
    if (["/privacy", "/terms"].includes(url.pathname) && req.method === "GET")
      return policy(url.pathname);
    if (
      url.hostname === "leadpilot.auto-aimation-xyz.workers.dev" &&
      url.pathname === "/googleffc620c3ea2f6e35.html" &&
      ["GET", "HEAD"].includes(req.method)
    )
      return new Response(
        req.method === "HEAD"
          ? null
          : "google-site-verification: googleffc620c3ea2f6e35.html",
        { headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    if (url.pathname === "/" && ["GET", "HEAD"].includes(req.method))
      return new Response(req.method === "HEAD" ? null : APP_HTML, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "referrer-policy": "no-referrer",
          "x-content-type-options": "nosniff",
        },
      });
    if (url.pathname === "/api/health")
      return Response.json({
        status: "ok",
        version: 5,
        storage: env.DB ? "D1" : "local",
        engine: env.AI ? model : "naive-bayes",
      });
    if (url.pathname === "/api/queue") {
      try {
        return await queue(req, env, limited);
      } catch (e) {
        return Response.json(
          {
            detail: e.status
              ? e.message
              : "Cannot confirm queue status. Refresh before retrying.",
          },
          { status: e.status || 503 },
        );
      }
    }
    if (["/api/workspace", "/api/account"].includes(url.pathname)) {
      try {
        return await vault(req, env, limited);
      } catch (e) {
        return Response.json(
          {
            detail: e.status
              ? e.message
              : "Storage unavailable. Your browser copy is unchanged.",
          },
          { status: e.status || 503 },
        );
      }
    }
    if (
      ![
        "/api/qualify",
        "/api/dispatch",
        "/api/hubspot",
        "/api/salesforce",
      ].includes(url.pathname) ||
      req.method !== "POST"
    )
      return new Response("Not found", { status: 404 });
    try {
      if (
        req.headers.get("origin") &&
        new URL(req.headers.get("origin")).host !== url.host
      )
        invalid("Origin mismatch", 403);
      if (!req.headers.get("content-type")?.startsWith("application/json"))
        invalid("Expected JSON.", 415);
      const key = req.headers.get("cf-connecting-ip") || "anonymous";
      if (env.VISITOR_LIMIT) {
        if (
          !(await env.VISITOR_LIMIT.limit({ key })).success ||
          !(await env.SITE_LIMIT.limit({ key: "all" })).success
        )
          invalid("Research limit reached. Try again in a minute.", 429);
      } else limit(key);
      let data;
      try {
        data = JSON.parse(await limited(req.body, 4096));
      } catch (e) {
        if (e.status) throw e;
        invalid("Invalid JSON.", 400);
      }
      if (url.pathname === "/api/salesforce")
        return await salesforce(req, data);
      if (url.pathname === "/api/hubspot") return await hubspot(req, data);
      if (url.pathname === "/api/dispatch") {
        if (!/^[a-f0-9]{64}$/.test(data?.id || "")) invalid("Invalid approval");
        const auth = req.headers.get("Authorization") || "";
        const owner = req.headers.get("X-Account") || "";
        if (
          !/^Bearer [a-f0-9]{64}$/.test(auth) ||
          !/^[a-f0-9]{64}$/.test(owner)
        )
          invalid("Sign in to send.", 401);
        const verifier = await hash(auth);
        const account = await env.DB.prepare(
          "SELECT revision FROM accounts WHERE handle=? AND verifier=?",
        )
          .bind(owner, verifier)
          .first();
        if (!account) invalid("Sign in again.", 401);
        if (account.revision !== data.revision)
          invalid("Refresh your workspace.", 412);
        const claimed = await env.DB.prepare(
          "INSERT OR IGNORE INTO dispatches(id) SELECT ? FROM accounts WHERE handle=? AND verifier=? AND revision=?",
        )
          .bind(data.id, owner, verifier, data.revision)
          .run();
        return Response.json(
          { reserved: !!claimed.meta.changes },
          { status: claimed.meta.changes ? 201 : 409 },
        );
      }
      return Response.json(
        await research(data, env.AI, globalThis.caches?.default),
        {
          headers: { "cache-control": "no-store" },
        },
      );
    } catch (e) {
      return Response.json(
        {
          detail: e.status
            ? e.message
            : "The company website was unavailable. Check the domain or try again.",
        },
        { status: e.status || 502 },
      );
    }
  },
};
