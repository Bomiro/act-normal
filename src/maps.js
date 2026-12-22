import * as THREE from 'three';
import {Builder,mat,texMat,TEX,mulberry,clamp} from './lib.js';

export const MAP_META=[
 {id:'western',name:'مدينة الغرب',en:'WESTERN TOWN',desc:'شارع رئيسي، صالون، بنك ومحطة قطار وقت الغروب — كيف الريل بالضبط. تخبّى بين رعاة البقر.',
  grad:['#f2a65a','#7a3b1e']},
 {id:'office',name:'المكتب',en:'THE OFFICE',desc:'مكاتب، قاعة اجتماعات وركن قهوة. تصرّف كموظف عادي… وما تسرقش اللابتوب قدام المدير.',
  grad:['#7fb3d5','#2e4a5e']},
 {id:'souk',name:'السوق القديم',en:'OLD SOUK',desc:'أزقة، دكاكين توابل وذهب وفوانيس. الزحام صديقك… إلا فضحك تصرفك.',
  grad:['#2a9d8f','#7a4a21']},
];

class Routes{
  constructor(){this.nodes=[];this.edges=new Map()}
  node(x,z){this.nodes.push({x,z});this.edges.set(this.nodes.length-1,[]);return this.nodes.length-1}
  link(a,b){if(a===b)return;const ea=this.edges.get(a),eb=this.edges.get(b);
    if(!ea.includes(b))ea.push(b);if(!eb.includes(a))eb.push(a)}
  chain(pts){let prev=null;const ids=[];
    for(const[x,z]of pts){const id=this.node(x,z);ids.push(id);if(prev!==null)this.link(prev,id);prev=id}
    return ids}
  nearest(x,z){let bi=0,bd=1e9;this.nodes.forEach((n,i)=>{const d=(n.x-x)**2+(n.z-z)**2;if(d<bd){bd=d;bi=i}});return bi}
}

// shared props -------------------------------------------------------------
function barrel(b,x,z,rng){
  const m=b.cyl(0.34,0.34,0.92,texMat(TEX.wood('#7d5230','#5d3a1e')),x,0.46,z,12);
  m.scale.x=1.06;
  for(const y of[0.16,0.46,0.76])b.cyl(0.365,0.365,0.05,mat(0x3a3f46),x,y,z,12,false);
  b.collide(x,z,0.72,0.72);return m;
}
function crate(b,x,z,s=0.8,ry=0,y=null){
  const m=b.box(s,s,s,texMat(TEX.wood('#9a6f42','#77522c')),x,(y===null?s/2:y),z,ry);
  if(y===null)b.collide(x,z,s,s);
  return m;
}
function cactus(b,x,z,s=1){
  const gm=mat(0x3e7d44);
  b.cyl(0.22*s,0.28*s,2.2*s,gm,x,1.1*s,z,9);
  b.sph(0.22*s,gm,x,2.2*s,z);
  const arm=(dx,dy)=>{b.cyl(0.11*s,0.11*s,0.7*s,gm,x+dx*s,dy*s,z,8).rotation.z=Math.PI/2;
    b.cyl(0.11*s,0.12*s,0.8*s,gm,x+dx*1.9*s,(dy+0.35)*s,z,8);
    b.sph(0.11*s,gm,x+dx*1.9*s,(dy+0.75)*s,z)};
  arm(0.34,1.25);arm(-0.34,0.95);
  b.collide(x,z,0.6*s,0.6*s);
}
function lampPost(b,x,z,lit=true){
  b.cyl(0.06,0.09,3.1,mat(0x2e2a26),x,1.55,z,8);
  b.box(0.34,0.44,0.34,mat(0x2e2a26),x,3.3,z);
  const bulb=b.box(0.24,0.32,0.24,mat(lit?0xffd9a0:0x8a8a8a,{emissive:lit?0xcc8830:0x000000}),x,3.3,z,0,false);
  b.cone(0.34,0.26,mat(0x2e2a26),x,3.66,z,4);
  b.collide(x,z,0.3,0.3);return bulb;
}
function plant(b,x,z,s=1,pot=0xb56545){
  b.cyl(0.26*s,0.2*s,0.44*s,mat(pot),x,0.22*s,z,10);
  const gm=mat(0x2e7d4f);
  for(let i=0;i<8;i++){const a=i/8*Math.PI*2;
    const leaf=b.cone(0.09*s,1.05*s,gm,x+Math.cos(a)*0.2*s,0.9*s,z+Math.sin(a)*0.2*s,6);
    leaf.rotation.set(Math.sin(a)*0.7,0,-Math.cos(a)*0.7)}
  b.sph(0.22*s,gm,x,1.02*s,z);
  b.collide(x,z,0.5*s,0.5*s);
}
function palm(b,x,z,s=1){
  const trunk=b.cyl(0.16*s,0.24*s,4.6*s,texMat(TEX.wood('#8a6a44','#6b4e2c')),x,2.3*s,z,8);
  trunk.rotation.z=0.06;
  const gm=mat(0x2e8b57);
  for(let i=0;i<8;i++){const a=i/8*Math.PI*2;
    const frond=b.box(2.3*s,0.05,0.42*s,gm,x+Math.cos(a)*1.05*s,4.75*s,z+Math.sin(a)*1.05*s,-a,false);
    frond.rotation.z=Math.cos(a)*0.5;frond.rotation.x=-Math.sin(a)*0.5}
  b.collide(x,z,0.55,0.55);
}
function signPlane(b,title,sub,w,x,y,z,ry,bg,fg){
  const m=b.plane(w,w*0.31,texMat(TEX.sign(title,sub,bg,fg)),x,y,z,ry);
  m.material=texMat(TEX.sign(title,sub,bg,fg));
  return m;
}
function windowGlow(b,w,h,x,y,z,ry,warm=true){
  b.box(w+0.14,h+0.14,0.08,mat(0x4a3420),x,y,z,ry,false);
  const dx=Math.sin(ry)*0.05,dz=Math.cos(ry)*0.05;
  b.plane(w,h,mat(warm?0xffc978:0xbfe3f2,{emissive:warm?0x9a5a14:0x2a4a5e}),x+dx,y,z+dz,ry);
  b.box(0.05,h,0.04,mat(0x4a3420),x+dx*1.4,y,z+dz*1.4,ry,false);
  b.box(w,0.05,0.04,mat(0x4a3420),x+dx*1.4,y,z+dz*1.4,ry,false);
}

