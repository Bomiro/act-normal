import {createRequire} from 'module';import fs from 'fs';import os from 'os';import path from 'path';
const req=createRequire('/home/hatch/workspace/avatar-fight/package.json');
const {chromium}=req('playwright-core');
const exe=fs.readdirSync(path.join(os.homedir(),'.cache/ms-playwright')).filter(d=>d.startsWith('chromium_headless_shell')).sort().pop();
const browser=await chromium.launch({executablePath:path.join(os.homedir(),'.cache/ms-playwright',exe,'chrome-headless-shell-linux64','chrome-headless-shell'),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const base=process.env.GAME_URL||'http://localhost:8091/';
let fails=0;const ok=(n,c,extra='')=>{console.log((c?'PASS ':'FAIL ')+n+(extra?' '+extra:''));if(!c)fails++};
async function page(name){
  const ctx=await browser.newContext({viewport:{width:1000,height:640},deviceScaleFactor:0.72});
  const p=await ctx.newPage();
  p.on('pageerror',e=>console.log('[pageerror]',String(e).slice(0,240)));
  await p.addInitScript(n=>{localStorage.setItem('an_mqtt','ws://localhost:8883');
    localStorage.setItem('an_settings',JSON.stringify({quality:'perf',name:n,map:'western',aiFill:true}))},name);
  await p.goto(base,{waitUntil:'commit',timeout:60000});
  await p.waitForFunction(()=>window.__AN&&window.__AN.ready,{timeout:30000});
  return p;
}
const A=await page('أمين'),B=await page('ضيف');
for(let i=0;i<30;i++){
  const ca=await A.evaluate(()=>window.__AN.net().connected);
  const cb=await B.evaluate(()=>window.__AN.net().connected);
  if(ca&&cb)break;
  await A.waitForTimeout(1000);
}
ok('both connected to broker',await A.evaluate(()=>window.__AN.net().connected)&&
  await B.evaluate(()=>window.__AN.net().connected));

await A.evaluate(()=>window.__AN.createRoom());
await A.waitForTimeout(2500);
ok('A created public room',await A.evaluate(()=>!!window.__AN.net().room));

let seen=false;
for(let i=0;i<20;i++){seen=await B.evaluate(()=>window.__AN.net().rooms>=1);if(seen)break;await B.waitForTimeout(700)}
ok('B sees room in public list (no code)',seen);

const joined=await B.evaluate(()=>window.__AN.joinFirst());
ok('B one-click join',joined);
await B.waitForTimeout(2500);
let members=false;
for(let i=0;i<15;i++){members=await A.evaluate(()=>window.__AN.net().members>=1);if(members)break;await A.waitForTimeout(700)}
ok('A sees B in lobby',members);

await B.evaluate(()=>window.__AN.readyUp());
await A.waitForTimeout(1800);
await A.evaluate(()=>window.__AN.startRoom());
await A.waitForTimeout(3000);await B.waitForTimeout(1000);
const stA=await A.evaluate(()=>window.__AN.state());
const stB=await B.evaluate(()=>window.__AN.state());
ok('A in online round',stA.mode==='playing',stA.mode);
ok('B in online round',stB.mode==='playing',stB.mode);
ok('A sees remote + AI fill (6 hidden)',stA.ents.length===6,JSON.stringify(stA.ents.map(e=>e.kind)));
ok('B sees remote + AI fill (6 hidden)',stB.ents.length===6,JSON.stringify(stB.ents.map(e=>e.kind)));

// position sync A -> B
await A.evaluate(()=>window.__AN.teleport(20,2));
let synced=false;
for(let i=0;i<16;i++){
  const rp=await B.evaluate(()=>{const e=window.__AN.state().ents.find(e=>e.kind==='remote');
    return e?{x:e.x,z:e.z}:null});
  if(rp&&Math.hypot(rp.x-20,rp.z-2)<3.5){synced=true;break}
  await B.waitForTimeout(700);
}
ok('B sees A position sync',synced);

// steal event sync: B steals, A sees item gone / B score
const itemsBefore=await A.evaluate(()=>window.__AN.state().itemsActive);
await B.evaluate(()=>window.__AN.stealNearest());
await B.waitForTimeout(600);
let stealSynced=false;
for(let i=0;i<12;i++){
  const ia=await A.evaluate(()=>window.__AN.state().itemsActive);
  if(ia<itemsBefore){stealSynced=true;break}
  await A.waitForTimeout(600);
}
ok('steal event syncs to A',stealSynced,`items ${itemsBefore} -> fewer`);
// silent steal online: A's client must play NO steal sound for B's steal
const aAudio=await A.evaluate(()=>window.__AN.audioStats());
ok('online steal is silent on other client',
  aAudio.stealWorld===0&&aAudio.stealPrivate===0,JSON.stringify(aAudio));

await browser.close();
console.log(fails?`E2E FAILED ${fails}`:'E2E ALL PASS');
process.exit(fails?1:0);
