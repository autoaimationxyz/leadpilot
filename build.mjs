import { build } from "esbuild";
import fs from "node:fs";
const js = await build({
  entryPoints: ["ui/ui.tsx"],
  bundle: true,
  minify: true,
  write: false,
  loader: { ".csv": "text", ".jpg": "dataurl" },
  define: { "process.env.NODE_ENV": '"production"' },
});
const html =
  '<!doctype html><html lang="en" data-mode="demo"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>LeadPilot · Review queue</title><style>' +
  ["ui/ui.css", "ui/pipeline.css"]
    .map((file) => fs.readFileSync(file, "utf8"))
    .join("\n") +
  '</style><body><div id="root"></div><script>' +
  js.outputFiles[0].text +
  "</script></body></html>";
fs.writeFileSync("LeadPilot-Demo.html", html);
if (process.argv.includes("--worker")) {
  fs.mkdirSync("dist", { recursive: true });
  await build({
    entryPoints: ["worker/worker.mjs"],
    outfile: "dist/index.mjs",
    bundle: true,
    format: "esm",
    platform: "browser",
    define: {
      APP_HTML: JSON.stringify(
        html.replace('data-mode="demo"', 'data-mode="live"'),
      ),
    },
  });
}
