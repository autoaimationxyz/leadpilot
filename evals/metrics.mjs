// Read structured Worker events from stdin. Never echo a record or its payload.
import { createInterface } from "node:readline";
const times = [],
  reasons = new Map();
let calls = 0,
  hits = 0,
  research = 0,
  planner = 0,
  fallback = 0,
  invalid = 0;
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  try {
    const row = JSON.parse(line);
    const e = typeof row.message === "string" ? JSON.parse(row.message) : row;
    if (e.event === "planner") {
      planner++;
      calls += Number(e.calls) || 0;
      hits += Number(e.cacheHits) || 0;
      if (e.mode === "all-sources") {
        fallback++;
        const key = [
          "no-model",
          "no-tool",
          "invalid-tool",
          "inference-unavailable",
          "insufficient-evidence",
          "planner-error",
        ].includes(e.reason)
          ? e.reason
          : "other";
        reasons.set(key, (reasons.get(key) || 0) + 1);
      }
    } else if (
      e.event === "research-complete" &&
      Number.isFinite(e.durationMs)
    ) {
      research++;
      times.push(e.durationMs);
      calls += Number(e.draftCalls) || 0;
    }
  } catch {
    invalid++;
  }
}
times.sort((a, b) => a - b);
console.log(
  JSON.stringify(
    {
      planner,
      fallback,
      fallbackRate: planner ? fallback / planner : null,
      reasons: Object.fromEntries(reasons),
      research,
      calls,
      hits,
      meanMs: research
        ? Math.round(times.reduce((a, b) => a + b, 0) / research)
        : null,
      p95Ms: times[Math.ceil(research * 0.95) - 1] ?? null,
      invalid,
    },
    null,
    2,
  ),
);
