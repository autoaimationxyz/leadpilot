import baseline from "./cases.json" with { type: "json" };
import challenge from "./challenge.json" with { type: "json" };
import { classify } from "../worker/model.mjs";
import { evaluateFit } from "../worker/worker.mjs";
import assert from "node:assert/strict";
for (const [label, cases] of [
  ["baseline", baseline],
  ["challenge", challenge],
]) {
  console.log(label);
  const results = cases.map(
    ([text, expected, staff, role, city, hiring, target]) => {
      const predicted = classify(text);
      const score = (industry) =>
        evaluateFit({ industry, staff, role, city, hiring }).reduce(
          (sum, e) => sum + e.points,
          0,
        );
      return {
        text,
        expected,
        predicted,
        target,
        actual: score(predicted),
        oracle: score(expected),
      };
    },
  );
  const total = results.length;
  const correct = results.filter((r) => r.expected === r.predicted).length;
  const exact = results.filter((r) => r.actual === r.target).length;
  const rules = results.filter((r) => r.oracle === r.target).length;
  console.table(
    results.filter(
      (r) =>
        r.expected !== r.predicted ||
        r.actual !== r.target ||
        r.oracle !== r.target,
    ),
  );
  console.log({
    total,
    correct,
    exact,
    rules,
    abstentions: results.filter((r) => r.predicted === "Unknown").length,
  });
  assert.equal(new Set(results.map((r) => r.text)).size, total);
  assert.ok(
    total >= (label === "baseline" ? 28 : 14) &&
      correct / total >= 0.75 &&
      exact / total >= 0.85 &&
      rules === total,
    "Evaluation threshold missed",
  );
}
