import * as THREE from 'three';
import mqtt from 'mqtt';
import {clamp,lerp,mulberry,angLerp,angDiff,mat,texMat,TEX} from './lib.js';
import {makeCharacter,randomOutfit} from './chars.js';
import {buildMap,MAP_META} from './maps.js';
import {initAudio,setVolume,setListener,SFX,startAmbience,stopAmbience,chirp,whistleStats,audioStats,spatialProbe} from './audio.js';

const $=id=>document.getElementById(id);
const settings=Object.assign({name:'',map:'western',diff:'normal',quality:'auto',volume:80,btnSize:100,btnOp:90,fps:false,aiFill:true,layout:{},look:0},
  JSON.parse(localStorage.getItem('an_settings')||'{}'));
function saveSettings(){localStorage.setItem('an_settings',JSON.stringify(settings))}

// ---------------- renderer / scene ----------------
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.04;
$('gl').appendChild(renderer.domElement);
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(58,1,0.1,320);
let sun=null,hemi=null,amb=null;
function resize(){
  const w=innerWidth,h=innerHeight;
  renderer.setSize(w,h);
  camera.aspect=w/h;camera.updateProjectionMatrix();
}
addEventListener('resize',()=>{resize();applyBtnSettings()});
let dynDpr=1.5;
function applyQuality(){
  const q=settings.quality,dev=devicePixelRatio||1;
  let dpr=1.5,shadow=2048,shadows=true;
  if(q==='perf'){dpr=1;shadow=1024;shadows=false}
  else if(q==='balanced'){dpr=Math.min(dev,1.5);shadow=1536}
  else if(q==='beauty'){dpr=Math.min(dev,2.2);shadow=2048}
  else if(q==='ultra'){dpr=Math.min(dev,3);shadow=4096}
  else dpr=dynDpr;
  renderer.setPixelRatio(dpr);
  if(sun){sun.castShadow=shadows;
    if(sun.shadow.mapSize.x!==shadow){sun.shadow.mapSize.set(shadow,shadow);
      if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}}}
  resize();
}

// ---------------- game state ----------------
const DIFF={
  easy:{detect:0.45,slipEvery:[7,13],stealCd:[6,12],huntSure:1.25,label:'سهل'},
  normal:{detect:0.8,slipEvery:[9,16],stealCd:[4,9],huntSure:1.0,label:'عادي'},
  hard:{detect:1.25,slipEvery:[12,20],stealCd:[2.5,6],huntSure:0.8,label:'صعب'},
};
const AI_NAMES=['يوسف','خديجة','عمر','سلمى','حمزة','مريم','أيوب','فاطمة','إلياس','نور','ريان','هبة'];
const G={
  mode:'menu', // menu | lobby | playing | ended
  mapId:settings.map,map:null,mapGroup:null,
  ents:[],npcs:[],items:[],player:null,
  time:0,roundLen:300,
  camYaw:0,camPitch:0.34,paused:false,over:false,
  online:false,isHost:false,seed:1,rng:Math.random,
  suspicion:0,lastDir:null,sharpTurn:0,stepT:0,chirpT:5,
  countdownT:0,respawnT:0,
};
let toastT=null;
function toast(msg,ms=2600){
  const t=$('toast');t.textContent=msg;t.style.opacity=1;
  clearTimeout(toastT);toastT=setTimeout(()=>t.style.opacity=0,ms);
}
function feed(html){
  const f=$('killfeed');const d=document.createElement('div');d.innerHTML=html;
  f.prepend(d);while(f.children.length>4)f.lastChild.remove();
  setTimeout(()=>{d.style.opacity=0;d.style.transition='opacity .6s';
    setTimeout(()=>d.remove(),650)},4200);
}

// ---------------- geometry helpers ----------------
function collideMove(ent,dt){
  const r=0.36;let{x,z}=ent.pos;
  x=clamp(x,-G.map.bounds.x,G.map.bounds.x);
  z=clamp(z,-G.map.bounds.z,G.map.bounds.z);
  for(const c of G.map.colliders){
    if(x>c.x1-r&&x<c.x2+r&&z>c.z1-r&&z<c.z2+r){
      const dl=x-(c.x1-r),dr=(c.x2+r)-x,dn=z-(c.z1-r),df=(c.z2+r)-z;
      const m=Math.min(dl,dr,dn,df);
      if(m===dl)x=c.x1-r;else if(m===dr)x=c.x2+r;
      else if(m===dn)z=c.z1-r;else z=c.z2+r;
    }
  }
  ent.pos.x=x;ent.pos.z=z;
}
function losClear(x1,z1,x2,z2){
  for(const c of G.map.los){
    if(segAabb(x1,z1,x2,z2,c))return false;
  }
  return true;
}
function segAabb(x1,z1,x2,z2,c){
  const dx=x2-x1,dz=z2-z1;let tmin=0,tmax=1;
  if(Math.abs(dx)<1e-9){if(x1<c.x1||x1>c.x2)return false}
  else{let t1=(c.x1-x1)/dx,t2=(c.x2-x1)/dx;if(t1>t2)[t1,t2]=[t2,t1];
    tmin=Math.max(tmin,t1);tmax=Math.min(tmax,t2);if(tmin>tmax)return false}
  if(Math.abs(dz)<1e-9){if(z1<c.z1||z1>c.z2)return false}
  else{let t1=(c.z1-z1)/dz,t2=(c.z2-z1)/dz;if(t1>t2)[t1,t2]=[t2,t1];
    tmin=Math.max(tmin,t1);tmax=Math.min(tmax,t2);if(tmin>tmax)return false}
  return tmax>0.02&&tmin<0.98;
}
function dist2d(a,b){return Math.hypot(a.pos.x-b.pos.x,a.pos.z-b.pos.z)}
// --- nav grid: A* over a 1m grid blocked by colliders (expanded by body
// radius), path smoothed by line-of-sight. The old route-graph segments
// crossed buildings/desks/stalls, so bots walked into obstacles forever.
function pointBlocked(x,z,pad=0.42){
  if(Math.abs(x)>G.map.bounds.x||Math.abs(z)>G.map.bounds.z)return true;
  for(const c of G.map.colliders)
    if(x>c.x1-pad&&x<c.x2+pad&&z>c.z1-pad&&z<c.z2+pad)return true;
  return false;
}
function walkClear(x1,z1,x2,z2,pad=0.42){
  for(const c of G.map.colliders){
    if(segAabb(x1,z1,x2,z2,{x1:c.x1-pad,x2:c.x2+pad,z1:c.z1-pad,z2:c.z2+pad}))
      return false;
  }
  return true;
}
function navGrid(){
  if(G.map._nav)return G.map._nav;
  const cell=1,bx=G.map.bounds.x,bz=G.map.bounds.z;
  const nx=Math.ceil(bx*2/cell)+1,nz=Math.ceil(bz*2/cell)+1;
  const blocked=new Uint8Array(nx*nz);
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const x=-bx+i*cell,z=-bz+j*cell;
    if(pointBlocked(x,z,0.48))blocked[j*nx+i]=1;
  }
  G.map._nav={cell,bx,bz,nx,nz,blocked};
  return G.map._nav;
}
function pathTo(fromX,fromZ,toX,toZ){
  const nav=navGrid(),{cell,bx,bz,nx,nz,blocked}=nav;
  const toCell=(x,z)=>[clamp(Math.round((x+bx)/cell),0,nx-1),
                       clamp(Math.round((z+bz)/cell),0,nz-1)];
  const cellXY=(i,j)=>[-bx+i*cell,-bz+j*cell];
  const freeCell=(ci,cj)=>{
    if(!blocked[cj*nx+ci])return[ci,cj];
    for(let r=1;r<Math.max(nx,nz);r++)
      for(let dj=-r;dj<=r;dj++)for(let di=-r;di<=r;di++){
        if(Math.max(Math.abs(di),Math.abs(dj))!==r)continue;
        const i=ci+di,j=cj+dj;
        if(i>=0&&j>=0&&i<nx&&j<nz&&!blocked[j*nx+i])return[i,j];
      }
    return[ci,cj];
  };
  const [si,sj]=freeCell(...toCell(fromX,fromZ));
  const [gi,gj]=freeCell(...toCell(toX,toZ));
  const start=sj*nx+si,goal=gj*nx+gi;
  if(start===goal){
    return pointBlocked(toX,toZ)?[{x:cellXY(gi,gj)[0],z:cellXY(gi,gj)[1]}]
                                 :[{x:toX,z:toZ}];
  }
  // A* (8-dir, no corner cutting)
  const gScore=new Float32Array(nx*nz).fill(Infinity);
  const came=new Int32Array(nx*nz).fill(-1);
  const closed=new Uint8Array(nx*nz);
  const heap=[[Math.hypot(gi-si,gj-sj),start]];gScore[start]=0;
  const push=(f,id)=>{heap.push([f,id]);let i=heap.length-1;
    while(i>0){const par=(i-1)>>1;if(heap[par][0]<=heap[i][0])break;
      [heap[par],heap[i]]=[heap[i],heap[par]];i=par}};
  const pop=()=>{const top=heap[0],last=heap.pop();
    if(heap.length){heap[0]=last;let i=0;
      for(;;){let l=2*i+1,r=l+1,m=i;
        if(l<heap.length&&heap[l][0]<heap[m][0])m=l;
        if(r<heap.length&&heap[r][0]<heap[m][0])m=r;
        if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m}}
    return top};
  let found=false;
  while(heap.length){
    const[,cur]=pop();
    if(closed[cur])continue;closed[cur]=1;
    if(cur===goal){found=true;break}
    const ci=cur%nx,cj=(cur/nx)|0;
    for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){
      if(!di&&!dj)continue;
      const i=ci+di,j=cj+dj;
      if(i<0||j<0||i>=nx||j>=nz||blocked[j*nx+i])continue;
      if(di&&dj&&(blocked[cj*nx+i]||blocked[j*nx+ci]))continue;
      const id=j*nx+i,cost=gScore[cur]+(di&&dj?1.414:1);
      if(cost<gScore[id]){
        gScore[id]=cost;came[id]=cur;
        push(cost+Math.hypot(gi-i,gj-j),id);
      }
    }
  }
  if(!found)return[{x:fromX,z:fromZ}]; // unreachable: stay, caller re-picks
  const cells=[];let cur=goal;
  while(cur!==-1){cells.unshift(cur);cur=came[cur]}
  let pts=cells.map(id=>{const[x,z]=cellXY(id%nx,(id/nx)|0);return{x,z}});
  if(!pointBlocked(toX,toZ))pts.push({x:toX,z:toZ});
  // smooth: greedy line-of-sight shortcutting from current position
  const out=[];let ax=fromX,az=fromZ,i=0;
  while(i<pts.length){
    let j=pts.length-1;
    while(j>i&&!walkClear(ax,az,pts[j].x,pts[j].z))j--;
    out.push(pts[j]);ax=pts[j].x;az=pts[j].z;i=j+1;
  }
  return out.length?out:[{x:toX,z:toZ}];
}

// ---------------- entities ----------------
let entSeq=0;
function makeEnt(kind,name,outfit,x,z,rng){
  const char=makeCharacter(outfit);
  char.g.position.set(x,0,z);
  G.mapGroup.add(char.g);
  const ent={
    id:kind+'-'+(entSeq++),kind,name,char,outfit,
    pos:char.g.position,heading:rng()*Math.PI*2,speed:0,curSpeed:0,
    score:0,kills:0,deaths:0,alive:true,deadT:0,left:false,
    whistleCd:0,whistleAiT:14+rng()*26,morphCd:0,morphAiT:16+rng()*30,path:[],pauseT:rng()*2,lookYaw:0,lookT:rng()*3,
    state:'blend',target:null,suspects:new Map(),thinkT:rng()*0.5,
    slipT:6+rng()*10,slipKind:null,slipDur:0,stealCd:2+rng()*5,badItem:-1,badItemT:0,
    stunT:0,attackCd:0,investigate:null,walkPhase:rng()*10,
    stuckT:0,anchorX:x,anchorZ:z,detourT:0,detourX:x,detourZ:z,pathGoal:null,
    netX:x,netZ:z,netHeading:0,netSpeed:0,remoteId:null,
    baseSpeed:1.5+rng()*0.32,
  };
  char.g.rotation.y=ent.heading;
  return ent;
}
function allActors(){return[...G.ents,...G.npcs]}
function hiddenPlayers(){return G.ents.filter(e=>e.kind!=='npc')}

