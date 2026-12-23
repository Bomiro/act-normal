// Characters v2 (Amine 2026-12-23: «swb characters m9adin, hado jwni
// 3yanin xwya» — make them proper, these came out a bit weak).
// Proper proportions, two-segment arms/legs with elbow/knee bend, painted
// faces (eyes/brows/nose/mouth/beard/glasses in a cached canvas texture,
// zero extra draw calls), clothing textures per theme (western shirt+vest,
// office shirt+tie/blazer, souk djellaba trim, dress patterns), hair
// styles, hats per theme, body variety. Shared geometries + cached
// materials/textures keep the crowd cheap; only big parts cast shadows.
import * as THREE from 'three';
import {mat,texMat,canvasTex,mulberry} from './lib.js';

export const SKINS=[0xf2c49b,0xe0aa7e,0xc68642,0x8d5524,0xffdbac,0xa9744f];
export const SHIRTS=[0x3b6ea5,0xb03a2e,0x2e7d5b,0xd9a441,0x7d4a9e,0xe8e0d0,0x37474f,0xc96f2e,0x8e5b7a,0x4a7a3a,0x9e2b25,0x2b6e7e,0xd8cfc0,0x5b4a8a,0xa8324a,0x3a7ca5];
export const PANTS=[0x3a3f4a,0x5b4632,0x2e3a4a,0x6e5a44,0x23272e,0x7a6a55,0x4a3a5e];
const HAIR_COLS=[0x1c1410,0x2e1c0e,0x4a2f18,0x6e4a2a,0x8a8a8a,0xd8cfc0,0xb03a2e];

const css=c=>'#'+c.toString(16).padStart(6,'0');
function shade(c,f){const r=Math.min(255,((c>>16)&255)*f)|0,g=Math.min(255,((c>>8)&255)*f)|0,
  b=Math.min(255,(c&255)*f)|0;return `rgb(${r},${g},${b})`}

