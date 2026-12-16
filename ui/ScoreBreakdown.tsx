import React from "react";
import { CheckCircle2, MinusCircle } from "lucide-react";
export function ScoreBreakdown({ lead }) {
  return (
    <>
      <section className="line">
        <h3>Score breakdown</h3>
        <small>
          {lead.facts
            ? "Website + input"
            : lead.source === "Sample"
              ? "Sample data"
              : lead.source + " input"}
        </small>
      </section>
      {lead.evidence.map((e) => (
        <section
          className={"reason " + (!e.points ? "miss" : "")}
          key={e.field}
        >
          {e.points ? <CheckCircle2 /> : <MinusCircle />}
          {lead[e.field] === null || lead[e.field] === "Unknown"
            ? "Unknown " + e.field
            : e.points
              ? e.label
              : [
                  "Industry outside target",
                  "Outside 50–250 staff",
                  "No hiring signal supplied",
                  "Role outside target",
                  "Outside target metros",
                ][lead.evidence.indexOf(e)]}
          <b>+{e.points}</b>
        </section>
      ))}
    </>
  );
}