function steer(ent,dt,tx,tz,speed,turnRate=1.7){
  let gx=tx,gz=tz;
  if(ent.detourT>0){ent.detourT-=dt;gx=ent.detourX;gz=ent.detourZ}
  const dx=gx-ent.pos.x,dz=gz-ent.pos.z;
  const d=Math.hypot(dx,dz);
  if(d<0.4&&ent.detourT<=0){ent.curSpeed=0;return true}
  let mx=dx/(d||1),mz=dz/(d||1);
  // obstacle avoidance: feeler ahead, deflect around whatever blocks it
  if(pointBlocked(ent.pos.x+mx*1.05,ent.pos.z+mz*1.05)){
    let best=null,bestDot=-2;
    for(const a of[0.7,-0.7,1.25,-1.25,1.9,-1.9]){
      const ca=Math.cos(a),sa=Math.sin(a);
      const rx=mx*ca-mz*sa,rz=mx*sa+mz*ca;
      if(pointBlocked(ent.pos.x+rx*1.05,ent.pos.z+rz*1.05))continue;
      const dot=rx*mx+rz*mz;
      if(dot>bestDot){bestDot=dot;best=[rx,rz]}
    }
    if(best){mx=best[0];mz=best[1]}
  }
  // separation so crowds don't jam into one blob
  for(const o of allActors()){
    if(o===ent||!o.alive)continue;
    const ox=ent.pos.x-o.pos.x,oz=ent.pos.z-o.pos.z;
    const od=Math.hypot(ox,oz);
    if(od>0.01&&od<0.85){mx+=ox/od*(0.85-od)*0.9;mz+=oz/od*(0.85-od)*0.9}
  }
  const ml=Math.hypot(mx,mz)||1;mx/=ml;mz/=ml;
  const want=Math.atan2(mx,mz);
  ent.heading=angLerp(ent.heading,want,dt*turnRate);
  const align=Math.cos(angDiff(ent.heading,want));
  const sp=speed*clamp(align,0.15,1);
  ent.pos.x+=Math.sin(ent.heading)*sp*dt;
  ent.pos.z+=Math.cos(ent.heading)*sp*dt;
  ent.curSpeed=sp;
  collideMove(ent,dt);
  // stuck watchdog: trying to move but no progress -> sidestep + skip waypoint
  if(Math.hypot(ent.pos.x-ent.anchorX,ent.pos.z-ent.anchorZ)>0.55){
    ent.anchorX=ent.pos.x;ent.anchorZ=ent.pos.z;ent.stuckT=0;
  }else{
    ent.stuckT+=dt;
    if(ent.stuckT>1.7){
      ent.stuckT=0;ent.anchorX=ent.pos.x;ent.anchorZ=ent.pos.z;
      const side=Math.random()<0.5?1:-1;
      for(const a of[side*1.5,-side*1.5,side*2.4,-side*2.4,Math.PI]){
        const px=ent.pos.x+Math.sin(ent.heading+a)*1.9;
        const pz=ent.pos.z+Math.cos(ent.heading+a)*1.9;
        if(!pointBlocked(px,pz)){
          ent.detourX=px;ent.detourZ=pz;ent.detourT=1.1;break;
        }
      }
      if(ent.path.length>1)ent.path.shift();
      else if(ent.pathGoal)
        ent.path=pathTo(ent.pos.x,ent.pos.z,ent.pathGoal.x,ent.pathGoal.z);
    }
  }
  return Math.hypot(tx-ent.pos.x,tz-ent.pos.z)<0.85;
}
function followPath(ent,dt,speed,turnRate){
  if(ent.path.length)ent.pathGoal=ent.path[ent.path.length-1];
  while(ent.path.length){
    const p=ent.path[0];
    if(Math.hypot(p.x-ent.pos.x,p.z-ent.pos.z)<0.85)ent.path.shift();
    else break;
  }
  if(!ent.path.length){ent.curSpeed=0;return true}
  const p=ent.path[0];
  if(steer(ent,dt,p.x,p.z,speed,turnRate)&&ent.path.length>1)ent.path.shift();
  return ent.path.length===0;
}
function wanderTarget(ent,rng){
  const R=G.map.routes;
  for(let tries=0;tries<8;tries++){
    const node=R.nodes[(rng()*R.nodes.length)|0];
    const x=node.x+(rng()-0.5)*2.4,z=node.z+(rng()-0.5)*2.4;
    if(pointBlocked(x,z))continue;
    if(tries<5&&Math.hypot(x-ent.pos.x,z-ent.pos.z)<7)continue;
    ent.path=pathTo(ent.pos.x,ent.pos.z,x,z);
    if(ent.path.length)return;
  }
  ent.path=[];
}
// ---------------- steal items ----------------
function itemMesh(kind){
  const g=new THREE.Group();
  const gold=mat(0xf2c14e,{emissive:0x775511});
  if(kind==='gold'||kind==='jewel'){
    for(let i=0;i<5;i++){const c=new THREE.Mesh(new THREE.CylinderGeometry(0.11,0.11,0.035,12),gold);
      c.position.set((Math.random()-0.5)*0.3,0.05+i*0.02,(Math.random()-0.5)*0.3);g.add(c)}
    if(kind==='jewel'){const j=new THREE.Mesh(new THREE.OctahedronGeometry(0.16),
      mat(0x37e0c8,{emissive:0x0e6e5e}));j.position.y=0.24;g.add(j)}
  }else if(kind==='bottle'){
    const b=new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.11,0.42,10),
      mat(0x2e7d5b,{emissive:0x0e3a28}));b.position.y=0.21;g.add(b);
    const n=new THREE.Mesh(new THREE.CylinderGeometry(0.035,0.06,0.18,8),mat(0x2e7d5b));
    n.position.y=0.5;g.add(n);
  }else if(kind==='bag'){
    const b=new THREE.Mesh(new THREE.SphereGeometry(0.26,12,10),mat(0x8a6a44));
    b.scale.y=0.9;b.position.y=0.22;g.add(b);
    const tie=new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.13,0.14,9),mat(0x6b4e2c));
    tie.position.y=0.48;g.add(tie);
    const coin=new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.09,0.03,12),gold);
    coin.position.set(0,0.3,0.24);coin.rotation.x=Math.PI/2;g.add(coin);
  }else if(kind==='watch'||kind==='badge'){
    const w=new THREE.Mesh(new THREE.CylinderGeometry(0.15,0.15,0.05,16),gold);
    w.rotation.x=Math.PI/2.4;w.position.y=0.18;g.add(w);
    if(kind==='badge'){const s=new THREE.Mesh(new THREE.OctahedronGeometry(0.11),gold);
      s.scale.z=0.4;s.position.set(0,0.18,0.05);g.add(s)}
  }else if(kind==='gun'){
    const b=new THREE.Mesh(new THREE.BoxGeometry(0.07,0.13,0.42),mat(0x2b2f36));
    b.position.y=0.14;b.rotation.y=0.5;g.add(b);
    const grip=new THREE.Mesh(new THREE.BoxGeometry(0.06,0.2,0.09),mat(0x4a2f18));
    grip.position.set(0.08,0.05,-0.12);grip.rotation.z=0.4;g.add(grip);
  }else if(kind==='laptop'){
    const base=new THREE.Mesh(new THREE.BoxGeometry(0.52,0.04,0.36),mat(0x9aa4ac));
    base.position.y=0.03;g.add(base);
    const scr=new THREE.Mesh(new THREE.BoxGeometry(0.52,0.36,0.03),mat(0x23272e));
    scr.position.set(0,0.2,-0.17);scr.rotation.x=-0.25;g.add(scr);
    const glow=new THREE.Mesh(new THREE.PlaneGeometry(0.46,0.3),
      mat(0x7ee787,{emissive:0x1d7a3a}));
    glow.position.set(0,0.2,-0.15);glow.rotation.x=-0.25;g.add(glow);
  }else if(kind==='phone'){
    const p=new THREE.Mesh(new THREE.BoxGeometry(0.2,0.035,0.4),mat(0x23272e));
    p.position.y=0.04;p.rotation.y=0.6;g.add(p);
    const scr=new THREE.Mesh(new THREE.PlaneGeometry(0.17,0.36),
      mat(0x7ee787,{emissive:0x1d7a3a}));
    scr.rotation.x=-Math.PI/2;scr.rotation.z=-0.6;scr.position.y=0.065;g.add(scr);
  }else if(kind==='coffee'){
    const cup=new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.07,0.2,12),mat(0xf5f2ea));
    cup.position.y=0.1;g.add(cup);
    const lid=new THREE.Mesh(new THREE.CylinderGeometry(0.095,0.095,0.04,12),mat(0xb03a2e));
    lid.position.y=0.21;g.add(lid);
  }else if(kind==='doc'){
    const d=new THREE.Mesh(new THREE.BoxGeometry(0.42,0.06,0.56),mat(0xf5f2ea));
    d.position.y=0.04;d.rotation.y=0.4;g.add(d);
    const seal=new THREE.Mesh(new THREE.CylinderGeometry(0.08,0.08,0.03,12),
      mat(0xb03a2e,{emissive:0x440f0a}));
    seal.position.y=0.09;g.add(seal);
  }else if(kind==='spice'||kind==='fruit'){
    const mound=new THREE.Mesh(new THREE.ConeGeometry(0.3,0.44,12),
      mat(kind==='spice'?0xc0392b:0xe67e22,{emissive:0x331106}));
    mound.position.y=0.24;g.add(mound);
    const bowl=new THREE.Mesh(new THREE.CylinderGeometry(0.36,0.28,0.2,12),mat(0x8a6a4a));
    bowl.position.y=0.1;g.add(bowl);
  }else if(kind==='pot'){
    const p=new THREE.Mesh(new THREE.SphereGeometry(0.27,14,11),mat(0x1f7a8c,{emissive:0x0a323c}));
    p.scale.y=1.15;p.position.y=0.3;g.add(p);
    const neck=new THREE.Mesh(new THREE.CylinderGeometry(0.13,0.18,0.2,10),mat(0x1f7a8c));
    neck.position.y=0.62;g.add(neck);
  }else if(kind==='fabric'){
    const roll=new THREE.Mesh(new THREE.CylinderGeometry(0.17,0.17,0.85,12),
      mat(0xb03a2e,{emissive:0x330a08}));
    roll.rotation.z=Math.PI/2;roll.position.y=0.18;g.add(roll);
    const roll2=new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.14,0.8,12),mat(0x2e6e8c));
    roll2.rotation.z=Math.PI/2;roll2.position.set(0,0.42,0.05);g.add(roll2);
  }else{
    const b=new THREE.Mesh(new THREE.OctahedronGeometry(0.22),gold);
    b.position.y=0.25;g.add(b);
  }
  g.traverse(o=>{if(o.isMesh)o.castShadow=true});
  // green outline ring + glow pillar
  const ring=new THREE.Mesh(new THREE.RingGeometry(0.42,0.56,28),
    new THREE.MeshBasicMaterial({color:0x51ff7a,transparent:true,opacity:0.8,side:THREE.DoubleSide,depthWrite:false}));
  ring.rotation.x=-Math.PI/2;ring.position.y=-0.32;g.add(ring);
  const pillar=new THREE.Mesh(new THREE.CylinderGeometry(0.3,0.44,1.7,14,1,true),
    new THREE.MeshBasicMaterial({color:0x51ff7a,transparent:true,opacity:0.07,side:THREE.DoubleSide,depthWrite:false}));
  pillar.position.y=0.65;g.add(pillar);
  g.userData.ring=ring;g.userData.pillar=pillar;
  return g;
}
function spawnItems(rng){
  G.items=G.map.stealSpots.map((s,i)=>{
    const mesh=itemMesh(s.kind);
    mesh.position.set(s.x,s.y+0.34,s.z);
    G.mapGroup.add(mesh);
    return{idx:i,...s,mesh,active:true,respawnT:0,value:40+((rng()*5)|0)*15};
  });
}

// ---------------- round setup ----------------
function clearScene(){
  if(G.mapGroup){scene.remove(G.mapGroup);
    G.mapGroup.traverse(o=>{if(o.isMesh&&o.geometry&&o.geometry.dispose)o.geometry.dispose()});
    G.mapGroup=null}
  if(sun){scene.remove(sun);scene.remove(sun.target);sun=null}
  if(hemi){scene.remove(hemi);hemi=null}
  if(amb){scene.remove(amb);amb=null}
  G.ents=[];G.npcs=[];G.items=[];G.player=null;
}
function setupMap(mapId){
  clearScene();
  G.mapId=mapId;
  G.map=buildMap(mapId);
  G.mapGroup=new THREE.Group();
  G.mapGroup.add(G.map.group);
  scene.add(G.mapGroup);
  scene.background=new THREE.Color(G.map.sky);
  scene.fog=new THREE.Fog(G.map.fog[0],G.map.fog[1],G.map.fog[2]);
  hemi=new THREE.HemisphereLight(G.map.hemi.sky,G.map.hemi.ground,G.map.hemi.intensity);
  scene.add(hemi);
  amb=new THREE.AmbientLight(0xffffff,0.22);scene.add(amb);
  sun=new THREE.DirectionalLight(G.map.sun.color,G.map.sun.intensity);
  sun.position.set(...G.map.sun.pos);
  sun.castShadow=true;
  sun.shadow.camera.left=-52;sun.shadow.camera.right=52;
  sun.shadow.camera.top=46;sun.shadow.camera.bottom=-46;
  sun.shadow.camera.near=4;sun.shadow.camera.far=150;
  sun.shadow.bias=-0.0006;sun.shadow.normalBias=0.03;
  scene.add(sun);scene.add(sun.target);
  // warm point accents for western/souk evenings
  if(mapId!=='office'){
    const p=new THREE.PointLight(0xffb84d,60,34,1.8);
    p.position.set(0,5.5,0);G.mapGroup.add(p);
  }
  applyQuality();
}
function shuffled(arr,rng){const a=[...arr];for(let i=a.length-1;i>0;i--){const j=(rng()*(i+1))|0;[a[i],a[j]]=[a[j],a[i]]}return a}

function startRound(opts={}){
  // opts: {mapId, seed, roster:[{id,name,kind}], aiCount, online, isHost}
  initAudio();
  const seed=opts.seed||((Math.random()*1e9)|0);
  G.seed=seed;G.rng=mulberry(seed);
  const rng=G.rng;
  G.freezeCam=false;G.paused=false;
  G.online=!!opts.online;G.isHost=opts.online?!!opts.isHost:true;
  setupMap(opts.mapId||settings.map);
  entSeq=0;
  const spawns=shuffled(G.map.spawns,rng);
  let spawnIdx=0;
  const nextSpawn=()=>spawns[spawnIdx++%spawns.length];
  // player
  const pSpawn=nextSpawn();
  G.player=makeEnt('player',settings.name||'أمين',randomOutfit(rng,G.map.theme),pSpawn[0],pSpawn[1],rng);
  G.player.id='me';
  G.ents.push(G.player);
  // remote players
  for(const r of opts.roster||[]){
    if(r.id===NET.myId)continue;
    const s=nextSpawn();
    const e=makeEnt('remote',r.name,randomOutfit(rng,G.map.theme),s[0],s[1],rng);
    e.remoteId=r.id;e.id='remote-'+r.id;
    e.netX=s[0];e.netZ=s[1];
    G.ents.push(e);
  }
  // AI hidden players
  const aiCount=opts.aiCount!==undefined?opts.aiCount:5;
  const names=shuffled(AI_NAMES,rng);
  for(let i=0;i<aiCount;i++){
    const s=nextSpawn();
    const e=makeEnt('ai',names[i%names.length],randomOutfit(rng,G.map.theme),s[0],s[1],rng);
    e.id='ai-'+i;
    G.ents.push(e);
  }
  // NPC crowd
  for(let i=0;i<G.map.npcCount;i++){
    const R=G.map.routes;
    const node=R.nodes[(rng()*R.nodes.length)|0];
    const x=node.x+(rng()-0.5)*3,z=node.z+(rng()-0.5)*3;
    const e=makeEnt('npc','NPC',randomOutfit(rng,G.map.theme),x,z,rng);
    e.id='npc-'+i;
    collideMove(e,0);
    wanderTarget(e,rng);
    G.npcs.push(e);
  }
  spawnItems(rng);
  G.time=0;G.over=false;G.paused=false;
  G.suspicion=0;G.countdownT=3.2;G.respawnT=0;
  G.camYaw=G.player.heading+Math.PI;
  G.mode='playing';
  $('menu').style.display='none';
  $('lobby').classList.remove('on');
  $('end-overlay').classList.remove('on');
  $('elim-overlay').classList.remove('on');
  $('pause-overlay').classList.remove('on');
  $('hud').classList.add('on');
  $('vignette').style.display='block';
  $('killfeed').innerHTML='';
  $('grey').style.opacity=0;
  applyBtnSettings();
  startAmbience(G.map.theme);
  updateHud(true);
  toast('تخبّى… سرق الأخضر… وتصرّف عادي 🤫',3400);
}