// ---------- face texture ----------
// Sphere UV: front (+Z) is u=0.25, character's left (+X) u=0.5, back u=0.75.
function faceTex(o){
  const key=['face',o.skin,o.hairColor,o.female?1:0,o.beard||0,o.glasses?1:0,
    o.hairStyle,o.hat].join('_');
  return canvasTex(key,256,256,(g,w,h)=>{
    const skin=css(o.skin),hair=css(o.hairColor);
    g.fillStyle=skin;g.fillRect(0,0,w,h);
    // soft shading: darker at poles/sides
    const grad=g.createLinearGradient(0,0,0,h);
    grad.addColorStop(0,'rgba(0,0,0,.18)');grad.addColorStop(.35,'rgba(0,0,0,0)');
    grad.addColorStop(1,'rgba(0,0,0,.22)');
    g.fillStyle=grad;g.fillRect(0,0,w,h);
    // ears at the sides (u=0 and u=0.5)
    g.fillStyle=shade(o.skin,.92);
    for(const ex of[0,w/2,w]){g.beginPath();g.ellipse(ex,128,9,15,0,0,7);g.fill();
      g.fillStyle=shade(o.skin,.78);g.beginPath();g.ellipse(ex,128,4.5,8,0,0,7);g.fill();
      g.fillStyle=shade(o.skin,.92)}
    const cx=w*0.25; // face centre
    // hair mass: top + back + sides (unless bald / covered)
    if(o.hairStyle!=='bald'&&o.hat!=='scarf'){
      g.fillStyle=hair;
      g.beginPath();g.ellipse(cx,26,86,52,0,Math.PI,0);g.fill();      // top front hairline
      g.fillRect(w*0.52,0,w*0.48,150);                                  // back of head
      g.beginPath();g.ellipse(w*0.76,60,64,74,0,0,7);g.fill();
      if(o.hairStyle==='long'||o.hairStyle==='ponytail'||o.hairStyle==='bun')
        g.fillRect(w*0.55,0,w*0.42,215);
      // sideburns / side hair
      g.fillRect(cx-52,44,13,74);g.fillRect(cx+39,44,13,74);
      if(o.female){g.fillRect(cx-56,40,17,120);g.fillRect(cx+39,40,17,120)}
      // hairline shape
      g.fillStyle=skin;g.beginPath();g.ellipse(cx,58,47,30,0,0,7);g.fill();
      g.fillStyle=hair;g.beginPath();g.ellipse(cx,34,50,24,0,Math.PI,0);g.fill();
    }
    if(o.hairStyle==='bald'){g.fillStyle='rgba(255,255,255,.20)';
      g.beginPath();g.ellipse(cx,42,34,17,-.3,0,7);g.fill()}
    // cheeks
    g.fillStyle=o.female?'rgba(232,120,110,.34)':'rgba(200,110,80,.16)';
    g.beginPath();g.ellipse(cx-30,140,11,7,0,0,7);g.fill();
    g.beginPath();g.ellipse(cx+30,140,11,7,0,0,7);g.fill();
    // brows
    g.strokeStyle=hair;g.lineCap='round';
    g.lineWidth=o.female?4:6;
    g.beginPath();g.moveTo(cx-31,104);g.quadraticCurveTo(cx-19,97,cx-7,103);g.stroke();
    g.beginPath();g.moveTo(cx+7,103);g.quadraticCurveTo(cx+19,97,cx+31,104);g.stroke();
    // eyes: white, iris, pupil, highlight (+ lashes for female)
    for(const s of[-1,1]){
      const ex=cx+s*19;
      g.fillStyle='#fff';g.beginPath();g.ellipse(ex,118,9.5,6.4,0,0,7);g.fill();
      g.fillStyle='#3a2614';g.beginPath();g.arc(ex,118,4.4,0,7);g.fill();
      g.fillStyle='#120a05';g.beginPath();g.arc(ex,118,2.2,0,7);g.fill();
      g.fillStyle='#fff';g.beginPath();g.arc(ex+1.6,116.2,1.3,0,7);g.fill();
      g.strokeStyle='rgba(30,18,10,.75)';g.lineWidth=2;
      g.beginPath();g.ellipse(ex,117,9.5,6.4,0,Math.PI*1.08,Math.PI*1.92);g.stroke();
      if(o.female){g.lineWidth=2.4;
        g.beginPath();g.moveTo(ex+s*8,114);g.lineTo(ex+s*12,110);g.stroke()}
    }
    if(o.glasses){
      g.strokeStyle='#22262c';g.lineWidth=3.4;
      for(const s of[-1,1]){g.beginPath();
        g.roundRect(cx+s*19-14,106,28,24,7);g.stroke()}
      g.beginPath();g.moveTo(cx-5,114);g.lineTo(cx+5,114);g.stroke();
      g.beginPath();g.moveTo(cx-33,112);g.lineTo(cx-52,108);g.stroke();
      g.beginPath();g.moveTo(cx+33,112);g.lineTo(cx+52,108);g.stroke();
    }
    // nose shading
    g.strokeStyle=shade(o.skin,.72);g.lineWidth=3;
    g.beginPath();g.moveTo(cx+2,122);g.quadraticCurveTo(cx+6,134,cx+1,139);g.stroke();
    g.fillStyle=shade(o.skin,.8);
    g.beginPath();g.ellipse(cx-4,141,2.6,1.8,0,0,7);g.fill();
    g.beginPath();g.ellipse(cx+5,141,2.6,1.8,0,0,7);g.fill();
    // beard / moustache
    if(o.beard){
      g.fillStyle=hair;
      if(o.beard===2){ // full beard
        g.beginPath();g.ellipse(cx,168,42,40,0,0,Math.PI);g.fill();
        g.fillRect(cx-42,128,13,52);g.fillRect(cx+29,128,13,52);
        g.fillStyle=skin;g.beginPath();g.ellipse(cx,152,17,10,0,0,7);g.fill();
      }
      g.fillStyle=hair; // moustache
      g.beginPath();g.ellipse(cx-9,149,11,4.6,-.25,0,7);g.fill();
      g.beginPath();g.ellipse(cx+9,149,11,4.6,.25,0,7);g.fill();
    }
    // mouth
    g.strokeStyle=o.female?'#b84a52':shade(o.skin,.55);
    g.lineWidth=o.female?5:4;
    g.beginPath();g.moveTo(cx-11,158);
    g.quadraticCurveTo(cx,164,cx+11,158);g.stroke();
    if(o.female){g.fillStyle='rgba(200,80,90,.5)';
      g.beginPath();g.ellipse(cx,160,10,3.6,0,0,7);g.fill()}
  });
}

