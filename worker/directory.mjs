// Only use a Wikidata record whose current official site matches the verified host.
const host = (value) => {
  try {
    const u = new URL(value);
    return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
};
export function matchEntity(entities, url) {
  const values = (item, key) =>
    (item?.claims?.[key] || []).filter(
      (c) =>
        c.rank !== "deprecated" && !c.qualifiers?.P582 && c.mainsnak?.datavalue,
    );
  const matches = Object.values(entities).filter(
    (item) =>
      /^Q\d+$/.test(item.id) &&
      values(item, "P856").some(
        (c) => host(c.mainsnak.datavalue.value) === host(url),
      ),
  );
  if (matches.length !== 1) return;
  const entity = matches[0],
    source = "https://www.wikidata.org/wiki/" + entity.id;
  const result = { source };
  for (const [key, prop] of [
    ["city", "P159"],
    ["person", "P169"],
  ]) {
    const ids = [
      ...new Set(
        values(entity, prop)
          .map((c) => c.mainsnak.datavalue.value.id)
          .filter((id) => /^Q\d+$/.test(id)),
      ),
    ];
    if (ids.length === 1) result[key] = ids[0];
  }
  const counts = values(entity, "P1128")
    .map((c) => ({
      amount: Number(c.mainsnak.datavalue.value.amount),
      year: Number(
        c.qualifiers?.P585?.[0]?.datavalue?.value?.time?.slice(1, 5),
      ),
    }))
    .filter(
      (c) =>
        Number.isInteger(c.amount) &&
        c.amount > 0 &&
        c.amount <= 1e7 &&
        c.year >= new Date().getUTCFullYear() - 2 &&
        c.year <= new Date().getUTCFullYear(),
    )
    .sort((a, b) => b.year - a.year);
  if (counts.length) result.staff = counts[0];
  return result;
}
export async function directory(company, url, limited, request = fetch) {
  const signal = AbortSignal.timeout(5500);
  async function get(args) {
    const response = await request(
      "https://www.wikidata.org/w/api.php?" +
        new URLSearchParams({ ...args, format: "json" }),
      {
        signal,
        redirect: "error",
        headers: {
          "User-Agent":
            "LeadPilot/1.0 (https://github.com/autoaimationxyz/leadpilot)",
        },
        cf: { cacheEverything: true, cacheTtl: 86400 },
      },
    );
    if (!response.ok) throw Error("Directory unavailable");
    return JSON.parse(await limited(response.body, 850000));
  }
  const { search } = await get({
    action: "wbsearchentities",
    search: company,
    language: "en",
    limit: "3",
  });
  const ids = search
    .map((r) => r.id)
    .filter((id) => /^Q\d+$/.test(id))
    .join("|");
  if (!ids) return {};
  const m = matchEntity(
    (await get({ action: "wbgetentities", ids, props: "claims" })).entities,
    url,
  );
  if (!m) return {};
  const facts = {},
    names = [m.person, m.city].filter(Boolean);
  if (m.staff)
    facts.staff = {
      value: m.staff.amount,
      line:
        "Wikidata · " + Number(m.staff.amount).toLocaleString("en-US") + " employees (" + m.staff.year + ")",
      url: m.source,
    };
  if (names.length) {
    const { entities } = await get({
      action: "wbgetentities",
      ids: names.join("|"),
      props: "labels",
      languages: "en",
    });
    for (const k of ["person", "city"]) {
      const value = entities[m[k]]?.labels?.en?.value;
      if (
        !value ||
        value.length > 90 ||
        !/^\p{L}[\p{L}\p{M} .'’-]+$/u.test(value)
      )
        continue;
      facts[k] = {
        value,
        line:
          "Wikidata · " +
          (k === "person" ? "CEO" : "Headquarters") +
          " · " +
          value,
        url: m.source,
      };
      if (k === "person") facts[k].role = "CEO";
    }
  }
  return facts;
}
