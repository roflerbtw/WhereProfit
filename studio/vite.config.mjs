import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
const version = JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
const site = new URL(process.env.PUBLIC_SITE_URL || "https://gde-pribyl-whereprofit.dzahnuiclk.chatgpt.site/");
if(site.protocol !== 'https:' || site.username || site.password || site.search || site.hash)
  throw Error('PUBLIC_SITE_URL must be an HTTPS address without credentials, query or hash.');
if(!site.pathname.endsWith('/'))site.pathname+='/';
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  base: "./",
  publicDir: "../public",
  plugins: [{
    name: "whereprofit-production-policy",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler: (html) => ({html:html.replace(/(<meta property="og:image" content=")[^"]+/, '$1'+new URL('og-image.png',site).href),tags:[{tag:'link',attrs:{rel:'canonical',href:site.href}},{tag:'meta',attrs:{property:'og:url',content:site.href}},{tag:'meta',attrs:{name:'application-version',content:version}},{ tag: "meta", attrs: {
        "http-equiv": "Content-Security-Policy",
        content: "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'none'; base-uri 'none'; object-src 'none'; form-action 'none'",
      }, injectTo: "head-prepend" }]}),
    },
  }],
  build: { outDir: "dist", emptyOutDir: true },
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});
