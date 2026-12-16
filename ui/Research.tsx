import React from "react";
import { Globe } from "lucide-react";
export function Research({ lead, isReplay, busy, editing, openForm }) {
  return (
    <div className="research">
      <section>
        <h3>
          <Globe />
          {lead.facts ? "Company research" : "Website research"}
        </h3>
        <div className="grow" />
        {isReplay ? (
          <small>Saved research</small>
        ) : (
          <button
            disabled={
              busy ||
              editing ||
              lead.approved ||
              !!lead.parentId ||
              lead.source === "Sample"
            }
            onClick={() => openForm(lead)}
          >
            {lead.facts ? "Research again" : "Research lead"}
          </button>
        )}
      </section>
      {lead.facts ? (
        <>
          <p>{lead.facts.description || lead.facts.title}</p>
          <a href={lead.facts.url} target="_blank" rel="noreferrer">
            {new URL(lead.facts.url).hostname}
          </a>{" "}
          ·{" "}
          {isReplay
            ? "16 Dec 2026"
            : new Date(lead.facts.checkedAt).toLocaleDateString()}
          <p>
            {lead.prediction === "Unknown"
              ? "Industry unclear. Using supplied industry."
              : "Inferred industry: " + lead.prediction + ". "}
            {lead.facts.enrichment
              ? "Missing fields earn no points."
              : "Other factors come from lead details."}
          </p>
          {lead.agent && (
            <details className="tool-trace">
              <summary>
                {lead.agent.mode === "tool"
                  ? "How AI selected evidence"
                  : "Using all available sources"}
              </summary>
              {Number.isFinite(lead.agent.durationMs) && (
                <p>
                  Planner time {lead.agent.durationMs} ms · Model calls{" "}
                  {lead.agent.calls} · Cache hits {lead.agent.cacheHits}
                </p>
              )}
              {lead.agent.trace.map((step, i) => (
                <p key={i}>
                  {step.tool === "read_source"
                    ? "Read a page"
                    : "Searched for a phrase"}
                  {step.cached ? " (cached selection)" : ""} ·{" "}
                  {step.sources.length} matches
                  {step.sources.map((url) => (
                    <a key={url} href={url} rel="noreferrer" target="_blank">
                      {new URL(url).pathname}
                    </a>
                  ))}
                </p>
              ))}
              {lead.agent.mode !== "tool" && (
                <p>
                  {lead.agent.reason
                    ? "Fallback reason: " + lead.agent.reason + ". "
                    : "No usable tool selection. "}
                  LeadPilot checked the available excerpts together.
                </p>
              )}
            </details>
          )}
          {Object.entries(lead.facts.enrichment || {}).map(([k, v]: any) => (
            <p key={k}>
              <b>
                {k === "person"
                  ? "Leadership"
                  : k === "staff"
                    ? "Team size"
                    : "Location"}{" "}
                ·{" "}
              </b>
              {v.line}{" "}
              <a href={v.url} target="_blank" rel="noreferrer">
                Check source
              </a>
            </p>
          ))}
          {lead.facts.directory && (
            <p>
              Wikidata · {lead.facts.directory}. Check current details before
              outreach.
            </p>
          )}
          {lead.facts.excerpt && (
            <details>
              <summary>Homepage highlights</summary>
              <p>{lead.facts.excerpt}</p>
            </details>
          )}
          {lead.facts.sources?.map((src) => (
            <details key={src.url} open={isReplay && src.url === lead.quoteUrl}>
              <summary>
                {src.kind} · {src.title || new URL(src.url).pathname}
              </summary>
              {src.excerpt && <p>{src.excerpt}</p>}
              <a href={src.url} target="_blank" rel="noreferrer">
                Read original page
              </a>
            </details>
          ))}
          {lead.quote && (
            <p>
              Draft evidence ·{" "}
              <a
                href={lead.quoteUrl || lead.facts.url}
                target="_blank"
                rel="noreferrer"
              >
                “{lead.quote}”
              </a>
            </p>
          )}
          {lead.engine === "template" && !lead.parentId && (
            <p>
              AI draft unavailable or unverified. Review the template below.
            </p>
          )}
        </>
      ) : (
        <p>
          {lead.source === "Sample"
            ? "Fictional lead. Use Add lead to research a real company."
            : "Add a website to check the company and personalise this draft."}
        </p>
      )}
    </div>
  );
}