// =====================================================================
// WESTERN TOWN
// =====================================================================
function buildWestern(){
  const b=new Builder();const rng=mulberry(101);
  const routes=new Routes();
  // ground
  const ground=b.plane(130,100,texMat(TEX.dirt(14,11)),0,0,0,0,-Math.PI/2);
  ground.receiveShadow=true;
  // main street (packed dirt, lighter) + boardwalk strips
  b.plane(88,13,texMat(TEX.dirt(12,2),0xe8c9a0),0,0.02,0,0,-Math.PI/2);
  for(const s of[-1,1]){
    b.box(88,0.14,2.6,texMat(TEX.wood('#8a5f38','#6b4525',16,1)),0,0.07,s*7.6,0,false);
  }
  // side alleys ground tint
  for(const x of[-21,0,21])b.plane(4.4,34,texMat(TEX.dirt(1,6),0xd8b58a),x,0.015,0,0,-Math.PI/2);

  function building(x,z,w,d,h,face,opts={}){
    // face: +1 front toward +z (north row), -1 front toward -z (south row)
    const wallM=opts.wall||texMat(TEX.wood(opts.c1||'#9a6a40',opts.c2||'#7a4f2a',Math.round(w/3),2));
    const body=b.solid(w,h,d,wallM,x,h/2,z);
    // false front
    const fz=z+face*(d/2+0.12);
    b.box(w+0.3,h+1.5,0.24,wallM,x,(h+1.5)/2,fz,0);
    b.box(w+0.7,0.32,0.5,mat(0x5d3a1e),x,h+1.6,fz,0);
    // roof behind false front
    const roof=b.box(w+0.4,0.16,d+0.6,texMat(TEX.roof(3,3)),x,h+0.55,z-face*0.4);
    roof.rotation.x=face*0.32;
    // porch
    const pz=z+face*(d/2+1.5);
    b.box(w,0.14,3.1,texMat(TEX.wood('#7d5230','#5d3a1e',Math.round(w/2),1)),x,0.16,pz,0,false);
    const proof=b.box(w+0.3,0.12,3.4,texMat(TEX.wood('#6b4525','#4e3018',Math.round(w/2),1)),x,3.05,pz);
    proof.rotation.x=face*0.14;
    for(let i=0;i<=Math.floor(w/3);i++){
      const px=x-w/2+0.4+i*(w-0.8)/Math.max(1,Math.floor(w/3));
      b.cyl(0.09,0.11,3.0,mat(0x5d3a1e),px,1.5,pz+face*1.45,8);
      b.collide(px,pz+face*1.45,0.26,0.26);
    }
    b.box(w,0.16,0.16,mat(0x5d3a1e),x,2.92,pz+face*1.45,0,false);
    // door + windows on facade
    const ry=face>0?0:Math.PI;
    b.box(1.15,2.3,0.1,mat(opts.door||0x4a2c14),x-w*0.28,1.3,fz+face*0.14,0,false);
    b.sph(0.05,mat(0xd9a441),x-w*0.28+0.4,1.3,fz+face*0.22,false);
    windowGlow(b,1.25,1.5,x+w*0.22,1.85,fz+face*0.13,ry);
    if(w>10)windowGlow(b,1.1,1.4,x-w*0.02,1.85,fz+face*0.13,ry);
    if(h>5.4){windowGlow(b,1.0,1.2,x-w*0.26,4.3,fz+face*0.13,ry);
      windowGlow(b,1.0,1.2,x+w*0.26,4.3,fz+face*0.13,ry)}
    // sign
    if(opts.sign)signPlane(b,opts.sign,opts.sub||'',Math.min(w*0.86,9),x,h+0.55,fz+face*0.3,ry,opts.signBg||'#4a2c14');
    // hanging sign
    if(opts.hang){
      const hx=x+w/2-0.6,hz=pz+face*1.45;
      b.box(0.08,0.08,1.1,mat(0x3a2a1a),hx,2.85,hz+face*0.4,0,false);
      const hs=b.plane(1.15,0.72,texMat(TEX.sign(opts.hang,'','#3a2410')),hx,2.32,hz+face*0.85,Math.PI/2);
      hs.material.side=THREE.DoubleSide;
    }
    return body;
  }

  // north row (front +z)
  building(-31.5,-13.5,13,9,6.4,1,{sign:'SALOON',sub:'صالون',hang:'BAR',c1:'#8a4a34',c2:'#6e3826',door:0x5d2418});
  building(-10.5,-13.5,15,9,5.2,1,{sign:'GENERAL STORE',sub:'متجر عام',hang:'STORE',c1:'#a97c4c',c2:'#86602f'});
  building(10.5,-13.5,13,9,5.6,1,{sign:"DOCTOR'S OFFICE",sub:'الطبيب',hang:'DOC',c1:'#c9b18c',c2:'#a98f66',wall:texMat(TEX.adobe('#cdb28a',3,2))});
  building(31.5,-13.5,13,9,7.0,1,{sign:'HOTEL',sub:'فندق',hang:'HOTEL',c1:'#7d6a8a',c2:'#5e4e6e'});
  // south row (front -z)
  building(-31.5,13.5,13,9,6.0,-1,{sign:'BANK',sub:'البنك',hang:'BANK',wall:texMat(TEX.stone(3,2)),door:0x2e2a26});
  building(-10.5,13.5,15,9,5.0,-1,{sign:'SHERIFF',sub:'الشريف',hang:'JAIL',c1:'#8a7a66',c2:'#6e5f4c'});
  building(10.5,13.5,13,9,5.4,-1,{sign:'GUNSMITH',sub:'صانع السلاح',hang:'GUNS',c1:'#8a5a3a',c2:'#6b4226'});
  building(31.5,13.5,13,9,5.8,-1,{sign:'BARBER',sub:'حلاق',hang:'SHAVE',c1:'#4a6e7a',c2:'#37555f'});

  // church at west end
  {
    const x=-41,z=0;
    b.solid(9,5.5,12,texMat(TEX.adobe('#e8dcc4',2,2)),x,2.75,z);
    const roof=b.box(9.8,0.18,13,texMat(TEX.roof(3,3)),x,6.3,z);roof.rotation.z=0;roof.rotation.x=0.0;
    const r1=b.box(5.6,0.16,13,texMat(TEX.roof(2,3)),x-2.2,6.15,z);r1.rotation.z=0.62;
    const r2=b.box(5.6,0.16,13,texMat(TEX.roof(2,3)),x+2.2,6.15,z);r2.rotation.z=-0.62;
    b.solid(2.6,9.5,2.6,texMat(TEX.adobe('#e8dcc4',1,3)),x,4.75,z+7.2);
    b.cone(2.2,2.6,mat(0x6e4a2a),x,10.8,z+7.2,4);
    b.box(0.14,1.5,0.14,mat(0xffd9a0,{emissive:0x775511}),x,12.7,z+7.2,0,false);
    b.box(0.9,0.14,0.14,mat(0xffd9a0,{emissive:0x775511}),x,12.9,z+7.2,0,false);
    windowGlow(b,1.1,2.2,x+4.55,3,z,Math.PI/2);
    b.box(1.4,2.6,0.12,mat(0x4a2c14),x,1.3,z+8.55,0,false);
    signPlane(b,'CHURCH','الكنيسة',4.6,x,4.6,z+8.62,0,'#e8dcc4','#5d3a1e');
  }
  // water tower east-north
  {
    const x=40,z=-22;
    for(const[dx,dz]of[[-1.6,-1.6],[1.6,-1.6],[-1.6,1.6],[1.6,1.6]]){
      const leg=b.cyl(0.14,0.18,8.5,mat(0x5d3a1e),x+dx*0.8,4.25,z+dz*0.8,7);
      leg.rotation.z=-dx*0.045;leg.rotation.x=dz*0.045;
    }
    b.cyl(2.7,2.7,3.4,texMat(TEX.wood('#8a5f38','#6b4525',4,1)),x,10.2,z,16);
    b.cone(3.1,1.7,mat(0x6e4a2a),x,12.7,z,16);
    b.cyl(2.78,2.78,0.18,mat(0x3a3f46),x,8.9,z,16,false);
    b.cyl(2.78,2.78,0.18,mat(0x3a3f46),x,11.5,z,16,false);
    b.collide(x,z,3.6,3.6);
  }
  // train tracks south + station platform
  {
    for(let x=-46;x<=46;x+=2.2)b.box(1.7,0.09,0.34,mat(0x5d4630),x,0.06,25.5,0,false);
    for(const dz of[-0.75,0.75])b.box(94,0.14,0.12,mat(0x8a8f96),0,0.17,25.5+dz,0,false);
    b.box(94,0.05,3.4,texMat(TEX.dirt(16,1),0x9a7a55),0,0.03,25.5,0,false);
    // station building
    building(24,20.5,14,6,4.6,-1,{sign:'STATION',sub:'المحطة',c1:'#a97c4c',c2:'#86602f'});
    b.box(16,0.3,3.4,texMat(TEX.wood('#8a5f38','#6b4525',6,1)),24,0.15,23.4,0,false);
  }
  // well / plaza centre-west
  {
    const x=-21,z=0;
    b.cyl(1.15,1.3,1.0,texMat(TEX.stone(3,1)),x,0.5,z,14);
    b.cyl(0.95,0.95,0.1,mat(0x1d3a4a,{emissive:0x0a2432}),x,0.92,z,14,false);
    for(const dx of[-1.1,1.1])b.cyl(0.08,0.1,2.5,mat(0x5d3a1e),x+dx,1.25,z,7);
    const wr=b.box(2.4,0.12,1.9,texMat(TEX.roof(2,1)),x,2.75,z);wr.rotation.z=0.0;
    const wr1=b.box(1.9,0.1,2.2,texMat(TEX.roof(1,1)),x-0.72,2.68,z);wr1.rotation.z=0.5;
    const wr2=b.box(1.9,0.1,2.2,texMat(TEX.roof(1,1)),x+0.72,2.68,z);wr2.rotation.z=-0.5;
    b.cyl(0.34,0.34,0.5,texMat(TEX.wood('#7d5230','#5d3a1e')),x,1.75,z,10).rotation.z=Math.PI/2;
    b.collide(x,z,2.7,2.7);
  }
  // wagon
  {
    const x=17,z=3.4,ry=0.25;
    const bed=b.box(3.4,0.5,1.7,texMat(TEX.wood('#8a5f38','#6b4525')),x,1.0,z,ry);
    b.box(3.4,0.55,0.1,texMat(TEX.wood('#7d5230','#5d3a1e')),x-Math.sin(ry)*0.85,1.45,z-Math.cos(ry)*0.85,ry);
    b.box(3.4,0.55,0.1,texMat(TEX.wood('#7d5230','#5d3a1e')),x+Math.sin(ry)*0.85,1.45,z+Math.cos(ry)*0.85,ry);
    for(const[dx,dz,r]of[[-1.25,-0.9,0.62],[1.25,-0.9,0.5],[-1.25,0.9,0.62],[1.25,0.9,0.5]]){
      const wx=x+dx*Math.cos(ry)+dz*Math.sin(ry),wz=z-dx*Math.sin(ry)+dz*Math.cos(ry);
      const wheel=b.cyl(r,r,0.1,mat(0x5d3a1e),wx,r,wz,14);
      wheel.rotation.x=Math.PI/2;wheel.rotation.y=ry;
      const hub=b.cyl(0.14,0.14,0.14,mat(0xd9a441),wx,r,wz,8);hub.rotation.x=Math.PI/2;
    }
    crate(b,x-0.7,0,0.75,0.3,1.62).position.z=z-0.2;
    barrel(b,x+0.9,z+0.2,rng).position.y=1.7;
    b.collide(x,z,3.8,2.2);
  }
  // props: barrels, crates, hitching posts, troughs, posters, lamps
  const propSpots=[[-36,-6.4],[-26,6.4],[-16,-6.4],[-5,6.4],[5,-6.4],[15,6.2],[26,-6.4],[36,6.4],
    [-21,-10],[0,10],[21,-10],[-21,10],[0,-10],[21,10]];
  for(const[x,z]of propSpots){
    if(rng()<0.55){barrel(b,x,z,rng);if(rng()<0.6)barrel(b,x+0.8,z+0.25,rng)}
    else{crate(b,x,z,0.85,rng()*0.5);if(rng()<0.5)crate(b,x+0.15,z-0.1,0.65,rng()*0.5,1.18)}
  }
  for(const x of[-33,-18,-3,12,27]){
    for(const s of[-1,1]){
      b.box(3.2,0.14,0.14,mat(0x5d3a1e),x,1.05,s*5.6,0,false);
      for(const dx of[-1.5,1.5]){b.cyl(0.08,0.1,1.1,mat(0x5d3a1e),x+dx,0.55,s*5.6,7);b.collide(x+dx,s*5.6,0.24,0.24)}
      // trough
      b.box(1.9,0.42,0.6,texMat(TEX.wood('#6b4525','#4e3018')),x+2.6,0.21,s*5.7);
      b.box(1.7,0.06,0.42,mat(0x2a5a72,{emissive:0x0e2c3a}),x+2.6,0.42,s*5.7,0,false);
      b.collide(x+2.6,s*5.7,2.0,0.7);
    }
  }
  for(const[x,z,ry]of[[-27.5,-8.72,0],[-14,8.72,Math.PI],[6.5,-8.72,0],[28,8.72,Math.PI],[-38.5,-4,Math.PI/2]]){
    const p=b.plane(0.85,1.13,texMat(TEX.poster('WANTED','DEAD OR ALIVE')),x,1.9,z,ry);
    p.material.side=THREE.DoubleSide;
  }
  for(const x of[-36,-18,0,18,36]){lampPost(b,x,-5.9);lampPost(b,x+9,5.9)}
  // cacti + rocks + fences outside street
  for(let i=0;i<26;i++){
    const x=-48+rng()*96,z=(rng()<0.5?-1:1)*(19+rng()*14);
    if(Math.abs(x)<44&&Math.abs(z)<19)continue;
    cactus(b,x,z,0.7+rng()*0.9);
  }
  for(let i=0;i<20;i++){
    const x=-46+rng()*92,z=(rng()<0.5?-1:1)*(16+rng()*16);
    const r=b.sph(0.4+rng()*0.9,mat(0xa97c5a),x,0.25,z);
    r.scale.y=0.62;r.rotation.y=rng()*3;
  }
  for(const fx of[-38,38])for(let i=0;i<7;i++){
    const z=-16+i*3.1;
    b.cyl(0.07,0.09,1.15,mat(0x6b4a2c),fx,0.57,z,7);
    if(i<6){b.box(0.09,0.13,3.1,mat(0x7d5636),fx,0.92,z+1.55,0,false);
      b.box(0.09,0.13,3.1,mat(0x7d5636),fx,0.5,z+1.55,0,false)}
  }
  // mesas backdrop
  for(const[x,z,w,h]of[[-70,-58,54,17],[10,-66,70,22],[78,-50,44,14],[-84,34,40,12],[84,40,48,15],[0,72,90,13]]){
    const mesa=b.cyl(w*0.36,w*0.5,h,texMat(TEX.adobe('#b0704a',4,2)),x,h/2-0.5,z,7);
    mesa.scale.z=0.55;mesa.castShadow=false;
    const cap=b.cyl(w*0.37,w*0.37,1.2,mat(0xc98a5a),x,h-0.4,z,7);
    cap.scale.z=0.55;cap.castShadow=false;
  }
  // tumbleweed-ish bushes
  for(let i=0;i<16;i++){
    const x=-44+rng()*88,z=(rng()<0.5?-1:1)*(9+rng()*18);
    const bush=b.sph(0.34+rng()*0.3,mat(0x9a8a55),x,0.3,z,false);
    bush.scale.y=0.75;
  }

  // routes
  const lanes=[];
  for(const z of[-3.2,0,3.2]){
    const pts=[];for(let x=-36;x<=36;x+=8)pts.push([x,z]);
    lanes.push(routes.chain(pts));
  }
  for(let i=0;i<lanes[0].length;i++){routes.link(lanes[0][i],lanes[1][i]);routes.link(lanes[1][i],lanes[2][i])}
  for(const s of[-1,1]){
    const pts=[];for(let x=-34;x<=34;x+=8.5)pts.push([x,s*7.6]);
    const porch=routes.chain(pts);
    porch.forEach((id,i)=>routes.link(id,lanes[s<0?0:2][Math.min(i,lanes[0].length-1)]));
  }
  for(const x of[-21,0,21]){
    const alley=routes.chain([[x,-16],[x,-7.6],[x,0],[x,7.6],[x,16]]);
    routes.link(alley[2],routes.nearest(x,0));
  }
  const south=routes.chain([[-30,19],[-10,19.5],[8,19.5],[24,21.5],[36,19]]);
  routes.link(south[1],routes.nearest(-10,7.6));routes.link(south[3],routes.nearest(24,7.6));
  const north=routes.chain([[-30,-19],[-8,-19.5],[12,-19.5],[32,-18]]);
  routes.link(north[1],routes.nearest(-8,-7.6));routes.link(north[2],routes.nearest(12,-7.6));

  return{
    group:b.group,colliders:b.colliders,los:b.losBlockers,routes,
    bounds:{x:43,z:29},theme:'western',npcCount:42,
    sky:0xf6b97a,fog:[0xf0aa72,55,150],
    sun:{color:0xffc98a,intensity:2.35,pos:[-38,34,-26]},
    hemi:{sky:0xffe0b8,ground:0x8a5a38,intensity:0.85},
    spawns:[[-34,-3],[-24,3],[-13,-7.6],[-4,2],[4,-3],[13,7.6],[22,-2],[31,3],[36,-7.6],[-31,7.6],[0,0],[18,-7.6]],
    stealSpots:[
      {x:-31.5,z:-7.4,y:0.95,kind:'bottle'},{x:-28,z:-7.4,y:0.95,kind:'gold'},
      {x:-10.5,z:-7.4,y:0.95,kind:'bag'},{x:-6,z:-7.4,y:0.95,kind:'watch'},
      {x:10.5,z:-7.4,y:0.95,kind:'bottle'},{x:31.5,z:-7.4,y:0.95,kind:'jewel'},
      {x:-31.5,z:7.4,y:0.95,kind:'gold'},{x:-10.5,z:7.4,y:0.95,kind:'badge'},
      {x:10.5,z:7.4,y:0.95,kind:'gun'},{x:31.5,z:7.4,y:0.95,kind:'watch'},
      {x:-21,z:1.9,y:0.8,kind:'bag'},{x:17,z:3.4,y:1.6,kind:'gold'},
      {x:24,z:23.2,y:0.75,kind:'bag'},{x:-36,z:0,y:0.8,kind:'jewel'},
      {x:0,z:-16,y:0.8,kind:'bottle'},{x:21,z:16,y:0.8,kind:'gold'},
      {x:-21,z:-16,y:0.8,kind:'watch'},{x:36,z:0,y:0.8,kind:'bag'},
    ],
  };
}

