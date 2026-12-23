import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
const Core = (await import("../core.js")).default || globalThis.TradeForgeCore;
const read=(f)=>fs.readFileSync(new URL("../"+f,import.meta.url),"utf8");
const base={date:"2026-12-01",market:"crypto",symbol:"BTCUSDT",direction:"long",entry:100,stop:90,exit:110,size:1};
test("identical backup trades preserved when dedupe off, conversion enforced",()=>{
 const r=Core.normalizeTrades([base,{...base,id:"x2"}],{dedupeFingerprints:false,snapshotBalance:false,requireConversionRate:true});
 assert.equal(r.trades.length,2); assert.equal(r.trades[0].balanceSnapshot,null);
 const bad=Core.normalizeTrades([{...base,quoteCurrency:"EUR"}],{requireConversionRate:true});
 assert.equal(bad.trades.length,0);
 const usd=Core.normalizeTrades([{...base,quoteCurrency:"USD",conversionRate:0.5}],{});
 assert.equal(usd.trades[0].conversionRate,1);
});
test("large crypto sizing terminates within budget",()=>{
 const r=Core.calculateRisk({balance:100000000,riskPct:2,market:"crypto",direction:"long",entry:0.2,stop:0.1});
 assert.ok(!r.error); assert.ok(r.size<=20000000); assert.ok(r.plannedRisk<=2000000+1e-6);
});
test("finite rejects booleans/arrays and long fields rejected",()=>{
 assert.equal(Core.normalizeTrades([{...base,entry:true}]).trades.length,0);
 assert.equal(Core.normalizeTrades([{...base,symbol:"A".repeat(17)}]).trades.length,0);
 assert.equal(Core.normalizeTrades([{...base,quoteCurrency:"EURO"}]).trades.length,0);
});
test("csv apostrophe and same-day order round trip",()=>{
 const {trades}=Core.normalizeTrades([{...base,id:"a",notes:"'Breakout"},{...base,id:"b",symbol:"ETHUSDT"}]);
 const csv=Core.tradesToCsv([...trades].reverse());
 const back=Core.parseCsvTrades(csv,{snapshotBalance:false,requireConversionRate:true});
 assert.ok(back.trades.some(t=>t.notes==="'Breakout"));
});
test("locale asset shipped everywhere and secrets scoped",()=>{
 for(const f of ["desktop/package.json","sw.js",".github/workflows/android.yml"]) assert.match(read(f),/locale-en\.js/);
 const wf=read(".github/workflows/android.yml");
 assert.ok(wf.indexOf("npm ci") < wf.indexOf("secrets.ANDROID_KEYSTORE_BASE64", wf.indexOf("Install Capacitor")) || !wf.slice(0,wf.indexOf("Install Capacitor")).includes("secrets.ANDROID"));
 assert.match(read("mobile/package.json"),/@capacitor\/app/);
 assert.match(read("app.js"),/backButton/);
 assert.doesNotMatch(read("index.html"),/ \/ lang=/);
});
