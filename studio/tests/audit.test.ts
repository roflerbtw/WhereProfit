import test from 'node:test';
import assert from 'node:assert/strict';
import { freshSession, DEMO, freshDetails, parseBackup, serializeSession } from '../src/application/session.ts';
import { trialInput } from '../src/application/growth.ts';
import { calculateFinancials } from '../../src/domain/index.ts';
function fixture(){
 const s=freshSession('dark');s.base=structuredClone(DEMO);s.hasBusiness=true;s.demo=true;
 s.active={currency:'RUB',runId:'audit-record',id:'price',baseline:structuredClone(DEMO),parameters:{driver:15000,budget:0,lostOrders:0},createdAt:'2026-12-12T18:00:00.000Z',details:freshDetails(),actual:null,demo:true};return s;
}
test('import rejects normalized non-existent timestamp dates',()=>{
 const s=fixture();s.active!.createdAt='2026-02-30T18:00:00.000Z';
 assert.throws(()=>parseBackup(serializeSession(s)));
 const raw=JSON.parse(serializeSession(freshSession('light')));raw.savedAt='2026-02-30T18:00:00.000Z';assert.throws(()=>parseBackup(JSON.stringify(raw)));
});
test('import validates calendar plan dates while keeping an empty draft valid',()=>{
 for(const d of ['2026-02-30','2026-13-01','1899-12-31','2101-01-01']){const s=fixture();s.active!.details.startDate=d;assert.throws(()=>parseBackup(serializeSession(s)),d);}
 for(const d of ['','2024-02-29','2026-12-13']){const s=fixture();s.active!.details.startDate=d;assert.equal(parseBackup(serializeSession(s)).active!.details.startDate,d);}
});
test('pending experiment cannot alias a completed history record',()=>{
 const s=fixture();const completed=structuredClone(s.active!);completed.actual=trialInput(completed.baseline,completed.id,completed.parameters);s.history=[completed];assert.throws(()=>parseBackup(serializeSession(s)));
});
test('financial identities match independently calculated integer totals for 2000 bounded cases',()=>{
 let seed=1234567;const rnd=(max:number)=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%max;};
 const round=(n:bigint,bps:number)=>(n*BigInt(bps)+5000n)/10000n;
 for(let i=0;i<2000;i++){
  const b={...structuredClone(DEMO),orders:rnd(500),capacity:null,averageCheckCents:rnd(100000),variableCostPerOrderCents:rnd(100000),fixedCostsCents:rnd(1000000),additionalFixedCostsCents:rnd(100000),experimentCostCents:rnd(100000),revenueFeeBps:rnd(10001),tax:{base:['none','revenue','positive-profit'][i%3] as 'none'|'revenue'|'positive-profit',rateBps:rnd(10001),minimumRevenueRateBps:0,fixedTaxCents:rnd(100000)}};
  if(b.tax.base==='none')b.tax.rateBps=0;
  if(b.tax.base==='positive-profit')b.tax.minimumRevenueRateBps=rnd(10001);
  const revenue=BigInt(b.orders)*BigInt(b.averageCheckCents),cost=BigInt(b.orders)*BigInt(b.variableCostPerOrderCents)+round(revenue,b.revenueFeeBps)+BigInt(b.fixedCostsCents+b.additionalFixedCostsCents+b.experimentCostCents),pre=revenue-cost;
  const tax=b.tax.base==='none'?0n:b.tax.base==='revenue'?round(revenue,b.tax.rateBps):[round(pre>0n?pre:0n,b.tax.rateBps),round(revenue,b.tax.minimumRevenueRateBps)].reduce((a,c)=>a>c?a:c);
  const expected=revenue-cost-tax-BigInt(b.tax.fixedTaxCents),r=calculateFinancials(b);assert.equal(r.ok,true);if(r.ok){assert.equal(BigInt(r.value.profitCents),expected);assert.equal(r.value.revenueCents-r.value.totalCostsCents,r.value.profitCents);}
 }
});
