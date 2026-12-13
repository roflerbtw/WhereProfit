import {toolEntry} from './qa-tools.mjs';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {serveProduction} from './audit-server.mjs';
const {chromium}=await import(pathToFileURL(toolEntry('playwright','index.mjs','WHEREPROFIT_PLAYWRIGHT_PATH')));
const server=await serveProduction(5188),browser=await chromium.launch({channel:'chrome',headless:true});
const result={startedAt:new Date().toISOString(),checks:[],errors:[]};
async function check(name,fn){try{await fn();result.checks.push({name,passed:true})}catch(e){result.checks.push({name,passed:false});result.errors.push(e.stack)}}
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'no-preference'});page.on('pageerror',e=>result.errors.push(e.message));
 await page.goto(server.url);await page.waitForFunction(()=>document.documentElement.dataset.screen==='start');
 await check('formula submit-dialog button and footer entry close correctly under CSP',async()=>{
  await page.locator('.method-trigger').click();await page.getByRole('button',{name:'Понятно',exact:true}).click();assert.equal(await page.locator('dialog[open]').count(),0);
  await page.locator('.app-footer button').click();await page.keyboard.press('Escape');assert.equal(await page.locator('dialog[open]').count(),0);
 });
 await page.getByRole('button',{name:'Посмотреть демо',exact:true}).click();await page.waitForFunction(()=>document.documentElement.dataset.screen==='flow');
 await check('all four money category buttons select their corresponding explanation',async()=>{
  const buttons=page.getByRole('group',{name:'Статьи денежного потока',exact:true}).getByRole('button');assert.equal(await buttons.count(),4);
  for(let i=0;i<4;i++){await buttons.nth(i).click();assert.equal(await buttons.nth(i).getAttribute('aria-pressed'),'true');}
 });
 await check('manual motion switch and reduced-motion override respond',async()=>{
  await page.locator('.motion-button').click();assert.equal(await page.locator('html').getAttribute('data-motion'),'off');await page.locator('.motion-button').click();assert.equal(await page.locator('html').getAttribute('data-motion'),'on');await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>document.documentElement.dataset.motion==='off');assert.equal(await page.locator('.motion-button').isDisabled(),true);
 });
 await check('print return and empty history primary action navigate correctly',async()=>{
  await page.getByRole('button',{name:'Печать / PDF',exact:true}).click();await page.getByRole('button',{name:'Вернуться к данным',exact:true}).click();await page.waitForFunction(()=>document.documentElement.dataset.screen==='data');
  await page.getByRole('button',{name:'История (0)',exact:true}).click();await page.getByRole('button',{name:'Перейти к диагностике',exact:true}).click();await page.waitForFunction(()=>document.documentElement.dataset.screen==='flow');
 });
}finally{await browser.close();await server.close()}
result.finishedAt=new Date().toISOString();result.passed=!result.errors.length;fs.writeFileSync('reports/qa/controls.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));process.exitCode=result.passed?0:1;
