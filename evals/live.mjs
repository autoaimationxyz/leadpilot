import { writeFileSync } from "node:fs";
const results = [];
for (const [company, website, expected] of [
  ["Delhivery", "www.delhivery.com", "Logistics"],
  ["Stripe", "stripe.com", "Finance"],
  ["HubSpot", "www.hubspot.com", "Software"],
  ["Flexport", "www.flexport.com", "Freight"],
  ["IKEA", "www.ikea.com", "Retail"],
  ["Salesforce", "www.salesforce.com", "Software"],
]) {
  const row = { company, website, expected };
  try {
    const response = await fetch(
      "https://leadpilot.auto-aimation-xyz.workers.dev/api/qualify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company,
          website,
          industry: "Unknown",
          staff: null,
          city: "Unknown",
          role: "Head of Sales",
          hiring: false,
        }),
        signal: AbortSignal.timeout(50000),
      },
    );
    if (!response.ok) throw Error("HTTP " + response.status);
    const {
      facts,
      agent,
      modelIndustry,
      industry,
      quote,
      quoteUrl,
      body,
      engine,
    } = await response.json();
    const pages = [
      {
        url: facts.url,
        excerpt: [facts.title, facts.description, facts.excerpt].join(" "),
      },
      ...facts.sources,
    ];
    const includesQuote = (s) =>
      !!quote && s.toLowerCase().includes(quote.toLowerCase());
    Object.assign(row, {
      industry,
      modelIndustry,
      engine,
      tool: agent.mode === "tool" ? agent.trace.at(-1).tool : null,
      cached: agent.trace.at(-1)?.cached ?? false,
      supported:
        includesQuote(body) &&
        pages.some((p) => p.url === quoteUrl && includesQuote(p.excerpt)),
    });
  } catch (e) {
    row.error = e.message;
  }
  results.push(row);
  console.log(row);
}
const metrics = { total: results.length };
for (const [key, predicate] of Object.entries({
  classification: (r) => r.industry === r.expected,
  modelClassification: (r) => r.modelIndustry === r.expected,
  selected: (r) => r.tool,
  uncached: (r) => r.tool && !r.cached,
  supported: (r) => r.supported,
}))
  metrics[key] = results.filter(predicate).length;
console.log(metrics);
writeFileSync(
  new URL("results.json", import.meta.url),
  JSON.stringify(
    { checkedAt: new Date().toISOString(), metrics, results },
    null,
    2,
  ) + "\n",
);
if (!metrics.uncached || !metrics.supported || results.some((r) => r.error))
  process.exitCode = 1;
