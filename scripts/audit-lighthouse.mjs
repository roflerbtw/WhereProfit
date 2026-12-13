import {toolEntry} from './qa-tools.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {serveProduction} from './audit-server.mjs';
const {default:lighthouse}=await import(pathToFileURL(toolEntry('lighthouse','core/index.js','WHEREPROFIT_LIGHTHOUSE_PATH')));
const {default:puppeteer}=await import(pathToFileURL(toolEntry('puppeteer-core','lib/puppeteer/puppeteer-core.js','WHEREPROFIT_PUPPETEER_PATH')));
const {chromium}=await import(pathToFileURL(toolEntry('playwright','index.mjs','WHEREPROFIT_PLAYWRIGHT_PATH')));
const out='reports/qa/lighthouse';fs.mkdirSync(out,{recursive:true});
const server=await serveProduction(5186),summary=[];
let chrome,launcher;
try{
 launcher=await chromium.launch({channel:'chrome',headless:true,args:['--remote-debugging-port=9228']});
 chrome=await puppeteer.connect({browserURL:'http://127.0.0.1:9228',protocolTimeout:15000});
 const page=await chrome.newPage();
 for(const formFactor of ['desktop','mobile'])for(let run=1;run<=3;run++){
  const config={extends:'lighthouse:default',settings:formFactor==='desktop'?{formFactor:'desktop',screenEmulation:{mobile:false,width:1440,height:1000,deviceScaleFactor:1,disabled:false},throttling:{rttMs:40,throughputKbps:10240,cpuSlowdownMultiplier:1}}:{}};
  const r=await lighthouse(server.url,{output:'html',logLevel:'error',onlyCategories:['performance','accessibility','best-practices','seo']},config,page);
  fs.writeFileSync(`${out}/${formFactor}-${run}.json`,JSON.stringify(r.lhr,null,2));
  fs.writeFileSync(`${out}/${formFactor}-${run}.html`,r.report);
  const record={formFactor,run,fetchTime:r.lhr.fetchTime,categories:Object.fromEntries(Object.entries(r.lhr.categories).map(([k,v])=>[k,v.score])),metrics:Object.fromEntries(['first-contentful-paint','largest-contentful-paint','total-blocking-time','cumulative-layout-shift','speed-index','interactive'].map(k=>[k,r.lhr.audits[k]?.numericValue??null])),failedAudits:Object.values(r.lhr.audits).filter(a=>a.score!==null&&a.score<1).map(a=>({id:a.id,score:a.score,title:a.title,description:a.description})),runtimeError:r.lhr.runtimeError??null};
  summary.push(record);fs.writeFileSync(`${out}/summary.json`,JSON.stringify(summary,null,2));console.log(JSON.stringify({formFactor,run,categories:record.categories,metrics:record.metrics,runtimeError:record.runtimeError}));
 }
}finally{await chrome?.disconnect();await launcher?.close();await server.close()}
