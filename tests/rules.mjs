// Rules regression (Amine 2026-12-22 19:45): a player must NOT be
// eliminated because of points until the time ends. Everyone plays the
// whole round, deaths only respawn, highest score at time-up wins.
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
const state=()=>p.evaluate(()=>window.__AN.state());
const step=s=>p.evaluate(s=>window.__AN.step(s),s);

// --- full simulation through the 60s and 120s marks, player lowest ---
await p.evaluate(()=>{window.__AN.start('western');
  window.__AN.setStats([{score:0},{score:500},{score:500},{score:500},{score:500},{score:500}])});
await step(61);
let st=await state();
console.log(`t=${st.time.toFixed(1)} mode=${st.mode} ents=${st.ents.length} scores=${st.ents.map(e=>e.score).join(',')}`);
ok('at 60s mark: round still playing',st.mode==='playing'&&st.time>=60,'time='+st.time.toFixed(1));
ok('at 60s mark: nobody eliminated/removed',st.ents.length===6&&st.ents.every(e=>!e.left));
await step(60);
st=await state();
console.log(`t=${st.time.toFixed(1)} mode=${st.mode} ents=${st.ents.length} scores=${st.ents.map(e=>e.score).join(',')}`);
ok('at 120s mark: round still playing',st.mode==='playing'&&st.time>=120,'time='+st.time.toFixed(1));
ok('at 120s mark: nobody eliminated/removed',st.ents.length===6&&st.ents.every(e=>!e.left));
// lowest scorer (player, set far below rivals) can still score
await p.evaluate(()=>window.__AN.setStats([{score:-999}]));
if(!st.player.alive)await step(4);
const lowBefore=(await state()).player.score;
await p.evaluate(()=>window.__AN.stealNearest());
await p.waitForTimeout(300);
const lowAfter=(await state()).player.score;
ok('lowest scorer still playing + scores after 120s',lowAfter>lowBefore,lowBefore+' -> '+lowAfter);

// --- player dies 4+ times: respawns + moves every time, never game-over ---
await p.evaluate(()=>window.__AN.start('western'));
await step(0.5);
for(let n=1;n<=4;n++){
  const deathsBefore=(await state()).player.deaths;
  const killed=await p.evaluate(()=>window.__AN.killPlayer('stab'));
  ok(`death ${n}: applied`,killed===true);
  await step(4); // through respawn countdown
  const back=await state();
  ok(`death ${n}: respawned, still in round`,back.mode==='playing'&&back.player.alive&&
    back.player.deaths===deathsBefore+1,`deaths=${back.player.deaths} mode=${back.mode}`);
  await p.evaluate(()=>window.__AN.setCamYaw(Math.PI));
  await step(0.5);
  const before=(await state()).player;
  await p.keyboard.down('KeyW');await step(1.5);await p.keyboard.up('KeyW');
  const after=(await state()).player;
  const moved=Math.hypot(after.meshX-before.meshX,after.meshZ-before.meshZ);
  ok(`death ${n}: visible mesh moves after respawn`,moved>0.6,'meshMoved='+moved.toFixed(2));
}

// --- same AI dies repeatedly and keeps returning ---
const victimId=await p.evaluate(()=>window.__AN.state().ents.find(e=>e.kind==='ai').id);
for(let n=1;n<=3;n++){
  // wait until victim is alive (may have just died fighting)
  for(let i=0;i<6;i++){const v=(await state()).ents.find(e=>e.id===victimId);
    if(v.alive)break;await step(2)}
  const dBefore=(await state()).ents.find(e=>e.id===victimId).deaths;
  const killed=await p.evaluate(id=>window.__AN.killEntByPlayer(id),victimId);
  ok(`AI death ${n}: applied`,killed===true);
  await step(4.5);
  const v=(await state()).ents.find(e=>e.id===victimId);
  ok(`AI death ${n}: respawned back in round`,v.alive&&!v.left&&v.deaths===dBefore+1,
    `alive=${v.alive} deaths=${v.deaths}`);
}


