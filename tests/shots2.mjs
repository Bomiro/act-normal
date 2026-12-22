import {createRequire} from 'module';import fs from 'fs';import os from 'os';import path from 'path';
const req=createRequire('/home/hatch/workspace/avatar-fight/package.json');
const {chromium}=req('playwright-core');
const exe=fs.readdirSync(path.join(os.homedir(),'.cache/ms-playwright')).filter(d=>d.startsWith('chromium_headless_shell')).sort().pop();
const browser=await chromium.launch({executablePath:path.join(os.homedir(),'.cache/ms-playwright',exe,'chrome-headless-shell-linux64','chrome-headless-shell'),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const base=process.env.GAME_URL||'http://localhost:8091/';
async function page(w,h){
  const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:0.72});
  const p=await ctx.newPage();
  p.on('pageerror',e=>console.log('[pageerror]',String(e).slice(0,200)));
  await p.addInitScript(()=>{localStorage.setItem('an_mqtt','ws://localhost:8883');
    localStorage.setItem('an_settings',JSON.stringify({quality:'perf',name:'أمين'}))});
  await p.goto(base,{waitUntil:'commit',timeout:60000});
  await p.waitForFunction(()=>window.__AN&&window.__AN.ready,{timeout:30000});
  return p;
}
const A=await page(1280,800);
await A.evaluate(()=>{window.__AN.start('western');window.__AN.teleport(-14,2);window.__AN.setCamYaw(2.35)});
await A.waitForTimeout(5000);
await A.screenshot({timeout:90000,path:'shots/11-western-polished.png'});
console.log('drawCalls western:',await A.evaluate(()=>window.__AN.drawCalls()));
await A.evaluate(()=>{window.__AN.start('souk');window.__AN.teleport(-10,7);window.__AN.setCamYaw(2.55)});
await A.waitForTimeout(5000);
await A.screenshot({timeout:90000,path:'shots/12-souk-polished.png'});
console.log('drawCalls souk:',await A.evaluate(()=>window.__AN.drawCalls()));
await A.close();
const L=await page(915,412);
await L.evaluate(()=>{window.__AN.start('office');window.__AN.teleport(-8,9);window.__AN.setCamYaw(2.95)});
await L.waitForTimeout(5000);
await L.screenshot({timeout:90000,path:'shots/10-game-landscape.png'});
const M=await page(412,915);
await M.evaluate(()=>{window.__AN.start('western');window.__AN.teleport(-10,0);window.__AN.setCamYaw(2.4)});
await M.waitForTimeout(5000);
await M.screenshot({timeout:90000,path:'shots/13-game-portrait.png'});
await browser.close();console.log('SHOTS2 DONE');
