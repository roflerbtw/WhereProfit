import fs from 'node:fs';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { freshSession, serializeSession, DEMO, STORAGE_KEY, freshDetails } from '../studio/src/application/session.ts';
import { trialInput } from '../studio/src/application/growth.ts';
import { toolEntry } from './qa-tools.mjs';
const {chromium}=await import(pathToFileURL(toolEntry('playwright','index.mjs','WHEREPROFIT_PLAYWRIGHT_PATH')));
const target=process.argv[2] || 'http://127.0.0.1:4183/';
const out='reports/p627-refinements'; fs.mkdirSync(out,{recursive:true});
const report={startedAt:new Date().toISOString(),target,checks:[],errors:[]};
const browser=await chromium.launch({channel:'chrome',headless:true});
const ready=(p,s)=>p.waitForFunction(x=>document.documentElement.dataset.screen===x,s);
async function layout(p,label){
 const sizes=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,overflow:Array.from(document.querySelectorAll('body *')).filter(e=>e.getBoundingClientRect().right>innerWidth+1).map(e=>({tag:e.tagName,class:String(e.className),text:e.textContent.slice(0,40),right:e.getBoundingClientRect().right})).slice(0,16)}));
 if(sizes.scroll>sizes.width+1) fs.writeFileSync(out+'/overflow.json',JSON.stringify({label,...sizes},null,2));
 assert.ok(sizes.scroll<=sizes.width+1,label+' horizontal overflow');report.checks.push(label);
}
const codes=['RUB','USD','EUR','KZT','CNY','BYN'];
try {
 for(const code of codes){
  const c=await browser.newContext({viewport:{width:1920,height:1080},reducedMotion:'reduce'});const p=await c.newPage();
  p.on('pageerror',e=>report.errors.push(e.message));
  await p.goto(target);await ready(p,'start');
  assert.equal(await p.getByRole('button',{name:'Попробовать на примере',exact:true}).count(),1);
  assert.equal(await p.locator('.motion-button').count(),0);
  await p.getByRole('button',{name:'Понятно, продолжить',exact:true}).click();
  await p.getByRole('combobox',{name:'Валюта расчётов'}).selectOption(code);
  if(code==='RUB')await p.getByRole('button',{name:'Начать с моих цифр',exact:true}).click();
  await ready(p,'inputs');
  for(const [name,value] of Object.entries({orders:'10',averageCheckCents:'100.25',variableCostPerOrderCents:'20',fixedCostsCents:'100'}))await p.locator(`[name="${name}"]`).fill(value);
  await p.getByRole('button',{name:'Получить диагностику',exact:true}).click();await ready(p,'flow');
  assert.equal(await p.locator('dialog[open]').count(),0,'no confirmation on first submit');
  assert.equal(await p.locator('.hero-result .money-number').getAttribute('data-value'),'70250');
  assert.equal(await p.getByRole('combobox').inputValue(),code);
  await layout(p,code+' Full HD diagnosis');
  await p.locator('.app-header nav button').nth(0).click();await ready(p,'inputs');
  await p.getByRole('button',{name:'Попробовать на примере',exact:true}).click();
  await p.getByRole('button',{name:'Заменить',exact:true}).click();await ready(p,'flow');
  await p.locator('.app-header nav button').nth(3).click();await ready(p,'scenarios');
  await p.locator('#assumption').fill('150');await p.locator('.create-plan-button').click();await ready(p,'experiment');
  await p.getByRole('button',{name:'Показать вымышленные факты демо',exact:true}).click();await ready(p,'result');
  await p.reload();await ready(p,'result');
  const saved=JSON.parse(await p.evaluate(key=>localStorage.getItem(key),STORAGE_KEY));
  assert.equal(saved.version,2);assert.equal(saved.session.currency,code);assert.equal(saved.session.history[0].currency,code);assert.equal(saved.session.active.currency,code);
  await p.getByRole('button',{name:'История (1)',exact:true}).click();await ready(p,'history');
  assert.match(await p.locator('.history-list').innerText(),new RegExp(code));
  await p.getByRole('button',{name:'Печать / PDF',exact:true}).click();await ready(p,'print');
  assert.ok((await p.locator('caption').innerText()).includes(code));
  if(code==='USD'){
    await p.pdf({path:out+'/USD-report.pdf',format:'A4'});
    await p.getByRole('button',{name:'Данные и экспорт',exact:true}).click();await ready(p,'data');
    const [download]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'Экспортировать все данные',exact:true}).click()]);
    const exported=JSON.parse(fs.readFileSync(await download.path(),'utf8'));assert.equal(exported.session.currency,'USD');assert.equal(exported.session.history[0].currency,'USD');
    await p.locator('.file-picker').setInputFiles({name:'usd.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(exported))});
    await p.getByRole('button',{name:'Заменить данные',exact:true}).click();assert.equal(await p.getByRole('combobox').inputValue(),'USD');
    const mixed=structuredClone(exported);mixed.session.currency='EUR';
    await p.locator('.file-picker').setInputFiles({name:'mixed.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(mixed))});
    assert.ok((await p.locator('.transfer-notice').innerText()).includes('Некорректные данные'));assert.equal(await p.getByRole('combobox').inputValue(),'USD');
    report.checks.push('downloaded JSON and import preserve USD; mixed-currency import rejected; USD PDF generated');
    await p.getByRole('combobox').selectOption('EUR');await p.getByRole('button',{name:'Отмена',exact:true}).click();assert.equal(await p.getByRole('combobox').inputValue(),'USD');
    await p.getByRole('combobox').selectOption('EUR');await p.getByRole('button',{name:'Начать новый расчёт',exact:true}).click();await ready(p,'inputs');
    await p.getByRole('button',{name:'История (1)',exact:true}).click();await ready(p,'history');
    assert.ok((await p.locator('.history-list').innerText()).includes('USD'));
    await p.getByRole('button',{name:'Открыть результат',exact:true}).click();await p.getByRole('button',{name:'Открыть эксперимент',exact:true}).click();await ready(p,'result');assert.equal(await p.getByRole('combobox').inputValue(),'USD');
    report.checks.push('currency change cancels safely; confirmed change preserves history; history restores original currency');
  }
  report.checks.push(code+' first submit, cents, scenario, plan, actual, reload, history and print');await c.close();
 }
 const old=freshSession('dark');old.hasBusiness=true;old.demo=true;old.base=structuredClone(DEMO);old.screen='experiment';
 old.active={currency:'RUB',runId:'legacy-test',id:'price',baseline:structuredClone(DEMO),parameters:{driver:15000,budget:0,lostOrders:0},createdAt:'2026-12-14T08:00:00.000Z',details:freshDetails(),actual:null,demo:true};
 const legacy=JSON.parse(serializeSession(old));legacy.version=1;delete legacy.session.currency;delete legacy.session.active.currency;
 const c=await browser.newContext({viewport:{width:1920,height:1080},reducedMotion:'reduce'});
 await c.addInitScript(({key,value})=>{if(!localStorage.getItem(key))localStorage.setItem(key,value)}, {key:STORAGE_KEY,value:JSON.stringify(legacy)});
 const p=await c.newPage();await p.goto(target);await ready(p,'experiment');assert.equal(await p.getByRole('combobox').inputValue(),'RUB');
 await p.getByRole('button',{name:'Понятно, продолжить',exact:true}).click();
 assert.equal(await p.locator('.save-blocked').count(),0);report.checks.push('real browser restores legacy v1 plan as RUB');
 for(const theme of ['dark','light']){
  if(await p.evaluate(()=>document.documentElement.dataset.theme)!==theme)await p.getByRole('button',{name:theme==='dark'?'Включить тёмную тему':'Включить светлую тему',exact:true}).click();
  for(const width of [1920,390,320]){
   await p.setViewportSize({width,height:width===1920?1080:844});
   for(const [nav,screen] of [[0,'inputs'],[1,'flow'],[2,'scenarios'],[3,'experiment']]){
    await p.locator('.app-header nav button').nth(nav).click();await ready(p,screen);await layout(p,`${theme} ${width}px ${screen}`);
   }
   await p.getByRole('button',{name:'Как считаем',exact:true}).click();assert.ok(await p.locator('.method-dialog:not(.confirmation-dialog)').evaluate(e=>e.open));
   await p.getByRole('button',{name:'Закрыть окно «Как считаем»',exact:true}).click();assert.equal(await p.locator('.method-dialog[open]').count(),0);
   assert.equal(await p.getByRole('button',{name:'Как считаем',exact:true}).evaluate(e=>getComputedStyle(e).outlineStyle),'none');
   await p.getByRole('button',{name:'Как считаем',exact:true}).click();await p.keyboard.press('Escape');assert.equal(await p.locator('.method-dialog[open]').count(),0);
   await p.getByRole('button',{name:'Как считаем',exact:true}).click();await p.mouse.click(2,2);assert.equal(await p.locator('.method-dialog[open]').count(),0);
   await p.screenshot({path:`${out}/${theme}-${width}.png`,fullPage:true});
  }
 }
 await p.keyboard.press('Tab');assert.ok(await p.locator(':focus-visible').count());report.checks.push('modal cross, backdrop, Escape, mouse focus and keyboard focus-visible in both themes');
 await c.close();
 const offline=await browser.newContext({reducedMotion:'reduce'});let requests=0;await offline.route(/^https?:/,r=>{requests++;return r.abort()});
 const op=await offline.newPage();await op.goto(pathToFileURL(process.cwd()+'/WhereProfit-App.html').href);await ready(op,'start');await op.getByRole('button',{name:'Понятно, продолжить',exact:true}).click();await op.getByRole('button',{name:'Попробовать на примере',exact:true}).click();await ready(op,'flow');assert.equal(requests,0);await offline.close();report.checks.push('standalone new HTML boots demo with all HTTP blocked');
 assert.deepEqual(report.errors,[]);report.passed=true;
} catch(e){report.passed=false;report.error=String(e);process.exitCode=1;}
finally {await browser.close();report.finishedAt=new Date().toISOString();fs.writeFileSync(out+'/browser-results.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}
