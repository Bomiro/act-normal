// Navigation regression: NPCs + AI hidden players must keep covering ground
// on every map — never walk in place against an obstacle endlessly
// (Amine 2026-12-22: bots stuck walking in the same place because of obstacles).
import {createRequire} from 'module';import fs from 'fs';import os from 'os';import path from 'path';
const req=createRequire('/home/hatch/workspace/avatar-fight/package.json');
const {chromium}=req('playwright-core');
const exe=fs.readdirSync(path.join(os.homedir(),'.cache/ms-playwright')).filter(d=>d.startsWith('chromium_headless_shell')).sort().pop();
const browser=await chromium.launch({executablePath:path.join(os.homedir(),'.cache/ms-playwright',exe,'chrome-headless-shell-linux64','chrome-headless-shell'),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const base=process.env.GAME_URL||'http://localhost:8091/';
const SIM_SECONDS=+(process.env.NAV_SECONDS||180);
let fails=0;const ok=(n,c,extra='')=>{console.log((c?'PASS ':'FAIL ')+n+(extra?' '+extra:''));if(!c)fails++};
const ctx=await browser.newContext({viewport:{width:800,height:500},deviceScaleFactor:0.6});
const p=await ctx.newPage();
p.on('pageerror',e=>console.log('[pageerror]',String(e).slice(0,240)));
await p.addInitScript(()=>{localStorage.setItem('an_mqtt','ws://localhost:8883');
  localStorage.setItem('an_settings',JSON.stringify({quality:'perf',name:'أمين'}))});
await p.goto(base,{waitUntil:'commit',timeout:60000});
await p.waitForFunction(()=>window.__AN&&window.__AN.ready,{timeout:30000});

for(const map of['western','office','souk']){
  await p.evaluate(m=>window.__AN.start(m),map);
  // sample every 1s of sim time, stepping inside the page in 10s chunks
  const tracks=await p.evaluate(async secs=>{
    const samples=[];
    for(let t=0;t<secs;t++){
      window.__AN.step(1);
      const st=window.__AN.state();
      samples.push({
        ai:st.ents.filter(e=>e.kind==='ai').map(e=>({x:e.x,z:e.z,alive:e.alive})),
        npc:st.npcPos,
      });
    }
    return samples;
  },SIM_SECONDS);
  const analyse=(series,label)=>{
    // series: array per bot of {x,z,alive} per second
    let stuckBots=0,worstStuck=0,minTravel=1e9,totalTravel=0,minCells=1e9;
    const stuckList=[];
    series.forEach((pts,bi)=>{
      let travel=0,aliveSecs=0;const cells=new Set();
      let anchor=pts[0],anchorT=0,maxStuck=0;
      for(let t=0;t<pts.length;t++){
        const pt=pts[t];
        if(pt.alive)aliveSecs++;
        if(t>0&&pt.alive&&pts[t-1].alive)
          travel+=Math.hypot(pt.x-pts[t-1].x,pt.z-pts[t-1].z);
        cells.add(Math.floor(pt.x/4)+','+Math.floor(pt.z/4));
        if(!pt.alive){anchor=pt;anchorT=t;continue}
        if(Math.hypot(pt.x-anchor.x,pt.z-anchor.z)>0.6){anchor=pt;anchorT=t}
        else maxStuck=Math.max(maxStuck,t-anchorT);
      }
      // legit NPC pauses last up to ~5s; >8s in a 0.6m radius = stuck
      if(maxStuck>8){stuckBots++;stuckList.push(`${label}${bi}:${maxStuck}s`)}
      worstStuck=Math.max(worstStuck,maxStuck);
      minTravel=Math.min(minTravel,aliveSecs>20?travel/aliveSecs:9);totalTravel+=travel;
      minCells=Math.min(minCells,cells.size);
    });
    return{stuckBots,worstStuck,minTravel,avgTravel:totalTravel/series.length,minCells,stuckList};
  };
  const aiSeries=tracks[0].ai.map((_,i)=>tracks.map(s=>s.ai[i]));
  const npcSeries=tracks[0].npc.map((_,i)=>tracks.map(s=>s.npc[i]));
  const ai=analyse(aiSeries,'ai'),npc=analyse(npcSeries,'npc');
  console.log(`${map}: ${SIM_SECONDS}s sim | AI stuck=${ai.stuckBots}/5 worst=${ai.worstStuck}s travel min=${ai.minTravel.toFixed(0)}m avg=${ai.avgTravel.toFixed(0)}m cellsMin=${ai.minCells}`+
    ` | NPC stuck=${npc.stuckBots}/${npcSeries.length} worst=${npc.worstStuck}s travel min=${npc.minTravel.toFixed(0)}m avg=${npc.avgTravel.toFixed(0)}m cellsMin=${npc.minCells}`+
    (ai.stuckList.length||npc.stuckList.length?` | stuck: ${[...ai.stuckList,...npc.stuckList].slice(0,12).join(' ')}`:''));
  ok(`${map}: zero AI stuck >8s`,ai.stuckBots===0,ai.stuckList.join(' '));
  ok(`${map}: zero NPC stuck >8s`,npc.stuckBots===0,npc.stuckList.slice(0,8).join(' '));
  ok(`${map}: every AI covers ground while alive`,ai.minTravel>0.35,'minRate='+ai.minTravel.toFixed(2)+'m/s');
  ok(`${map}: every NPC covers ground while alive`,npc.minTravel>0.25,'minRate='+npc.minTravel.toFixed(2)+'m/s');
  ok(`${map}: bots visit distinct areas`,ai.minCells>=6&&npc.minCells>=5,`aiCells=${ai.minCells} npcCells=${npc.minCells}`);
}
await browser.close();
console.log(fails?`NAV FAILED ${fails}`:'NAV ALL PASS');
process.exit(fails?1:0);
