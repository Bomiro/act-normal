// Round 2026-12-23: correct spatial audio + NO whistle direction mark,
// silent stealing, button layout editor persistence.
import {createRequire} from 'module';import fs from 'fs';import os from 'os';import path from 'path';
const req=createRequire('/home/hatch/workspace/avatar-fight/package.json');
const {chromium}=req('playwright-core');
const exe=fs.readdirSync(path.join(os.homedir(),'.cache/ms-playwright'))
  .filter(d=>d.startsWith('chromium_headless_shell')).sort().pop();
const browser=await chromium.launch({
  executablePath:path.join(os.homedir(),'.cache/ms-playwright',exe,
    'chrome-headless-shell-linux64','chrome-headless-shell'),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox',
    '--autoplay-policy=no-user-gesture-required']});
const base=process.env.GAME_URL||'http://localhost:8091/';
let fails=0;const ok=(n,c,extra='')=>{
  console.log((c?'PASS ':'FAIL ')+n+(extra?' '+extra:''));if(!c)fails++};
const ctx=await browser.newContext({viewport:{width:915,height:412}});
const p=await ctx.newPage();
p.on('pageerror',e=>console.log('[pageerror]',String(e).slice(0,240)));
await p.addInitScript(()=>{localStorage.setItem('an_mqtt','ws://localhost:8883');
  if(!localStorage.getItem('an_settings'))
    localStorage.setItem('an_settings',JSON.stringify({quality:'perf',name:'أمين'}))});
await p.goto(base,{waitUntil:'commit',timeout:60000});
await p.waitForFunction(()=>window.__AN&&window.__AN.ready,{timeout:30000});

// --- spatial probe: same HRTF panner settings, listener facing -Z ---
const probe=await p.evaluate(()=>window.__AN.spatialProbe());
console.log('spatial probe RMS',JSON.stringify(probe));
ok('sound on LEFT pans left (L>R)',probe.left.L>probe.left.R*1.4,
  `L=${probe.left.L} R=${probe.left.R}`);
ok('sound on RIGHT pans right (R>L)',probe.right.R>probe.right.L*1.4,
  `L=${probe.right.L} R=${probe.right.R}`);
ok('front-left pans left',probe.frontLeft.L>probe.frontLeft.R);
ok('back-right pans right',probe.backRight.R>probe.backRight.L);
const eFront=probe.front.L+probe.front.R,eBack=probe.back.L+probe.back.R;
ok('behind is quieter/different than front (HRTF)',eBack<eFront*0.92,
  `front=${eFront.toFixed(3)} back=${eBack.toFixed(3)}`);
const eNear=probe.near.L+probe.near.R,eFar=probe.far.L+probe.far.R;
ok('near much louder than far',eNear>eFar*2.2,
  `near=${eNear.toFixed(3)} far=${eFar.toFixed(3)}`);

// --- no whistle direction mark anywhere in DOM ---
ok('reveal-arrow element gone',
  await p.evaluate(()=>!document.getElementById('reveal-arrow')));

// --- silent stealing: AI steals beside player -> no world steal sound ---
await p.evaluate(()=>{window.__AN.start('western')});
await p.waitForTimeout(600);
const before=await p.evaluate(()=>window.__AN.audioStats());
const aiId=await p.evaluate(()=>window.__AN.state().ents.find(e=>e.kind==='ai').id);
const suspBefore=await p.evaluate(id=>
  window.__AN.state().ents.find(e=>e.id===id).suspects,aiId);
await p.evaluate(id=>window.__AN.stealEnt(id),aiId);
await p.waitForTimeout(400);
const afterAi=await p.evaluate(()=>window.__AN.audioStats());
ok('AI steal: ZERO world steal sounds',afterAi.stealWorld===0&&
  !(afterAi.world.steal>0),JSON.stringify(afterAi));
ok('AI steal: no private tick on player side either',
  afterAi.stealPrivate===before.stealPrivate);
const suspAfter=await p.evaluate(id=>
  window.__AN.state().ents.find(e=>e.id===id).suspects,aiId);
ok('AI steal: no suspicion gained from hearing it',
  JSON.stringify(suspBefore)===JSON.stringify(suspAfter));