// =====================================================================
// OFFICE
// =====================================================================
function buildOffice(){
  const b=new Builder();const rng=mulberry(202);
  const routes=new Routes();
  const W=66,D=46; // x,z extents
  // floor: carpet centre + tile border
  b.plane(W,D,texMat(TEX.carpet(11,8)),0,0,0,0,-Math.PI/2);
  b.plane(W,5,texMat(TEX.tiles('#d8d3c8','#b9c4c9',11,1)),0,0.012,D/2-2.5,0,-Math.PI/2);
  b.plane(14,12,texMat(TEX.tiles('#cfe0e8','#a9c6d4',3,3)),W/2-7,0.012,-D/2+6,0,-Math.PI/2);
  // perimeter walls
  const wallM=texMat(TEX.tiles('#ece9e0','#e2ded2',8,2));
  const wallH=3.6;
  // north wall with window band
  b.solid(W,1.0,0.4,wallM,0,0.5,-D/2);
  b.solid(W,0.7,0.4,wallM,0,wallH-0.35,-D/2);
  for(let x=-W/2+3;x<W/2;x+=6){
    b.box(0.35,wallH,0.42,mat(0x9aa4ac),x,wallH/2,-D/2,0,false);
    const win=b.plane(5.5,1.95,mat(0xbfe3f2,{emissive:0x51788c,transparent:true,opacity:0.75}),x+3,2.05,-D/2+0.05,0);
    win.material.side=THREE.DoubleSide;
  }
  b.los(0,-D/2,W,0.6);
  // south wall (reception) with logo sign
  b.solid(W,wallH,0.4,wallM,0,wallH/2,D/2);
  signPlane(b,'NEO CORP','شركة نيو',9,0,2.7,D/2-0.25,Math.PI,'#1d3a4a','#bfe3f2');
  // west + east walls
  b.solid(0.4,wallH,D,wallM,-W/2,wallH/2,0);
  b.solid(0.4,wallH,D,wallM,W/2,wallH/2,0);
  // city skyline outside north windows
  for(let i=0;i<16;i++){
    const x=-52+i*7+rng()*3,h=7+rng()*15;
    const tw=b.box(5,h,5,mat([0x8fa8ba,0x7690a6,0xa8bccb][i%3]),x,h/2-1,-D/2-14-rng()*10,0,false);
    tw.castShadow=false;
  }
  // pillars
  for(const[x,z]of[[-16,-8],[16,-8],[-16,8],[16,8],[0,0]]){
    b.solid(0.7,wallH,0.7,mat(0xd8d3c8),x,wallH/2,z);
    b.box(0.78,0.5,0.78,mat(0x2e6e8c),x,0.25,z,0,false);
  }
  // ceiling light panels + beams (no ceiling slab: camera sees in)
  for(let x=-27;x<=27;x+=9)for(let z=-16;z<=16;z+=8){
    b.box(3.4,0.09,1.1,mat(0xffffff,{emissive:0xbfc8cc}),x,3.72,z,0,false);
    b.box(3.6,0.14,1.3,mat(0xb9c4c9),x,3.8,z,0,false);
  }
  for(let z=-16;z<=16;z+=8)b.box(W,0.22,0.3,mat(0xc9cfd4),0,3.92,z,0,false);

  function desk(x,z,ry,screenHue){
    const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=ry;b.group.add(g);
    const top=new THREE.Mesh(new THREE.BoxGeometry(1.9,0.08,0.95),mat(0xe8e2d4));
    top.position.y=0.76;top.castShadow=top.receiveShadow=true;g.add(top);
    for(const[dx,dz]of[[-0.85,-0.38],[0.85,-0.38],[-0.85,0.38],[0.85,0.38]]){
      const leg=new THREE.Mesh(new THREE.BoxGeometry(0.07,0.74,0.07),mat(0x6e7a82));
      leg.position.set(dx,0.37,dz);g.add(leg);
    }
    const mon=new THREE.Mesh(new THREE.BoxGeometry(0.86,0.54,0.05),mat(0x23272e));
    mon.position.set(-0.25,1.18,-0.24);mon.castShadow=true;g.add(mon);
    const scr=new THREE.Mesh(new THREE.PlaneGeometry(0.78,0.46),texMat(TEX.screen(screenHue)));
    scr.position.set(-0.25,1.18,-0.21);g.add(scr);
    const stand=new THREE.Mesh(new THREE.BoxGeometry(0.3,0.05,0.24),mat(0x3a3f46));
    stand.position.set(-0.25,0.83,-0.24);g.add(stand);
    const kb=new THREE.Mesh(new THREE.BoxGeometry(0.62,0.03,0.22),mat(0x2e343c));
    kb.position.set(-0.25,0.81,0.12);g.add(kb);
    const mug=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.045,0.11,10),mat([0xb03a2e,0x2e6e8c,0xd9a441][(rng()*3)|0]));
    mug.position.set(0.42,0.86,0.18);g.add(mug);
    const papers=new THREE.Mesh(new THREE.BoxGeometry(0.42,0.02,0.3),mat(0xf5f2ea));
    papers.position.set(0.55,0.81,-0.15);papers.rotation.y=0.3;g.add(papers);
    // chair
    const chair=new THREE.Group();chair.position.set(-0.25,0,0.85);chair.rotation.y=Math.PI+(rng()-0.5)*0.7;g.add(chair);
    const seat=new THREE.Mesh(new THREE.BoxGeometry(0.52,0.09,0.5),mat(0x37474f));
    seat.position.y=0.48;seat.castShadow=true;chair.add(seat);
    const back=new THREE.Mesh(new THREE.BoxGeometry(0.5,0.62,0.08),mat(0x37474f));
    back.position.set(0,0.92,-0.24);back.castShadow=true;chair.add(back);
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.035,0.035,0.46,8),mat(0x8a8f96));
    pole.position.y=0.24;chair.add(pole);
    for(let i=0;i<5;i++){const a=i/5*Math.PI*2;
      const foot=new THREE.Mesh(new THREE.BoxGeometry(0.34,0.04,0.07),mat(0x3a3f46));
      foot.position.set(Math.cos(a)*0.17,0.05,Math.sin(a)*0.17);foot.rotation.y=-a;chair.add(foot)}
    const w=Math.abs(Math.sin(ry))>0.7?1.1:2.0,d=Math.abs(Math.sin(ry))>0.7?2.0:1.1;
    b.collide(x,z,w,d);
  }
  function cubicleRow(cx,cz,cols,ry){
    // partition walls + desks both sides
    const dirx=Math.cos(ry),dirz=-Math.sin(ry);
    for(let i=0;i<cols;i++){
      const x=cx+dirx*(i-(cols-1)/2)*2.35,z=cz+dirz*(i-(cols-1)/2)*2.35;
      desk(x-Math.sin(ry)*0.75,z-Math.cos(ry)*0.75,ry,['#2e6e8c','#3a7ca5','#5b4a8a','#2e7d5b'][(rng()*4)|0]);
      desk(x+Math.sin(ry)*0.75,z+Math.cos(ry)*0.75,ry+Math.PI,['#2e6e8c','#3a7ca5','#5b4a8a','#2e7d5b'][(rng()*4)|0]);
    }
    const len=cols*2.35;
    const part=b.box(len,1.35,0.09,mat(0x8fa8ba),cx,0.95,cz,ry);
    b.box(len,0.07,0.14,mat(0x6e8aa0),cx,1.66,cz,ry,false);
    if(Math.abs(Math.sin(ry))>0.7)b.collide(cx,cz,0.3,len);else b.collide(cx,cz,len,0.3);
    for(let i=0;i<=cols;i++){
      const x=cx+dirx*(i-cols/2)*2.35,z=cz+dirz*(i-cols/2)*2.35;
      const div=b.box(0.09,1.35,2.6,mat(0xa9bccb),x,0.95,z,ry);
    }
  }
  cubicleRow(-17,-13,5,0);
  cubicleRow(-17,-4.5,5,0);
  cubicleRow(-17,4,5,0);
  cubicleRow(6,-13,4,0);
  cubicleRow(6,-4.5,4,0);
  cubicleRow(6,4,4,0);
  // meeting room east (glass)
  {
    const gx=19; // glass wall x
    b.box(0.1,1.0,16,mat(0xd8d3c8),gx,0.5,-13,0,false);
    const glass=b.box(0.06,2.2,16,mat(0xbfe3f2,{transparent:true,opacity:0.32,emissive:0x2a4a5e}),gx,2.1,-13,0,false);
    b.collide(gx,-13,0.35,16);b.los(gx,-13,0.35,16);
    for(let z=-20;z<=-6;z+=3.5)b.box(0.14,3.2,0.14,mat(0x6e7a82),gx,1.6,z,0,false);
    signPlane(b,'MEETING','قاعة الاجتماعات',4.6,gx-0.12,2.9,-13,-Math.PI/2,'#1d3a4a','#bfe3f2');
    // long table + chairs + screen
    b.solid(7.5,0.12,2.4,mat(0x8a6a4a),26,0.78,-13);
    b.box(6.8,0.7,1.8,mat(0x6e543a),26,0.38,-13,0,false);
    for(let i=0;i<5;i++)for(const s of[-1,1]){
      const cx=23.2+i*1.45,cz=-13+s*1.85;
      b.box(0.52,0.09,0.5,mat(0x2e4a5e),cx,0.48,cz);
      b.box(0.5,0.62,0.08,mat(0x2e4a5e),cx,0.92,cz+s*0.26);
      b.cyl(0.035,0.035,0.46,mat(0x8a8f96),cx,0.24,cz,8,false);
      b.collide(cx,cz,0.6,0.6);
    }
    b.box(0.1,1.9,3.6,mat(0x23272e),W/2-0.35,1.9,-13,0,false);
    b.plane(3.3,1.65,texMat(TEX.screen('#1d5a7a')),W/2-0.42,1.9,-13,-Math.PI/2);
    plant(b,31,-20.5,1.2);plant(b,31,-5.5,1.2);
  }
  // coffee corner west
  {
    signPlane(b,'COFFEE','ركن القهوة',4.2,-W/2+0.28,2.8,-13,Math.PI/2,'#3a2410','#ffd9a0');
    b.solid(1.1,1.05,7,mat(0xe8e2d4),-W/2+0.85,0.52,-13);
    b.box(1.25,0.08,7.2,mat(0x8a6a4a),-W/2+0.85,1.09,-13,0,false);
    // espresso machine
    b.box(0.8,0.62,0.9,mat(0x3a3f46),-W/2+0.8,1.44,-15);
    b.box(0.5,0.2,0.6,mat(0xb03a2e,{emissive:0x440f0a}),-W/2+0.8,1.66,-15,0,false);
    for(let i=0;i<4;i++)b.cyl(0.05,0.045,0.11,mat(0xf5f2ea),-W/2+0.85,1.19,-12.4+i*0.5,9,false);
    // round tables + stools
    for(const[tx,tz]of[[-27,-8],[-27,-17.5],[-22.5,-13]]){
      b.cyl(0.85,0.85,0.07,mat(0xe8e2d4),tx,0.78,tz,18);
      b.cyl(0.06,0.06,0.76,mat(0x6e7a82),tx,0.38,tz,8,false);
      b.collide(tx,tz,1.5,1.5);
      for(let i=0;i<3;i++){const a=i/3*Math.PI*2+tx;
        const sx=tx+Math.cos(a)*1.25,sz=tz+Math.sin(a)*1.25;
        b.cyl(0.26,0.26,0.08,mat(0xd9a441),sx,0.55,sz,12);
        b.cyl(0.04,0.04,0.54,mat(0x6e7a82),sx,0.27,sz,7,false);
        b.collide(sx,sz,0.5,0.5)}
    }
    // sofa lounge
    b.solid(3.6,0.55,1.15,mat(0x2e6e8c),-26,0.42,2);
    b.box(3.6,0.75,0.3,mat(0x2e6e8c),-26,0.95,2.45);
    b.box(0.3,0.5,1.15,mat(0x275e78),-27.85,0.8,2);b.box(0.3,0.5,1.15,mat(0x275e78),-24.15,0.8,2);
    b.box(1.9,0.08,0.9,mat(0xe8e2d4),-26,0.42,4.1);
    b.collide(-26,4.1,2.0,1.0);
    plant(b,-30.5,5.5,1.35);plant(b,-21.5,5.5,1.1);
  }
  // reception south
  {
    b.solid(6.4,1.15,1.2,mat(0x2e4a5e),0,0.57,17.5);
    b.box(6.7,0.09,1.45,mat(0xe8e2d4),0,1.19,17.5,0,false);
    signPlane(b,'RECEPTION','الاستقبال',3.6,0,0.72,16.86,Math.PI,'#e8e2d4','#1d3a4a');
    desk(-1.6,19.3,Math.PI,'#2e6e8c');desk(1.6,19.3,Math.PI,'#3a7ca5');
    plant(b,-5.2,18,1.3);plant(b,5.2,18,1.3);
    // waiting chairs + rug
    b.plane(9,4.6,texMat(TEX.stripes('#3a7ca5','#d8e2e8',3,1)),0,0.02,13.6,0,-Math.PI/2);
    for(const cx of[-7.5,-6.2,6.2,7.5]){
      b.box(0.62,0.1,0.58,mat(0xd9a441),cx,0.5,14.6);
      b.box(0.62,0.66,0.1,mat(0xc9932f),cx,0.95,14.92);
      for(const[dx,dz]of[[-0.26,-0.22],[0.26,-0.22],[-0.26,0.22],[0.26,0.22]])
        b.cyl(0.03,0.03,0.48,mat(0x6e7a82),cx+dx,0.24,14.6+dz,6,false);
      b.collide(cx,14.6,0.7,0.7);
    }
  }
  // printers + shelves + water cooler east-south
  for(const[px,pz]of[[24,6],[24,10],[28.5,8]]){
    b.solid(1.15,1.05,0.85,mat(0xd8dce0),px,0.52,pz);
    b.box(0.9,0.16,0.65,mat(0x3a3f46),px,1.12,pz,0,false);
    b.box(0.5,0.03,0.36,mat(0xffffff),px,1.22,pz+0.1,0.2,false);
    b.box(0.34,0.1,0.04,mat(0x7ee787,{emissive:0x1d5a2a}),px,0.88,pz-0.44,0,false);
  }
  signPlane(b,'PRINT','الطباعة',3.2,26.2,2.7,13.5,Math.PI,'#37474f','#bfe3f2');
  for(let i=0;i<3;i++){
    const sx=12+i*4.4;
    b.solid(3.6,2.1,0.55,mat(0x8a6a4a),sx,1.05,D/2-0.6);
    for(let s=0;s<3;s++)for(let bk=0;bk<9;bk++){
      b.box(0.16,0.42+rng()*0.16,0.3,mat([0xb03a2e,0x2e6e8c,0xd9a441,0x2e7d5b,0x5b4a8a][(rng()*5)|0]),
        sx-1.5+bk*0.37,0.55+s*0.62,D/2-0.85,0,false);
    }
  }
  {
    b.cyl(0.24,0.28,1.05,mat(0xe8e2d4),30.5,0.52,16,12);
    b.cyl(0.2,0.24,0.5,mat(0x7fc4e8,{transparent:true,opacity:0.8}),30.5,1.3,16,12,false);
    b.collide(30.5,16,0.6,0.6);
  }
  // plants + posters + clock
  for(const[x,z]of[[-30,-20],[30,20],[-11,12],[11,12],[-30,12],[15,-19],[-11,-19]])plant(b,x,z,1.15);
  for(const[x,z,ry,t,s]of[[-W/2+0.28,8,Math.PI/2,'TEAMWORK','العمل الجماعي'],[W/2-0.28,2,-Math.PI/2,'FOCUS','ركّز'],[-12,D/2-0.28,Math.PI,'SMILE','ابتسم']]){
    signPlane(b,t,s,3.4,x,2.2,z,ry,'#1d5a7a','#ffffff');
  }
  {
    const clock=b.cyl(0.55,0.55,0.08,mat(0xffffff),8,2.9,D/2-0.3,24,false);
    clock.rotation.x=Math.PI/2;
    b.box(0.05,0.42,0.03,mat(0x23272e),8,3.02,D/2-0.36,0,false);
    const hand=b.box(0.04,0.34,0.03,mat(0xb03a2e),8.1,2.82,D/2-0.36,0,false);hand.rotation.z=0.9;
  }
  // routes: aisle grid
  const aisleZ=[-18.5,-8.8,-0.2,8.6,13.6];
  const rows=[];
  for(const z of aisleZ){
    const pts=[];for(let x=-28;x<=28;x+=7)pts.push([x,z]);
    rows.push(routes.chain(pts));
  }
  for(let r=0;r<rows.length-1;r++)for(let i=0;i<rows[r].length;i++)routes.link(rows[r][i],rows[r+1][i]);
  const meet=routes.chain([[16,-13],[21,-16.5],[26,-16.8],[30,-13],[26,-9.2],[21,-9.5],[16,-13]]);
  routes.link(meet[0],routes.nearest(14,-8.8));routes.link(meet[6],routes.nearest(14,-18.5));
  const coffee=routes.chain([[-28,-13],[-24,-10],[-24,-16],[-28,-19]]);
  routes.link(coffee[1],routes.nearest(-21,-8.8));

  return{
    group:b.group,colliders:b.colliders,los:b.losBlockers,routes,
    bounds:{x:W/2-0.8,z:D/2-0.8},theme:'office',npcCount:38,
    sky:0xa9c6d4,fog:[0xa9c6d4,60,160],
    sun:{color:0xeaf4ff,intensity:2.2,pos:[24,40,-34]},
    hemi:{sky:0xeaf4ff,ground:0x6e7a82,intensity:1.25},
    spawns:[[-25,-18.5],[-14,-8.8],[2.5,-0.2],[14,8.6],[26,-16.8],[-24,-13],[7,13.6],[-7,-18.5],[21,8.6],[-21,8.6],[0,-18.5],[28,13.6]],
    stealSpots:[
      {x:-19.4,z:-13.75,y:0.95,kind:'laptop'},{x:-14.7,z:-3.75,y:0.95,kind:'phone'},
      {x:-17,z:4.75,y:0.95,kind:'laptop'},{x:3.6,z:-13.75,y:0.95,kind:'phone'},
      {x:8.4,z:-3.75,y:0.95,kind:'laptop'},{x:6,z:4.75,y:0.95,kind:'watch'},
      {x:26,z:-13,y:1.0,kind:'laptop'},{x:-W/2+0.85,z:-11,y:1.3,kind:'coffee'},
      {x:-27,z:-8,y:1.0,kind:'phone'},{x:0,z:17.5,y:1.4,kind:'badge'},
      {x:24,z:6,y:1.35,kind:'doc'},{x:16.4,z:21.6,y:1.0,kind:'doc'},
      {x:-26,z:4.1,y:0.65,kind:'phone'},{x:30.5,z:14.6,y:0.9,kind:'coffee'},
      {x:-22.5,z:-13,y:1.0,kind:'watch'},{x:12,z:21.6,y:1.0,kind:'doc'},
    ],
  };
}

