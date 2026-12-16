import React from "react";
import { X } from "lucide-react";
import { live, demo, fields, api, score, qualifyOnline } from "./leads";
export function LeadForm({
  dialog,
  busy,
  target,
  run,
  insert,
  set,
  filterBy,
  pick,
  error,
}) {
  return (
    <>
      <dialog
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const d = Object.fromEntries(new FormData(e.currentTarget));
            run(async () => {
              if (!live)
                return insert([
                  demo ? score(d, "Form") : await api("", "POST", d),
                ]);
              const row =
                target ||
                score(
                  {
                    ...d,
                    industry: String(d.industry || "").trim() || "Unknown",
                  },
                  "Form",
                );
              const updated = d.website
                ? await qualifyOnline(row, d.website)
                : row;
              if (target) {
                set((prev) =>
                  prev.map((item) => (item.id === target.id ? updated : item)),
                );
                filterBy("All leads");
                pick(target.id);
                dialog.current.close();
              } else insert([updated]);
            });
          }}
        >
          <section>
            <h2>{target ? "Research " + target.company : "Add lead"}</h2>
            <div className="grow" />
            <button
              type="button"
              disabled={busy}
              onClick={() => dialog.current.close()}
              aria-label="Close"
            >
              <X />
            </button>
          </section>
          {live && (
            <>
              <label>
                Company website
                <input
                  key={target?.id || "new"}
                  name="website"
                  defaultValue={target?.website || ""}
                  placeholder="www.flexport.com"
                  required={!!target}
                  maxLength={150}
                />
              </label>
              <p>
                {target
                  ? "This replaces the current draft and recalculates the score. "
                  : "Only company is required. Add a website to look for industry, staff, location and a named leader. Leave contact and role blank to discover both. "}
                Research sends company details and role to Cloudflare. Missing
                fields may trigger a Wikidata lookup by company name. Research
                does not submit your contact name or email. Review inferred
                details before outreach.
              </p>
            </>
          )}
          {live && !target && (
            <label>
              Recipient email (optional)
              <input name="email" type="email" maxLength={254} />
            </label>
          )}
          {!target &&
            fields.map((field, i) => (
              <label key={field}>
                {
                  [
                    "Company",
                    "First name",
                    "Role",
                    "City",
                    "Staff count",
                    "Industry",
                    "Hiring for sales ops this month?",
                  ][i]
                }
                {field === "hiring" ? (
                  <select name={field}>
                    <option value="false">No</option>
                    <option value="true">Yes</option>
                  </select>
                ) : (
                  <input
                    name={field}
                    type={field === "staff" ? "number" : "text"}
                    min="1"
                    max="10000000"
                    maxLength={100}
                    placeholder={
                      live && field === "industry" ? "Infer from website" : ""
                    }
                    required={!live || field === "company"}
                  />
                )}
              </label>
            ))}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy
              ? "Researching company…"
              : target
                ? "Research and redraft"
                : "Qualify lead"}
          </button>
        </form>
      </dialog>
    </>
  );
}