// ---------- clothing textures ----------
// Torso cylinder is rotated PI so the front design sits at u=0.5 (x=w/2).
function torsoTex(o){
  const key=['torso',o.theme,o.shirt,o.vest||0,o.tie?1:0,o.dress?1:0,
    o.robe?1:0,o.female?1:0].join('_');
  return canvasTex(key,256,256,(g,w,h)=>{
    const base=css(o.shirt),cx=w/2;
    g.fillStyle=base;g.fillRect(0,0,w,h);
    const rng=mulberry(o.shirt%9973+7);
    // fabric pattern by colour hash: checks / stripes / plain weave
    const pat=o.shirt%3;
    if(o.dress||o.robe){
      g.fillStyle='rgba(255,255,255,.16)';
      for(let i=0;i<26;i++){g.beginPath();
        g.arc(rng()*w,rng()*h,3+rng()*4,0,7);g.fill()}
    }else if(pat===0){g.fillStyle='rgba(255,255,255,.13)';
      for(let x=0;x<w;x+=22)g.fillRect(x,0,7,h);
      g.fillStyle='rgba(0,0,0,.13)';
      for(let y=0;y<h;y+=22)g.fillRect(0,y,w,7);
    }else if(pat===1){g.fillStyle='rgba(255,255,255,.15)';
      for(let x=0;x<w;x+=18)g.fillRect(x,0,5,h)}
    // side shading
    const grad=g.createLinearGradient(0,0,w,0);
    grad.addColorStop(0,'rgba(0,0,0,.30)');grad.addColorStop(.28,'rgba(0,0,0,0)');
    grad.addColorStop(.5,'rgba(255,255,255,.07)');grad.addColorStop(.72,'rgba(0,0,0,0)');
    grad.addColorStop(1,'rgba(0,0,0,.30)');
    g.fillStyle=grad;g.fillRect(0,0,w,h);
    if(o.robe){ // djellaba: gold front trim + chest embroidery
      g.strokeStyle='#d9a441';g.lineWidth=5;
      g.beginPath();g.moveTo(cx,26);g.lineTo(cx,h);g.stroke();
      g.lineWidth=2.4;g.strokeStyle='rgba(217,164,65,.8)';
      g.beginPath();g.moveTo(cx-16,30);g.lineTo(cx-16,120);g.stroke();
      g.beginPath();g.moveTo(cx+16,30);g.lineTo(cx+16,120);g.stroke();
      g.fillStyle='#d9a441';
      for(let y=52;y<200;y+=26){g.beginPath();g.arc(cx,y,4,0,7);g.fill()}
      g.fillStyle=shade(o.skin,1); // neck opening
      g.beginPath();g.moveTo(cx-17,0);g.lineTo(cx+17,0);g.lineTo(cx,34);g.fill();
      return;
    }
    if(o.dress){ // neckline + waist sash
      g.fillStyle=css(o.skin);
      g.beginPath();g.moveTo(cx-26,0);g.lineTo(cx+26,0);
      g.quadraticCurveTo(cx,44,cx-26,0);g.fill();
      g.strokeStyle='rgba(255,255,255,.75)';g.lineWidth=4;
      g.beginPath();g.moveTo(cx-26,2);g.quadraticCurveTo(cx,46,cx+26,2);g.stroke();
      g.fillStyle=shade(o.shirt,.62);g.fillRect(0,h-38,w,38);
      g.fillStyle='rgba(255,255,255,.5)';g.fillRect(0,h-38,w,4);
      return;
    }
    // shirt: collar V, placket, buttons, pockets
    g.fillStyle=css(o.skin);
    g.beginPath();g.moveTo(cx-20,0);g.lineTo(cx+20,0);g.lineTo(cx,40);g.fill();
    g.fillStyle=shade(o.shirt,.78);
    g.beginPath();g.moveTo(cx-34,0);g.lineTo(cx-6,0);g.lineTo(cx,42);g.lineTo(cx-24,16);g.fill();
    g.beginPath();g.moveTo(cx+34,0);g.lineTo(cx+6,0);g.lineTo(cx,42);g.lineTo(cx+24,16);g.fill();
    if(o.tie){
      g.fillStyle=css(o.tie);
      g.beginPath();g.moveTo(cx-7,8);g.lineTo(cx+7,8);g.lineTo(cx+4,26);g.lineTo(cx-4,26);g.fill();
      g.beginPath();g.moveTo(cx-4,26);g.lineTo(cx+4,26);g.lineTo(cx+8,118);
      g.lineTo(cx,136);g.lineTo(cx-8,118);g.fill();
      g.fillStyle='rgba(255,255,255,.28)';
      for(let y=40;y<118;y+=18)g.fillRect(cx-6,y,12,4);
    }else{
      g.strokeStyle=shade(o.shirt,.6);g.lineWidth=3;
      g.beginPath();g.moveTo(cx,42);g.lineTo(cx,h);g.stroke();
      g.fillStyle='#f5ead9';
      for(let y=62;y<h-14;y+=34){g.beginPath();g.arc(cx,y,4,0,7);g.fill()}
    }
    // chest pockets
    g.strokeStyle=shade(o.shirt,.62);g.lineWidth=3;
    g.strokeRect(cx-58,86,34,38);g.strokeRect(cx+24,86,34,38);
    g.fillStyle=shade(o.shirt,.85);
    g.fillRect(cx-58,86,34,11);g.fillRect(cx+24,86,34,11);
    if(o.vest){ // open vest panels over the shirt
      g.fillStyle=css(o.vest);
      g.beginPath();g.moveTo(cx-24,10);g.lineTo(0,26);g.lineTo(0,h);
      g.lineTo(cx-13,h);g.quadraticCurveTo(cx-30,120,cx-24,10);g.fill();
      g.beginPath();g.moveTo(cx+24,10);g.lineTo(w,26);g.lineTo(w,h);
      g.lineTo(cx+13,h);g.quadraticCurveTo(cx+30,120,cx+24,10);g.fill();
      g.strokeStyle=shade(o.vest,.6);g.lineWidth=3;
      g.beginPath();g.moveTo(cx-24,10);g.quadraticCurveTo(cx-30,120,cx-13,h);g.stroke();
      g.beginPath();g.moveTo(cx+24,10);g.quadraticCurveTo(cx+30,120,cx+13,h);g.stroke();
      g.fillStyle='#d9a441';
      for(let y=70;y<h-20;y+=44){g.beginPath();g.arc(cx-21,y,3.6,0,7);g.fill();
        g.beginPath();g.arc(cx+21,y,3.6,0,7);g.fill()}
    }
    if(o.theme==='office'&&o.blazer){ // blazer lapels over shirt
      g.fillStyle=css(o.blazer);
      g.beginPath();g.moveTo(cx-16,6);g.lineTo(0,20);g.lineTo(0,h);
      g.lineTo(cx-9,h);g.quadraticCurveTo(cx-22,110,cx-16,6);g.fill();
      g.beginPath();g.moveTo(cx+16,6);g.lineTo(w,20);g.lineTo(w,h);
      g.lineTo(cx+9,h);g.quadraticCurveTo(cx+22,110,cx+16,6);g.fill();
      g.fillStyle=shade(o.blazer,.7);
      g.beginPath();g.moveTo(cx-16,6);g.lineTo(cx-38,52);g.lineTo(cx-14,66);g.fill();
      g.beginPath();g.moveTo(cx+16,6);g.lineTo(cx+38,52);g.lineTo(cx+14,66);g.fill();
    }
  });
}
function skirtTex(o){
  return canvasTex('skirt'+o.shirt+'_'+(o.robe?1:0),256,256,(g,w,h)=>{
    g.fillStyle=css(o.shirt);g.fillRect(0,0,w,h);
    const rng=mulberry(o.shirt%7919+3);
    g.fillStyle='rgba(255,255,255,.16)';
    for(let i=0;i<40;i++){g.beginPath();g.arc(rng()*w,rng()*h,3+rng()*5,0,7);g.fill()}
    // pleat shading
    for(let x=0;x<w;x+=16){const gr=g.createLinearGradient(x,0,x+16,0);
      gr.addColorStop(0,'rgba(0,0,0,.28)');gr.addColorStop(.5,'rgba(255,255,255,.10)');
      gr.addColorStop(1,'rgba(0,0,0,.28)');g.fillStyle=gr;g.fillRect(x,0,16,h)}
    g.fillStyle='rgba(255,255,255,.55)';g.fillRect(0,h-14,w,5);
  });
}