// ---------------- combat / scoring ----------------
const tracers=[];
function tracer(x1,y1,z1,x2,y2,z2){
  const geo=new THREE.BufferGeometry().setFromPoints(
    [new THREE.Vector3(x1,y1,z1),new THREE.Vector3(x2,y2,z2)]);
  const line=new THREE.Line(geo,new THREE.LineBasicMaterial({color:0xffd98a,transparent:true,opacity:0.95}));
  scene.add(line);tracers.push({line,t:0.14});
  const flash=new THREE.PointLight(0xffb84d,26,11,2);
  flash.position.set(x1,y1,z1);scene.add(flash);
  tracers.push({line:flash,t:0.09,isLight:true});
}
const bursts=[];
function burst(x,y,z,color=0x51ff7a,n=16){
  const geo=new THREE.BufferGeometry();
  const pos=new Float32Array(n*3),vel=[];
  for(let i=0;i<n;i++){pos.set([x,y,z],i*3);
    vel.push([(Math.random()-0.5)*2.6,Math.random()*2.6+0.8,(Math.random()-0.5)*2.6])}
  geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
  const pts=new THREE.Points(geo,new THREE.PointsMaterial({color,size:0.11,transparent:true,opacity:1}));
  scene.add(pts);bursts.push({pts,vel,t:0.7});
}
// NO revealing mark on a killer/shooter/whistler (Amine's rulings
// 2026-12-22/23): no red marker, no minimap dot, no direction arrow.
// Direction is identified BY LISTENING to spatial audio only.
const sndPos=ent=>({x:ent.pos.x,y:1.45,z:ent.pos.z});
function addScore(ent,delta,why,opts={}){
  ent.score+=delta;
  if(ent===G.player){
    toast((delta>0?'+':'')+delta+' — '+why,2000);
    if(delta>0&&!opts.silent)SFX.coin();
    updateHud(true);
  }
}
function nearestTarget(attacker,weapon){
  const range=weapon==='stab'?2.05:26;
  const cone=weapon==='stab'?1.15:0.34;
  let best=null,bestScore=1e9;
  for(const e of allActors()){
    if(e===attacker||!e.alive)continue;
    const dx=e.pos.x-attacker.pos.x,dz=e.pos.z-attacker.pos.z;
    const d=Math.hypot(dx,dz);
    if(d>range||d<0.01)continue;
    const ang=angDiff(attacker.heading,Math.atan2(dx,dz));
    if(ang>cone)continue;
    if(!losClear(attacker.pos.x,attacker.pos.z,e.pos.x,e.pos.z))continue;
    const score=d+ang*3;
    if(score<bestScore){bestScore=score;best=e}
  }
  return best;
}
function attack(attacker,weapon,fromNet=false){
  if(!attacker.alive||attacker.attackCd>0||G.over)return null;
  attacker.attackCd=weapon==='stab'?0.85:1.15;
  if(weapon==='stab'){attacker.char.stab();
    if(attacker===G.player)SFX.stabOwn();else SFX.stabAt(sndPos(attacker))}
  else{
    attacker.char.shootPose();
    if(attacker===G.player)SFX.shootOwn();else SFX.shootAt(sndPos(attacker));
    // AI reaction is fair: only an AI that clearly SAW the shooter (close,
    // line of sight, facing him) knows who it was. Everyone else just hears
    // a shot and investigates the general area — the killer stays hidden.
    for(const ai of G.ents){
      if(ai.kind!=='ai'||ai===attacker||!ai.alive)continue;
      const d=dist2d(ai,attacker);
      const saw=d<19&&losClear(ai.pos.x,ai.pos.z,attacker.pos.x,attacker.pos.z)&&
        Math.cos(angDiff(ai.heading,Math.atan2(attacker.pos.x-ai.pos.x,attacker.pos.z-ai.pos.z)))>0.15;
      if(saw)ai.suspects.set(attacker.id,(ai.suspects.get(attacker.id)||0)+1.25);
      else if(d<42){
        const a=Math.random()*Math.PI*2,r=3+Math.random()*4;
        ai.investigate={x:attacker.pos.x+Math.sin(a)*r,
          z:attacker.pos.z+Math.cos(a)*r,t:9};
        ai.path=[];
      }
    }
  }
  const target=nearestTarget(attacker,weapon);
  if(weapon==='shoot'){
    // muzzle flash only — no tracer line pointing back at the shooter
    tracer(attacker.pos.x+Math.sin(attacker.heading)*0.5,1.42,
      attacker.pos.z+Math.cos(attacker.heading)*0.5,
      attacker.pos.x+Math.sin(attacker.heading)*0.5,1.42,
      attacker.pos.z+Math.cos(attacker.heading)*0.5);
  }
  if(!target)return null;
  // online: victim/host resolves; still show locally
  if(G.online&&!fromNet){
    NET.send({t:'kill',target:target.id,weapon,attacker:attacker.id});
    if(target.kind==='remote')return target; // wait for victim confirm via state/died
  }
  applyKill(attacker,target,weapon);
  return target;
}
function applyKill(attacker,target,weapon){
  if(!target.alive)return;
  target.alive=false;target.deadT=3.2;target.curSpeed=0;target.path=[];
  burst(target.pos.x,1.2,target.pos.z,target.kind==='npc'?0xff9c8a:0xff5252,22);
  if(target.kind==='npc'){
    // penalty is points only — no visual mark/stun betraying the killer
    addScore(attacker,-100,'قتلتي NPC بريء!');
    feed(`NPC بريء مات 😬`);
    if(attacker===G.player)SFX.hurt();
    // crowd scatters a bit
    for(const n of G.npcs)if(n.alive&&dist2d(n,target)<7){n.pauseT=0;n.slipDur=1.2;n.slipKind='scatter'}
  }else{
    // No elimination by points and no limited lives (Amine's ruling
    // 2026-12-22): death only means respawn; everyone plays until time-up.
    target.deaths++;attacker.kills++;
    addScore(attacker,100,'صيدتي لاعب مخبّي!');
    feed(`☠ <b>${target.name}</b> مات`); // victim only — killer stays hidden
    if(target===G.player){
      SFX.death();
      $('grey').style.opacity=1;
      $('elim-title').textContent='متّي!';
      $('elim-sub').textContent='قتلك لاعب مخبّي — غادي ترجع، ما كاينش خروج حتى يسالي الوقت';
      $('elim-overlay').classList.add('on');
      $('respawn-count').textContent='3';
      G.respawnT=3.2;
    }else if(attacker===G.player)SFX.coin();
  }
  updateHud(true);
}
function swapCharacter(ent){
  // rebuild mesh with ent.outfit; ent.pos aliases char.g.position, so it
  // MUST be rebound to the new mesh or movement/camera update a removed
  // object while the visible character stays frozen (the respawn bug).
  const old=ent.char;
  const fresh=makeCharacter(ent.outfit);
  fresh.g.position.copy(ent.pos);fresh.g.rotation.y=ent.heading;
  G.mapGroup.remove(old.g);G.mapGroup.add(fresh.g);
  ent.char=fresh;
  ent.pos=fresh.g.position;
}
const MORPH_RANGE=3.2,MORPH_COOLDOWN=5;
function nearestActor(ent,maxD=MORPH_RANGE){
  let best=null,bd=maxD;
  for(const o of allActors()){
    if(o===ent||!o.alive)continue;
    const d=dist2d(ent,o);
    if(d<bd){bd=d;best=o}
  }
  return best;
}
function morphInto(ent,target,fromNet=false){
  if(!ent.alive||!target||ent.morphCd>0)return false;
  // exact duplicate look: same outfit object values, no tint/marker change;
  // the copied character keeps existing, so now at least two look identical
  ent.outfit=JSON.parse(JSON.stringify(target.outfit));
  swapCharacter(ent);
  ent.morphCd=MORPH_COOLDOWN;
  burst(ent.pos.x,1.1,ent.pos.z,0xd8cfc0,10); // subtle puff, own character only
  if(ent===G.player){
    SFX.act();
    // morphing out of sight breaks identification; seen up close stays fair
    let seen=false;
    for(const ai of G.ents){
      if(ai.kind!=='ai'||!ai.alive)continue;
      const d=dist2d(ai,ent);
      const watching=d<13&&losClear(ai.pos.x,ai.pos.z,ent.pos.x,ent.pos.z)&&
        Math.cos(angDiff(ai.heading,Math.atan2(ent.pos.x-ai.pos.x,ent.pos.z-ai.pos.z)))>0.1;
      if(watching)seen=true;
      else if(ai.suspects.has(ent.id))
        ai.suspects.set(ent.id,Math.min(ai.suspects.get(ent.id),0.15));
    }
    if(!seen)G.suspicion=Math.max(0,G.suspicion-0.5);
    toast(seen?'نسختي الشكل — ولكن شي واحد شافك!':'نسختي الشكل — دابا كتشبه ليه بالضبط',2200);
  }
  if(G.online&&!fromNet&&(ent===G.player||(G.isHost&&ent.kind==='ai')))
    NET.send({t:'morph',id:ent.kind==='ai'?ent.id:null,outfit:ent.outfit});
  updateHud(true);
  return true;
}
function playerMorph(){
  if(G.mode!=='playing'||G.paused||G.countdownT>0)return false;
  const p=G.player;if(!p.alive)return false;
  if(p.morphCd>0){toast(`تسنى ${Math.ceil(p.morphCd)} ثواني باش تنسخ مرة أخرى`,1400);return false}
  const t=nearestActor(p);
  if(!t){toast('قرّب من شي شخصية باش تنسخ شكلها',1600);return false}
  return morphInto(p,t);
}
function respawn(ent){
  const rng=G.rng;
  const s=G.map.spawns[(rng()*G.map.spawns.length)|0];
  ent.pos.x=s[0];ent.pos.z=s[1];
  ent.alive=true;ent.deadT=0;ent.whistleCd=0;ent.path=[];
  ent.char.body.rotation.x=0;ent.char.body.position.y=0;
  ent.outfit=randomOutfit(rng,G.map.theme);
  swapCharacter(ent);
  ent.stunT=0;ent.curSpeed=0;ent.morphCd=0;ent.investigate=null;
  if(ent===G.player){
    $('grey').style.opacity=0;
    $('elim-overlay').classList.remove('on');
    toast('رجعتي بهوية جديدة — تصرّف عادي',2600);
  }
  if(G.online&&(ent===G.player||(G.isHost&&ent.kind==='ai')))
    NET.send({t:'respawn',id:ent.kind==='ai'?ent.id:null,outfit:ent.outfit});
  updateHud(true);
}
function stealItem(ent,item,fromNet=false){
  if(!item.active||!ent.alive)return false;
  // Stealing is invisible (Amine's ruling 2026-12-22): no raised-hands
  // animation, no effect/marker/sound for others, no AI suspicion from the
  // steal itself. The character stays in normal walk/idle posture, the
  // item simply disappears, feedback is only on the thief's own HUD.
  item.active=false;item.fadeT=0.7;item.respawnT=14;
  addScore(ent,item.value,'سرقة ناجحة',{silent:true});
  // STEALING IS SILENT (2026-12-23): no world sound at all, nobody hears
  // the loot being taken. Only a soft private tick in the thief's ears.
  if(ent===G.player)SFX.stealPrivate();
  if(G.online&&!fromNet&&(ent===G.player||(G.isHost&&ent.kind==='ai')))
    NET.send({t:'steal',item:item.idx,score:ent.score,ai:ent.kind==='ai'?ent.id:null});
  updateHud(true);
  return true;
}
function nearestItem(ent,maxD=2.3){
  let best=null,bd=maxD;
  for(const it of G.items){
    if(!it.active)continue;
    const d=Math.hypot(it.x-ent.pos.x,it.z-ent.pos.z);
    if(d<bd){bd=d;best=it}
  }
  return best;
}
const WHISTLE_COOLDOWN=10;
function whistleBlow(ent,fromNet=false){
  if(!ent.alive||ent.whistleCd>0)return false;
  ent.whistleCd=WHISTLE_COOLDOWN;
  // voluntary tell: spatial sound ONLY — no arrow/mark/feed. Others
  // identify the direction by listening (correct HRTF panning).
  if(ent===G.player)SFX.whistleOwn();else SFX.whistleAt(sndPos(ent));
  if(ent===G.player)toast('صفّرتي! اللي قريب سمعك — الصفارة الجاية بعد 10 ثواني',2600);
  for(const ai of G.ents)if(ai.kind==='ai'&&ai!==ent&&ai.alive&&dist2d(ai,ent)<26)
    ai.suspects.set(ent.id,(ai.suspects.get(ent.id)||0)+0.3);
  if(G.online&&!fromNet)NET.send({t:'whistle',id:ent.id});
  updateHud(true);
  return true;
}
function playerWhistle(){
  if(G.mode!=='playing'||G.paused||G.countdownT>0)return false;
  const p=G.player;if(!p.alive)return false;
  if(p.whistleCd>0){toast(`تسنى ${Math.ceil(p.whistleCd)} ثواني باش تصفّر مرة أخرى`,1500);return false}
  return whistleBlow(p);
}
function tickClock(dt){
  // The round ends ONLY when the timer reaches zero (Amine's ruling
  // 2026-12-22): no elimination by points at any mark.
  if(G.over||G.mode!=='playing')return;
  G.time+=dt;
  if(G.time>=G.roundLen)endRound();
}
function standings(){
  return hiddenPlayers().filter(e=>!e.left)
    .map(e=>({name:e.name,score:e.score,kills:e.kills,deaths:e.deaths,
      me:e===G.player}))
    .sort((a,b)=>(b.score-a.score)||(b.kills-a.kills)||(a.deaths-b.deaths));
}
function endRound(fromNet=false){
  if(G.over)return;
  G.over=true;G.mode='ended';
  stopAmbience();
  const st=standings();
  const winner=st[0];
  const iWon=winner&&winner.me;
  $('end-title').textContent=iWon?'🏆 ربحتي!':'سالات الجولة';
  $('end-sub').textContent=winner?`الفائز: ${winner.name} بـ ${winner.score} نقطة`:''; 
  $('standings').innerHTML=st.map((s,i)=>
    `<tr class="${s.me?'me':''}"><td>${i+1}. ${s.name}</td><td>${s.score}</td><td>⚔ ${s.kills} • ☠ ${s.deaths}</td></tr>`).join('');
  $('elim-overlay').classList.remove('on');
  $('grey').style.opacity=0;
  setTimeout(()=>$('end-overlay').classList.add('on'),900);
  if(iWon)SFX.win();else SFX.lose();
  if(G.online&&G.isHost&&!fromNet)NET.send({t:'end'});
}

