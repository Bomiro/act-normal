import {createRequire} from 'module';import fs from 'fs';import os from 'os';import path from 'path';
const req=createRequire('/home/hatch/workspace/avatar-fight/package.json');
let chromium;try{({chromium}=req('playwright-core'))}catch(e){({chromium}=req('/home/hatch/workspace/avatar-fight/node_modules/playwright-core'))}
const exe=fs.readdirSync(path.join(os.homedir(),'.cache/ms-playwright')).filter(d=>d.startsWith('chromium_headless_shell')).sort().pop();
const exePath=path.join(os.homedir(),'.cache/ms-playwright',exe,'chrome-headless-shell-linux64','chrome-headless-shell');
const browser=await chromium.launch({executablePath:exePath,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const base=process.env.GAME_URL||'http://localhost:8091/';
fs.mkdirSync('shots',{recursive:true});
const errors=[];
async function page(w,h){
  const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:0.72});
  const p=await ctx.newPage();
  p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log('[page error]',m.text().slice(0,300))}});
  p.on('pageerror',e=>{errors.push(String(e));console.log('[pageerror]',String(e).slice(0,300))});
  await p.addInitScript(()=>{localStorage.setItem('an_mqtt','ws://localhost:8883');
    localStorage.setItem('an_settings',JSON.stringify({quality:'perf',name:'أمين'}))});
  await p.goto(base,{waitUntil:'commit',timeout:60000});
  await p.waitForFunction(()=>window.__AN&&window.__AN.ready,{timeout:20000});
  return p;
}
const A=await page(1280,800);
await A.waitForTimeout(2600);
await A.screenshot({timeout:90000,path:'shots/01-menu.png'});
console.log('net:',await A.evaluate(()=>window.__AN.net()));
// western gameplay, good vantage on main street
await A.evaluate(()=>{window.__AN.start('western');window.__AN.teleport(-16,1.5);window.__AN.setCamYaw(2.25)});
await A.waitForTimeout(4200);
await A.screenshot({timeout:90000,path:'shots/02-western.png'});
console.log('western state:',JSON.stringify(await A.evaluate(()=>window.__AN.state())));
await A.evaluate(()=>{window.__AN.teleport(8,-2);window.__AN.setCamYaw(0.7)});
await A.waitForTimeout(2600);
await A.screenshot({timeout:90000,path:'shots/03-western2.png'});
// office
await A.evaluate(()=>{window.__AN.start('office');window.__AN.teleport(-4,9);window.__AN.setCamYaw(2.9)});
await A.waitForTimeout(4200);
await A.screenshot({timeout:90000,path:'shots/04-office.png'});
await A.evaluate(()=>{window.__AN.teleport(24,-8);window.__AN.setCamYaw(-0.6)});
await A.waitForTimeout(2400);
await A.screenshot({timeout:90000,path:'shots/05-office-meeting.png'});
// souk
await A.evaluate(()=>{window.__AN.start('souk');window.__AN.teleport(-11,7);window.__AN.setCamYaw(2.5)});
await A.waitForTimeout(4200);
await A.screenshot({timeout:90000,path:'shots/06-souk.png'});
await A.evaluate(()=>{window.__AN.teleport(9,-7);window.__AN.setCamYaw(-2.2)});
await A.waitForTimeout(2400);
await A.screenshot({timeout:90000,path:'shots/07-souk2.png'});
// phone portrait menu + gameplay, landscape gameplay
const M=await page(412,915);
await M.waitForTimeout(2200);
await M.screenshot({timeout:90000,path:'shots/08-menu-mobile.png'});
await M.evaluate(()=>{window.__AN.start('western');window.__AN.teleport(-10,0);window.__AN.setCamYaw(2.4)});
await M.waitForTimeout(3800);
await M.screenshot({timeout:90000,path:'shots/09-game-portrait.png'});
const L=await page(915,412);
await L.evaluate(()=>{window.__AN.start('souk');window.__AN.teleport(-9,6);window.__AN.setCamYaw(2.6)});
await L.waitForTimeout(3800);
await L.screenshot({timeout:90000,path:'shots/10-game-landscape.png'});
console.log('ERRORS:',errors.length,errors.slice(0,5));
await browser.close();console.log('SHOTS DONE');