// ---------- shared geometry ----------
const G_={
  torso:new THREE.CylinderGeometry(0.185,0.145,0.62,14),
  chest:new THREE.SphereGeometry(0.19,14,10),
  hips:new THREE.CylinderGeometry(0.155,0.165,0.22,14),
  robe:new THREE.CylinderGeometry(0.17,0.27,0.98,14),
  skirt:new THREE.CylinderGeometry(0.15,0.29,0.66,16),
  head:new THREE.SphereGeometry(0.145,20,16),
  neck:new THREE.CylinderGeometry(0.052,0.06,0.12,10),
  nose:new THREE.SphereGeometry(0.026,8,7),
  hairCap:new THREE.SphereGeometry(0.152,18,12,0,Math.PI*2,0,Math.PI*0.58),
  bun:new THREE.SphereGeometry(0.075,12,10),
  ponytail:new THREE.CapsuleGeometry(0.05,0.3,4,9),
  longHair:new THREE.CapsuleGeometry(0.11,0.42,4,10),
  beard:new THREE.SphereGeometry(0.105,14,11),
  upperArm:new THREE.CapsuleGeometry(0.062,0.2,4,10),
  forearm:new THREE.CapsuleGeometry(0.05,0.19,4,10),
  hand:new THREE.SphereGeometry(0.052,10,9),
  thigh:new THREE.CapsuleGeometry(0.082,0.3,4,11),
  shin:new THREE.CapsuleGeometry(0.06,0.3,4,10),
  shoe:new THREE.SphereGeometry(0.075,12,9),
  belt:new THREE.CylinderGeometry(0.158,0.158,0.075,14),
  buckle:new THREE.BoxGeometry(0.085,0.05,0.02),
  crown:new THREE.CylinderGeometry(0.135,0.155,0.16,16),
  capTop:new THREE.SphereGeometry(0.15,16,10,0,Math.PI*2,0,Math.PI*0.52),
  fez:new THREE.CylinderGeometry(0.105,0.125,0.15,16),
  turban:new THREE.TorusGeometry(0.115,0.055,10,20),
  scarf:new THREE.SphereGeometry(0.158,18,14),
  drape:new THREE.CylinderGeometry(0.16,0.235,0.4,14,1,true),
  knifeBlade:new THREE.BoxGeometry(0.015,0.3,0.05),
  knifeGrip:new THREE.CylinderGeometry(0.02,0.02,0.12,7),
  gunBody:new THREE.BoxGeometry(0.045,0.09,0.26),
  gunGrip:new THREE.BoxGeometry(0.04,0.14,0.06),
  hatBand:new THREE.CylinderGeometry(0.157,0.16,0.045,16),
  boot:new THREE.CylinderGeometry(0.072,0.078,0.24,11),
  tassel:new THREE.CapsuleGeometry(0.016,0.09,3,7),
};
// curved cowboy brim via lathe
G_.brim=new THREE.LatheGeometry(
  [[0.125,0.028],[0.19,0.012],[0.25,0.004],[0.3,0.03],[0.315,0.055]]
    .map(p=>new THREE.Vector2(p[0],p[1])),22);
