export function record(row, action) {
  return {
    ...row,
    history: [
      ...(row.history || []),
      { action, at: new Date().toISOString() },
    ].slice(-100),
  };
}
export function metrics(rows) {
  const leads = rows.filter(
    (r) => r.source !== "Replay" && !r.parentId && r.source !== "Sample",
  );
  const count = (fn) => leads.filter(fn).length;
  const won = count((r) => r.stage === "Won");
  return {
    Leads: leads.length,
    Researched: count((r) => r.facts),
    Approved: count((r) => r.approved),
    Sent: count((r) => r.sent),
    Replied: count((r) => r.stage === "Replied" || r.replied),
    Won: won,
    Conversion: leads.length
      ? ((100 * won) / leads.length).toFixed(1) + "%"
      : "—",
  };
}
export function followup(row) {
  if (!row.sent || row.source === "Replay")
    throw Error("A sent message is required.");
  const subject =
    row.draft.match(/^Subject: *([^\r\n]+)/i)?.[1] ||
    "A question for " + row.company;
  return record(
    {
      ...row,
      id: crypto.randomUUID(),
      parentId: row.parentId || row.id,
      source: "Follow-up",
      history: [],
      sent: null,
      manual: false,
      replied: false,
      approval: null,
      approved: false,
      stage: "Open",
      due: null,
      handedOff: null,
      pending: false,
      engine: "template",
      draft:
        "Subject: Re: " +
        subject.replace(/^Re: */i, "") +
        "\n\nHi " +
        (row.contact === "Unknown" ? "there" : row.contact) +
        ",\n\nFollowing up on my note about " +
        (row.quote || "lead prioritisation") +
        " at " +
        row.company +
        ". Would a short example help your team decide which enquiries to review first?",
    },
    "Follow-up drafted",
  );
}
export function crmRows(rows, format) {
  return rows
    .filter((r) => r.source !== "Replay" && !r.parentId)
    .map((r) => {
      const [first, ...rest] = r.contact.split(/\s+/);
      const fields = {
        "First Name": rest.length ? first : "",
        "Last Name": rest.join(" ") || first,
        Email: r.email || "",
        Company: r.company,
        Title: r.role,
        City: r.city,
        Website: r.website || "",
        Industry: r.industry,
        Employees: r.staff || "",
        Description:
          "LeadPilot score " + r.score + "/100 · " + (r.stage || "Open"),
      };
      return format === "Salesforce"
        ? fields
        : {
            "First Name": fields["First Name"],
            "Last Name": fields["Last Name"],
            Email: fields.Email,
            "Company Name": r.company,
            "Job Title": r.role,
            City: r.city,
            "Website URL": fields.Website,
            Industry: r.industry,
            "Number of Employees": fields.Employees,
            Notes: fields.Description,
          };
    });
}
export async function hubspot(req, data, request = fetch) {
  const auth = req.headers.get("Authorization") || "";
  const json = (detail, status) =>
    Response.json(
      { detail },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  if (
    !/^Bearer [\w.-]{12,500}$/.test(auth) ||
    !data ||
    !/^\S+@\S+\.\S+$/.test(data.email) ||
    ![
      "email",
      "company",
      "firstname",
      "lastname",
      "jobtitle",
      "city",
      "website",
    ].every((k) => typeof data[k] === "string" && data[k].length <= 254)
  )
    return json("Check your HubSpot token and contact.", 422);
  const properties = Object.fromEntries(
    ["email", "company", "firstname", "lastname", "jobtitle", "city", "website"]
      .filter((k) => data[k] && data[k] !== "Unknown")
      .map((k) => [k, data[k]]),
  );
  try {
    const r = await request("https://api.hubapi.com/crm/v3/objects/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: auth },
      body: JSON.stringify({ properties }),
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    return r.ok
      ? json("Contact created in HubSpot.", 201)
      : json(
          r.status === 409
            ? "Contact already exists. No changes made."
            : "HubSpot rejected the request. Check permissions and fields.",
          r.status === 409 ? 409 : 422,
        );
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: "integration-error",
        service: "HubSpot",
        kind: error?.name === "TimeoutError" ? "timeout" : "request-failed",
      }),
    );
    return json("Connection failed. Check HubSpot before retrying.", 502);
  }
}

export async function salesforce(req, data, request = fetch) {
  const auth = req.headers.get("Authorization") || "";
  const json = (detail, status) =>
    Response.json(
      { detail },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  const host = String(data?.instance || "")
    .trim()
    .toLowerCase()
    .replace(/^https:\/\//, "")
    .replace(/\/$/, "");
  if (
    !/^[a-z0-9][a-z0-9-]{0,110}(?:\.(?:sandbox|trailblaze))?\.my\.salesforce\.com$/.test(
      host,
    ) ||
    !/^Bearer [a-zA-Z0-9._!~+\/=-]{16,2048}$/.test(auth)
  )
    return json("Enter a Salesforce My Domain host and access token.", 422);
  const check = data.check === true;
  const details = {
    Company: data.company,
    LastName: data.lastname || data.firstname,
    FirstName: data.lastname ? data.firstname : "",
    Email: data.email,
    City: data.city,
    Title: data.jobtitle,
    Website: data.website,
  };
  if (
    !check &&
    (!details.Company ||
      !details.LastName ||
      details.LastName === "Unknown" ||
      !/^\S+@\S+\.\S+$/.test(details.Email) ||
      Object.values(details).some(
        (v) => typeof v !== "string" || v.length > 255 || /[\r\n]/.test(v),
      ))
  )
    return json(
      "Salesforce requires a company, a contact name and an email.",
      422,
    );
  const body = Object.fromEntries(
    Object.entries(details).filter(([, v]) => v && v !== "Unknown"),
  );
  try {
    const r = await request(
      "https://" +
        host +
        "/services/data/v64.0/sobjects/Lead/" +
        (check ? "describe" : ""),
      {
        method: check ? "GET" : "POST",
        headers: { "Content-Type": "application/json", Authorization: auth },
        body: check ? undefined : JSON.stringify(body),
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      },
    );
    if (!r.ok)
      return json(
        r.status === 401
          ? "Salesforce rejected the token."
          : "Salesforce rejected the request. Check Lead access, duplicates and required fields.",
        422,
      );
    const result = await r.json();
    if (check)
      return result.createable
        ? json("Connected. This account can create leads.", 200)
        : json("Connected without permission to create leads.", 403);
    return result.success && result.id
      ? json("Lead created in Salesforce.", 201)
      : json("Check Salesforce before retrying.", 502);
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: "integration-error",
        service: "Salesforce",
        kind: error?.name === "TimeoutError" ? "timeout" : "request-failed",
      }),
    );
    return json(
      "Connection failed. Check your Salesforce instance before retrying.",
      502,
    );
  }
}
