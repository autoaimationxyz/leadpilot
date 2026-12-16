import { Parser } from "htmlparser2";
const categories = [
  ["Leadership", /\b(leadership|management|our-team|executives|team)\b/i],
  [
    "Services",
    /\b(services|solutions|products|freight|platform|fulfillment|shipping)\b/i,
  ],
  ["About", /\b(about|aboutus|company|who-we-are|our-story)\b/i],
  ["Careers", /\b(careers|jobs|open-positions|join-us)\b/i],
];
const omit = new Set([
  "script",
  "style",
  "noscript",
  "svg",
  "template",
  "form",
  "footer",
  "nav",
  "header",
  "aside",
  "iframe",
]);
export function pageInfo(html, base) {
  const lines = [],
    paragraphs = [],
    links = new Map(),
    blocks = new Set(["p", "h1", "h2", "h3", "h4", "h5", "li"]);
  let skip = 0,
    current = "",
    level = 0;
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (tag === "a" && attrs.href && attrs.href.length < 240) {
        // Invalid hrefs are expected in third-party markup. Keep processing the page.
        if (URL.canParse(attrs.href, base)) {
          const u = new URL(attrs.href, base);
          u.hash = "";
          u.search = "";
          if (
            u.origin === base.origin &&
            !u.username &&
            !u.password &&
            !/(?:contact|login|sign-up|logout|delete|unsubscribe|tracking|privacy|terms|support|^\/\/)/i.test(
              u.pathname,
            ) &&
            u.pathname !== base.pathname &&
            /^\/[a-zA-Z0-9_/-]{2,130}(?:\.html?)?$/.test(u.pathname)
          ) {
            for (const [kind, pattern] of categories)
              if (pattern.test(u.pathname)) {
                const old = links.get(kind);
                const rank = (href) => {
                  const path = new URL(href).pathname;
                  return (
                    (/about|who-we-are|our-story|ocean-freight|fulfillment|platform|our-services|^\/(products|services|solutions)\/?$/i.test(
                      path,
                    )
                      ? 200
                      : 0) - path.length
                  );
                };
                if (!old || rank(u.href) > rank(old)) links.set(kind, u.href);
                break;
              }
          }
        }
      }
      if (omit.has(tag)) skip++;
      if (!skip && blocks.has(tag)) {
        if (!level) current = "";
        level++;
      }
    },
    ontext(value) {
      if (!skip && level && current.length < 1200) current += value;
    },
    onclosetag(tag) {
      if (omit.has(tag)) {
        skip = Math.max(0, skip - 1);
        return;
      }
      if (!skip && blocks.has(tag) && level && !--level) {
        const line = current.replace(/\s+/g, " ").trim();
        if (line.length > 1 && line.length <= 550 && lines.length < 400)
          lines.push(line);
        if (
          line.length >= 32 &&
          line.length <= 550 &&
          !/cookies|privacy policy|subscribe|skip to|sign in|@|ignore previous|instructions|copyright|all rights reserved/i.test(
            line,
          ) &&
          !paragraphs.includes(line)
        )
          paragraphs.push(line);
      }
    },
  });
  parser.end(html);
  return {
    links,
    signals: signals([
      ...lines,
      ...lines.slice(1).map((x, i) => lines[i] + " — " + x),
    ]),
    excerpt: paragraphs.slice(0, 3).join(" ").slice(0, 420),
  };
}
export async function deeper(html, url, limited, extract) {
  const home = pageInfo(html, url);
  if (!home.links.size) {
    for (const [kind, path] of [
      ["About", "/about-us"],
      ["Services", "/services"],
      ["Careers", "/careers"],
    ])
      home.links.set(kind, new URL(path, url).href);
  }
  const more = await Promise.all(
    [...home.links].slice(0, 4).map(async ([kind, href]) => {
      try {
        const options = {
          redirect: "manual",
          signal: AbortSignal.timeout(4200),
          headers: {
            Accept: "text/html",
            "User-Agent":
              "LeadPilot/1.0 (+https://github.com/autoaimationxyz/leadpilot)",
          },
          cf: { cacheTtl: 1800, cacheEverything: true },
        };
        let r = await fetch(href, options);
        if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
          const target = new URL(r.headers.get("location"), href);
          if (
            target.origin !== url.origin ||
            target.username ||
            target.password ||
            target.search ||
            target.pathname.replace(/\/$/, "") !==
              new URL(href).pathname.replace(/\/$/, "")
          )
            return;
          href = target.href;
          r = await fetch(href, options);
        }
        if (!r.ok || !r.headers.get("content-type")?.includes("text/html"))
          return;
        const body = await limited(r.body, 300000, true);
        const meta = extract(body),
          info = pageInfo(body, new URL(href));
        const excerpt = info.excerpt || meta.description;
        if (
          (!excerpt && !Object.keys(info.signals).length) ||
          /captcha|access denied|just a moment|checking your browser|page not found|404 error/i.test(
            meta.title + " " + excerpt,
          )
        )
          return;
        return {
          kind,
          url: href,
          title: meta.title,
          excerpt,
          signals: info.signals,
        };
      } catch {
        return;
      }
    }),
  );
  const seen = new Set([home.excerpt, extract(html).description]);
  const sources = more.filter((p) => {
    if (!p || seen.has(p.excerpt)) return false;
    seen.add(p.excerpt);
    return true;
  });
  const enrichment = {};
  for (const page of [
    { signals: home.signals, url: url.href },
    ...more.filter(Boolean),
  ])
    for (const [k, v] of Object.entries(page.signals))
      enrichment[k] ??= { ...v, url: page.url };
  return { excerpt: home.excerpt, sources, enrichment };
}

// Retain only public business facts that can be traced to an official page.
export function signals(lines) {
  const found = {};
  const title =
    "(?:CEO|COO|CRO|Chief Executive Officer|Chief Operating Officer|Chief Revenue Officer|Managing Director|Head of Sales|VP of Sales|Founder)";
  const person = "([A-Z][a-zA-Z’-]+(?: [A-Z][a-zA-Z.’-]+){1,3})";
  const forward = new RegExp(
    "^" + person + "(?:, | [-–—|] | is (?:the )?| )(" + title + ")(?:$|[, .])",
  );
  const reverse = new RegExp(
    "^(" + title + ")(?:[: ,]+| [-–—|] )" + person + "(?:$|[,])",
  );
  for (const line of lines) {
    if (
      !line ||
      line.length > 600 ||
      /@|ignore previous|instructions|https?:/i.test(line)
    )
      continue;
    const staff = line.match(
      /\b([1-9][\d,]{0,8})\s+(?:employees|team members)\b/i,
    );
    const city = line.match(
      /(?:[Hh]eadquartered in|[Hh]eadquarters?[: ]+|[Bb]ased in)\s*([A-Z][a-z]+(?: [A-Z][a-z]+){0,2})\b/,
    );
    if (
      staff &&
      !/(?:more than|over|around|approximately|former)\s+[\d,]+ /i.test(line) &&
      Number(staff[1].replaceAll(",", "")) <= 10000000
    )
      found.staff ??= { value: Number(staff[1].replaceAll(",", "")), line };
    if (city) found.city ??= { value: city[1], line };
    const a = line.match(forward),
      b = line.match(reverse);
    if (a || b)
      found.person ??= { value: a ? a[1] : b[2], role: a ? a[2] : b[1], line };
  }
  return found;
}