G_.brimFlat=new THREE.LatheGeometry(
  [[0.125,0.02],[0.2,0.008],[0.26,0.012],[0.275,0.03]]
    .map(p=>new THREE.Vector2(p[0],p[1])),22);

function mesh(g,m,x=0,y=0,z=0,shadow=false){
  const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.castShadow=shadow;return o}

export function makeCharacter(outfit){
  const o=Object.assign({theme:'western',female:!!outfit.dress,
    hairStyle:'short',hairColor:outfit.hatColor,beard:0,glasses:false,
    build:1,height:1,tie:0,robe:false,blazer:0},outfit);
  const g=new THREE.Group();
  g.scale.set(o.build,o.height,o.build);
  const body=new THREE.Group();g.add(body);
  const skinM=mat(o.skin),pantsM=mat(o.pants);
  const torsoM=texMat(torsoTex(o));

  // torso (rotated PI: texture front at +Z), chest/shoulders mass
  const torso=mesh(G_.torso,torsoM,0,1.26,0,true);
  torso.scale.set(o.female?0.94:1.06,1,0.8);torso.rotation.y=Math.PI;body.add(torso);
  const chest=mesh(G_.chest,torsoM,0,1.5,0);
  chest.scale.set(o.female?1.18:1.38,0.66,0.88);chest.rotation.y=Math.PI;body.add(chest);
  if(o.robe){
    const robe=mesh(G_.robe,texMat(skirtTex(o)),0,0.52,0,true);
    robe.scale.z=0.86;robe.rotation.y=Math.PI;body.add(robe);
  }else if(o.dress){
    const sk=mesh(G_.skirt,texMat(skirtTex(o)),0,0.66,0,true);
    sk.scale.z=0.88;sk.rotation.y=Math.PI;body.add(sk);
    const hips=mesh(G_.hips,torsoM,0,0.98,0);hips.scale.z=0.82;body.add(hips);
  }else{
    const hips=mesh(G_.hips,pantsM,0,0.96,0,true);hips.scale.z=0.82;body.add(hips);
    const belt=mesh(G_.belt,mat(0x4a2f18),0,1.04,0);belt.scale.z=0.82;body.add(belt);
    body.add(mesh(G_.buckle,mat(0xd9a441,{emissive:0x553a08}),0,1.04,0.128));
  }
  body.add(mesh(G_.neck,skinM,0,1.58,0));

  // head with painted face
  const headG=new THREE.Group();headG.position.set(0,1.6,0);body.add(headG);
  const head=mesh(G_.head,texMat(faceTex(o)),0,0.1,0,true);
  head.scale.set(0.94,1.14,0.98);headG.add(head);
  headG.add(mesh(G_.nose,skinM,0,0.075,0.138));
  if(o.beard===2){
    const b=mesh(G_.beard,mat(o.hairColor),0,-0.045,0.055);
    b.scale.set(0.92,1.05,0.82);headG.add(b);
  }
  const hairM=mat(o.hairColor);
  const hatM=mat(o.hatColor);
  if(o.hat==='scarf'){
    const sc=mesh(G_.scarf,hatM,0,0.115,-0.028);sc.scale.set(1,1.16,1);headG.add(sc);
    const drape=mesh(G_.drape,mat(o.hatColor,{side:THREE.DoubleSide}),0,-0.1,-0.035);
    headG.add(drape);
    // face sits proud of the scarf sphere
    head.position.z=0.032;headG.children[1].position.z=0.168;
  }else if(o.hat==='cowboy'||o.hat==='fedora'){
    if(o.hairStyle!=='bald'){
      const hc=mesh(G_.hairCap,hairM,0,0.115,-0.014);hc.scale.y=1.1;headG.add(hc)}
    const brim=mesh(o.hat==='cowboy'?G_.brim:G_.brimFlat,hatM,0,0.205,0);
    if(o.hat==='fedora')brim.scale.set(0.88,1,0.88);
    brim.rotation.x=0.045;headG.add(brim);
    const crown=mesh(G_.crown,hatM,0,0.285,0);
    if(o.hat==='fedora')crown.scale.set(0.94,0.82,0.94);
    headG.add(crown);
    const band=mesh(G_.hatBand,mat(o.hat==='cowboy'?0x2e1c0e:0x1c1410),0,0.228,0);
    if(o.hat==='fedora')band.scale.set(0.94,1,0.94);
    headG.add(band);
  }else if(o.hat==='cap'){
    const hc=mesh(G_.hairCap,hairM,0,0.11,-0.016);hc.scale.y=1.08;headG.add(hc);
    headG.add(mesh(G_.capTop,hatM,0,0.165,0));
    const peak=mesh(G_.brimFlat,hatM,0,0.185,0.1);
    peak.scale.set(0.72,0.7,0.95);peak.rotation.x=0.16;headG.add(peak);
  }else if(o.hat==='fez'){
    const hc=mesh(G_.hairCap,hairM,0,0.11,-0.014);hc.scale.y=1.08;headG.add(hc);
    headG.add(mesh(G_.fez,mat(0xa8322a),0,0.29,0));
    const tas=mesh(G_.tassel,mat(0x1c1410),0.1,0.3,0);
    tas.rotation.z=0.5;headG.add(tas);
  }else if(o.hat==='turban'){
    const t1=mesh(G_.turban,hatM,0,0.2,0);t1.rotation.x=Math.PI/2;headG.add(t1);
    const t2=mesh(G_.turban,hatM,0,0.26,0);t2.rotation.x=Math.PI/2;
    t2.scale.set(0.82,0.82,0.9);headG.add(t2);
    const top=mesh(G_.bun,hatM,0,0.3,0);top.scale.set(1.15,0.8,1.15);headG.add(top);
  }else if(o.hat==='bonnet'){
    const sc=mesh(G_.scarf,hatM,0,0.12,-0.045);sc.scale.set(1.02,1.14,1);headG.add(sc);
    const brim=mesh(G_.brimFlat,hatM,0,0.19,0.05);brim.scale.set(0.95,1,0.95);
    brim.rotation.x=-0.35;headG.add(brim);
    head.position.z=0.03;headG.children[1].position.z=0.166;
  }else{ // hair only
    if(o.hairStyle!=='bald'){
      const hc=mesh(G_.hairCap,hairM,0,0.118,-0.016);
      hc.scale.set(1.02,o.hairStyle==='curly'?1.28:1.12,1.02);headG.add(hc);
      if(o.hairStyle==='bun')headG.add(mesh(G_.bun,hairM,0,0.27,-0.1));
      if(o.hairStyle==='ponytail'){
        const pt=mesh(G_.ponytail,hairM,0,0.02,-0.17);pt.rotation.x=0.18;headG.add(pt)}
      if(o.hairStyle==='long'){
        const lh=mesh(G_.longHair,hairM,0,-0.08,-0.13);lh.scale.z=0.55;headG.add(lh)}
    }
  }

  // two-segment arms: shoulder -> upper (sleeve) -> elbow -> forearm + hand
  function arm(side){
    const sh=new THREE.Group();sh.position.set(side*(o.female?0.225:0.255),1.5,0);
    const up=mesh(G_.upperArm,torsoM,0,-0.15,0);sh.add(up);
    const el=new THREE.Group();el.position.set(0,-0.31,0);sh.add(el);
    const foreM=(o.dress||o.theme==='office'&&o.female)?skinM:torsoM;
    el.add(mesh(G_.forearm,foreM,0,-0.14,0));
    const hand=mesh(G_.hand,skinM,0,-0.32,0.005);
    hand.scale.set(0.82,1.25,0.9);el.add(hand);
    sh.rotation.z=side*0.09;
    body.add(sh);
    return{sh,el,hand};
  }
  const aL=arm(-1),aR=arm(1);
  // two-segment legs: hip -> thigh -> knee -> shin + shoe
  function leg(side){
    const hip=new THREE.Group();hip.position.set(side*0.095,0.94,0);
    const legM=(o.dress||o.robe)?skinM:pantsM;
    hip.add(mesh(G_.thigh,o.robe?texMat(skirtTex(o)):legM,0,-0.21,0,true));
    const knee=new THREE.Group();knee.position.set(0,-0.44,0);hip.add(knee);
    knee.add(mesh(G_.shin,legM,0,-0.2,0));
    const shoeM=mat(o.theme==='office'&&o.female?0x2b2f36:0x3a2614);
    const shoe=mesh(G_.shoe,shoeM,0,-0.435,0.05);
    shoe.scale.set(0.78,0.52,1.75);knee.add(shoe);
    if(o.theme==='western'&&!o.dress){ // boot shaft
      knee.add(mesh(G_.boot,mat(0x4a2f18),0,-0.32,0));
    }
    body.add(hip);
    return{hip,knee};
  }
  const lL=leg(-1),lR=leg(1);

  // weapons in right hand (hidden unless attacking)
  const knife=new THREE.Group();knife.position.set(0,-0.34,0.03);knife.visible=false;
  knife.add(mesh(G_.knifeBlade,mat(0xd7dde3,{emissive:0x333a40}),0,-0.2,0));
  knife.add(mesh(G_.knifeGrip,mat(0x4a2f18),0,-0.02,0));
  aR.el.add(knife);
  const gun=new THREE.Group();gun.position.set(0,-0.34,0.05);gun.visible=false;
  gun.add(mesh(G_.gunBody,mat(0x2b2f36),0,0,0.1));
  const gg=mesh(G_.gunGrip,mat(0x4a2f18),0,-0.08,-0.02);gg.rotation.x=0.35;gun.add(gg);
  aR.el.add(gun);

  let phase=Math.random()*10,stabT=0,shootT=0,idleSeed=Math.random()*10;
  function animate(dt,speed,opts={}){
    const moving=speed>0.15;
    const amp=moving?Math.min(0.72,0.3+speed*0.13):0;
    if(moving)phase+=dt*speed*3.4/Math.max(0.42,amp)*0.62;
    else phase+=dt*1.4;
    const sw=Math.sin(phase)*amp;
    lL.hip.rotation.x=sw;lR.hip.rotation.x=-sw;
    // knees bend while the leg swings through (shin trails backward)
    lL.knee.rotation.x=moving?Math.max(0,-Math.sin(phase-0.7))*amp*1.15:0.02;
    lR.knee.rotation.x=moving?Math.max(0,Math.sin(phase-0.7))*amp*1.15:0.02;
    aL.sh.rotation.x=-sw*0.82;
    aL.el.rotation.x=moving?-0.35-Math.max(0,-Math.sin(phase))*0.45:-0.16;
    // body: bob twice per stride, sway, counter-rotate shoulders
    body.position.y=moving?Math.abs(Math.cos(phase))*0.04:Math.sin(phase*0.55+idleSeed)*0.006;
    body.rotation.z=moving?Math.sin(phase)*0.035:Math.sin(phase*0.4+idleSeed)*0.012;
    body.rotation.y=moving?Math.sin(phase)*0.07:0;
    body.rotation.x=moving?0.05+speed*0.012:0;
    chest.scale.y=0.66+(moving?0:Math.sin(phase*0.9+idleSeed)*0.02); // breathing
    headG.rotation.y=(opts.lookYaw||0)+(moving?Math.sin(phase)*0.03:Math.sin(phase*0.33+idleSeed)*0.14);
    headG.rotation.x=opts.lookPitch||0;
    if(stabT>0){stabT-=dt;const k=1-stabT/0.32;
      aR.sh.rotation.x=-2.3*Math.sin(Math.min(1,k)*Math.PI);
      aR.el.rotation.x=-0.2;knife.visible=true;
      if(stabT<=0){knife.visible=false;aR.sh.rotation.x=sw*0.82}
    }else if(shootT>0){shootT-=dt;
      aR.sh.rotation.x=-1.45;aR.el.rotation.x=-0.08;gun.visible=true;
      if(shootT<=0){gun.visible=false;aR.sh.rotation.x=sw*0.82}
    }else{
      aR.sh.rotation.x=sw*0.82;
      aR.el.rotation.x=moving?-0.35-Math.max(0,Math.sin(phase))*0.45:-0.16;
    }
    if(opts.dead){body.rotation.x=-Math.PI/2+0.06;body.position.y=0.16}
    else if(body.rotation.x<-0.2){body.rotation.x*=0.8;
      if(Math.abs(body.rotation.x)<0.01)body.rotation.x=0}
  }
  return{g,body,headG,armR:aR.sh,knife,gun,animate,
    stab(){stabT=0.32},shootPose(){shootT=0.55},
    setWeapon(w){knife.visible=w==='knife';gun.visible=w==='gun'}};
}

