import {toolEntry} from './qa-tools.mjs';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {serveProduction} from './audit-server.mjs';
const {chromium}=await import(pathToFileURL(toolEntry('playwright','index.mjs','WHEREPROFIT_PLAYWRIGHT_PATH')));
const result={startedAt:new Date().toISOString(),checks:[],files:[],sourceScan:[],secretFindings:[],privateMarkerFindings:[],policy:[],links:[],errors:[],limitations:[]};
const walk=p=>fs.readdirSync(p,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(p,e.name)):[path.join(p,e.name)]);
const hash=s=>createHash('sha256').update(s).digest('hex');
for(const file of [...walk('studio/dist'),'WhereProfit-App.html']){
 const bytes=fs.readFileSync(file);result.files.push({file,bytes:bytes.length,gzipBytes:gzipSync(bytes).length,sha256:hash(bytes)});
 if(!/\.(js|css|html|svg|json)$/.test(file))continue;
 const text=bytes.toString('utf8');
 for(const [rule,regex] of [['private-key',/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],['openai-key',/sk-[A-Za-z0-9_-]{35,}/],['github-token',/gh[pousr]_[A-Za-z0-9]{35,}/]])if(regex.test(text))result.secretFindings.push({file,rule});
 for(const marker of ['PRIVATE-OWNER-TEST','PRIVATE-NOTES','C:\\Users\\','C:/Users/','@vite/client','react-refresh'])if(text.includes(marker))result.privateMarkerFindings.push({file,marker});
}
for(const file of [...walk('studio/src'),...walk('src/domain')]){
 if(!/\.(tsx?|jsx?)$/.test(file))continue;
 const text=fs.readFileSync(file,'utf8');for(const rule of ['dangerouslySetInnerHTML','innerHTML','outerHTML','insertAdjacentHTML','document.write','new Function','eval(','fetch(','XMLHttpRequest','sendBeacon','WebSocket','postMessage','serviceWorker.register'])if(text.includes(rule))result.sourceScan.push({file,rule});
}
try{
 assert.deepEqual(result.secretFindings,[]);assert.deepEqual(result.privateMarkerFindings,[]);result.checks.push('Production assets have no matched secret/private/test markers; source maps absent');assert.equal(result.files.some(x=>x.file.endsWith('.map')),false);
 const html=fs.readFileSync('WhereProfit-App.html','utf8');
 for(const match of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)){
  const expected="'sha256-"+createHash('sha256').update(match[1]).digest('base64')+"'";assert.ok(html.includes(expected));
 }
 result.checks.push('Standalone inline script hashes exactly match built policy');
 const server=await serveProduction(5187),browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const context=await browser.newContext(),page=await context.newPage();
  page.on('pageerror',e=>result.errors.push(e.message));const response=await page.goto(server.url);assert.equal(response.status(),200);await page.waitForFunction(()=>document.documentElement.dataset.screen==='start');
  const metadata=await page.evaluate(()=>({lang:document.documentElement.lang,title:document.title,description:document.querySelector('meta[name=description]')?.content,canonical:document.querySelector('link[rel=canonical]')?.href,og:[...document.querySelectorAll('meta[property^="og:"]')].map(e=>[e.getAttribute('property'),e.content]),csp:document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content,links:[...document.querySelectorAll('link[rel=icon],link[rel=stylesheet],meta[property="og:image"],script[src]')].map(e=>e.getAttribute('href')||e.getAttribute('src')||e.getAttribute('content'))}));
  assert.equal(metadata.lang,'ru');assert.ok(metadata.description.length>40);assert.ok(Object.fromEntries(metadata.og)['og:title']);assert.ok(metadata.csp.includes("connect-src 'none'"));
  for(const name of metadata.links){if(!name||name.startsWith('data:'))continue;let url=new URL(name,server.url);if(url.origin!==new URL(server.url).origin)url=new URL(path.basename(url.pathname),server.url);const r=await page.request.get(url.href);result.links.push({path:url.pathname,status:r.status()});assert.equal(r.status(),200)}
  const robots=await page.request.get(new URL('/robots.txt',server.url).href);assert.equal(robots.status(),200);assert.match(await robots.text(),/User-agent: \*/);result.links.push({path:'/robots.txt',status:robots.status()});
  result.policy.push(metadata.csp);result.metadata=metadata;result.checks.push('Production subdirectory /whereprofit/, metadata, favicon, Open Graph image and asset references return HTTP 200');
  await page.evaluate(()=>{window.__policyViolations=[];document.addEventListener('securitypolicyviolation',e=>window.__policyViolations.push(e.violatedDirective));const script=document.createElement('script');script.textContent='window.__injected=true';document.body.append(script)});
  await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>window.__injected),undefined);assert.ok((await page.evaluate(()=>window.__policyViolations)).includes('script-src-elem'));result.checks.push('Unapproved inline script blocked by enforced production CSP');
  await page.goto(pathToFileURL(path.resolve('WhereProfit-App.html')).href);await page.waitForFunction(()=>document.documentElement.dataset.screen==='start');await page.getByRole('button',{name:'Попробовать на примере',exact:true}).click();await page.waitForFunction(()=>document.documentElement.dataset.screen==='flow');assert.equal(await page.locator('.money-number').getAttribute('data-value'),'2300000');result.checks.push('Current standalone file executes under its hash policy and calculates demo');
 }finally{await browser.close();await server.close()}
}catch(e){result.errors.push(e.stack)}
result.limitations.push('Pattern scans are heuristic and do not prove the absence of all secrets. Scope: active runtime source and public build, not private recovery logs or historical archives.','Public canonical URL, absolute og:url/og:image and hosting response headers require the actual P6 domain. Relative OG image works locally but social-platform previews are NOT AVAILABLE before publication.');
result.finishedAt=new Date().toISOString();result.passed=!result.errors.length;fs.writeFileSync('reports/qa/artifacts.json',JSON.stringify(result,null,2));console.log(JSON.stringify({passed:result.passed,checks:result.checks,files:result.files.filter(f=>f.file.endsWith('.html')||f.file.endsWith('.js')||f.file.endsWith('.css')),secretFindings:result.secretFindings,privateMarkerFindings:result.privateMarkerFindings,sourceScan:result.sourceScan,links:result.links,errors:result.errors},null,2));process.exitCode=result.passed?0:1;