// --- killer anonymity: no red mark / minimap / killfeed betrayal ---
const feedText=()=>p.evaluate(()=>document.getElementById('killfeed').textContent);
const arrowShown=()=>p.evaluate(()=>
  !!document.getElementById('reveal-arrow')); // element must NOT exist
await p.evaluate(()=>{window.__AN.start('western');window.__AN.moveNpcsAway(-42,-27);
  window.__AN.teleport(0,0);window.__AN.setCamYaw(Math.PI);window.__AN.setHeading(0);
  window.__AN.placeEnt('ai-0',0,12,Math.PI);           // victim, 12m ahead
  for(const id of['ai-1','ai-2','ai-3','ai-4'])
    window.__AN.placeEnt(id,-35,-20,Math.PI)});        // no LOS witnesses
await step(0.3);
const victimDeaths0=(await state()).ents.find(e=>e.id==='ai-0').deaths;
await p.evaluate(()=>window.__AN.attack('shoot'));
await step(0.3);
st=await state();
const others=st.ents.filter(e=>e.kind==='ai'&&e.id!=='ai-0');
console.log('shoot-kill: victimDeaths',victimDeaths0,'->',
  st.ents.find(e=>e.id==='ai-0').deaths,'feed=',await feedText(),
  'others=',JSON.stringify(others.map(e=>[e.id,e.suspects,e.target,e.investigate])));
ok('distant shoot-kill lands',st.ents.find(e=>e.id==='ai-0').deaths===victimDeaths0+1);
ok('shooter has NO mark/reveal state',st.player.marked===false&&st.hearT===0&&
  !(await arrowShown()));
ok('killfeed does not name the killer',!(await feedText()).includes('أمين'),
  await feedText());
ok('AI without LOS does not know/target shooter',
  others.every(e=>!('me' in e.suspects)&&e.target!=='me'));
// stab kill: same anonymity
await step(1.2); // attack cooldown
await p.evaluate(()=>{window.__AN.teleport(0,0);window.__AN.setHeading(0);
  window.__AN.placeEnt('ai-1',0,1.4,Math.PI)});
const stabDeaths0=(await state()).ents.find(e=>e.id==='ai-1').deaths;
await p.evaluate(()=>window.__AN.attack('stab'));
await step(0.3);
st=await state();
ok('stab kill lands, no mark, feed anonymous',
  st.ents.find(e=>e.id==='ai-1').deaths===stabDeaths0+1&&
  st.player.marked===false&&!(await feedText()).includes('أمين'));
// wrong NPC kill: -100 points only, no mark/stun betrayal
await p.evaluate(()=>window.__AN.giveScore(200));
await step(1.2);
await p.evaluate(()=>window.__AN.killNpc());
await step(0.3);
st=await state();
ok('wrong NPC kill -100 with no visual mark',st.player.score===100&&
  st.player.marked===false&&!(await feedText()).includes('أمين'),
  'score='+st.player.score);
// rival whistle: spatial sound only, NO direction mark/arrow/feed (2026-12-23)
await p.evaluate(()=>{window.__AN.teleport(0,0);
  window.__AN.placeEnt('ai-2',8,8,0)});
const whistlerName=(await state()).ents.find(e=>e.id==='ai-2').name;
await p.evaluate(()=>window.__AN.whistleEnt('ai-2'));
await step(0.2);
st=await state();
ok('whistle = sound only, no arrow/mark/name',
  st.hearT===0&&!(await arrowShown())&&
  st.ents.every(e=>e.marked===false)&&
  !(await feedText()).includes(whistlerName),
  'hearT='+st.hearT+' feed='+(await feedText()));

// --- steal: normal posture, no raised hands, no AI suspicion ---
await p.evaluate(()=>{window.__AN.start('western');window.__AN.moveNpcsAway(-42,-27)});
await step(0.5);
const itemPos=await p.evaluate(()=>window.__AN.nearestItemPos());
await p.evaluate(ip=>{window.__AN.placeEnt('ai-0',ip.x+3,ip.z+3,
  Math.atan2(ip.x-(ip.x+3),ip.z-(ip.z+3)))},itemPos); // witness facing item
