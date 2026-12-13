import {toolEntry} from './qa-tools.mjs';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {serveProduction} from './audit-server.mjs';
import {freshSession,freshDetails,DEMO,serializeSession,parseBackup,STORAGE_KEY} from '../studio/src/application/session.ts';
import {DEMO_DRAFT,trialInput} from '../studio/src/application/growth.ts';
import {makePublicResult,shareFragment} from '../studio/src/application/public-result.ts';
import {calculateFinancials} from '../src/domain/index.ts';
const {chromium,firefox,webkit}=await import(pathToFileURL(toolEntry('playwright','index.mjs','WHEREPROFIT_PLAYWRIGHT_PATH')));
const out='reports/qa/browser';fs.mkdirSync(`${out}/screenshots`,{recursive:true});
const server=await serveProduction(),result={startedAt:new Date().toISOString(),browsers:[],checks:[],matrix:[],accessibility:[],inventory:[],resources:[],errors:[],externalRequests:[],consoleErrors:[],limitations:[]};
const report=()=>fs.writeFileSync(`${out}/results.json`,JSON.stringify(result,null,2));
async function check(name,fn){try{await fn();result.checks.push({name,passed:true});console.log('PASS '+name)}catch(e){result.checks.push({name,passed:false});result.errors.push({name,message:e.stack});console.log('FAIL '+name+': '+e.message)}report()}
function fixture(screen='flow',theme='dark',pending=false){
 const s=freshSession(theme);if(['start','inputs'].includes(screen)){s.screen=screen;return s;}
 s.base=structuredClone(DEMO);s.hasBusiness=true;s.demo=true;s.values={...DEMO_DRAFT};s.scenario=screen==='scenarios'?'price':'baseline';s.screen=screen;
 const r={runId:'audit-completed-1',id:'volume',baseline:structuredClone(DEMO),parameters:{driver:12,budget:300000,lostOrders:0},createdAt:'2026-12-13T04:00:00.000Z',details:{...freshDetails(),owner:'Анна · вымышленная студия',notes:'Проверяем дополнительную загрузку и расходы.'},actual:null,demo:true};
 if(!pending)r.actual={...trialInput(r.baseline,r.id,r.parameters),orders:148,additionalFixedCostsCents:100000};s.active=r;if(r.actual)s.history=[structuredClone(r)];return s;
}
async function ready(page,screen){await page.waitForFunction(s=>document.documentElement.dataset.screen===s,screen);await page.evaluate(()=>document.fonts.ready);}
async function seed(page,s){await page.goto(server.url);await page.evaluate(({key,raw})=>localStorage.setItem(key,raw),{key:STORAGE_KEY,raw:serializeSession(s)});await page.reload();await ready(page,s.screen);}
async function stored(page){return parseBackup(await page.evaluate(k=>localStorage.getItem(k),STORAGE_KEY));}
function observe(page){page.on('pageerror',e=>result.errors.push({type:'pageerror',message:e.message}));page.on('console',m=>{if(m.type()==='error')result.consoleErrors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).hostname!=='127.0.0.1')result.externalRequests.push(r.url())});}
const publicResult=makePublicResult(calculateFinancials(DEMO).value,0);
try{
for(const channel of ['chrome','msedge']){
 let browser;try{browser=await chromium.launch({channel,headless:true})}catch(e){result.browsers.push({channel,status:'NOT AVAILABLE',reason:e.message});continue}
 result.browsers.push({channel,status:'AVAILABLE',version:browser.version()});
 try{
 const context=await browser.newContext({reducedMotion:'reduce',viewport:{width:1440,height:1000}}),page=await context.newPage();observe(page);
 await check(`${channel}: pending plan replacement requires confirmation and cancellation preserves it`,async()=>{
  await seed(page,fixture('scenarios','dark',true));const before=await stored(page);
  await page.locator('.create-plan-button').click();
  const dialog=page.locator('.confirmation-dialog[open]');await dialog.waitFor();
  assert.equal(await dialog.getByRole('button',{name:'Отмена',exact:true}).evaluate(e=>e===document.activeElement),true);
  await page.keyboard.press('Escape');assert.equal((await stored(page)).active.runId,before.active.runId);
  await page.locator('.create-plan-button').click();await page.getByRole('button',{name:'Продолжить замену',exact:true}).click();await ready(page,'experiment');
  assert.notEqual((await stored(page)).active.runId,before.active.runId);
 });
 await check(`${channel}: switching to demo cannot silently discard entered private data`,async()=>{
  const s=fixture('inputs');s.drafts.baseline={periodDays:'30',orders:'17',capacity:'',averageCheckCents:'100',variableCostPerOrderCents:'0',fixedCostsCents:'0',additionalFixedCostsCents:'0',revenueFeeBps:'0',experimentCostCents:'0',taxRate:'0',fixedTax:'0'};
  await seed(page,s);await page.locator('.input-context .quiet-button').click();await page.locator('.confirmation-dialog[open]').waitFor();await page.getByRole('button',{name:'Отмена',exact:true}).click();assert.equal((await stored(page)).drafts.baseline.orders,'17');await page.reload();await ready(page,'inputs');assert.equal(await page.locator('[name=orders]').inputValue(),'17');
 });
 await check(`${channel}: history keeps two independent experiments after base replacement`,async()=>{
  const s=fixture('history');const second=structuredClone(s.history[0]);second.runId='audit-completed-2';second.baseline.fixedCostsCents+=10000;second.actual.fixedCostsCents+=10000;s.history.push(second);
  await seed(page,s);assert.equal(await page.locator('[data-history-id]').count(),2);
  await page.getByRole('button',{name:'Цифры',exact:true}).click();await ready(page,'inputs');await page.locator('[name=orders]').fill('130');await page.locator('button[type=submit]').click();
  if(await page.getByRole('button',{name:'Продолжить замену',exact:true}).isVisible())await page.getByRole('button',{name:'Продолжить замену',exact:true}).click();
  await ready(page,'flow');await page.reload();await ready(page,'flow');assert.equal((await stored(page)).history.length,2);assert.equal((await stored(page)).base.orders,130);
 });
 await check(`${channel}: notes stay literal text in history and printed report`,async()=>{
  const s=fixture('history');const attack='<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';s.active.details.notes=attack;s.history[0].details.notes=attack;
  await seed(page,s);await page.locator('.history-list summary').click();assert.match(await page.locator('.history-notes').innerText(),/onerror/);assert.equal(await page.locator('.history-notes img,.history-notes script').count(),0);assert.equal(await page.evaluate(()=>window.__xss),undefined);
  await page.getByRole('button',{name:'Печать / PDF',exact:true}).click();await ready(page,'print');assert.equal(await page.locator('.print-report img,.print-report script').count(),0);
 });
 await check(`${channel}: corrupt public URL stays isolated from private data`,async()=>{
  await seed(page,fixture());const raw=await page.evaluate(k=>localStorage.getItem(k),STORAGE_KEY);
  await page.goto(server.url+'#share='+btoa('{"format":"whereprofit-public","version":1,"shares":[100,0,0,0],"state":"<img src=x onerror=alert(1)>","change":null}'));
  await ready(page,'public');assert.match(await page.locator('h1').innerText(),/недоступна/);assert.equal(await page.evaluate(k=>localStorage.getItem(k),STORAGE_KEY),raw);assert.equal(await page.locator('main img').count(),0);
 });
 await check(`${channel}: unchanged actual profit is never described as improvement`,async()=>{
  const s=fixture('result');s.active.actual=structuredClone(DEMO);s.history=[structuredClone(s.active)];await seed(page,s);
  assert.match(await page.locator('.result-verdict h2').innerText(),/на уровне исходной базы/);
  assert.equal((await stored(page)).active.actual.orders,140);
 });
 await check(`${channel}: clipboard share is anonymized and retry/print controls work`,async()=>{
  await seed(page,fixture('data'));await context.grantPermissions(['clipboard-read','clipboard-write']);
  await page.getByRole('button',{name:'Скопировать обезличенную ссылку',exact:true}).click();
  const copied=await page.evaluate(()=>navigator.clipboard.readText());assert.ok(copied.startsWith(server.url+'#share='));assert.ok(!copied.includes('Анна'));
  await page.getByRole('button',{name:'Повторить сохранение',exact:true}).click();assert.match(await page.locator('.save-status').innerText(),/Сохранено/);
  await page.getByRole('button',{name:'Открыть отчёт для печати',exact:true}).click();await ready(page,'print');await page.evaluate(()=>{window.print=()=>{window.__printed=true}});await page.getByRole('button',{name:'Печать / Сохранить в PDF',exact:true}).click();assert.equal(await page.evaluate(()=>window.__printed),true);
 });
 await check(`${channel}: keyboard skip link and formula dialog return usable focus`,async()=>{
  await seed(page,fixture('flow'));await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.className),'skip-link');await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>document.activeElement.id),'main');
  await page.locator('.method-trigger').click();await page.locator('.method-dialog[open]').waitFor();await page.keyboard.press('Escape');assert.equal(await page.locator('.method-dialog[open]').count(),0);
 });
 await check(`${channel}: mobile headings keep word spacing when line breaks are hidden`,async()=>{
  await page.setViewportSize({width:390,height:844});await seed(page,fixture('inputs'));assert.match(await page.locator('.input-context h2').textContent(),/начинается с полной/);
  await seed(page,fixture('scenarios'));assert.match(await page.locator('.console-heading h2').textContent(),/гипотеза\. Понятный/);
  await page.setViewportSize({width:1440,height:1000});
 });
 for(const theme of ['dark','light'])for(const width of [320,390,768,1024,1440,2560,3840]){
  await page.setViewportSize({width,height:1000});
  for(const screen of ['start','inputs','flow','scenarios','experiment','actual','result','data','history','print','public']){
   if(screen==='public'){await page.goto(server.url+shareFragment(publicResult));await ready(page,'public');if((await page.locator('html').getAttribute('data-theme'))!==theme)await page.getByRole('button',{name:'Сменить тему',exact:true}).click();}
   else await seed(page,fixture(screen,theme));
   const info=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,small:[...document.querySelectorAll('button,input,summary')].filter(n=>n.getClientRects().length&&!n.disabled).map(n=>({label:n.getAttribute('aria-label')||n.textContent,width:n.getBoundingClientRect().width,height:n.getBoundingClientRect().height})).filter(n=>n.width<43.5||n.height<43.5)}));
   const passed=info.scrollWidth<=width&&!info.small.length;result.matrix.push({channel,theme,width,screen,passed,...info});if(!passed)result.errors.push({type:'layout',channel,theme,width,screen,...info});
   if(width===1440&&theme==='dark')result.inventory.push({channel,screen,controls:await page.locator('button,input,textarea,summary,a').evaluateAll(nodes=>nodes.filter(n=>n.getClientRects().length).map(n=>({tag:n.tagName,name:n.getAttribute('aria-label')||n.getAttribute('name')||n.textContent,disabled:n.disabled??false})))});
   if([390,1440].includes(width)){
    const name=`${channel}-${theme}-${screen}-${width}`;await page.screenshot({path:`${out}/screenshots/${name}.png`,fullPage:true,animations:'disabled'});
    await page.evaluate(fs.readFileSync(toolEntry("axe-core", "axe.min.js", "WHEREPROFIT_AXE_PATH"),'utf8'));
    const violations=await page.evaluate(async()=>{const r=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return r.violations.map(v=>({id:v.id,impact:v.impact,targets:v.nodes.map(n=>n.target)}))});result.accessibility.push({name,violations});if(violations.length)result.errors.push({name,violations});
   }
  }
 }
 await context.close();
 const touch=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:390,height:844},reducedMotion:'reduce'}),tp=await touch.newPage();observe(tp);
 await check(`${channel}: browser touch emulation permits primary path and theme toggle`,async()=>{await tp.goto(server.url);await ready(tp,'start');await tp.getByRole('button',{name:'Посмотреть демо',exact:true}).tap();await ready(tp,'flow');const t=await tp.locator('html').getAttribute('data-theme');await tp.locator('.header-tools .icon-button').first().tap();assert.notEqual(await tp.locator('html').getAttribute('data-theme'),t);await tp.getByRole('button',{name:'Сравнить гипотезы',exact:true}).tap();await ready(tp,'scenarios');});await touch.close();
 if(channel==='chrome'){
  const memoryContext=await browser.newContext({reducedMotion:'reduce'}),mp=await memoryContext.newPage();observe(mp);await seed(mp,fixture('flow'));
  const cdp=await memoryContext.newCDPSession(mp);await cdp.send('Performance.enable');const samples=[];
  for(let i=0;i<=40;i++){
   if(i%10===0){await cdp.send('HeapProfiler.collectGarbage');const metrics=(await cdp.send('Performance.getMetrics')).metrics;const dom=await cdp.send('Memory.getDOMCounters');samples.push({cycles:i,heapBytes:metrics.find(m=>m.name==='JSHeapUsedSize').value,...dom});}
   if(i<40){await mp.getByRole('button',{name:'Данные и экспорт',exact:true}).click();await ready(mp,'data');await mp.getByRole('button',{name:'История (1)',exact:true}).click();await ready(mp,'history');await mp.getByRole('button',{name:'Диагностика',exact:true}).click();await ready(mp,'flow');}
  }
  const task=async()=>(await cdp.send('Performance.getMetrics')).metrics.find(m=>m.name==='TaskDuration').value;const start=await task();await mp.waitForTimeout(3000);const idleTaskSeconds=(await task())-start;
  const resource={method:'Chrome CDP, forced GC after 0/10/20/30/40 route cycles; renderer main thread only',samples,idleDurationSeconds:3,idleTaskSeconds,heapGrowthBytes:samples.at(-1).heapBytes-samples[1].heapBytes,withinBound:samples.at(-1).heapBytes-samples[1].heapBytes<5*1024*1024};result.resources.push(resource);if(!resource.withinBound)result.errors.push({type:'memory-growth',resource});await memoryContext.close();
 }
 }finally{await browser.close()}
}
for(const [name,type] of [['Firefox',firefox],['WebKit (not Safari)',webkit]]){try{const b=await type.launch({headless:true});result.browsers.push({channel:name,status:'AVAILABLE',version:b.version(),note:'Engine availability only; Safari application is separate'});await b.close()}catch(e){result.browsers.push({channel:name,status:'NOT AVAILABLE',reason:e.message.slice(0,350)})}}
result.limitations.push('Touch tests use browser emulation; physical phones/tablets and real Safari are NOT AVAILABLE.','Field Core Web Vitals require a published URL and real traffic; these are lab checks.','Forced GC and 40 cycles detect bounded retained growth here; they cannot prove absence of all memory leaks.');
}catch(e){result.errors.push({type:'runner',message:e.stack})}finally{await server.close()}
result.finishedAt=new Date().toISOString();result.passed=!result.errors.length&&!result.consoleErrors.length&&!result.externalRequests.length;report();console.log(JSON.stringify({passed:result.passed,checks:result.checks.length,matrix:result.matrix.length,axe:result.accessibility.length,resources:result.resources,errors:result.errors,consoleErrors:result.consoleErrors,externalRequests:result.externalRequests},null,2));process.exitCode=result.passed?0:1;
