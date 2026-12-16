import React from "react";
import { Search, Download, ChevronDown, CheckCircle2 } from "lucide-react";
import { tier, csv } from "./leads";
export function LeadQueue({
  visible,
  lead,
  filter,
  leave,
  filterBy,
  query,
  search,
  pick,
}) {
  return (
    <>
      <aside>
        <section>
          <h2>
            Lead queue <small>{visible.length}</small>
          </h2>
          <div className="grow" />
          <label className="filter">
            <select
              aria-label="Filter leads"
              value={filter}
              onChange={(e) => leave() && filterBy(e.target.value)}
            >
              {[
                "All leads",
                "Good fit",
                "Possible fit",
                "Low fit",
                "Pending",
                "Approved",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <ChevronDown />
          </label>
        </section>
        <label className="search">
          <Search />
          <input
            placeholder="Search leads"
            value={query}
            onChange={(e) => leave() && search(e.target.value)}
          />
        </label>
        <div className="queue">
          {visible.map((l) => (
            <button
              key={l.id}
              className={l === lead ? "selected" : ""}
              onClick={() => {
                if (leave()) {
                  pick(l.id);
                  if (innerWidth <= 820)
                    requestAnimationFrame(() =>
                      document.querySelector("article").scrollIntoView(),
                    );
                }
              }}
            >
              <b className={"logo c" + (l.company.charCodeAt(0) % 6)}>
                {l.company
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join("")
                  .toUpperCase()}
              </b>
              <div className="grow">
                <strong>
                  {l.company}
                  {l.parentId ? " · Follow-up" : ""}
                </strong>
                <span>
                  {l.researchError
                    ? "Research failed"
                    : l.contact + " · " + l.city}
                  {l.stage && l.stage !== "Open" ? " · " + l.stage : ""}
                </span>
              </div>
              {l.approved && <CheckCircle2 color="teal" />}
              <em data-fit={tier(l.score)}>{l.score}</em>
            </button>
          ))}
        </div>
        <a
          download="sample.csv"
          href={"data:text/csv;charset=utf-8," + encodeURIComponent(csv)}
        >
          <Download />
          Sample CSV
        </a>
      </aside>
    </>
  );
}
