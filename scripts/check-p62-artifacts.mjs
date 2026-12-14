import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

const html = fs.readFileSync('studio/dist/index.html', 'utf8');
const split = fs.readFileSync('studio/dist/split/index.html', 'utf8');
const headers = fs.readFileSync('studio/dist/_headers', 'utf8');
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
assert.ok(scripts.length);
for (const match of scripts) assert.ok(html.includes('sha256-' + createHash('sha256').update(match[1]).digest('base64')));
assert.ok(!/<script[^>]+src=|<link[^>]+rel="stylesheet"/.test(html));
assert.ok(/<script[^>]+src=/.test(split));
assert.ok(/<link[^>]+rel="stylesheet"/.test(split));
assert.ok(!/url\((?!["']?data:)[^)]*\.(?:woff2?|png|svg)/.test(html));
assert.ok(/connect-src (?:'none'|&#39;none&#39;)/.test(html));
assert.ok(!/script-src[^;]*unsafe-(?:inline|eval)/.test(html));
assert.ok(headers.includes("frame-ancestors 'none'"));
assert.ok(headers.includes('X-Content-Type-Options: nosniff'));
assert.ok(html.includes('data-boot-state="loading"'));
assert.equal(html, fs.readFileSync('WhereProfit-App.html', 'utf8'));
const core = [];
for (const line of fs.readFileSync('tests/CORE-CHECKSUMS.txt', 'utf8').trim().split(/\r?\n/)) {
  const [expected, path] = line.trim().split(/\s+/);
  assert.equal(createHash('sha256').update(fs.readFileSync(path)).digest('hex'), expected.toLowerCase());
  core.push({ path, unchanged: true });
}
const manifest = JSON.parse(fs.readFileSync('studio/dist/build-info.json'));
for (const entry of manifest.files) assert.equal(createHash('sha256').update(fs.readFileSync('studio/dist/' + entry.path)).digest('hex'), entry.sha256);
const report = { checkedAt: new Date().toISOString(), passed: true, scriptHashes: scripts.length, core, verifiedManifestFiles: manifest.files.length, standaloneBytes: Buffer.byteLength(html), standaloneGzipBytes: gzipSync(html).length, splitEntryBytes: Buffer.byteLength(split), note: 'Static artifact verification. Does not substitute browser execution, HTTP headers from Netlify, or owner desktop network tests.' };
fs.mkdirSync('reports/p62', { recursive: true });
fs.writeFileSync('reports/p62/artifacts.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