export function randomOutfit(rng,theme){
  let shirt=SHIRTS[(rng()*SHIRTS.length)|0];
  const pants=PANTS[(rng()*PANTS.length)|0];
  const skin=SKINS[(rng()*SKINS.length)|0];
  const female=rng()<0.42;
  const dress=female&&rng()<(theme==='office'?0.45:0.62);
  const hairColor=HAIR_COLS[(rng()*HAIR_COLS.length)|0];
  let hairStyle;
  if(female)hairStyle=['long','bun','ponytail','short'][(rng()*4)|0];
  else hairStyle=['short','short','buzz','curly','bald'][(rng()*5)|0];
  if(hairStyle==='buzz')hairStyle='short';
  const beard=!female&&rng()<(theme==='souk'?0.55:0.34)?(rng()<0.6?2:1):0;
  const glasses=rng()<(theme==='office'?0.3:0.12);
  const build=0.92+rng()*0.2,height=0.94+rng()*0.11;
  let hat,hatColor,tie=0,robe=false,blazer=0,vest=null;
  const r=rng();
  if(theme==='western'){
    hat=female&&dress&&r<0.3?'bonnet':(r<0.68?'cowboy':(r<0.84?'fedora':'hair'));
    hatColor=[0x7a4a21,0x4a2f18,0xa9743f,0x2e1c0e,0xc9a06a,0xd8cfc0][(rng()*6)|0];
    vest=!dress&&rng()<0.42?[0x5b3a1e,0x3a2a1a,0x6e4a2a][(rng()*3)|0]:null;
  }else if(theme==='souk'){
    robe=!dress&&rng()<0.5;
    if(robe)shirt=[0xd8cfc0,0x8a6a44,0x5b4632,0x2e7d5b,0x37474f,0xe8e0d0,0x6e5a44][(rng()*7)|0];
    if(female)hat=r<0.62?'scarf':'hair';
    else hat=r<0.3?'turban':(r<0.48?'fez':(r<0.66?'cap':'hair'));
    hatColor=[0xd8cfc0,0xb03a2e,0x2e7d5b,0x37474f,0xe8e0d0,0x8e5b7a][(rng()*6)|0];
  }else{ // office
    hat=female&&r<0.22?'scarf':'hair';
    hatColor=[0x2e3a4a,0x37474f,0x5b4a8a,0x8e5b7a][(rng()*4)|0];
    if(!female&&!dress){
      tie=rng()<0.62?[0xb03a2e,0x2e3a6e,0x2e7d5b,0x5b4a8a][(rng()*4)|0]:0;
      blazer=rng()<0.45?[0x2b2f36,0x2e3a4a,0x3a3f4a][(rng()*3)|0]:0;
    }
  }
  return{shirt,pants,skin,hat,hatColor,dress,vest,theme,female,hairStyle,
    hairColor,beard,glasses,build:+build.toFixed(3),height:+height.toFixed(3),
    tie,robe,blazer};
}
