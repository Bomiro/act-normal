import {createRequire} from 'module';import fs from 'fs';import os from 'os';import path from 'path';
const req=createRequire('/home/hatch/workspace/avatar-fight/package.json');
const {chromium}=req('playwright-core');
const exe=fs.readdirSync(path.join(os.homedir(),'.cache/ms-playwright')).filter(d=>d.startsWith('chromium_headless_shell')).sort().pop();
const browser=await chromium.launch({executablePath:path.join(os.homedir(),'.cache/ms-playwright',exe,'chrome-headless-shell-linux64','chrome-headless-shell'),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const base=process.env.GAME_URL||'http://localhost:8091/';
let fails=0;const ok=(n,c,extra='')=>{console.log((c?'PASS ':'FAIL ')+n+(extra?' '+extra:''));if(!c)fails++};
const ctx=await browser.newContext({viewport:{width:1000,height:640},deviceScaleFactor:0.72});
const p=await ctx.newPage();
p.on('pageerror',e=>console.log('[pageerror]',String(e).slice(0,240)));
await p.addInitScript(()=>{localStorage.setItem('an_mqtt','ws://localhost:8883');
  localStorage.setItem('an_settings',JSON.stringify({quality:'perf',name:'أمين'}))});
await p.goto(base,{waitUntil:'commit',timeout:60000});
await p.waitForFunction(()=>window.__AN&&window.__AN.ready,{timeout:30000});

for(const map of['western','office','souk']){
  await p.evaluate(m=>window.__AN.start(m),map);
  await p.waitForTimeout(1500);
  const st=await p.evaluate(()=>window.__AN.state());
  ok(map+': 6 hidden players',st.ents.length===6,JSON.stringify(st.ents.map(e=>e.kind)));
  ok(map+': NPC crowd >=35',st.npcs>=35,'npcs='+st.npcs);
  ok(map+': steal items active',st.itemsActive>=14,'items='+st.itemsActive);
  ok(map+': spawns in open space',await p.evaluate(()=>window.__AN.spawnsOpen()),JSON.stringify(await p.evaluate(()=>window.__AN.spawnsBad())));
}

// joystick directions: push up = move away from camera (forward), right = screen right
await p.evaluate(()=>{window.__AN.start('western');window.__AN.teleport(0,0);window.__AN.setCamYaw(Math.PI)});
await p.waitForTimeout(600);
const joy=await p.evaluate(()=>{const r=document.getElementById('joy').getBoundingClientRect();
  return{x:r.left+r.width/2,y:r.top+r.height/2}});
const before=await p.evaluate(()=>window.__AN.state().player);
await p.mouse.move(joy.x,joy.y);await p.mouse.down();
await p.mouse.move(joy.x,joy.y-46,{steps:6});
await p.waitForTimeout(1600);
await p.mouse.up();
const afterUp=await p.evaluate(()=>window.__AN.state().player);
// camYaw=PI: camera at z- , forward = +z. Pushing up must increase z.
ok('joystick up moves forward (+z with camYaw=PI)',afterUp.z>before.z+0.25,
  `z ${before.z.toFixed(2)} -> ${afterUp.z.toFixed(2)}`);
await p.evaluate(()=>{window.__AN.teleport(0,0);window.__AN.setCamYaw(Math.PI)});
await p.waitForTimeout(300);
const b2=await p.evaluate(()=>window.__AN.state().player);
await p.mouse.move(joy.x,joy.y);await p.mouse.down();
await p.mouse.move(joy.x+46,joy.y,{steps:6});
await p.waitForTimeout(1600);
await p.mouse.up();
const afterRight=await p.evaluate(()=>window.__AN.state().player);
// screen right with camYaw=PI is -x? forward=+z, right=cross(f,up)=(-fz,fx)=(-1,0) => -x
ok('joystick right moves screen-right (-x with camYaw=PI)',afterRight.x<b2.x-0.25,
  `x ${b2.x.toFixed(2)} -> ${afterRight.x.toFixed(2)}`);

// wall collision: run into saloon facade (north building front z=-9) from street
await p.evaluate(()=>{window.__AN.teleport(-31.5,-8.3);window.__AN.setCamYaw(0)});
await p.waitForTimeout(300);
await p.keyboard.down('KeyW');
await p.waitForTimeout(3200);
await p.keyboard.up('KeyW');
const wallPos=await p.evaluate(()=>window.__AN.state().player);
ok('wall collision stops player before building',wallPos.z>-9.6&&wallPos.z<-8.45,'z='+wallPos.z.toFixed(2));

// steal scoring (manual whistle: stealing touches no whistle timer)
await p.evaluate(()=>{window.__AN.start('western');window.__AN.giveScore(0)});
await p.waitForTimeout(500);
const stole=await p.evaluate(()=>window.__AN.stealNearest());
await p.waitForTimeout(400);
const stSteal=await p.evaluate(()=>window.__AN.state().player);
ok('steal succeeds',stole===true);
ok('steal adds score',stSteal.score>=40,'score='+stSteal.score);
ok('steal leaves manual whistle ready',stSteal.whistleCd<=0,'whistleCd='+stSteal.whistleCd.toFixed(1));

// wrong kill penalty
await p.evaluate(()=>{window.__AN.giveScore(200);window.__AN.step(1.5)});
if(!(await p.evaluate(()=>window.__AN.state().player.alive)))
  await p.evaluate(()=>window.__AN.step(4));
const npcKill=await p.evaluate(()=>window.__AN.killNpc());
await p.waitForTimeout(400);
const stNpc=await p.evaluate(()=>window.__AN.state().player);
ok('stab NPC hits',npcKill===true);
ok('wrong kill -100',stNpc.score===100,'score='+stNpc.score);

// kill hidden AI +100
await p.evaluate(()=>window.__AN.step(1.5)); // attack cd (game time, not wall)
const aiKill=await p.evaluate(()=>window.__AN.killAi());
await p.waitForTimeout(400);
const stAi=await p.evaluate(()=>window.__AN.state());
ok('stab AI hits',aiKill===true);
ok('kill hidden player +100',stAi.player.score===200,'score='+stAi.player.score);
ok('AI death counted (no lives limit)',stAi.ents.some(e=>e.kind==='ai'&&e.deaths===1));

// manual whistle: press = blow + exactly 10s cooldown, no auto-whistle
const w1=await p.evaluate(()=>window.__AN.whistle());
const stW=await p.evaluate(()=>window.__AN.state().player);
ok('manual whistle blows on press',w1===true&&stW.whistleCd>9,'whistleCd='+stW.whistleCd.toFixed(1));
const w2=await p.evaluate(()=>window.__AN.whistle());
ok('whistle blocked during 10s cooldown',w2===false);
await p.evaluate(()=>window.__AN.step(10.5));
const stW2=await p.evaluate(()=>window.__AN.state().player);
ok('whistle ready again after 10s',stW2.whistleCd<=0,'whistleCd='+stW2.whistleCd.toFixed(1));

// NO elimination by points (Amine 2026-12-22): lowest scorer crosses the
// 60s and 120s marks still playing, and can still score afterwards
await p.evaluate(()=>{window.__AN.start('souk');window.__AN.giveScore(-500);
  window.__AN.setTime(59)});
await p.evaluate(()=>window.__AN.step(2)); // crosses 60s
let stElim=await p.evaluate(()=>window.__AN.state());
ok('nobody eliminated at 60s mark',stElim.mode==='playing'&&stElim.ents.length===6&&
  stElim.ents.every(e=>!e.left),JSON.stringify(stElim.ents.map(e=>[e.name,e.score,e.left])));
await p.evaluate(()=>{window.__AN.setTime(119);window.__AN.step(2)}); // crosses 120s
stElim=await p.evaluate(()=>window.__AN.state());
ok('nobody eliminated at 120s mark',stElim.mode==='playing'&&stElim.ents.length===6&&
  stElim.ents.every(e=>!e.left));
if(!stElim.player.alive)await p.evaluate(()=>window.__AN.step(4));
const lowBefore=(await p.evaluate(()=>window.__AN.state().player)).score;
await p.evaluate(()=>window.__AN.stealNearest());
await p.waitForTimeout(300);
const lowAfter=(await p.evaluate(()=>window.__AN.state().player)).score;
ok('lowest scorer still scores after 120s',lowAfter>lowBefore,lowBefore+' -> '+lowAfter);

// AI actually moves/steals over time (slip/hunt basics: positions change, some score)
await p.evaluate(()=>window.__AN.start('office'));
await p.waitForTimeout(1000);
const aiBefore=await p.evaluate(()=>window.__AN.state().ents.filter(e=>e.kind==='ai').map(e=>[e.x,e.z]));
await p.evaluate(()=>window.__AN.step(14)); // game time (headless FPS varies)
const aiAfter=await p.evaluate(()=>window.__AN.state());
const moved=aiAfter.ents.filter(e=>e.kind==='ai')
  .filter((e,i)=>Math.hypot(e.x-aiBefore[i][0],e.z-aiBefore[i][1])>1.1).length;
ok('AI hidden players roam like NPCs',moved>=3,'moved='+moved+'/5');
console.log('AI scores after ~10s:',aiAfter.ents.filter(e=>e.kind==='ai').map(e=>e.score).join(','));

await browser.close();
console.log(fails?`VERIFY FAILED ${fails}`:'VERIFY ALL PASS');
process.exit(fails?1:0);