// ---------------- NPC + AI behaviour ----------------
function updateNpc(ent,dt){
  if(!ent.alive){
    ent.deadT-=dt;
    if(ent.deadT<=0&&ent.kind==='npc'){
      // a fresh townsperson wanders in at the edge
      const s=G.map.spawns[(G.rng()*G.map.spawns.length)|0];
      ent.pos.x=s[0];ent.pos.z=s[1];ent.alive=true;
      ent.char.body.rotation.x=0;
      wanderTarget(ent,G.rng);
    }
    ent.char.animate(dt,0,{dead:true});
    return;
  }
  if(ent.slipKind==='scatter'&&ent.slipDur>0){
    ent.slipDur-=dt;
    steer(ent,dt,ent.pos.x+Math.sin(ent.heading)*6,ent.pos.z+Math.cos(ent.heading)*6,3.1,3.2);
  }else if(ent.pauseT>0){
    ent.pauseT-=dt;ent.curSpeed=0;
    ent.lookT-=dt;
    if(ent.lookT<=0){ent.lookT=1.4+G.rng()*2.4;ent.lookYaw=(G.rng()-0.5)*1.5}
    if(ent.pauseT<=0)wanderTarget(ent,G.rng);
  }else{
    ent.lookYaw*=0.92;
    if(followPath(ent,dt,ent.baseSpeed,1.55)){
      ent.pauseT=G.rng()<0.62?0.9+G.rng()*2.4:0.15;
      if(ent.pauseT<0.3)wanderTarget(ent,G.rng);
    }
  }
  ent.char.g.rotation.y=ent.heading;
  ent.char.animate(dt,ent.curSpeed,{lookYaw:ent.lookYaw});
}
function aiObserve(ai,dt){
  const diff=DIFF[settings.diff];
  for(const e of hiddenPlayers()){
    if(e===ai||!e.alive)continue;
    const d=dist2d(ai,e);
    if(d>19)continue;
    if(!losClear(ai.pos.x,ai.pos.z,e.pos.x,e.pos.z))continue;
    const facing=Math.cos(angDiff(ai.heading,Math.atan2(e.pos.x-ai.pos.x,e.pos.z-ai.pos.z)));
    if(facing<-0.15&&d>4)continue; // behind
    let gain=0;
    if(e.curSpeed>2.5)gain+=dt*1.15;            // sprinting
    else if(e.curSpeed>2.05)gain+=dt*0.4;       // too fast for NPC
    if(e.slipDur>0&&(e.slipKind==='strafe'||e.slipKind==='snap'))gain+=dt*1.3;
    if(e===G.player&&G.suspicion>0.55)gain+=dt*0.9;
    if(gain>0){
      const prox=clamp(1.25-d/19,0.35,1.25);
      ai.suspects.set(e.id,(ai.suspects.get(e.id)||0)+gain*diff.detect*prox);
    }
  }
  // decay suspicion slowly
  for(const[k,v]of ai.suspects){
    const nv=v-dt*0.045;
    if(nv<=0.02)ai.suspects.delete(k);else ai.suspects.set(k,nv);
  }
}
function updateAi(ai,dt){
  const rng=G.rng,diff=DIFF[settings.diff];
  if(!ai.alive){
    ai.deadT-=dt;
    if(ai.deadT<=0)respawn(ai);
    ai.char.animate(dt,0,{dead:true});
    return;
  }
  ai.attackCd-=dt;ai.stunT-=dt;
  if(ai.whistleCd>0)ai.whistleCd-=dt;
  if(ai.morphCd>0)ai.morphCd-=dt;
  ai.morphAiT-=dt;
  if(ai.morphAiT<=0){
    ai.morphAiT=20+rng()*30;
    if(ai.morphCd<=0&&rng()<0.5){
      const t=nearestActor(ai);
      if(t&&t.kind==='npc')morphInto(ai,t);
    }
  }
  ai.whistleAiT-=dt;
  if(ai.whistleAiT<=0){
    ai.whistleAiT=18+rng()*28;
    if(ai.whistleCd<=0&&rng()<0.55)whistleBlow(ai);
  }
  aiObserve(ai,dt);
  ai.thinkT-=dt;
  // pick hunt target if sure enough
  let hunt=null,huntVal=diff.huntSure;
  for(const[id,v]of ai.suspects){
    if(v>huntVal){
      const e=G.ents.find(x=>x.id===id);
      if(e&&e.alive){hunt=e;huntVal=v}
    }
  }
  if(ai.stunT>0){ai.curSpeed=0;ai.char.animate(dt,0,{});ai.char.g.rotation.y=ai.heading;return}
  if(hunt){
    ai.state='hunt';ai.target=hunt;
    const d=dist2d(ai,hunt);
    if(d<1.75){
      ai.heading=angLerp(ai.heading,Math.atan2(hunt.pos.x-ai.pos.x,hunt.pos.z-ai.pos.z),dt*9);
      ai.curSpeed=0;
      if(ai.attackCd<=0){
        attack(ai,'stab');
        ai.suspects.delete(hunt.id);
        ai.state='blend';ai.path=[];
        // slip away after a kill attempt
        wanderTarget(ai,rng);
      }
    }else{
      const speed=d>7?3.35:2.5;
      if(d>2.1&&!walkClear(ai.pos.x,ai.pos.z,hunt.pos.x,hunt.pos.z)){
        if(ai.thinkT<=0||!ai.path.length){
          ai.path=pathTo(ai.pos.x,ai.pos.z,hunt.pos.x,hunt.pos.z);ai.thinkT=1.1;
        }
        followPath(ai,dt,speed,2.6);
        if(!ai.path.length&&d>2.4){ai.suspects.delete(hunt.id);ai.state='blend';wanderTarget(ai,rng)}
      }else steer(ai,dt,hunt.pos.x,hunt.pos.z,speed,2.8);
      // shoot a far hunt target sometimes (hard) — only one they already
      // identified by behaviour/sight, never by a mark
      if(settings.diff==='hard'&&d>6&&d<17&&ai.attackCd<=0&&rng()<0.5){
        ai.heading=Math.atan2(hunt.pos.x-ai.pos.x,hunt.pos.z-ai.pos.z);
        attack(ai,'shoot');
        ai.suspects.delete(hunt.id);
      }
    }
  }else if(ai.investigate){
    // heard a shot: go look at the general area, no exact identity known
    ai.state='investigate';ai.target=null;
    ai.investigate.t-=dt;
    const ix=ai.investigate.x,iz=ai.investigate.z;
    const d=Math.hypot(ix-ai.pos.x,iz-ai.pos.z);
    if(ai.investigate.t<=0){ai.investigate=null;ai.path=[];wanderTarget(ai,rng)}
    else if(d<1.6){
      ai.curSpeed=0;ai.lookT-=dt;
      if(ai.lookT<=0){ai.lookT=1.2+rng()*1.6;ai.lookYaw=(rng()-0.5)*1.8;
        ai.heading+=(rng()-0.5)*1.4}
    }else{
      if(ai.thinkT<=0||!ai.path.length){
        ai.path=pathTo(ai.pos.x,ai.pos.z,ix,iz);ai.thinkT=1.2}
      if(!followPath(ai,dt,2.35,1.7)&&!ai.path.length){
        ai.investigate=null;wanderTarget(ai,rng)}
    }
  }else{
    ai.state='blend';
    // slip-ups so the player can spot them
    ai.slipT-=dt;
    if(ai.slipT<=0){
      ai.slipT=diff.slipEvery[0]+rng()*(diff.slipEvery[1]-diff.slipEvery[0]);
      ai.slipKind=['sprint','strafe','snap','follow'][ (rng()*4)|0 ];
      ai.slipDur=ai.slipKind==='snap'?0.4:1.1+rng()*0.9;
      if(ai.slipKind==='snap')ai.heading+= (rng()<0.5?-1:1)*(1.6+rng()*1.4);
    }
    if(ai.slipDur>0){
      ai.slipDur-=dt;
      if(ai.slipKind==='sprint'){
        steer(ai,dt,ai.pos.x+Math.sin(ai.heading)*8,ai.pos.z+Math.cos(ai.heading)*8,3.4,2.2);
      }else if(ai.slipKind==='strafe'){
        const px=Math.cos(ai.heading),pz=-Math.sin(ai.heading);
        ai.pos.x+=px*1.9*dt;ai.pos.z+=pz*1.9*dt;ai.curSpeed=1.9;
        collideMove(ai,dt);
      }else if(ai.slipKind==='follow'){
        const t=G.player.alive?G.player:ai;
        steer(ai,dt,t.pos.x,t.pos.z,2.6,2.4);
      }else ai.curSpeed=ai.baseSpeed;
    }else{
      // steal when cooldown ready and item not too exposed
      ai.stealCd-=dt;
      const wantSteal=ai.stealCd<=0;
      let item=null,bd=1e9;
      if(ai.badItemT>0)ai.badItemT-=dt;
      if(wantSteal){
        for(const it of G.items){if(!it.active)continue;
          if(it.idx===ai.badItem&&ai.badItemT>0)continue;
          const d=Math.hypot(it.x-ai.pos.x,it.z-ai.pos.z);
          if(d<bd){bd=d;item=it}}
      }
      if(item&&bd<26){
        if(bd<1.9){
          // instant, normal posture — no pause/pose that betrays the thief
          stealItem(ai,item);
          ai.stealCd=diff.stealCd[0]+rng()*(diff.stealCd[1]-diff.stealCd[0]);
          ai.path=[];
          wanderTarget(ai,rng);
        }else{
          if(ai.thinkT<=0){ai.path=pathTo(ai.pos.x,ai.pos.z,item.x,item.z);ai.thinkT=1.4}
          followPath(ai,dt,ai.baseSpeed*1.12,1.7);
          if(!ai.path.length&&bd>=1.9){
            // item sits too deep inside a stall/desk to reach: give up on
            // it instead of standing in place forever, go blend elsewhere
            ai.badItem=item.idx;ai.badItemT=25;
            ai.stealCd=3+rng()*5;ai.curSpeed=0;
            wanderTarget(ai,rng);
          }
        }
      }else if(ai.pauseT>0){
        ai.pauseT-=dt;ai.curSpeed=0;
        ai.lookT-=dt;
        if(ai.lookT<=0){ai.lookT=1.6+rng()*2.6;ai.lookYaw=(rng()-0.5)*1.6}
        if(ai.pauseT<=0)wanderTarget(ai,rng);
      }else{
        ai.lookYaw*=0.92;
        if(!ai.path.length)wanderTarget(ai,rng);
        if(followPath(ai,dt,ai.baseSpeed,1.55)){
          ai.pauseT=rng()<0.6?1.4+rng()*3.2:0.2;
        }
      }
    }
  }
  ai.char.g.rotation.y=ai.heading;
  ai.char.animate(dt,ai.curSpeed,{lookYaw:ai.lookYaw});
}
function updateRemote(e,dt){
  if(!e.alive){
    e.deadT-=dt;
    e.char.animate(dt,0,{dead:true});
    return;
  }
  const k=1-Math.exp(-dt*9);
  e.pos.x=lerp(e.pos.x,e.netX,k);
  e.pos.z=lerp(e.pos.z,e.netZ,k);
  e.heading=angLerp(e.heading,e.netHeading,k);
  e.curSpeed=e.netSpeed;
  e.char.g.rotation.y=e.heading;
  e.char.animate(dt,e.curSpeed,{});
}

