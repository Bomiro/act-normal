// Regression: respawn must return a MOVING visible character every time
// (Amine 2026-12-22: 1st respawn camera moved but character frozen in place;
// dying again blocked him and never returned him to the game).
// Uses __AN.step() to advance simulation deterministically (headless fps ~1).
import {createRequire} from 'module';import fs from 'fs';import os from 'os';import path from 'path';
const req=createRequire('/home/hatch/workspace/avatar-fight/package.json');
const {chromium}=req('playwright-core');
const exe=fs.readdirSync(path.join(os.homedir(),'.cache/ms-playwright')).filter(d=>d.startsWith('chromium_headless_shell')).sort().pop();
const browser=await chromium.launch({executablePath:path.join(os.homedir(),'.cache/ms-playwright',exe,'chrome-headless-shell-linux64','chrome-headless-shell'),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const base=process.env.GAME_URL||'http://localhost:8091/';
let fails=0;const ok=(n,c,extra='')=>{console.log((c?'PASS ':'FAIL ')+n+(extra?' '+extra:''));if(!c)fails++};
const ctx=await browser.newContext({viewport:{width:900,height:560},deviceScaleFactor:0.6});
const p=await ctx.newPage();
p.on('pageerror',e=>console.log('[pageerror]',String(e).slice(0,240)));
await p.addInitScript(()=>{localStorage.setItem('an_mqtt','ws://localhost:8883');
  localStorage.setItem('an_settings',JSON.stringify({quality:'perf',name:'أمين'}))});
await p.goto(base,{waitUntil:'commit',timeout:60000});
await p.waitForFunction(()=>window.__AN&&window.__AN.ready,{timeout:30000});
const player=()=>p.evaluate(()=>window.__AN.state().player);
const ui=()=>p.evaluate(()=>({mode:window.__AN.state().mode,
  elim:document.getElementById('elim-overlay').classList.contains('on'),
  end:document.getElementById('end-overlay').classList.contains('on'),
  grey:document.getElementById('grey').style.opacity,
  standings:document.getElementById('standings').textContent.trim().length}));
const step=s=>p.evaluate(s=>window.__AN.step(s),s);
const meshDist=(a,b)=>Math.hypot(a.meshX-b.meshX,a.meshZ-b.meshZ);

await p.evaluate(()=>{window.__AN.start('western');window.__AN.teleport(0,0);window.__AN.setCamYaw(Math.PI)});
await step(0.5);

// deaths 1 (stab) and 2 (shoot): respawn, overlay cleared, mesh moves
for(const [n,weapon] of [[1,'stab'],[2,'shoot']]){
  const killed=await p.evaluate(w=>window.__AN.killPlayer(w),weapon);
  ok(`death ${n} (${weapon}) applied`,killed===true);
  await step(0.5);
  const dead=await player(),deadUi=await ui();
  ok(`death ${n}: dead + ELIMINATED overlay`,dead.alive===false&&deadUi.elim,`lives=${dead.lives}`);
  await step(4); // through 3.2s countdown
  const back=await player(),backUi=await ui();
  ok(`death ${n}: respawned alive, overlay cleared`,back.alive===true&&!backUi.elim&&backUi.grey!=='1',
    `lives=${back.lives} pos=(${back.x.toFixed(2)},${back.z.toFixed(2)}) mesh=(${back.meshX.toFixed(2)},${back.meshZ.toFixed(2)}) overlay=${backUi.elim}`);
  ok(`death ${n}: mesh at logical pos`,Math.hypot(back.meshX-back.x,back.meshZ-back.z)<0.05,
    `gap=${Math.hypot(back.meshX-back.x,back.meshZ-back.z).toFixed(3)}`);
  await p.evaluate(()=>window.__AN.setCamYaw(Math.PI));
  await step(0.7);
  const before=await player();
  await p.keyboard.down('KeyW');
  await step(2);
  await p.keyboard.up('KeyW');
  const after=await player();
  console.log(`death ${n} post-respawn: pos (${before.x.toFixed(2)},${before.z.toFixed(2)})->(${after.x.toFixed(2)},${after.z.toFixed(2)})`+
    ` mesh (${before.meshX.toFixed(2)},${before.meshZ.toFixed(2)})->(${after.meshX.toFixed(2)},${after.meshZ.toFixed(2)})`+
    ` cam (${before.camX.toFixed(2)},${before.camZ.toFixed(2)})->(${after.camX.toFixed(2)},${after.camZ.toFixed(2)})`);
  ok(`death ${n}: VISIBLE mesh moves with input`,meshDist(before,after)>0.8,'meshMoved='+meshDist(before,after).toFixed(2));
  ok(`death ${n}: mesh glued while moving`,Math.hypot(after.meshX-after.x,after.meshZ-after.z)<0.05,
    `gap=${Math.hypot(after.meshX-after.x,after.meshZ-after.z).toFixed(3)}`);
  const camGap=Math.hypot(after.camX-after.meshX,after.camZ-after.meshZ);
  ok(`death ${n}: camera follows visible character`,camGap>0.8&&camGap<9,'camToMesh='+camGap.toFixed(2));
  if(n===1)await p.screenshot({path:'shots/14-respawn-moved.png'});
}

// death 3 (final life): proper game-over standings, NOT a frozen overlay
await p.evaluate(()=>window.__AN.killPlayer('stab'));
await step(0.5);
const finalDead=await player();
ok('death 3: final life lost',finalDead.alive===false&&finalDead.lives===0,`lives=${finalDead.lives}`);
await step(5);
for(let i=0;i<14;i++){const u=await ui();if(u.end)break;await p.waitForTimeout(500)} // end overlay after short delay
const endUi=await ui();
ok('death 3: not stuck on ELIMINATED overlay',!endUi.elim,`overlay=${endUi.elim} mode=${endUi.mode}`);
ok('death 3: standings / game-over shown',endUi.mode==='ended'&&endUi.end&&endUi.standings>0,
  `mode=${endUi.mode} endOverlay=${endUi.end} standingsChars=${endUi.standings}`);
await p.screenshot({path:'shots/15-final-death-standings.png'});

// AI hidden player: killed -> respawn -> mesh glued + moves again
await p.evaluate(()=>window.__AN.start('western'));
await step(0.5);
const victimId=await p.evaluate(()=>{const a=window.__AN.state().ents.find(e=>e.kind==='ai'&&e.alive);return a?a.id:null});
await p.evaluate(()=>window.__AN.killAi());
await step(4.5);
const aiBack=await p.evaluate(id=>window.__AN.state().ents.find(e=>e.id===id),victimId);
ok('AI respawned alive',!!aiBack&&aiBack.alive&&aiBack.lives===2,
  aiBack?`pos=(${aiBack.x.toFixed(2)},${aiBack.z.toFixed(2)}) mesh=(${aiBack.meshX.toFixed(2)},${aiBack.meshZ.toFixed(2)})`:'');
if(aiBack){
  ok('AI mesh glued after respawn',Math.hypot(aiBack.meshX-aiBack.x,aiBack.meshZ-aiBack.z)<0.05,
    `gap=${Math.hypot(aiBack.meshX-aiBack.x,aiBack.meshZ-aiBack.z).toFixed(3)}`);
  await step(14);
  const aiLater=await p.evaluate(id=>window.__AN.state().ents.find(e=>e.id===id),victimId);
  const moved=Math.hypot(aiLater.meshX-aiBack.meshX,aiLater.meshZ-aiBack.meshZ);
  console.log(`AI post-respawn mesh (${aiBack.meshX.toFixed(2)},${aiBack.meshZ.toFixed(2)})->(${aiLater.meshX.toFixed(2)},${aiLater.meshZ.toFixed(2)}) alive=${aiLater.alive}`);
  ok('AI mesh still glued after roaming',Math.hypot(aiLater.meshX-aiLater.x,aiLater.meshZ-aiLater.z)<0.05,
    `gap=${Math.hypot(aiLater.meshX-aiLater.x,aiLater.meshZ-aiLater.z).toFixed(3)}`);
  ok('AI visible mesh moves after respawn (or died again fighting)',moved>0.8||!aiLater.alive,'meshMoved='+moved.toFixed(2));
}

// --- manual whistle: real recording, press to blow, exactly 10s cooldown ---
await p.evaluate(()=>window.__AN.start('western'));
await step(0.5);
let audio=null;
for(let i=0;i<20;i++){audio=await p.evaluate(()=>window.__AN.whistleAudio());
  if(audio.decoded)break;await p.waitForTimeout(500)}
ok('real whistle recording decoded',!!audio&&audio.decoded&&audio.duration>0.8&&audio.duration<2,
  JSON.stringify(audio));
const plays0=audio?audio.plays:0;
const wbtn=await p.evaluate(()=>{const r=document.getElementById('btn-whistle').getBoundingClientRect();
  return{x:r.left+r.width/2,y:r.top+r.height/2,w:r.width}});
ok('whistle button present in thumb arc',wbtn.w>=56,'w='+wbtn.w);
await p.mouse.click(wbtn.x,wbtn.y);
await p.waitForTimeout(400);
const afterPress=await player();
const audio1=await p.evaluate(()=>window.__AN.whistleAudio());
const btnState=await p.evaluate(()=>({cool:document.getElementById('btn-whistle').classList.contains('cool'),
  cd:document.getElementById('whistle-cd').textContent}));
console.log(`whistle press: cd=${afterPress.whistleCd.toFixed(2)} plays ${plays0}->${audio1.plays} btn=${JSON.stringify(btnState)}`);
ok('button press whistles immediately (sound plays)',audio1.plays===plays0+1);
ok('cooldown is 10s',afterPress.whistleCd>9&&afterPress.whistleCd<=10,'cd='+afterPress.whistleCd.toFixed(2));
ok('button shows cooldown countdown',btnState.cool&&+btnState.cd>=9,JSON.stringify(btnState));
await p.mouse.click(wbtn.x,wbtn.y);
await p.waitForTimeout(300);
const audio2=await p.evaluate(()=>window.__AN.whistleAudio());
ok('re-press blocked during cooldown',audio2.plays===audio1.plays);
// cooldown timing in isolation: whistling can attract an AI kill while idle
// (respawn legitimately resets cd), so retry the timing run if that happens.
let timingOk=false,timingInfo='';
for(let attempt=0;attempt<4&&!timingOk;attempt++){
  await p.evaluate(()=>{window.__AN.start('western');window.__AN.teleport(0,0)});
  await step(0.5);
  const lives0=(await player()).lives;
  const blew=await p.evaluate(()=>window.__AN.whistle());
  if(!blew){timingInfo='could not blow';continue}
  let died=false;
  for(let i=0;i<9;i++){await step(1);const s=await player();
    if(!s.alive||s.lives<lives0){died=true;break}}
  if(died){timingInfo=`attempt ${attempt}: AI killed idle whistler, retrying`;console.log(timingInfo);continue}
  const blocked=await p.evaluate(()=>window.__AN.whistle());
  const cdAt9=(await player()).whistleCd;
  await step(1.5);
  const readyState=await player();
  if(!readyState.alive||readyState.lives<lives0){timingInfo='died before ready check, retrying';continue}
  const playsBefore2=(await p.evaluate(()=>window.__AN.whistleAudio())).plays;
  const wAgain=await p.evaluate(()=>window.__AN.whistle());
  const audio3=await p.evaluate(()=>window.__AN.whistleAudio());
  timingInfo=`blockedAt9=${blocked} cdAt9=${cdAt9.toFixed(2)} cdAfter10.5=${readyState.whistleCd.toFixed(2)} plays ${playsBefore2}->${audio3.plays}`;
  timingOk=blocked===false&&cdAt9>0&&cdAt9<2&&readyState.whistleCd<=0&&wAgain===true&&audio3.plays===playsBefore2+1;
}
ok('still blocked at 9s, ready + whistles again after 10s',timingOk,timingInfo);
// no auto-whistle: after cooldown expires, cd must stay 0 (never forced)
await step(10.5);
let autoSeen=false;
for(let i=0;i<30;i++){await step(1);const s=await player();
  if(s.alive&&s.whistleCd>0){autoSeen=true;break}}
ok('no auto-whistle over 30s idle (manual only)',!autoSeen);
await p.screenshot({path:'shots/16-whistle-button.png'});

// --- morph-copy: exact duplicate of nearest character, 5s cooldown ---
await p.evaluate(()=>window.__AN.start('western'));
await step(0.5);
const uiButtons=await p.evaluate(()=>({act:!!document.getElementById('btn-act'),
  morph:!!document.getElementById('btn-morph')}));
ok('act-normal button gone, morph button present',!uiButtons.act&&uiButtons.morph,JSON.stringify(uiButtons));
// out of range: find an empty corner, morph must do nothing
const empty=await p.evaluate(()=>{
  const st=window.__AN.state();
  const all=[...st.npcPos,...st.ents.filter(e=>e.kind!=='player')];
  for(const [x,z] of [[-42,-27],[42,-27],[-42,27],[42,27],[0,-27],[0,27]])
    if(all.every(e=>Math.hypot(e.x-x,e.z-z)>4))return{x,z};
  return null});
if(empty){
  await p.evaluate(e=>window.__AN.teleport(e.x,e.z),empty);
  const outfitBefore=JSON.stringify((await player()).outfit);
  const mOut=await p.evaluate(()=>window.__AN.morph());
  const outfitAfter=JSON.stringify((await player()).outfit);
  ok('morph out of range does nothing',mOut===false&&outfitBefore===outfitAfter);
}else ok('morph out of range does nothing (no empty corner found)',false);
// in range: stand next to an NPC whose outfit differs, copy exact look
const npcTarget=await p.evaluate(()=>{
  const st=window.__AN.state();
  const mine=JSON.stringify(st.player.outfit);
  const n=st.npcPos.find(n=>n.alive&&JSON.stringify(n.outfit)!==mine);
  return n?{x:n.x,z:n.z,outfit:n.outfit}:null});
ok('found NPC with different outfit to copy',!!npcTarget);
if(npcTarget){
  await p.evaluate(t=>window.__AN.teleport(t.x+1.1,t.z),npcTarget);
  const mBtn=await p.evaluate(()=>{const r=document.getElementById('btn-morph').getBoundingClientRect();
    return{x:r.left+r.width/2,y:r.top+r.height/2}});
  await p.mouse.click(mBtn.x,mBtn.y);
  await p.waitForTimeout(300);
  const afterMorph=await player();
  ok('morph copies EXACT outfit',JSON.stringify(afterMorph.outfit)===JSON.stringify(npcTarget.outfit),
    `mine=${JSON.stringify(afterMorph.outfit)} npc=${JSON.stringify(npcTarget.outfit)}`);
  ok('morph cooldown 5s',afterMorph.morphCd>4&&afterMorph.morphCd<=5,'cd='+afterMorph.morphCd.toFixed(2));
  // mesh still glued/moves after morph swap (same alias trap as respawn)
  await p.evaluate(()=>window.__AN.setCamYaw(Math.PI));
  await step(0.5);
  const mb=await player();
  await p.keyboard.down('KeyW');await step(1.5);await p.keyboard.up('KeyW');
  const ma=await player();
  ok('mesh moves after morph',meshDist(mb,ma)>0.6,'meshMoved='+meshDist(mb,ma).toFixed(2));
  const mAgain=await p.evaluate(()=>window.__AN.morph());
  ok('morph blocked during cooldown',mAgain===false);
  await step(5.5);
  const npc2=await p.evaluate(()=>{
    const st=window.__AN.state();
    const n=st.npcPos.find(n=>n.alive);
    return n?{x:n.x,z:n.z,outfit:n.outfit}:null});
  await p.evaluate(t=>window.__AN.teleport(t.x+1.1,t.z),npc2);
  const mReady=await p.evaluate(()=>window.__AN.morph());
  const after2=await player();
  ok('morph ready again after 5s + copies again',
    mReady===true&&JSON.stringify(after2.outfit)===JSON.stringify(npc2.outfit));
  await p.screenshot({path:'shots/17-morph-button.png'});
}

await browser.close();
console.log(fails?`RESPAWN FAILED ${fails}`:'RESPAWN ALL PASS');
process.exit(fails?1:0);