// player steals: only soft private tick, still zero world sound
await p.evaluate(()=>window.__AN.stealNearest());
await p.waitForTimeout(300);
const afterMe=await p.evaluate(()=>window.__AN.audioStats());
ok('player steal: private tick only, world still silent',
  afterMe.stealPrivate===afterAi.stealPrivate+1&&afterMe.stealWorld===0);
// whistle of another player = world spatial sound, no arrow state
const wBefore=afterMe.world.whistle||0;
await p.evaluate(id=>{window.__AN.placeEnt(id,3,3);window.__AN.whistleEnt(id)},aiId);
await p.waitForTimeout(300);
const afterW=await p.evaluate(()=>({a:window.__AN.audioStats(),
  hearT:window.__AN.state().hearT}));
ok('rival whistle: spatial world sound played',
  (afterW.a.world.whistle||0)===wBefore+1);
ok('rival whistle: no direction-mark state',afterW.hearT===0);

// --- button editor: drag, resize, opacity, save, reload, reset ---
await p.evaluate(()=>{localStorage.removeItem('an_settings')});
await p.reload({waitUntil:'commit'});
await p.waitForFunction(()=>window.__AN&&window.__AN.ready,{timeout:30000});
await p.evaluate(()=>window.__AN.openEditor());
await p.waitForTimeout(400);
ok('editor opens',await p.evaluate(()=>window.__AN.editorState().editing));
const box0=await p.evaluate(()=>{const r=document.getElementById('btn-stab')
  .getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}});
await p.mouse.move(box0.x,box0.y);await p.mouse.down();
await p.mouse.move(300,150,{steps:12});await p.mouse.up();
await p.evaluate(()=>{const s=document.getElementById('ed-size');
  s.value=140;s.dispatchEvent(new Event('input',{bubbles:true}));
  const o=document.getElementById('ed-op');
  o.value=55;o.dispatchEvent(new Event('input',{bubbles:true}))});
await p.waitForTimeout(300);
const lay=await p.evaluate(()=>window.__AN.editorState().layout);
console.log('layout after drag',JSON.stringify(lay));
ok('drag moved stab button',lay['btn-stab']&&
  Math.abs(lay['btn-stab'].x-300/915)<0.05&&Math.abs(lay['btn-stab'].y-150/412)<0.08);
ok('per-button size saved in layout',lay['btn-stab'].s===1.4);
ok('per-button opacity saved in layout',lay['btn-stab'].o===0.55);
await p.click('#ed-done');
await p.waitForTimeout(300);
ok('editor closed after done',
  await p.evaluate(()=>!window.__AN.editorState().editing));
await p.reload({waitUntil:'commit'});
await p.waitForFunction(()=>window.__AN&&window.__AN.ready,{timeout:30000});
const persisted=await p.evaluate(()=>{
  const r=document.getElementById('btn-stab').getBoundingClientRect();
  const st=JSON.parse(localStorage.getItem('an_settings')||'{}');
  return{cx:r.left+r.width/2,cy:r.top+r.height/2,layout:st.layout}});
console.log('persisted',JSON.stringify(persisted));
ok('layout persisted across reload (localStorage)',
  persisted.layout&&persisted.layout['btn-stab']&&
  Math.abs(persisted.layout['btn-stab'].x-300/915)<0.05);
// gameplay button still works at new position: start, tap stab there
await p.evaluate(()=>window.__AN.start('western'));
await p.waitForTimeout(700);
const tapBox=await p.evaluate(()=>{const r=document.getElementById('btn-stab')
  .getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}});
await p.mouse.click(tapBox.x,tapBox.y);
await p.waitForTimeout(300);
ok('stab button works at dragged position (toast or attack, no crash)',
  await p.evaluate(()=>window.__AN.state().mode==='playing'));
// reset restores defaults
await p.evaluate(()=>window.__AN.openEditor());
await p.waitForTimeout(300);
await p.click('#ed-reset');await p.click('#ed-done');
await p.waitForTimeout(300);
const afterReset=await p.evaluate(()=>{
  const st=JSON.parse(localStorage.getItem('an_settings')||'{}');
  return st.layout});
ok('reset clears layout to defaults',
  !afterReset||Object.keys(afterReset).length===0,JSON.stringify(afterReset));

await browser.close();
console.log(fails?`AUDIO-EDITOR ${fails} FAIL`:'AUDIO-EDITOR ALL PASS');
process.exit(fails?1:0);