// ---------------- input ----------------
const input={x:0,y:0,sprint:false,keys:{}};
const joy={active:false,id:null,cx:0,cy:0};
function setupControls(){
  const joyEl=$('joy'),knob=$('joy-knob');
  const joyStart=e=>{if(editing)return;
    const r=joyEl.getBoundingClientRect();
    joy.cx=r.left+r.width/2;joy.cy=r.top+r.height/2;
    joy.active=true;joy.id=e.pointerId;
    joyEl.setPointerCapture(e.pointerId);
    joyMove(e);
  };
  const joyMove=e=>{
    if(!joy.active||e.pointerId!==joy.id)return;
    let dx=e.clientX-joy.cx,dy=e.clientY-joy.cy;
    const max=52,d=Math.hypot(dx,dy);
    if(d>max){dx=dx/d*max;dy=dy/d*max}
    knob.style.transform=`translate(${dx}px,${dy}px)`;
    input.x=dx/max;input.y=dy/max;
    if(Math.hypot(input.x,input.y)<0.14){input.x=0;input.y=0}
  };
  const joyEnd=e=>{
    if(e.pointerId!==joy.id)return;
    joy.active=false;input.x=0;input.y=0;
    knob.style.transform='translate(0,0)';
  };
  joyEl.addEventListener('pointerdown',joyStart);
  joyEl.addEventListener('pointermove',joyMove);
  joyEl.addEventListener('pointerup',joyEnd);
  joyEl.addEventListener('pointercancel',joyEnd);

  // camera drag on the 3D view (not on buttons/joystick)
  let drag=null;
  renderer.domElement.addEventListener('pointerdown',e=>{
    drag={id:e.pointerId,x:e.clientX,y:e.clientY};
    renderer.domElement.setPointerCapture(e.pointerId);
  });
  renderer.domElement.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    G.camYaw-=(e.clientX-drag.x)*0.0052;
    G.camPitch=clamp(G.camPitch+(e.clientY-drag.y)*0.004,0.08,1.05);
    drag.x=e.clientX;drag.y=e.clientY;
  });
  const dragEnd=e=>{if(drag&&e.pointerId===drag.id)drag=null};
  renderer.domElement.addEventListener('pointerup',dragEnd);
  renderer.domElement.addEventListener('pointercancel',dragEnd);

  const bindBtn=(id,down,up)=>{
    const el=$(id);
    el.addEventListener('pointerdown',e=>{e.preventDefault();if(editing)return;el.classList.add('held');down()});
    const end=e=>{el.classList.remove('held');if(up)up()};
    el.addEventListener('pointerup',end);
    el.addEventListener('pointercancel',end);
    el.addEventListener('pointerleave',end);
  };
  bindBtn('btn-stab',()=>playerAttack('stab'));
  bindBtn('btn-shoot',()=>playerAttack('shoot'));
  bindBtn('btn-steal',()=>playerSteal());
  bindBtn('btn-sprint',()=>input.sprint=true,()=>input.sprint=false);
  bindBtn('btn-morph',()=>playerMorph());
  bindBtn('btn-whistle',()=>playerWhistle());
  $('btn-pause').addEventListener('click',()=>{
    if(G.mode!=='playing')return;
    G.paused=true;$('pause-overlay').classList.add('on');SFX.ui();
  });
  $('btn-resume').addEventListener('click',()=>{
    G.paused=false;$('pause-overlay').classList.remove('on');SFX.ui();
  });
  $('btn-quit').addEventListener('click',quitToMenu);
  $('btn-full').addEventListener('click',toggleFullscreen);

  addEventListener('keydown',e=>{
    input.keys[e.code]=true;
    if(G.mode!=='playing')return;
    if(e.code==='KeyF')playerSteal();
    if(e.code==='KeyQ')playerAttack('stab');
    if(e.code==='KeyE'||e.code==='Space'){e.preventDefault();playerAttack('shoot')}
    if(e.code==='KeyR')playerMorph();
    if(e.code==='KeyV')playerWhistle();
    if(e.code==='Escape'){G.paused=!G.paused;$('pause-overlay').classList.toggle('on',G.paused)}
  });
  addEventListener('keyup',e=>input.keys[e.code]=false);
}
function playerAttack(weapon){
  if(G.mode!=='playing'||G.paused||G.countdownT>0)return;
  const p=G.player;
  if(!p.alive)return;
  // aim assist: face nearest plausible target for stab, camera dir for shoot
  if(weapon==='shoot'){
    p.heading=Math.atan2(-Math.sin(G.camYaw),-Math.cos(G.camYaw))+Math.PI;
    p.heading=G.camYaw+Math.PI;
    // heading convention: forward = (sin h, cos h); camera looks along -(sin yaw, cos yaw)
    p.heading=Math.atan2(-Math.sin(G.camYaw),-Math.cos(G.camYaw));
  }else{
    const t=nearestTarget(p,'stab')||nearestTarget(p,'shoot');
    if(t&&dist2d(p,t)<3.2)p.heading=Math.atan2(t.pos.x-p.pos.x,t.pos.z-p.pos.z);
  }
  const hit=attack(p,weapon);
  if(!hit&&weapon==='stab')toast('ما كاين حتى واحد قريب للطعن',1400);
}
function playerSteal(){
  if(G.mode!=='playing'||G.paused||G.countdownT>0)return;
  const p=G.player;if(!p.alive)return;
  const item=nearestItem(p,2.45);
  if(item)stealItem(p,item); // normal posture, hands stay down
  else toast('قرّب من شي حاجة مضوية بالأخضر باش تسرقها',1700);
}
function toggleFullscreen(){
  try{
    if(document.fullscreenElement)document.exitFullscreen();
    else document.documentElement.requestFullscreen({navigationUI:'hide'}).catch(()=>{});
    if(screen.orientation&&screen.orientation.lock)
      screen.orientation.lock('landscape').catch(()=>{});
  }catch(e){}
}
function quitToMenu(){
  G.mode='menu';G.paused=false;G.over=false;
  stopAmbience();
  if(G.online)NET.leaveRoom();
  $('hud').classList.remove('on');
  $('pause-overlay').classList.remove('on');
  $('end-overlay').classList.remove('on');
  $('elim-overlay').classList.remove('on');
  $('vignette').style.display='none';
  $('grey').style.opacity=0;
  $('menu').style.display='block';
  NET.refreshRoomsUI();
}

// ---------------- player update + camera ----------------
function updatePlayer(dt){
  const p=G.player;
  if(!p.alive){
    p.curSpeed=0;
    p.char.animate(dt,0,{dead:true});
    if(G.respawnT>0){
      G.respawnT-=dt;
      $('respawn-count').textContent=Math.max(0,Math.ceil(G.respawnT));
      if(G.respawnT<=0)respawn(p); // unlimited respawns until time-up
    }
    return;
  }
  p.attackCd-=dt;p.stunT-=dt;
  // input vector (joystick or keys or gamepad)
  let ix=input.x,iy=input.y;
  const k=input.keys;
  if(k.KeyA||k.ArrowLeft)ix-=1;
  if(k.KeyD||k.ArrowRight)ix+=1;
  if(k.KeyW||k.ArrowUp)iy-=1;
  if(k.KeyS||k.ArrowDown)iy+=1;
  const gp=navigator.getGamepads?[...navigator.getGamepads()].find(g=>g&&g.connected):null;
  if(gp){
    const ax=gp.axes[0]||0,ay=gp.axes[1]||0;
    if(Math.hypot(ax,ay)>0.22){ix=ax;iy=ay}
    const rx=gp.axes[2]||0,ry=gp.axes[3]||0;
    if(Math.abs(rx)>0.2)G.camYaw-=rx*dt*2.6;
    if(Math.abs(ry)>0.2)G.camPitch=clamp(G.camPitch+ry*dt*1.8,0.08,1.05);
    input.sprint=!!(gp.buttons[10]&&gp.buttons[10].pressed)||input.sprint&&joy.active;
    if(gp.buttons[2]&&gp.buttons[2].pressed&&!gp._b2){gp._b2=true;playerAttack('stab')}
    if(!(gp.buttons[2]&&gp.buttons[2].pressed))gp._b2=false;
    if(gp.buttons[7]&&gp.buttons[7].pressed&&!gp._b7){gp._b7=true;playerAttack('shoot')}
    if(!(gp.buttons[7]&&gp.buttons[7].pressed))gp._b7=false;
    if(gp.buttons[0]&&gp.buttons[0].pressed&&!gp._b0){gp._b0=true;playerSteal()}
    if(!(gp.buttons[0]&&gp.buttons[0].pressed))gp._b0=false;
    if(gp.buttons[3]&&gp.buttons[3].pressed&&!gp._b3){gp._b3=true;playerMorph()}
    if(!(gp.buttons[3]&&gp.buttons[3].pressed))gp._b3=false;
    if(gp.buttons[4]&&gp.buttons[4].pressed&&!gp._b4){gp._b4=true;playerWhistle()}
    if(!(gp.buttons[4]&&gp.buttons[4].pressed))gp._b4=false;
  }
  const sprint=input.sprint||k.ShiftLeft||k.ShiftRight;
  const mag=clamp(Math.hypot(ix,iy),0,1);
  if(mag>0.12&&p.stunT<=0&&G.countdownT<=0){
    // camera-relative: forward on screen = away from camera
    const fx=-Math.sin(G.camYaw),fz=-Math.cos(G.camYaw);
    const rx=-fz,rz=fx; // right vector
    let mx=fx*(-iy)+rx*ix,mz=fz*(-iy)+rz*ix;
    const ml=Math.hypot(mx,mz)||1;mx/=ml;mz/=ml;
    const wantHeading=Math.atan2(mx,mz);
    const turn=angDiff(p.heading,wantHeading);
    // sharp direction change = tell
    if(G.lastDir!==null&&angDiff(G.lastDir,wantHeading)>1.9&&mag>0.6)
      G.sharpTurn=Math.min(1,G.sharpTurn+0.5);
    G.lastDir=wantHeading;
    p.heading=angLerp(p.heading,wantHeading,dt*(sprint?9:6.5));
    const speed=(sprint?3.55:1.92)*mag;
    p.pos.x+=mx*speed*dt;
    p.pos.z+=mz*speed*dt;
    p.curSpeed=speed;
    collideMove(p,dt);
    // footsteps
    G.stepT-=dt*speed;
    if(G.stepT<=0){G.stepT=1.55;SFX.stepOwn(sprint)}
  }else{
    p.curSpeed=lerp(p.curSpeed,0,dt*10);
    G.lastDir=null;
  }
  // suspicion model
  let susp=0;
  if(p.curSpeed>2.6)susp+=dt*1.5;
  else if(p.curSpeed>2.05)susp+=dt*0.55;
  if(G.sharpTurn>0){susp+=dt*G.sharpTurn*1.2;G.sharpTurn=Math.max(0,G.sharpTurn-dt*0.8)}
  G.suspicion=clamp(G.suspicion+susp-dt*0.32,0,1.4);
  p.char.g.rotation.y=p.heading;
  p.char.animate(dt,p.curSpeed,{});
  // manual whistle cooldown only — never auto-whistles (Amine's ruling)
  if(p.whistleCd>0)p.whistleCd-=dt;
  if(p.morphCd>0)p.morphCd-=dt;
}
function updateFootsteps(dt){
  // nearby characters' footsteps are spatial, so movement can be heard
  // and located — NPCs and hidden players sound the same (fair).
  const p=G.player;if(!p||!p.alive)return;
  let played=0;
  const actors=[...G.ents,...G.npcs];
  for(const e of actors){
    if(e===p||!e.alive||e.curSpeed<0.4)continue;
    const d=dist2d(e,p);
    if(d>15)continue;
    e.stepAcc=(e.stepAcc||0)+e.curSpeed*dt;
    if(e.stepAcc>1.55){e.stepAcc=0;
      if(played<4){SFX.stepAt({x:e.pos.x,y:0.1,z:e.pos.z},e.curSpeed>2.6);played++}}
  }
}
function updateCamera(dt){
  const p=G.player;if(!p||G.freezeCam)return;
  const dist=6.3;
  const cx=p.pos.x+Math.sin(G.camYaw)*Math.cos(G.camPitch)*dist;
  const cz=p.pos.z+Math.cos(G.camYaw)*Math.cos(G.camPitch)*dist;
  const cy=1.7+Math.sin(G.camPitch)*dist;
  // pull in if a wall is between camera and player
  let t=1;
  for(let s=0.25;s<=1;s+=0.25){
    const sx=lerp(p.pos.x,cx,s),sz=lerp(p.pos.z,cz,s);
    let blocked=false;
    for(const c of G.map.los){
      if(sx>c.x1&&sx<c.x2&&sz>c.z1&&sz<c.z2){blocked=true;break}
    }
    if(blocked){t=Math.max(0.22,s-0.25);break}
  }
  const tx=lerp(p.pos.x,cx,t),tz=lerp(p.pos.z,cz,t),ty=lerp(1.7,cy,t);
  const k=1-Math.exp(-dt*10);
  camera.position.x=lerp(camera.position.x,tx,k);
  camera.position.y=lerp(camera.position.y,Math.max(ty,0.7),k);
  camera.position.z=lerp(camera.position.z,tz,k);
  camera.lookAt(p.pos.x,1.55,p.pos.z);
  // audio listener: at the player's head, facing where the camera faces,
  // so left/right/front/back match what is on screen
  const fx=-Math.sin(G.camYaw),fz=-Math.cos(G.camYaw);
  setListener(p.pos.x,1.62,p.pos.z,fx,-Math.sin(G.camPitch)*0.55,fz);
}

// ---------------- HUD ----------------
const hudCache={};
function setText(id,v){if(hudCache[id]!==v){hudCache[id]=v;$(id).textContent=v}}
function updateHud(force){
  const p=G.player;if(!p)return;
  const remain=Math.max(0,G.roundLen-G.time);
  const mm=(remain/60)|0,ss=(remain%60)|0;
  setText('hud-timer',mm+':'+String(ss).padStart(2,'0'));
  $('hud-timer').classList.toggle('warn',remain<31);
  setText('score-val',String(p.score));
  setText('kills-val',String(p.kills));
  setText('deaths-val',String(p.deaths));
  const alive=hiddenPlayers().filter(e=>!e.left).length;
  setText('hud-alive','👥 '+alive);
  const w=Math.max(0,p.whistleCd);
  setText('whistle-label-text',w>0?'الصفارة بعد':'الصفارة جاهزة — صفّر فوقما بغيتي');
  setText('whistle-num',w>0?String(Math.ceil(w)):'');
  const fill=$('whistle-fill');
  fill.style.width=((1-w/WHISTLE_COOLDOWN)*100)+'%';
  fill.classList.toggle('low',w>0);
  const wb=$('btn-whistle');
  wb.classList.toggle('cool',w>0);
  wb.classList.toggle('ready',w<=0&&p.alive);
  wb.style.setProperty('--cd',String(w/WHISTLE_COOLDOWN));
  setText('whistle-cd',w>0?String(Math.ceil(w)):'');
  const mb=$('btn-morph'),mc=Math.max(0,p.morphCd);
  const morphTarget=p.alive?nearestActor(p):null;
  mb.classList.toggle('cool',mc>0||!morphTarget);
  mb.classList.toggle('ready',mc<=0&&!!morphTarget);
  mb.style.setProperty('--cd',String(mc/MORPH_COOLDOWN));
  setText('morph-cd',mc>0?String(Math.ceil(mc)):'');
  $('suspicion').style.opacity=G.suspicion>0.45?1:0;
  // steal button readiness
  $('btn-steal').classList.toggle('ready',!!nearestItem(p,2.45)&&p.alive);
  $('btn-stab').classList.toggle('cool',p.attackCd>0);
  $('btn-shoot').classList.toggle('cool',p.attackCd>0);
  // no direction arrow/mark for whistle or shots (2026-12-23):
  // direction is heard through spatial audio only.
  drawMinimap();
}
function drawMinimap(){
  const cv=$('minimap'),g=cv.getContext('2d');
  const W=cv.width,H=cv.height;
  g.clearRect(0,0,W,H);
  g.fillStyle='rgba(20,14,8,0.55)';g.fillRect(0,0,W,H);
  const bx=G.map.bounds.x+4,bz=G.map.bounds.z+4;
  const px=x=>(x+bx)/(2*bx)*W,pz=z=>(z+bz)/(2*bz)*H;
  g.fillStyle='rgba(255,217,160,0.20)';
  for(const c of G.map.los){
    g.fillRect(px(c.x1),pz(c.z1),Math.max(2,px(c.x2)-px(c.x1)),Math.max(2,pz(c.z2)-pz(c.z1)));
  }
  g.fillStyle='#51ff7a';
  for(const it of G.items)if(it.active){g.beginPath();g.arc(px(it.x),pz(it.z),3.4,0,7);g.fill()}
  const p=G.player;
  g.save();g.translate(px(p.pos.x),pz(p.pos.z));
  g.rotate(Math.atan2(Math.sin(p.heading),-Math.cos(p.heading))+Math.PI);
  g.fillStyle='#ffd9a0';
  g.beginPath();g.moveTo(0,-9);g.lineTo(6.5,7);g.lineTo(-6.5,7);g.closePath();g.fill();
  g.restore();
}

