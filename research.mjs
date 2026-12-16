import { Parser } from "htmlparser2";
const categories = [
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
  const paragraphs = [],
    links = new Map(),
    blocks = new Set(["p", "h1", "h2", "h3", "li"]);
  let skip = 0,
    current = "",
    level = 0;
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (tag === "a" && attrs.href && attrs.href.length < 240) {
        try {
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
        } catch {}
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
  return { links, excerpt: paragraphs.slice(0, 3).join(" ").slice(0, 420) };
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
    [...home.links].slice(0, 3).map(async ([kind, href]) => {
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
          !excerpt ||
          /captcha|access denied|just a moment|checking your browser|page not found|404 error/i.test(
            meta.title + " " + excerpt,
          )
        )
          return;
        return { kind, url: href, title: meta.title, excerpt };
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
  return { excerpt: home.excerpt, sources };
}
