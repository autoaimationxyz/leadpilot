import Papa from "papaparse";
import { record } from "../shared/pipeline.mjs";
import { validEmail } from "../shared/gmail.mjs";
import rules from "../rules.json";
import csv from "../sample.csv";
import legacyCsv from "../tests/fixtures/legacy.csv";
const live = document.documentElement.dataset.mode === "live";
const demo = live || document.documentElement.dataset.mode === "demo";
async function qualifyOnline(row, website) {
  const { company, role, city, staff, hiring, industry } = row;
  const response = await fetch("/api/qualify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      company,
      directory: true,
      findContact:
        !row.email && row.contact === "Unknown" && role === "Unknown",
      role,
      city,
      staff,
      hiring,
      industry: row.inputIndustry || industry,
      website,
    }),
    signal: AbortSignal.timeout(35000),
  });
  const out = await response.json();
  if (!response.ok)
    throw Object.assign(
      Error(out.detail || "Research unavailable. Try again later."),
      { status: response.status },
    );
  const person = out.facts?.enrichment?.person;
  const contact =
    !row.email &&
    row.contact === "Unknown" &&
    person &&
    person.role === out.role
      ? person.value
      : row.contact;
  return record(
    {
      ...row,
      ...out,
      contact,
      researchError: null,
      handedOff: null,
      approval: null,
      quote: out.quote || null,
      quoteUrl: out.quoteUrl || null,
      website,
      inputIndustry: row.inputIndustry || industry,
      draft:
        "Subject: " +
        out.subject +
        "\n\nHi " +
        (contact === "Unknown" ? "there" : contact.split(" ")[0]) +
        ",\n\n" +
        out.body,
      approved: false,
    },
    "Researched website · " + out.score + "/100",
  );
}
const fields = csv.split("\n")[0].split(",");
const storage = "leadpilot-demo-1";

function score(row, source) {
  const d = { ...row };
  if (live) {
    for (const key of ["contact", "role", "city", "industry"])
      if (!String(d[key] || "").trim()) d[key] = "Unknown";
    if (!d.hiring) d.hiring = "false";
    if (d.website?.length > 150) throw Error("Website is too long.");
  }
  if (d.email) {
    d.email = d.email.trim();
    if (!validEmail(d.email)) throw Error("Check the recipient email.");
  }
  for (const field of fields) {
    d[field] = String(d[field] ?? "").trim();
    if (live && field === "staff" && !d.staff) continue;
    if (!d[field] || d[field].length > 100) throw Error("Check " + field);
  }
  if (
    (d.staff !== "" &&
      (!/^[1-9]\d*$/.test(d.staff) || +d.staff < 1 || +d.staff > 10000000)) ||
    !/^(true|false)$/i.test(d.hiring)
  )
    throw Error("Check staff count and hiring (true or false)");
  d.staff = d.staff === "" ? null : +d.staff;
  d.hiring = d.hiring.toLowerCase() === "true";
  const evidence = rules.map(([label, p, field, regex]) => ({
    label,
    field,
    points: new RegExp(String(regex), "i").test(d[field]) ? p : 0,
  }));
  const draft =
    "Hi " +
    (d.contact === "Unknown" ? "there" : d.contact) +
    ",\n\n" +
    (d.hiring
      ? "I saw " + d.company + " is growing its sales ops team. "
      : "How does your team at " + d.company + " prioritise inbound leads? ") +
    "LeadPilot helps reps spot promising accounts and review the evidence before reaching out.\n\nWould you be open to a 15-minute walkthrough next week?";
  return {
    ...d,
    source,
    evidence,
    draft,
    id: crypto.randomUUID(),
    score: evidence.reduce((a, e) => a + e.points, 0),
    approved: false,
  };
}
function parse(raw, source) {
  const { data, errors, meta } = Papa.parse(raw, {
    header: true,
    skipEmptyLines: true,
  });
  if (
    errors.length ||
    (live
      ? !meta.fields.some((k) =>
          ["company", "company name"].includes(k.toLowerCase().trim()),
        ) || !!meta.renamedHeaders
      : meta.fields.slice().sort().join() != fields.slice().sort().join()) ||
    !data.length ||
    data.length > 500
  )
    throw Error("Use the sample headers and 1–500 valid rows.");
  return data.map((d, i) => {
    try {
      if (live) {
        const values = Object.fromEntries(
          Object.entries(d).map(([k, v]) => [
            k.trim().toLowerCase(),
            String(v).trim(),
          ]),
        );
        d = Object.fromEntries(fields.map((k) => [k, values[k] || ""]));
        d.contact ||= [values["first name"], values["last name"]]
          .filter(Boolean)
          .join(" ");
        d.company ||= values["company name"];
        d.role ||= values["job title"] || values.title;
        d.staff ||= values.employees || values["number of employees"];
        d.email = values.email || "";
        d.website = values.website || values["website url"] || "";
      }
      const row = score(d, source);
      // Attach saved evidence only to the exact offline example.
      if (
        !live &&
        demo &&
        source === "CSV" &&
        fields.every((field) => String(row[field]) === delhiveryInput[field])
      )
        return replay();
      return row;
    } catch (e) {
      throw Error("Row " + (i + 2) + ": " + e.message);
    }
  });
}
async function api(path = "", method = "GET", body?, raw = false) {
  const r = await fetch("/api/" + (raw ? "import" : "leads" + path), {
    method,
    headers: { "Content-Type": raw ? "text/csv" : "application/json" },
    body: raw ? body : JSON.stringify(body),
  });
  const v = await r.json();
  if (!r.ok)
    throw Error(
      typeof v.detail === "string" ? v.detail : "Check all input fields.",
    );
  return v;
}
const tier = (n) =>
  n >= 70 ? "Good fit" : n >= 40 ? "Possible fit" : "Low fit";