// ---------------- online (MQTT public rooms, no invite code) ----------------
const NET={
  mq:null,myId:'p'+Math.random().toString(36).slice(2,10),
  rooms:new Map(),presence:new Map(),members:new Map(),
  room:null,hostId:null,ready:false,connected:false,brokerIdx:0,everConnected:false,
  stateT:0,
  brokers:localStorage.getItem('an_mqtt')?[localStorage.getItem('an_mqtt')]:
    ['wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt','wss://mqtt.eclipseprojects.io:443/mqtt'],
  publish(topic,obj,retain){
    if(this.mq&&this.mq.connected)
      this.mq.publish(topic,typeof obj==='string'?obj:JSON.stringify(obj),{qos:retain?1:0,retain:!!retain});
  },
  send(obj){
    if(!this.room)return;
    this.publish(`an1/room/${this.room.id}/msg`,{...obj,from:this.myId});
  },
  playerInfo(){return{id:this.myId,name:settings.name||'أمين',ready:this.ready}},
  connect(willRoomId){
    if(this.mq){try{this.mq.end(true)}catch(e){}}
    const opts={clientId:'an-'+this.myId+'-'+Math.random().toString(36).slice(2,6),
      clean:true,connectTimeout:12000,reconnectPeriod:4000};
    if(willRoomId)opts.will={topic:`an1/presence/${willRoomId}/${this.myId}`,payload:'',qos:1,retain:true};
    this.setStatus('كنتصل بسيرفر الغرف…');
    this.mq=mqtt.connect(this.brokers[this.brokerIdx%this.brokers.length],opts);
    this.mq.on('connect',()=>{
      this.connected=true;this.everConnected=true;
      this.setStatus('متصل — الغرف كتبان لجميع اللاعبين','ok');
      this.mq.subscribe(['an1/rooms/+','an1/presence/+/+'],{qos:1});
      if(this.room){
        this.mq.subscribe(`an1/room/${this.room.id}/msg`,{qos:0});
        this.publish(`an1/presence/${this.room.id}/${this.myId}`,
          {roomId:this.room.id,...this.playerInfo()},true);
        if(this.hostId===this.myId)this.publishRoom();
      }
      this.refreshRoomsUI();
    });
    this.mq.on('message',(topic,payload)=>{
      const parts=topic.split('/'),text=payload.toString();
      if(parts[1]==='rooms'){
        if(!text)this.rooms.delete(parts[2]);
        else{try{this.rooms.set(parts[2],JSON.parse(text))}catch(e){}}
        this.refreshRoomsUI();return;
      }
      if(parts[1]==='presence'){
        const key=parts[2]+'/'+parts[3];
        if(!text){
          const gone=this.presence.get(key);this.presence.delete(key);
          if(gone&&this.room&&gone.roomId===this.room.id&&gone.id!==this.myId){
            this.members.delete(gone.id);
            this.renderLobby();
            if(this.hostId===gone.id)this.maybeTakeHost();
          }
        }else{
          try{
            const p=JSON.parse(text);this.presence.set(key,p);
            if(this.room&&p.roomId===this.room.id&&p.id!==this.myId){
              const isNew=!this.members.has(p.id);
              this.members.set(p.id,p);
              if(isNew&&G.mode==='lobby')toast(p.name+' دخل للغرفة',2000);
              this.renderLobby();
            }
          }catch(e){}
        }
        this.refreshRoomsUI();return;
      }
      if(parts[1]==='room'&&this.room&&parts[2]===this.room.id){
        let m;try{m=JSON.parse(text)}catch(e){return}
        if(m.from===this.myId)return;
        this.onMsg(m);
      }
    });
    this.mq.on('error',()=>{
      if(!this.everConnected&&this.brokerIdx<this.brokers.length-1){
        this.brokerIdx++;
        setTimeout(()=>this.connect(this.room?this.room.id:null),600);
      }
    });
    this.mq.on('close',()=>{
      if(this.connected){this.connected=false;
        this.setStatus('تقطع الاتصال — كنعاود نتصل… اللعب بوحدك خدام','bad')}
    });
  },
  setStatus(msg,cls){
    const el=$('net-status');el.textContent=msg;el.className=cls||'';
  },
  roomsList(){
    const out=[];
    for(const[id,r]of this.rooms){
      let count=0,hostAlive=false;
      for(const p of this.presence.values())
        if(p.roomId===id){count++;if(p.id===r.hostId)hostAlive=true}
      if(!hostAlive&&count===0)continue;
      if(r.started)continue;
      out.push({id,...r,count:Math.max(count,1)});
    }
    return out.sort((a,b)=>b.count-a.count);
  },
  refreshRoomsUI(){
    const box=$('rooms');if(!box)return;
    const list=this.roomsList();
    if(!list.length){
      box.innerHTML='<div class="empty">مازال ما كاينة حتى غرفة — صاوب وحدة وغادي تبان لجميع اللاعبين</div>';
      return;
    }
    box.innerHTML='';
    for(const r of list){
      const mapName=(MAP_META.find(m=>m.id===r.map)||{}).name||r.map;
      const div=document.createElement('div');div.className='room';
      div.innerHTML=`<div class="grow"><b></b><span>${mapName} • ${r.count}/${r.max} لاعبين</span></div>`;
      div.querySelector('b').textContent=r.name;
      const btn=document.createElement('button');btn.textContent='ادخل';
      btn.disabled=r.count>=r.max;
      if(btn.disabled)btn.textContent='عامرة';
      btn.addEventListener('click',()=>this.joinRoom(r.id));
      div.appendChild(btn);box.appendChild(div);
    }
  },
  publishRoom(){
    if(!this.room)return;
    this.publish(`an1/rooms/${this.room.id}`,
      {name:this.room.name,host:settings.name||'أمين',hostId:this.myId,
       max:this.room.max,map:this.room.map,created:this.room.created,
       started:!!this.room.started},true);
  },
  createRoom(){
    initAudio();
    if(!this.connected){toast('مازال كنتصل بالسيرفر — صبر ثواني');return}
    const id='r'+Math.random().toString(36).slice(2,10);
    this.room={id,name:'غرفة '+(settings.name||'أمين'),hostId:this.myId,
      max:8,map:settings.map,created:Date.now(),started:false};
    this.hostId=this.myId;this.ready=true;
    this.members=new Map();
    this.publishRoom();
    this.rooms.set(id,{...this.room});
    this.connect(id);
    G.mode='lobby';
    this.renderLobby();
    $('lobby').classList.add('on');
  },
  joinRoom(id){
    initAudio();
    if(!this.connected){toast('مازال كنتصل بالسيرفر — صبر ثواني');return}
    const room=this.roomsList().find(r=>r.id===id);
    if(!room){toast('هاد الغرفة ما بقاتش موجودة');this.refreshRoomsUI();return}
    if(room.count>=room.max){toast('الغرفة عامرة');return}
    this.room={id:room.id,name:room.name,hostId:room.hostId,max:room.max,
      map:room.map,created:room.created,started:false};
    this.hostId=room.hostId;this.ready=false;
    this.members=new Map();
    for(const p of this.presence.values())
      if(p.roomId===id&&p.id!==this.myId)this.members.set(p.id,p);
    this.connect(id);
    G.mode='lobby';
    this.renderLobby();
    $('lobby').classList.add('on');
  },
  maybeTakeHost(){
    const ids=[this.myId,...this.members.keys()].sort();
    this.hostId=ids[0];
    if(this.hostId===this.myId&&this.room){
      this.room.hostId=this.myId;this.publishRoom();
      toast('ولّيتي نتا مضيف الغرفة',2600);
    }
    this.renderLobby();
  },
  leaveRoom(){
    if(this.room){
      this.send({t:'pleave'});
      this.publish(`an1/presence/${this.room.id}/${this.myId}`,'',true);
      if(this.hostId===this.myId&&this.members.size===0)
        this.publish(`an1/rooms/${this.room.id}`,'',true);
      if(this.mq)this.mq.unsubscribe(`an1/room/${this.room.id}/msg`);
    }
    this.room=null;this.members=new Map();this.ready=false;
    $('lobby').classList.remove('on');
    if(G.mode==='lobby')G.mode='menu';
    this.connect(null);
    this.refreshRoomsUI();
  },
  renderLobby(){
    if(!this.room)return;
    const mapName=(MAP_META.find(m=>m.id===this.room.map)||{}).name||this.room.map;
    $('lobby-title').textContent=this.room.name;
    $('lobby-sub').textContent=mapName+' • '+(this.members.size+1)+'/'+this.room.max+' لاعبين'+
      (this.hostId===this.myId?' • نتا المضيف':'');
    const box=$('lobby-members');box.innerHTML='';
    const all=[{id:this.myId,name:(settings.name||'أمين')+' (نتا)',ready:this.ready},
      ...[...this.members.values()].map(m=>({id:m.id,name:m.name,ready:m.ready}))];
    for(const m of all){
      const div=document.createElement('div');
      div.className='member'+(m.ready?' ready':'');
      div.innerHTML='<span class="dot"></span><span class="nm"></span>'+
        (m.id===this.hostId?'<span class="tag">المضيف</span>':'')+
        (m.ready?'<span class="tag">جاهز ✓</span>':'<span class="tag">كنتسنى…</span>');
      div.querySelector('.nm').textContent=m.name;
      box.appendChild(div);
    }
    $('btn-ready').classList.toggle('on',this.ready);
    $('btn-ready').textContent=this.ready?'جاهز ✓ (اضغط للإلغاء)':'أنا جاهز ✓';
    const startBtn=$('btn-start-room');
    startBtn.style.display=this.hostId===this.myId?'block':'none';
    const allReady=all.every(m=>m.ready);
    startBtn.disabled=!allReady;
    startBtn.textContent=allReady?'ابدأ اللعبة ▶':'كنتسنى الجميع يكون جاهز…';
  },
  startAsHost(){
    if(this.hostId!==this.myId||!this.room)return;
    const roster=[{id:this.myId,name:settings.name||'أمين'},
      ...[...this.members.values()].map(m=>({id:m.id,name:m.name}))];
    const aiCount=settings.aiFill?Math.max(0,6-roster.length):0;
    const seed=(Math.random()*1e9)|0;
    this.room.started=true;this.publishRoom();
    this.send({t:'start',seed,map:this.room.map,roster,aiCount});
    startRound({mapId:this.room.map,seed,roster,aiCount,online:true,isHost:true});
    toggleFullscreen();
  },
  onMsg(m){
    if(m.t==='start'&&G.mode==='lobby'){
      startRound({mapId:m.map,seed:m.seed,roster:m.roster,aiCount:m.aiCount,
        online:true,isHost:false});
      return;
    }
    if(G.mode!=='playing'&&G.mode!=='ended')return;
    const sender=G.ents.find(e=>e.remoteId===m.from);
    if(m.t==='state'&&sender){
      sender.netX=m.x;sender.netZ=m.z;sender.netHeading=m.h;sender.netSpeed=m.sp;
      sender.score=m.score;sender.kills=m.kills||0;sender.deaths=m.deaths||0;
      if(m.alive&&!sender.alive){
        sender.alive=true;sender.char.body.rotation.x=0;
      }
      if(m.ais&&!G.isHost){
        for(const a of m.ais){
          const ai=G.ents.find(e=>e.id===a.id);
          if(!ai)continue;
          ai.netX=a.x;ai.netZ=a.z;ai.netHeading=a.h;ai.netSpeed=a.sp;
          ai.score=a.score;ai.kills=a.kills||0;ai.deaths=a.deaths||0;
          ai.pos.x=lerp(ai.pos.x,a.x,0.55);ai.pos.z=lerp(ai.pos.z,a.z,0.55);
          ai.heading=angLerp(ai.heading,a.h,0.55);
          ai.curSpeed=a.sp;
          if(a.alive&&!ai.alive){ai.alive=true;ai.char.body.rotation.x=0}
          if(!a.alive&&ai.alive){ai.alive=false;ai.deadT=3.2}
          ai.char.g.rotation.y=ai.heading;
        }
      }
    }else if(m.t==='steal'&&sender){
      const item=G.items[m.item];
      const stealer=m.ai?G.ents.find(e=>e.id===m.ai):sender;
      if(item&&item.active&&stealer){
        item.active=false;item.fadeT=0.7;item.respawnT=14;
        stealer.score=m.score; // silent: NO sound on other clients, item fades
      }
    }else if(m.t==='kill'&&sender){
      const target=allActors().find(e=>e.id===m.target);
      const attacker=(m.attacker&&G.ents.find(e=>e.id===m.attacker))||sender;
      if(!target)return;
      if(m.weapon==='shoot'){attacker.char.shootPose();SFX.shootAt(sndPos(attacker));
      }else{attacker.char.stab();SFX.stabAt(sndPos(attacker))}
      if(target===G.player||target.kind==='npc'||(target.kind==='ai'&&G.isHost)){
        applyKill(attacker,target,m.weapon);
        if(target===G.player||target.kind==='ai')
          this.send({t:'died',id:target.id,by:attacker.remoteId||attacker.id,score:attacker.score});
      }
    }else if(m.t==='died'){
      const target=G.ents.find(e=>e.id===m.id||e.remoteId===m.id);
      const killer=G.ents.find(e=>e.remoteId===m.by||e.id===m.by);
      if(target&&target.alive&&killer)applyKill(killer,target,'stab');
      if(killer)killer.score=m.score;
    }else if(m.t==='morph'&&sender){
      const who=m.id?G.ents.find(e=>e.id===m.id):sender;
      if(who&&m.outfit){who.outfit=m.outfit;swapCharacter(who);who.morphCd=MORPH_COOLDOWN}
    }else if(m.t==='respawn'&&sender){
      const who=m.id?G.ents.find(e=>e.id===m.id):sender;
      if(who&&m.outfit){who.outfit=m.outfit;who.alive=true;who.deadT=0;
        who.char.body.rotation.x=0;swapCharacter(who)}
    }else if(m.t==='whistle'&&sender){
      const w=G.ents.find(e=>e.id===m.id)||sender;
      whistleBlow(w,true);
    }else if(m.t==='end'){
      endRound(true);
    }else if(m.t==='pleave'&&sender){
      feed(`<b>${sender.name}</b> خرج من الغرفة`);
      sender.left=true;sender.alive=false;
      sender.char.g.visible=false;
    }
  },
  tick(dt){
    if(!this.room||G.mode!=='playing')return;
    this.stateT-=dt;
    if(this.stateT>0)return;
    this.stateT=0.12;
    const p=G.player;
    const msg={t:'state',x:+p.pos.x.toFixed(2),z:+p.pos.z.toFixed(2),
      h:+p.heading.toFixed(3),sp:+p.curSpeed.toFixed(2),
      score:p.score,kills:p.kills,deaths:p.deaths,alive:p.alive};
    if(G.isHost){
      msg.ais=G.ents.filter(e=>e.kind==='ai').map(ai=>({
        id:ai.id,x:+ai.pos.x.toFixed(2),z:+ai.pos.z.toFixed(2),
        h:+ai.heading.toFixed(3),sp:+ai.curSpeed.toFixed(2),
        score:ai.score,kills:ai.kills,deaths:ai.deaths,alive:ai.alive}));
    }
    this.send(msg);
  },
};

