import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
const root = process.cwd();
for (const args of [
  [
    "node_modules/typescript/bin/tsc",
    "--project",
    "studio/tsconfig.json",
    "--noEmit",
  ],
  [
    "node_modules/vite/bin/vite.js",
    "build",
    "--config",
    "studio/vite.config.mjs",
  ],
]) {
  const result = spawnSync(process.execPath, args, { encoding: "utf8" });
  process.stdout.write(result.stdout ?? "");
  process.stderr.write(result.stderr ?? "");
  if (result.status !== 0) process.exit(result.status ?? 1);
}
const dist = path.join(root, "studio/dist");
const dataUri = (file, type) =>
  `data:${type};base64,${fs.readFileSync(file).toString("base64")}`;
let html = fs.readFileSync(path.join(dist, "index.html"), "utf8");
html = html.replace(
  /<script[^>]+src="([^"]+)"[^>]*><\/script>/g,
  (_match, url) =>
    `<script type="module">${fs.readFileSync(path.join(dist, url), "utf8").replaceAll("</script", "<\\/script")}</script>`,
);
html = html.replace(
  /<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"[^>]*>/g,
  (_match, url) => {
    const file = path.join(dist, url);
    const css = fs
      .readFileSync(file, "utf8")
      .replace(/url\(([^)]+)\)/g, (_full, raw) => {
        const source = raw.replace(/^["']|["']$/g, "");
        if (source.startsWith("data:") || source.startsWith("#"))
          return `url("${source}")`;
        return `url("${dataUri(path.join(path.dirname(file), source), source.endsWith(".woff2") ? "font/woff2" : "font/woff")}")`;
      });
    return `<style>${css}</style>`;
  },
);
html = html.replace(
  /href="(?:\.\/|\/)?brand-mark-final\.svg"/,
  `href="${dataUri(path.join(dist, "brand-mark-final.svg"), "image/svg+xml")}"`,
);
const scriptHashes = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
  .map((match) => "'sha256-" + createHash("sha256").update(match[1]).digest("base64") + "'");
if (!scriptHashes.length || !/script-src (?:'self'|&#39;self&#39;)/.test(html))
  throw Error("Missing script or production policy; refusing an unverified standalone build.");
html = html.replace(/script-src (?:'self'|&#39;self&#39;)/, "script-src " + scriptHashes.join(" "));
fs.writeFileSync("WhereProfit-App.html", html);
// Keep the conventional distribution as a comparison/fallback at /split/.
// The public entry is self-contained: one HTML request boots the application.
const splitHtml = fs.readFileSync(path.join(dist, "index.html"), "utf8")
  .replaceAll('"./assets/', '"../assets/')
  .replaceAll('"./brand-mark-final.svg"', '"../brand-mark-final.svg"');
fs.mkdirSync(path.join(dist, "split"), { recursive: true });
fs.writeFileSync(path.join(dist, "split/index.html"), splitHtml);
if (/<script[^>]+src=|<link[^>]+rel="stylesheet"/.test(html))
  throw Error("Standalone entry still depends on external JS or CSS.");
fs.writeFileSync(path.join(dist, "index.html"), html);
fs.writeFileSync(path.join(dist, "_headers"), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'
`);
const git = spawnSync('git',['rev-parse','HEAD'],{encoding:'utf8'});
const sourceCommit = process.env.SOURCE_COMMIT || (git.status === 0 ? git.stdout.trim() : null);
if(sourceCommit!==null&&!/^[a-f0-9]{40}$/.test(sourceCommit))throw Error('Invalid source commit.');
const files = (directory) => fs.readdirSync(directory,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(directory,e.name)):[path.join(directory,e.name)]);
const manifest=files(dist).filter(f=>!f.endsWith('build-info.json') && path.basename(f) !== '_headers').map(f=>({path:path.relative(dist,f).replaceAll('\\','/'),sha256:createHash('sha256').update(fs.readFileSync(f)).digest('hex')}));
fs.writeFileSync(path.join(dist,'build-info.json'),JSON.stringify({version:JSON.parse(fs.readFileSync('package.json','utf8')).version,sourceCommit,files:manifest},null,2)+'\n');
console.log(`WhereProfit-App.html: ${Buffer.byteLength(html)} bytes`);