// =====================================================================
// SOUK
// =====================================================================
function buildSouk(){
  const b=new Builder();const rng=mulberry(303);
  const routes=new Routes();
  const W=80,D=60;
  b.plane(W+30,D+30,texMat(TEX.stone(16,12)),0,0,0,0,-Math.PI/2);
  b.plane(27,20,texMat(TEX.zellige(11,8),0xd8e2da),0,0.015,0,0,-Math.PI/2);
  // perimeter shops
  function shop(x,z,w,face,title,sub,c1,awningA,awningB){
    const d=7,h=5.2+rng()*1.4;
    const wallM=texMat(TEX.adobe(c1,Math.round(w/3),2));
    b.solid(w,h,d,wallM,x,h/2,z);
    b.box(w+0.5,0.4,d+0.5,mat(0x8a5a38),x,h+0.2,z,0,false);
    // crenellations
    for(let cx=x-w/2+0.5;cx<x+w/2;cx+=1.15)
      b.box(0.55,0.55,0.4,wallM,cx,h+0.65,z+face*(d/2),0,false);
    const fz=z+face*(d/2);
    // arched opening (dark inset + arch frame)
    b.box(w*0.62,3.1,0.16,mat(0x2a1a0e),x,1.55,fz+face*0.06,0,false);
    const arch=b.cyl(w*0.31,w*0.31,0.18,mat(0x2a1a0e),x,3.1,fz+face*0.06,18,false);
    arch.rotation.x=Math.PI/2;
    const frame=b.cyl(w*0.36,w*0.36,0.12,texMat(TEX.zellige(3,1)),x,3.1,fz+face*0.02,18,false);
    frame.rotation.x=Math.PI/2;
    for(const s of[-1,1])b.box(0.42,3.2,0.2,texMat(TEX.zellige(1,2)),x+s*w*0.34,1.6,fz+face*0.05,0,false);
    // goods glow inside
    b.box(w*0.5,1.1,0.3,mat(0xffc978,{emissive:0x7a4a10}),x,1.0,fz+face*0.18,0,false);
    // awning
    const aw=b.box(w*0.8,0.09,2.6,texMat(TEX.stripes(awningA,awningB,3,1)),x,3.55,fz+face*1.35);
    aw.rotation.x=face*0.38;
    for(const s of[-1,1]){
      b.cyl(0.06,0.08,3.1,mat(0x5d3a1e),x+s*w*0.36,1.55,fz+face*2.35,7);
      b.collide(x+s*w*0.36,fz+face*2.35,0.24,0.24);
    }
    signPlane(b,title,sub,Math.min(w*0.72,7),x,h-0.55,fz+face*0.22,face>0?0:Math.PI,'#3a2410','#ffd9a0');
    windowGlow(b,0.95,1.25,x-w*0.36,3.9,fz+face*0.06,face>0?0:Math.PI);
    windowGlow(b,0.95,1.25,x+w*0.36,3.9,fz+face*0.06,face>0?0:Math.PI);
    // crates/sacks in front
    if(rng()<0.8)crate(b,x-w*0.32,fz+face*1.7,0.8,rng()*0.4);
    if(rng()<0.7){const sack=b.sph(0.42,mat([0xc96f2e,0xb03a2e,0xd9a441,0x7a4a9e][(rng()*4)|0]),x+w*0.3,0.34,fz+face*1.8);
      sack.scale.y=0.82;b.collide(x+w*0.3,fz+face*1.8,0.8,0.8)}
  }
  const shopDefs=[
    ['التوابل','SPICES','#d9b98a','#b03a2e','#f2e2c4'],['القماش','FABRIC','#cdb28a','#2e6e8c','#f2e2c4'],
    ['الذهب','GOLD','#e0c49a','#d9a441','#7a4a21'],['الخزف','POTTERY','#c9a87e','#1f7a8c','#f2e2c4'],
    ['الجلد','LEATHER','#d3b48e','#8a5a38','#f2e2c4'],['الحلويات','SWEETS','#e6cfa4','#c95a7a','#f2e2c4'],
    ['العطور','PERFUME','#d9b98a','#5b4a8a','#f2e2c4'],['النحاس','COPPER','#cdb28a','#c96f2e','#f2e2c4'],
  ];
  let si=0;
  for(const x of[-27,-9,9,27]){const d=shopDefs[si++%8];shop(x,-24.5,15,1,d[0],d[1],d[2],d[3],d[4])}
  for(const x of[-27,-9,9,27]){const d=shopDefs[si++%8];shop(x,24.5,15,-1,d[0],d[1],d[2],d[3],d[4])}
  // side walls with arches (east/west) + gate north-centre handled by gap in shops? add gate towers
  for(const s of[-1,1]){
    b.solid(3,7,D-14,texMat(TEX.adobe('#d9b98a',2,6)),s*(W/2-1.5),3.5,0);
    for(let z=-18;z<=18;z+=9){
      const arch=b.cyl(1.5,1.5,0.24,mat(0x2a1a0e),s*(W/2-3.05),3.4,z,16,false);
      arch.rotation.z=Math.PI/2;
      b.box(0.24,3.4,3.0,mat(0x2a1a0e),s*(W/2-3.05),1.7,z,0,false);
      b.box(0.2,1.0,2.2,mat(0xffc978,{emissive:0x7a4a10}),s*(W/2-3.2),1.0,z,0,false);
    }
    for(let z=-21;z<=21;z+=2.3)b.box(0.5,0.6,0.9,texMat(TEX.adobe('#c9a87e')),s*(W/2-1.5),7.3,z,0,false);
  }
  // gate arch over north alley centre
  {
    for(const s of[-1,1])b.solid(2.2,8.5,2.2,texMat(TEX.adobe('#e0c49a',1,3)),s*4.6,4.25,-19);
    b.box(11.4,2.2,2.4,texMat(TEX.adobe('#e0c49a',3,1)),0,7.6,-19);
    b.box(11.4,0.5,2.7,texMat(TEX.zellige(6,1)),0,6.35,-19,0,false);
    const arch=b.cyl(3.4,3.4,2.5,mat(0x3a2a18),0,6.4,-19,20,false);arch.rotation.x=Math.PI/2;
    signPlane(b,'السوق القديم','OLD SOUK',7.5,0,7.7,-17.72,0,'#14555f','#ffe9c9');
    for(const s of[-1,1]){b.cone(1.9,2.2,mat(0x1f7a8c),s*4.6,9.6,-19,4)}
  }
  // minaret-ish tower SE
  {
    const x=33,z=19;
    b.solid(4.4,15,4.4,texMat(TEX.adobe('#e6d3ac',2,5)),x,7.5,z);
    b.box(5.2,0.6,5.2,texMat(TEX.zellige(3,1)),x,11.5,z,0,false);
    b.box(3.2,3.4,3.2,texMat(TEX.adobe('#e6d3ac',1,2)),x,13.4,z,0,false);
    b.cone(2.6,3.0,mat(0x1f7a8c),x,16.6,z,4);
    b.sph(0.32,mat(0xd9a441,{emissive:0x775511}),x,18.4,z,false);
    windowGlow(b,0.8,1.4,x,8.5,z-2.26,Math.PI);
    windowGlow(b,0.8,1.4,x,5.5,z-2.26,Math.PI);
  }
  // central fountain
  {
    b.cyl(3.1,3.4,0.85,texMat(TEX.zellige(6,1)),0,0.42,0,22);
    b.cyl(2.75,2.75,0.14,mat(0x3db3c9,{emissive:0x14555f}),0,0.82,0,22,false);
    b.cyl(0.32,0.5,1.7,texMat(TEX.stone(2,1)),0,1.25,0,12);
    b.cyl(1.05,0.7,0.4,texMat(TEX.zellige(4,1)),0,2.2,0,16);
    b.cyl(0.09,0.09,0.9,mat(0xbfeaf2,{transparent:true,opacity:0.75,emissive:0x2a6e7e}),0,2.75,0,8,false);
    b.sph(0.2,mat(0xd9a441,{emissive:0x775511}),0,3.3,0,false);
    b.collide(0,0,6.6,6.6);
    for(let i=0;i<8;i++){const a=i/8*Math.PI*2;
      plant(b,Math.cos(a)*5.2,Math.sin(a)*5.2,1.05,0x1f7a8c)}
  }
  // market stalls
  function stall(x,z,ry,awningA,awningB,goods){
    const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=ry;b.group.add(g);
    const add=(m,px,py,pz)=>{m.position.set(px,py,pz);m.castShadow=true;m.receiveShadow=true;g.add(m);return m};
    add(new THREE.Mesh(new THREE.BoxGeometry(3.4,0.14,1.9),texMat(TEX.wood('#8a5f38','#6b4525'))),0,1.02,0);
    add(new THREE.Mesh(new THREE.BoxGeometry(3.4,0.85,1.7),texMat(TEX.wood('#77522c','#5d3f20'))),0,0.5,0);
    for(const[dx,dz]of[[-1.6,-0.85],[1.6,-0.85],[-1.6,0.85],[1.6,0.85]])
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.08,2.7,7),mat(0x5d3a1e)),dx,1.35,dz);
    const aw=add(new THREE.Mesh(new THREE.BoxGeometry(3.9,0.09,2.7),texMat(TEX.stripes(awningA,awningB,3,1))),0,2.85,0);
    aw.rotation.x=0.22;
    // goods: coloured mounds / pots / rolls
    for(let i=0;i<5;i++){
      const gx=-1.3+i*0.65;
      if(goods==='spice'){
        const mound=add(new THREE.Mesh(new THREE.ConeGeometry(0.3,0.42,12),
          mat([0xc0392b,0xd9a441,0x7a4a21,0x2e7d5b,0xe67e22][i%5])),gx,1.3,0.25);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.34,0.28,0.24,12),mat(0x8a6a4a)),gx,1.2,0.25);
      }else if(goods==='pots'){
        add(new THREE.Mesh(new THREE.SphereGeometry(0.26,12,10),
          mat([0x1f7a8c,0xb56545,0x2a9d8f,0xd9a441,0x8e5b7a][i%5])),gx,1.32,0.2).scale.y=1.15;
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.13,0.17,0.2,10),
          mat([0x1f7a8c,0xb56545,0x2a9d8f,0xd9a441,0x8e5b7a][i%5])),gx,1.62,0.2);
      }else if(goods==='fabric'){
        const roll=add(new THREE.Mesh(new THREE.CylinderGeometry(0.17,0.17,1.15,10),
          mat([0xb03a2e,0x2e6e8c,0xd9a441,0x5b4a8a,0x2e7d5b][i%5])),gx,1.28,0.15);
        roll.rotation.z=Math.PI/2;roll.rotation.y=0.25;
      }else{ // fruit / gold
        for(let f=0;f<5;f++)
          add(new THREE.Mesh(new THREE.SphereGeometry(0.13,9,8),
            mat(goods==='gold'?0xf2c14e:[0xe67e22,0xc0392b,0x7ac74f][f%3],goods==='gold'?{emissive:0x775511}:{})),
            gx+(rng()-0.5)*0.3,1.24+(f>2?0.2:0),0.2+(rng()-0.5)*0.3);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.58,0.16,0.58),texMat(TEX.wood('#9a6f42','#77522c'))),gx,1.16,0.2);
      }
    }
    // rug in front
    const rug=new THREE.Mesh(new THREE.PlaneGeometry(3.2,1.7),
      texMat(TEX.stripes(awningB,awningA,4,1)));
    rug.rotation.x=-Math.PI/2;rug.position.set(0,0.03,1.95);rug.receiveShadow=true;g.add(rug);
    const w=Math.abs(Math.sin(ry))>0.7?2.1:3.6,d=Math.abs(Math.sin(ry))>0.7?3.6:2.1;
    b.collide(x,z,w,d);b.los(x,z,w,d);
  }
  const stallDefs=[
    [-14,-11,0,'#b03a2e','#f2e2c4','spice'],[-7,-11,0,'#1f7a8c','#f2e2c4','pots'],
    [7,-11,0,'#d9a441','#7a4a21','gold'],[14,-11,0,'#5b4a8a','#f2e2c4','fabric'],
    [-14,11,Math.PI,'#2e7d5b','#f2e2c4','fruit'],[-7,11,Math.PI,'#c95a7a','#f2e2c4','fabric'],
    [7,11,Math.PI,'#c96f2e','#f2e2c4','spice'],[14,11,Math.PI,'#2e6e8c','#f2e2c4','pots'],
    [-21,0,Math.PI/2,'#b03a2e','#f2e2c4','fabric'],[21,0,-Math.PI/2,'#1f7a8c','#f2e2c4','spice'],
    [-21,-11,Math.PI/2,'#d9a441','#7a4a21','fruit'],[21,11,-Math.PI/2,'#7a4a9e','#f2e2c4','gold'],
    [-28,-11,0,'#2e6e8c','#f2e2c4','pots'],[28,11,Math.PI,'#b03a2e','#f2e2c4','spice'],
  ];
  for(const s of stallDefs)stall(...s);
  // lantern strings across aisles
  function lanternString(x1,z1,x2,z2){
    const n=9;
    for(let i=0;i<=n;i++){
      const t=i/n,x=x1+(x2-x1)*t,z=z1+(z2-z1)*t;
      const y=4.6-Math.sin(t*Math.PI)*0.85;
      if(i>0&&i<n){
        b.cyl(0.02,0.02,0.34,mat(0x3a2a1a),x,y+0.2,z,5,false);
        const lamp=b.sph(0.13,mat([0xffa63d,0xff7a4d,0x4dc9b8,0xffc978][i%4],{emissive:0xaa6611}),x,y,z,false);
        lamp.scale.y=1.4;
        b.cone(0.13,0.14,mat(0x8a5a2a),x,y+0.26,z,8);
      }
    }
    const len=Math.hypot(x2-x1,z2-z1);
    const wire=b.cyl(0.015,0.015,len,mat(0x3a2a1a),(x1+x2)/2,4.35,(z1+z2)/2,4,false);
    wire.rotation.z=Math.PI/2;wire.rotation.y=-Math.atan2(z2-z1,x2-x1);
  }
  lanternString(-24,-6,24,-6);lanternString(-24,6,24,6);
  lanternString(-10,-17,-10,17);lanternString(10,-17,10,17);
  lanternString(-30,0,-6,0);lanternString(6,0,30,0);
  // palms + lamps + crates/sacks scattered
  for(const[x,z]of[[-31,-16],[31,-16],[-31,16],[16,17],[-16,-17]])palm(b,x,z,1+rng()*0.25);
  for(const[x,z]of[[-17,-6],[17,-6],[-17,6],[17,6],[0,-14],[0,14]])lampPost(b,x,z);
  for(let i=0;i<18;i++){
    const x=-32+rng()*64,z=(rng()<0.5?-1:1)*(13.5+rng()*5);
    if(rng()<0.5)crate(b,x,z,0.8,rng()*0.6);
    else{const sack=b.sph(0.44,mat([0xc96f2e,0xb03a2e,0xd9a441,0x2e7d5b][(rng()*4)|0]),x,0.36,z);
      sack.scale.y=0.82;b.collide(x,z,0.85,0.85)}
  }
  // routes
  const rows=[];
  for(const z of[-16.5,-6.2,0,6.2,16.5]){
    const pts=[];for(let x=-30;x<=30;x+=7.5)pts.push([x,z]);
    rows.push(routes.chain(pts));
  }
  for(let r=0;r<rows.length-1;r++)for(let i=0;i<rows[r].length;i++)routes.link(rows[r][i],rows[r+1][i]);
  // ring around fountain
  const ring=[];
  for(let i=0;i<8;i++){const a=i/8*Math.PI*2;ring.push(routes.node(Math.cos(a)*6.4,Math.sin(a)*6.4))}
  for(let i=0;i<8;i++){routes.link(ring[i],ring[(i+1)%8]);routes.link(ring[i],routes.nearest(Math.cos(i/8*Math.PI*2)*6.4,Math.sin(i/8*Math.PI*2)*6.4))}

  return{
    group:b.group,colliders:b.colliders,los:b.losBlockers,routes,
    bounds:{x:36.5,z:20.5},theme:'souk',npcCount:44,
    sky:0xf7cf9a,fog:[0xf2c48d,58,155],
    sun:{color:0xffd9a8,intensity:2.7,pos:[30,42,20]},
    hemi:{sky:0xffe6c4,ground:0x9a6a44,intensity:1.0},
    spawns:[[-28,-16.5],[-14,-6.2],[0,6.2],[14,-6.2],[28,16.5],[-21,6.2],[21,-16.5],[7,16.5],[-7,-16.5],[30,0],[-30,0],[2.5,-14]],
    stealSpots:[
      {x:-14,z:-10.2,y:1.35,kind:'spice'},{x:-7,z:-10.2,y:1.35,kind:'pot'},
      {x:7,z:-10.2,y:1.35,kind:'gold'},{x:14,z:-10.2,y:1.35,kind:'fabric'},
      {x:-14,z:10.2,y:1.35,kind:'fruit'},{x:7,z:10.2,y:1.35,kind:'spice'},
      {x:14,z:10.2,y:1.35,kind:'pot'},{x:-20.2,z:0,y:1.35,kind:'fabric'},
      {x:20.2,z:0,y:1.35,kind:'spice'},{x:0,z:-19,y:1.0,kind:'jewel'},
      {x:-27,z:-19.6,y:1.2,kind:'spice'},{x:27,z:19.6,y:1.2,kind:'gold'},
      {x:-9,z:19.6,y:1.2,kind:'jewel'},{x:9,z:-19.6,y:1.2,kind:'pot'},
      {x:3.4,z:3.4,y:1.1,kind:'jewel'},{x:-28,z:-10.2,y:1.35,kind:'pot'},
    ],
  };
}

export function buildMap(id){
  if(id==='office')return buildOffice();
  if(id==='souk')return buildSouk();
  return buildWestern();
}