// ---------------- menu ----------------
const MAP_SVG={
  western:`<svg viewBox="0 0 300 104" preserveAspectRatio="none">
    <rect width="300" height="104" fill="#f2a65a"/><circle cx="248" cy="26" r="17" fill="#ffe3ae"/>
    <path d="M0 62 L60 40 L120 62 L190 34 L300 60 L300 104 L0 104Z" fill="#b0704a"/>
    <rect y="74" width="300" height="30" fill="#c98a5a"/>
    <g fill="#6e4226"><rect x="18" y="44" width="42" height="34"/><rect x="66" y="50" width="36" height="28"/>
    <rect x="196" y="46" width="40" height="32"/><rect x="242" y="52" width="34" height="26"/></g>
    <g fill="#ffd9a0"><rect x="26" y="54" width="9" height="11"/><rect x="44" y="54" width="9" height="11"/>
    <rect x="206" y="56" width="9" height="11"/><rect x="222" y="56" width="9" height="11"/></g>
    <path d="M128 78 q4-22 10 0 M133 60 v-12" stroke="#3e7d44" stroke-width="6" fill="none" stroke-linecap="round"/>
    <rect x="150" y="30" width="7" height="48" fill="#5d3a1e"/><rect x="138" y="14" width="32" height="20" rx="4" fill="#8a5f38"/>
    <path d="M138 14 L154 4 L170 14Z" fill="#6e4a2a"/></svg>`,
  office:`<svg viewBox="0 0 300 104" preserveAspectRatio="none">
    <rect width="300" height="104" fill="#bfe3f2"/>
    <g fill="#8fa8ba"><rect x="8" y="18" width="34" height="86"/><rect x="52" y="6" width="28" height="98"/>
    <rect x="226" y="12" width="32" height="92"/><rect x="266" y="26" width="28" height="78"/></g>
    <g fill="#eaf4ff"><rect x="16" y="28" width="8" height="8"/><rect x="30" y="44" width="8" height="8"/>
    <rect x="60" y="20" width="8" height="8"/><rect x="60" y="40" width="8" height="8"/>
    <rect x="236" y="26" width="8" height="8"/><rect x="276" y="40" width="8" height="8"/></g>
    <rect y="80" width="300" height="24" fill="#5b6b7d"/>
    <g><rect x="104" y="62" width="92" height="8" fill="#e8e2d4"/>
    <rect x="116" y="38" width="30" height="22" fill="#23272e"/><rect x="119" y="41" width="24" height="16" fill="#51ff7a"/>
    <rect x="158" y="38" width="30" height="22" fill="#23272e"/><rect x="161" y="41" width="24" height="16" fill="#7fb3d5"/>
    <rect x="126" y="70" width="22" height="18" rx="4" fill="#37474f"/><rect x="164" y="70" width="22" height="18" rx="4" fill="#37474f"/></g></svg>`,
  souk:`<svg viewBox="0 0 300 104" preserveAspectRatio="none">
    <rect width="300" height="104" fill="#f7cf9a"/><circle cx="42" cy="22" r="15" fill="#ffe3ae"/>
    <rect y="76" width="300" height="28" fill="#c9b18c"/>
    <g fill="#e0c49a"><rect x="14" y="34" width="62" height="46"/><rect x="224" y="34" width="62" height="46"/></g>
    <path d="M28 80 v-26 a17 17 0 0 1 34 0 v26Z" fill="#2a1a0e"/>
    <path d="M238 80 v-26 a17 17 0 0 1 34 0 v26Z" fill="#2a1a0e"/>
    <path d="M8 44 L82 44 L74 58 L16 58Z" fill="#b03a2e"/><path d="M218 44 L292 44 L284 58 L226 58Z" fill="#1f7a8c"/>
    <rect x="136" y="8" width="28" height="72" fill="#e6d3ac"/><path d="M132 10 L150 -6 L168 10Z" fill="#1f7a8c"/>
    <path d="M76 30 Q150 52 224 30" stroke="#3a2a1a" stroke-width="2" fill="none"/>
    <g><circle cx="104" cy="40" r="5" fill="#ffb84d"/><circle cx="132" cy="45" r="5" fill="#7ee7d8"/>
    <circle cx="160" cy="45" r="5" fill="#ff8a5c"/><circle cx="188" cy="40" r="5" fill="#ffd9a0"/></g>
    <ellipse cx="150" cy="88" rx="34" ry="9" fill="#1f7a8c"/><ellipse cx="150" cy="85" rx="26" ry="7" fill="#3db3c9"/></svg>`,
};
function renderMapCards(){
  const box=$('map-cards');box.innerHTML='';
  for(const m of MAP_META){
    const btn=document.createElement('button');
    btn.className='mapcard'+(settings.map===m.id?' sel':'');
    btn.innerHTML=`<div class="thumb"><img src="assets/map-${m.id}.jpg" alt="${m.name}" loading="lazy"></div>
      <div class="meta"><b>${m.name}</b> <span style="color:#9c8461;font-size:12px">${m.en}</span><p>${m.desc}</p></div>`;
    btn.addEventListener('click',()=>{
      settings.map=m.id;saveSettings();renderMapCards();SFX.ui();
      if(NET.room&&NET.hostId===NET.myId){NET.room.map=m.id;NET.publishRoom();NET.renderLobby()}
    });
    box.appendChild(btn);
  }
}
// ---------------- button layout editor (Amine 2026-12-23 «t3dil azrar») ----
// Per-button position (viewport fractions, so portrait/landscape both work),
// size and opacity on top of the global size/opacity settings. Saved in
// localStorage (settings.layout), resettable, drag never triggers actions.
const EDITABLE=[
  {id:'joy',label:'عصا التحكم'},{id:'btn-stab',label:'زر الطعن'},
  {id:'btn-shoot',label:'زر المسدس'},{id:'btn-steal',label:'زر السرقة'},
  {id:'btn-sprint',label:'زر الجري'},{id:'btn-whistle',label:'زر الصفارة'},
  {id:'btn-morph',label:'زر نسخ الشكل'},
];
let editing=false,editReturn='menu',editSnapshot=null,editSelected='btn-stab';
function layoutEntry(id,create=false){
  if(!settings.layout)settings.layout={};
  if(!settings.layout[id]&&create){
    const r=$(id).getBoundingClientRect();
    settings.layout[id]={x:(r.left+r.width/2)/innerWidth,
      y:(r.top+r.height/2)/innerHeight,s:1,o:1};
  }
  return settings.layout[id];
}
function applyBtnSettings(){
  const scale=settings.btnSize/100,op=settings.btnOp/100;
  for(const{id}of EDITABLE){
    const el=$(id);if(!el)continue;
    const e=settings.layout&&settings.layout[id];
    if(e){
      el.style.left=(e.x*innerWidth)+'px';
      el.style.top=(e.y*innerHeight)+'px';
      el.style.right='auto';el.style.bottom='auto';
      el.style.transform=`translate(-50%,-50%) scale(${scale*(e.s||1)})`;
      el.style.opacity=op*(e.o??1);
    }else{
      el.style.left='';el.style.top='';el.style.right='';el.style.bottom='';
      el.style.transform=`scale(${scale})`;
      el.style.opacity=op;
    }
  }
  $('hud-fps').style.display=settings.fps?'block':'none';
}
function selectEditBtn(id){
  editSelected=id;
  for(const e of EDITABLE)$(e.id).classList.toggle('sel',e.id===id);
  const meta=EDITABLE.find(e=>e.id===id);
  $('ed-selected').textContent=meta?meta.label:id;
  const en=layoutEntry(id);
  $('ed-size').value=Math.round((en?en.s||1:1)*100);
  $('ed-op').value=Math.round((en?en.o??1:1)*100);
}
function enterEditor(from){
  editReturn=from;
  editSnapshot=JSON.parse(JSON.stringify(settings.layout||{}));
  editing=true;
  document.body.classList.add('editing');
  $('menu').style.display='none';
  $('pause-overlay').classList.remove('on');
  $('hud').classList.add('on');
  $('editor-bar').classList.add('on');
  applyBtnSettings();
  selectEditBtn('btn-stab');
  SFX.ui();
}
function exitEditor(save){
  if(!save)settings.layout=editSnapshot||{};
  else saveSettings();
  editing=false;
  document.body.classList.remove('editing');
  $('editor-bar').classList.remove('on');
  for(const e of EDITABLE)$(e.id).classList.remove('sel');
  applyBtnSettings();
  if(editReturn==='pause')$('pause-overlay').classList.add('on');
  else{$('hud').classList.remove('on');$('menu').style.display='block'}
  SFX.ui();
}
function setupEditor(){
  for(const{id}of EDITABLE){
    const el=$(id);
    let drag=null;
    el.addEventListener('pointerdown',e=>{
      if(!editing)return;
      e.preventDefault();e.stopPropagation();
      selectEditBtn(id);
      const en=layoutEntry(id,true);
      drag={pid:e.pointerId,dx:e.clientX-en.x*innerWidth,dy:e.clientY-en.y*innerHeight};
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove',e=>{
      if(!editing||!drag||e.pointerId!==drag.pid)return;
      const en=layoutEntry(id,true);
      const r=el.getBoundingClientRect();
      const mx=Math.min(0.2,(r.width/2+6)/innerWidth),
            my=Math.min(0.2,(r.height/2+6)/innerHeight);
      en.x=clamp((e.clientX-drag.dx)/innerWidth,mx,1-mx);
      en.y=clamp((e.clientY-drag.dy)/innerHeight,my,1-my);
      applyBtnSettings();
    });
    const end=e=>{if(drag&&e.pointerId===drag.pid)drag=null};
    el.addEventListener('pointerup',end);
    el.addEventListener('pointercancel',end);
  }
  $('ed-size').addEventListener('input',()=>{
    const en=layoutEntry(editSelected,true);
    en.s=$('ed-size').value/100;applyBtnSettings();
  });
  $('ed-op').addEventListener('input',()=>{
    const en=layoutEntry(editSelected,true);
    en.o=$('ed-op').value/100;applyBtnSettings();
  });
  $('ed-done').addEventListener('click',()=>exitEditor(true));
  $('ed-cancel').addEventListener('click',()=>exitEditor(false));
  $('ed-reset').addEventListener('click',()=>{
    settings.layout={};applyBtnSettings();selectEditBtn(editSelected);SFX.ui();
  });
  $('btn-edit-layout').addEventListener('click',()=>enterEditor('menu'));
  $('btn-edit-layout2').addEventListener('click',()=>enterEditor('pause'));
}
const LOOKS=[
  {shirt:'#3b6ea5',hat:'#9a5f2b',brim:'#7a4a21'},
  {shirt:'#b03a2e',hat:'#4a2f18',brim:'#2e1c0e'},
  {shirt:'#2e7d5b',hat:'#c9a06a',brim:'#a9743f'},
  {shirt:'#7d4a9e',hat:'#2e1c0e',brim:'#4a2f18'},
  {shirt:'#d9a441',hat:'#7a4a21',brim:'#5d3a1e'},
  {shirt:'#37474f',hat:'#a9743f',brim:'#7a4a21'},
];
function applyLook(){
  const l=LOOKS[(settings.look||0)%LOOKS.length];
  $('look-shirt').setAttribute('fill',l.shirt);
  $('look-hat').setAttribute('fill',l.hat);
  $('look-brim').setAttribute('fill',l.brim);
}
function setupMenu(){
  renderMapCards();
  applyLook();
  $('btn-look').addEventListener('click',()=>{
    settings.look=((settings.look||0)+1)%LOOKS.length;saveSettings();applyLook();SFX.ui();
  });
  const setMode=online=>{
    $('tab-solo').classList.toggle('sel',!online);
    $('tab-online').classList.toggle('sel',online);
    $('pane-solo').style.display=online?'none':'block';
    $('pane-online').style.display=online?'block':'none';
    $('btn-solo').textContent=online?'صاوب غرفة والعب مع صحابك':'العب دابا';
    SFX.ui();
  };
  $('tab-solo').addEventListener('click',()=>setMode(false));
  $('tab-online').addEventListener('click',()=>setMode(true));
  setupEditor();
  const nameEl=$('player-name');
  nameEl.value=settings.name||'';
  nameEl.addEventListener('input',()=>{
    settings.name=nameEl.value.trim();saveSettings();
    if(NET.room){NET.publish(`an1/presence/${NET.room.id}/${NET.myId}`,
      {roomId:NET.room.id,...NET.playerInfo()},true);NET.renderLobby()}
  });
  document.querySelectorAll('#diff-chips .chip').forEach(ch=>{
    ch.classList.toggle('sel',ch.dataset.diff===settings.diff);
    ch.addEventListener('click',()=>{
      settings.diff=ch.dataset.diff;saveSettings();
      document.querySelectorAll('#diff-chips .chip').forEach(c=>
        c.classList.toggle('sel',c.dataset.diff===settings.diff));
      SFX.ui();
    });
  });
  $('btn-solo').addEventListener('click',()=>{
    initAudio();SFX.ui();
    if($('tab-online').classList.contains('sel')){NET.createRoom();return}
    startRound({mapId:settings.map,aiCount:5,online:false});
    toggleFullscreen();
  });
  $('btn-create-room').addEventListener('click',()=>NET.createRoom());
  $('btn-refresh-rooms').addEventListener('click',()=>{NET.refreshRoomsUI();SFX.ui()});
  $('btn-ready').addEventListener('click',()=>{
    NET.ready=!NET.ready;
    if(NET.room)NET.publish(`an1/presence/${NET.room.id}/${NET.myId}`,
      {roomId:NET.room.id,...NET.playerInfo()},true);
    NET.renderLobby();SFX.ui();
  });
  $('btn-start-room').addEventListener('click',()=>NET.startAsHost());
  $('btn-leave-room').addEventListener('click',()=>{NET.leaveRoom();quitToMenu()});
  $('btn-rematch').addEventListener('click',()=>{
    $('end-overlay').classList.remove('on');
    if(G.online){
      // back to lobby; host can start again
      G.mode='lobby';
      if(NET.room){NET.room.started=false;if(NET.hostId===NET.myId)NET.publishRoom()}
      $('hud').classList.remove('on');$('vignette').style.display='none';
      $('menu').style.display='block';
      NET.renderLobby();$('lobby').classList.add('on');
    }else{
      startRound({mapId:G.mapId,aiCount:5,online:false});
    }
  });
  $('btn-end-menu').addEventListener('click',quitToMenu);
  // settings
  const q=$('set-quality');q.value=settings.quality;
  q.addEventListener('change',()=>{settings.quality=q.value;saveSettings();applyQuality()});
  const vol=$('set-volume');vol.value=settings.volume;setVolume(settings.volume/100);
  vol.addEventListener('input',()=>{settings.volume=+vol.value;saveSettings();setVolume(settings.volume/100)});
  const bs=$('set-btnsize');bs.value=settings.btnSize;
  bs.addEventListener('input',()=>{settings.btnSize=+bs.value;saveSettings();applyBtnSettings()});
  const bo=$('set-btnop');bo.value=settings.btnOp;
  bo.addEventListener('input',()=>{settings.btnOp=+bo.value;saveSettings();applyBtnSettings()});
  const fps=$('set-fps');fps.checked=settings.fps;
  fps.addEventListener('change',()=>{settings.fps=fps.checked;saveSettings();applyBtnSettings()});
  const af=$('set-aifill');af.checked=settings.aiFill;
  af.addEventListener('change',()=>{settings.aiFill=af.checked;saveSettings()});
  applyBtnSettings();
}