const delhiveryInput = Papa.parse(csv, { header: true, skipEmptyLines: true })
  .data[0];
function replay() {
  const quoteUrl = "https://www.delhivery.com/careers";
  return {
    ...score(delhiveryInput, "Replay"),
    prediction: "Logistics",
    quote: "international freight solutions",
    quoteUrl,
    facts: {
      url: "https://www.delhivery.com/",
      checkedAt: "2026-12-16",
      description:
        "Delhivery, India's largest integrated logistics provider, express parcel, freight, warehousing, cross-border shipping, courier & supply chain for B2B, D2C & personal use.",
      sources: [
        {
          kind: "About",
          title: "About Us | Delhivery | Integrated logistics",
          url: "https://www.delhivery.com/about-us",
        },
        {
          kind: "Careers",
          title: "Build Your Career with Delhivery",
          url: quoteUrl,
          excerpt:
            "At Delhivery, we're redefining global shipping and logistics through innovation and dedication. We offer a dynamic work environment where your ideas can make a real impact. Join our team to grow professionally, tackle exciting challenges, and contribute to cost-effective international freight solutions. Your future in logistics starts here.",
        },
      ],
    },
    draft: `When a new international freight enquiry comes in at Delhivery, what helps your team decide who to call first — the shipment size or the destination country?

LeadPilot checks each prospect’s website against your sales criteria and shows reps what looks promising and what they still need to ask.

Would you like to see a sample review for a prospective shipper?`,
  };
}
function initialRows() {
  const saved = JSON.parse(localStorage.getItem(storage) || "null");
  if (!saved) return [replay()];
  // Upgrade only untouched starter queues. Preserve edits and synced workspaces.
  if (!localStorage.getItem("leadpilot-sync-v1") && saved.length === 6) {
    const samples = parse(legacyCsv, "Sample");
    if (
      saved.every(
        (row, i) =>
          JSON.stringify(row) === JSON.stringify({ ...samples[i], id: row.id }),
      )
    )
      return [replay()];
  }
  return saved;
}

export {
  csv,
  live,
  demo,
  qualifyOnline,
  fields,
  storage,
  score,
  parse,
  api,
  tier,
  delhiveryInput,
  replay,
  initialRows,
};