const score0=(await state()).player.score;
await p.evaluate(()=>window.__AN.stealNearest());
let maxArm=0;
for(let i=0;i<6;i++){await step(0.4);
  maxArm=Math.max(maxArm,Math.abs((await state()).player.armR))}
st=await state();
const witness=st.ents.find(e=>e.id==='ai-0');
console.log('steal: score',score0,'->',st.player.score,'maxArmR=',maxArm.toFixed(2),
  'witnessSuspects=',JSON.stringify(witness.suspects));
ok('steal takes item + points',st.player.score>score0);
ok('steal keeps normal arm posture (no raised hands)',maxArm<1.0,
  'maxArmR='+maxArm.toFixed(2)+' (raised-hands pose was -2.6)');
ok('steal gives AI witness no suspicion',!('me' in witness.suspects));
ok('steal leaves no mark',st.player.marked===false);
// AI steal: same normal posture, nothing betrays it to the player
const aiScore0=(await state()).ents.find(e=>e.id==='ai-1').score;
await p.evaluate(()=>window.__AN.stealEnt('ai-1'));
maxArm=0;
for(let i=0;i<6;i++){await step(0.4);
  maxArm=Math.max(maxArm,Math.abs((await state()).ents.find(e=>e.id==='ai-1').armR))}
st=await state();
ok('AI steal: points + normal posture + no mark',
  st.ents.find(e=>e.id==='ai-1').score>aiScore0&&maxArm<1.0&&
  st.ents.every(e=>e.marked===false),'maxArmR='+maxArm.toFixed(2));

// --- round ends ONLY at timer; standings score > kills > fewest deaths ---
await p.evaluate(()=>window.__AN.start('office'));
await step(0.5);
const names=(await state()).ents.map(e=>e.name);
await p.evaluate(()=>window.__AN.setStats([
  {score:300,kills:2,deaths:5},   // player
  {score:300,kills:3,deaths:9},   // ai-0
  {score:300,kills:3,deaths:1},   // ai-1
  {score:400,kills:0,deaths:0},   // ai-2 winner on score
  {score:100,kills:9,deaths:0},   // ai-3
  {score:300,kills:2,deaths:2},   // ai-4
]));
await p.evaluate(()=>{window.__AN.setTime(298);window.__AN.step(1)});
st=await state();
ok('round not ended before timer (t=299)',st.mode==='playing','mode='+st.mode+' time='+st.time.toFixed(1));
await p.evaluate(()=>window.__AN.step(1.5)); // crosses 300
st=await state();
const expected=[3,2,1,5,0,4].map(i=>names[i]);
console.log('standings:',st.standings.map(s=>`${s.name}:${s.score}/k${s.kills}/d${s.deaths}`).join(' | '));
ok('round ends at timer',st.mode==='ended'&&st.over,'mode='+st.mode);
ok('standings order score>kills>fewest deaths',
  JSON.stringify(st.standings.map(s=>s.name))===JSON.stringify(expected),
  'got '+st.standings.map(s=>s.name).join(',')+' want '+expected.join(','));
for(let i=0;i<14;i++){const on=await p.evaluate(()=>
  document.getElementById('end-overlay').classList.contains('on'));if(on)break;
  await p.waitForTimeout(500)}
const endUi=await p.evaluate(()=>({on:document.getElementById('end-overlay').classList.contains('on'),
  title:document.getElementById('end-title').textContent,
  sub:document.getElementById('end-sub').textContent,
  rows:document.querySelectorAll('#standings tr').length,
  first:document.querySelector('#standings tr')?.textContent||''}));
ok('end overlay: winner + full standings shown',endUi.on&&endUi.rows===6&&
  endUi.sub.includes(names[3])&&endUi.first.includes(names[3]),JSON.stringify(endUi));
await p.screenshot({path:'shots/18-timer-end-standings.png'});

await browser.close();
console.log(fails?`RULES FAILED ${fails}`:'RULES ALL PASS');
process.exit(fails?1:0);