// ---------------- main loop ----------------
let lastT=performance.now(),fpsAcc=0,fpsN=0,fpsT=0,hudT=0,lastRender=0;
function loop(now){
  requestAnimationFrame(loop);
  let dt=Math.min(0.05,(now-lastT)/1000);lastT=now;
  fpsAcc+=dt;fpsN++;fpsT+=dt;
  if(fpsT>0.5){
    const fps=Math.round(fpsN/fpsAcc);
    if(settings.fps)setText('hud-fps',fps+' FPS');
    if(settings.quality==='auto'&&G.mode==='playing'){
      if(fps<42&&dynDpr>0.85){dynDpr=Math.max(0.85,dynDpr-0.2);applyQuality()}
      else if(fps>57&&dynDpr<1.7){dynDpr=Math.min(1.7,dynDpr+0.12);applyQuality()}
    }
    fpsAcc=0;fpsN=0;fpsT=0;
  }
  if(G.mode==='playing'&&!G.paused){
    if(G.countdownT>0){
      G.countdownT-=dt;
      const cd=$('countdown');
      const n=Math.ceil(G.countdownT);
      cd.style.display='flex';
      cd.textContent=G.countdownT>0.25?String(Math.min(3,n)):'تصرّف عادي!';
      if(Math.abs(G.countdownT-Math.round(G.countdownT))<dt)SFX.count(G.countdownT<0.3);
      if(G.countdownT<=0)cd.style.display='none';
    }
    tickClock(dt);
    updatePlayer(dt);
    for(const e of G.ents){
      if(e===G.player)continue;
      if(e.kind==='ai'){
        if(G.online&&!G.isHost){
          e.char.animate(dt,e.alive?e.curSpeed:0,{dead:!e.alive});
          e.char.g.rotation.y=e.heading;
        }else updateAi(e,dt);
      }
      else if(e.kind==='remote')updateRemote(e,dt);
    }
    for(const n of G.npcs)updateNpc(n,dt);
    updateFootsteps(dt);
    // items pulse / respawn
    const t=now/1000;
    for(const it of G.items){
      if(it.active){
        it.mesh.position.y=it.y+0.34+Math.sin(t*2.4+it.idx)*0.07;
        it.mesh.rotation.y+=dt*0.9;
        const ring=it.mesh.userData.ring;
        if(ring){const s=1+Math.sin(t*3.4+it.idx)*0.14;ring.scale.set(s,s,1)}
      }else if(it.fadeT>0){
        // stolen item shrinks/fades away quietly — no flash, no sound,
        // so the exact moment of the steal is hard to spot from afar
        it.fadeT-=dt;
        const s=Math.max(0.01,it.fadeT/0.7);
        it.mesh.scale.set(s,s,s);
        it.mesh.position.y=it.y+0.34*s;
        if(it.fadeT<=0)it.mesh.visible=false;
      }else{
        it.respawnT-=dt;
        if(it.respawnT<=0){it.active=true;it.mesh.visible=true;it.mesh.scale.set(1,1,1)}
      }
    }
    G.chirpT-=dt;
    if(G.chirpT<=0){G.chirpT=4+Math.random()*7;chirp(G.map.theme)}
    NET.tick(dt);
    hudT-=dt;
    if(hudT<=0){hudT=0.12;updateHud()}
  }
  // fx
  for(let i=tracers.length-1;i>=0;i--){
    const tr=tracers[i];tr.t-=dt;
    if(tr.t<=0){scene.remove(tr.line);
      if(tr.line.geometry)tr.line.geometry.dispose();
      tracers.splice(i,1)}
    else if(!tr.isLight)tr.line.material.opacity=tr.t/0.14*0.95;
  }
  for(let i=bursts.length-1;i>=0;i--){
    const b=bursts[i];b.t-=dt;
    const pos=b.pts.geometry.attributes.position;
    for(let j=0;j<b.vel.length;j++){
      b.vel[j][1]-=5.5*dt;
      pos.setXYZ(j,pos.getX(j)+b.vel[j][0]*dt,
        Math.max(0.05,pos.getY(j)+b.vel[j][1]*dt),
        pos.getZ(j)+b.vel[j][2]*dt);
    }
    pos.needsUpdate=true;
    b.pts.material.opacity=Math.max(0,b.t/0.7);
    if(b.t<=0){scene.remove(b.pts);b.pts.geometry.dispose();bursts.splice(i,1)}
  }
  if(G.player&&(G.mode==='playing'||G.mode==='ended'))updateCamera(dt);
  if((G.mode==='menu'||G.mode==='lobby')&&now-lastRender<110)return;
  lastRender=now;
  renderer.render(scene,camera);
}

// ---------------- boot + test hooks ----------------
setupControls();
setupMenu();
resize();applyQuality();
// menu backdrop: western town slow pan
setupMap(settings.map);
G.mode='menu';
camera.position.set(-26,7,17);
camera.lookAt(6,2,-4);
$('loading').style.display='none';
$('menu').style.display='block';
NET.connect(null);
requestAnimationFrame(loop);
// slow menu camera drift
setInterval(()=>{
  if(G.mode!=='menu')return;
  const t=performance.now()/1000;
  camera.position.x=Math.sin(t*0.05)*30;
  camera.position.z=Math.cos(t*0.05)*19;
  camera.position.y=7.5+Math.sin(t*0.11)*1.6;
  camera.lookAt(0,2.2,0);
},50);

window.__AN={
  ready:true,
  start:(mapId,diff)=>{if(diff)settings.diff=diff;
    startRound({mapId:mapId||settings.map,aiCount:5,online:false});
    G.countdownT=0;$('countdown').style.display='none';},
  state:()=>({mode:G.mode,map:G.mapId,time:G.time,over:G.over,
    player:G.player?{x:G.player.pos.x,z:G.player.pos.z,heading:G.player.heading,
      meshX:G.player.char.g.position.x,meshZ:G.player.char.g.position.z,
      camX:camera.position.x,camZ:camera.position.z,
      score:G.player.score,kills:G.player.kills,deaths:G.player.deaths,alive:G.player.alive,
      whistleCd:G.player.whistleCd,morphCd:G.player.morphCd,outfit:G.player.outfit,speed:G.player.curSpeed,marked:false,armR:+G.player.char.armR.rotation.x.toFixed(3)}:null,
    hearT:0,
    standings:standings(),
    ents:G.ents.map(e=>({id:e.id,kind:e.kind,name:e.name,score:e.score,
      kills:e.kills,deaths:e.deaths,alive:e.alive,left:e.left,x:e.pos.x,z:e.pos.z,
      meshX:e.char.g.position.x,meshZ:e.char.g.position.z,state:e.state,marked:false,armR:+e.char.armR.rotation.x.toFixed(3),target:e.target?e.target.id:null,suspects:Object.fromEntries(e.suspects),investigate:!!e.investigate,pathLen:e.path.length,pauseT:+e.pauseT.toFixed(1),stealCd:+e.stealCd.toFixed(1),speed:+e.curSpeed.toFixed(2),stuckT:+e.stuckT.toFixed(1)})),
    npcs:G.npcs.length,npcPos:G.npcs.map(e=>({x:e.pos.x,z:e.pos.z,alive:e.alive,speed:e.curSpeed,outfit:e.outfit})),
    itemsActive:G.items.filter(i=>i.active).length,
    camYaw:G.camYaw}),
  step:(seconds)=>{const dt=0.05;let t=0;
    while(t<seconds&&G.mode==='playing'&&!G.paused){t+=dt;
      if(G.countdownT>0)G.countdownT-=dt;
      tickClock(dt);if(G.mode!=='playing')break;
      updatePlayer(dt);
      for(const e of G.ents){if(e===G.player)continue;
        if(e.kind==='ai'){if(G.online&&!G.isHost)e.char.animate(dt,e.alive?e.curSpeed:0,{dead:!e.alive});else updateAi(e,dt)}
        else if(e.kind==='remote')updateRemote(e,dt)}
      for(const n of G.npcs)updateNpc(n,dt);
      updateFootsteps(dt);updateCamera(dt)}},
  teleport:(x,z)=>{G.player.pos.x=x;G.player.pos.z=z},
  setHeading:h=>{G.player.heading=h},
  placeEnt:(id,x,z,heading)=>{const e=G.ents.find(e=>e.id===id);if(!e)return false;
    e.pos.x=x;e.pos.z=z;if(heading!==undefined)e.heading=heading;
    e.path=[];e.pauseT=99;return true},
  moveNpcsAway:(x,z)=>{for(const n of G.npcs){n.pos.x=x;n.pos.z=z;n.path=[];n.pauseT=99}},
  whistleEnt:id=>{const e=G.ents.find(e=>e.id===id);return e?whistleBlow(e):false},
  nearestItemPos:()=>{const it=nearestItem(G.player,99);
    return it?{x:it.x,z:it.z,idx:it.idx}:null},
  stealEnt:id=>{const e=G.ents.find(e=>e.id===id);if(!e)return false;
    const it=nearestItem(e,99);if(!it)return false;
    e.pos.x=it.x;e.pos.z=it.z+1.2;return stealItem(e,it)},
  setCamYaw:y=>{G.camYaw=y},
  giveScore:(n)=>{G.player.score=n},
  whistle:()=>playerWhistle(),
  morph:()=>playerMorph(),
  whistleAudio:()=>({...whistleStats}),
  audioStats:()=>JSON.parse(JSON.stringify(audioStats)),
  spatialProbe:()=>spatialProbe(),
  setTime:t=>{G.time=t},
  setStats:(arr)=>{hiddenPlayers().forEach((e,i)=>{const a=arr[i];if(!a)return;
    e.score=a.score??e.score;e.kills=a.kills??e.kills;e.deaths=a.deaths??e.deaths})},
  killEntByPlayer:id=>{const e=G.ents.find(x=>x.id===id);
    if(!e||!e.alive)return false;applyKill(G.player,e,'stab');return true},
  stealNearest:()=>{const it=nearestItem(G.player,99);
    if(it){G.player.pos.x=it.x;G.player.pos.z=it.z+1.2;return stealItem(G.player,it)}return false},
  attack:(w)=>playerAttack(w||'stab'),
  killNpc:()=>{const n=G.npcs.find(n=>n.alive);
    G.player.pos.x=n.pos.x;G.player.pos.z=n.pos.z-1.4;
    G.player.heading=Math.atan2(n.pos.x-G.player.pos.x,n.pos.z-G.player.pos.z);
    G.player.attackCd=0;return !!attack(G.player,'stab')},
  killPlayer:(w)=>{const a=G.ents.find(e=>e.kind==='ai'&&e.alive);
    if(!a||!G.player.alive)return false;applyKill(a,G.player,w||'stab');return true},
  killAi:()=>{const a=G.ents.find(e=>e.kind==='ai'&&e.alive);
    G.player.pos.x=a.pos.x;G.player.pos.z=a.pos.z-1.4;
    G.player.heading=Math.atan2(a.pos.x-G.player.pos.x,a.pos.z-G.player.pos.z);
    G.player.attackCd=0;return !!attack(G.player,'stab')},
  spawnsOpen:()=>G.map.spawns.every(([x,z])=>{
    return !G.map.colliders.some(c=>x>c.x1-0.3&&x<c.x2+0.3&&z>c.z1-0.3&&z<c.z2+0.3)}),
  spawnsBad:()=>G.map.spawns.filter(([x,z])=>
    G.map.colliders.some(c=>x>c.x1-0.3&&x<c.x2+0.3&&z>c.z1-0.3&&z<c.z2+0.3)),
  drawCalls:()=>renderer.info.render.calls,
  net:()=>({connected:NET.connected,rooms:NET.roomsList().length,
    room:NET.room?NET.room.id:null,members:NET.members.size,host:NET.hostId===NET.myId}),
  createRoom:()=>NET.createRoom(),
  joinFirst:()=>{const r=NET.roomsList()[0];if(r)NET.joinRoom(r.id);return !!r},
  readyUp:()=>{NET.ready=true;
    if(NET.room)NET.publish(`an1/presence/${NET.room.id}/${NET.myId}`,
      {roomId:NET.room.id,...NET.playerInfo()},true);NET.renderLobby()},
  startRoom:()=>NET.startAsHost(),
  openEditor:()=>enterEditor('menu'),
  editorState:()=>({editing,selected:editSelected,
    layout:JSON.parse(JSON.stringify(settings.layout||{}))}),
  lineup:()=>{ // screenshot helper: row of characters facing camera
    G.paused=true;G.freezeCam=true;
    document.getElementById('hud').classList.remove('on');
    const spots={western:[0,-2.5],office:[0,1.5],souk:[0,6.2]};
    const[cx,cz]=spots[G.mapId]||[0,0];
    const actors=[...G.ents.filter(e=>e!==G.player),...G.npcs.slice(0,6)];
    actors.forEach((e,i)=>{e.pos.x=cx+(i-(actors.length-1)/2)*1.02;e.pos.z=cz;
      e.heading=0;e.char.g.rotation.y=0;e.curSpeed=0;e.alive=true;
      e.char.body.rotation.x=0;
      for(let k=0;k<8;k++)e.char.animate(0.05,i%3===0?1.6:0,{})});
    for(const n of G.npcs.slice(6)){n.pos.x=cx+30;n.pos.z=cz+18}
    G.player.pos.x=cx;G.player.pos.z=cz+8.6;G.player.char.g.visible=false;
    camera.position.set(cx,1.72,cz+7.2);camera.lookAt(cx,1.0,cz);
    return actors.length;
  },
};
