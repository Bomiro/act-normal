import * as THREE from 'three';
import {mat} from './lib.js';

export const SKINS=[0xf2c49b,0xe0aa7e,0xc68642,0x8d5524,0xffdbac,0xa9744f];
export const SHIRTS=[0x3b6ea5,0xb03a2e,0x2e7d5b,0xd9a441,0x7d4a9e,0xe8e0d0,0x37474f,0xc96f2e,0x8e5b7a,0x4a7a3a,0x9e2b25,0x2b6e7e,0xd8cfc0,0x5b4a8a,0xa8324a,0x3a7ca5];
export const PANTS=[0x3a3f4a,0x5b4632,0x2e3a4a,0x6e5a44,0x23272e,0x7a6a55,0x4a3a5e];

const geo={
  torso:new THREE.CylinderGeometry(0.205,0.16,0.62,12),
  hips:new THREE.CylinderGeometry(0.165,0.175,0.2,12),
  head:new THREE.SphereGeometry(0.155,16,13),
  hair:new THREE.SphereGeometry(0.152,16,10,0,Math.PI*2,0,Math.PI*0.55),
  leg:new THREE.CylinderGeometry(0.088,0.066,0.86,9),
  arm:new THREE.CylinderGeometry(0.068,0.052,0.64,9),
  hand:new THREE.SphereGeometry(0.055,9,8),
  shoe:new THREE.BoxGeometry(0.11,0.07,0.24),
  brim:new THREE.CylinderGeometry(0.27,0.29,0.035,18),
  crown:new THREE.CylinderGeometry(0.145,0.165,0.17,14),
  capTop:new THREE.SphereGeometry(0.155,14,9,0,Math.PI*2,0,Math.PI*0.5),
  capPeak:new THREE.CylinderGeometry(0.16,0.17,0.03,14,1,false,0,Math.PI),
  skirt:new THREE.CylinderGeometry(0.165,0.27,0.72,14),
  scarf:new THREE.SphereGeometry(0.165,16,12),
  nose:new THREE.SphereGeometry(0.028,7,6),
  eye:new THREE.SphereGeometry(0.016,7,6),
  knifeBlade:new THREE.BoxGeometry(0.015,0.3,0.05),
  knifeGrip:new THREE.CylinderGeometry(0.02,0.02,0.12,7),
  gunBody:new THREE.BoxGeometry(0.045,0.09,0.26),
  gunGrip:new THREE.BoxGeometry(0.04,0.14,0.06),
};

function mesh(g,m,x=0,y=0,z=0){const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;return o}

export function makeCharacter(outfit){
  const {shirt,pants,skin,hat,hatColor,dress,vest}=outfit;
  const g=new THREE.Group();
  const body=new THREE.Group();g.add(body);
  const shirtM=mat(shirt),pantsM=mat(pants),skinM=mat(skin);

  const torso=mesh(geo.torso,shirtM,0,1.21,0);torso.scale.z=0.78;body.add(torso);
  const hips=mesh(geo.hips,dress?shirtM:pantsM,0,0.94,0);hips.scale.z=0.8;body.add(hips);
  // belt
  const belt=mesh(new THREE.CylinderGeometry(0.168,0.168,0.07,12),mat(0x4a2f18),0,1.0,0);belt.scale.z=0.8;body.add(belt);
  const buckle=mesh(new THREE.BoxGeometry(0.09,0.05,0.02),mat(0xd9a441,{emissive:0x553a08}),0,1.0,0.135);body.add(buckle);
  if(vest){
    const v=mesh(new THREE.CylinderGeometry(0.2,0.17,0.5,12,1,true),mat(vest),0,1.26,0);
    v.scale.z=0.82;v.material=mat(vest,{side:THREE.DoubleSide});body.add(v);
  }
  if(dress){
    const sk=mesh(geo.skirt,shirtM,0,0.62,0);body.add(sk);
  }
  // collar
  const collar=mesh(new THREE.CylinderGeometry(0.1,0.14,0.09,10),shirtM,0,1.53,0);body.add(collar);

  const headG=new THREE.Group();headG.position.set(0,1.56,0);body.add(headG);
  const head=mesh(geo.head,skinM,0,0.13,0);head.scale.y=1.12;headG.add(head);
  const nose=mesh(geo.nose,skinM,0,0.11,0.145);headG.add(nose);
  const eyeM=mat(0x1c1410);
  headG.add(mesh(geo.eye,eyeM,-0.052,0.16,0.132));
  headG.add(mesh(geo.eye,eyeM,0.052,0.16,0.132));
  if(hat==='scarf'){
    const sc=mesh(geo.scarf,mat(hatColor),0,0.16,-0.02);sc.scale.set(1,1.18,1);headG.add(sc);
    const drape=mesh(new THREE.CylinderGeometry(0.17,0.24,0.34,12,1,true),mat(hatColor,{side:THREE.DoubleSide}),0,-0.08,-0.03);
    headG.add(drape);
    // face opening: re-add face disc slightly forward
    const face=mesh(new THREE.SphereGeometry(0.128,14,11),skinM,0,0.12,0.045);face.scale.y=1.14;headG.add(face);
    headG.add(mesh(geo.eye,eyeM,-0.05,0.16,0.165));
    headG.add(mesh(geo.eye,eyeM,0.05,0.16,0.165));
    headG.add(mesh(geo.nose,skinM,0,0.11,0.175));
  }else if(hat==='cowboy'||hat==='fedora'){
    const hm=mat(hatColor);
    const brim=mesh(geo.brim,hm,0,0.24,0);
    if(hat==='fedora')brim.scale.set(0.82,1,0.82);
    brim.rotation.x=0.05;headG.add(brim);
    const crown=mesh(geo.crown,hm,0,0.33,0);
    if(hat==='fedora')crown.scale.set(0.92,0.85,0.92);
    headG.add(crown);
    const band=mesh(new THREE.CylinderGeometry(0.168,0.172,0.05,14),mat(0x2e1c0e),0,0.265,0);
    if(hat==='fedora')band.scale.set(0.92,1,0.92);
    headG.add(band);
  }else if(hat==='cap'){
    const hm=mat(hatColor);
    headG.add(mesh(geo.capTop,hm,0,0.2,0));
    const peak=mesh(geo.capPeak,hm,0,0.21,0.06);peak.rotation.y=Math.PI;peak.scale.set(1,1,1.25);headG.add(peak);
  }else{
    const hair=mesh(geo.hair,mat(hatColor),0,0.16,-0.012);hair.scale.y=1.05;headG.add(hair);
  }

  function limb(x,y,geoL,m,handM){
    const pivot=new THREE.Group();pivot.position.set(x,y,0);
    const l=mesh(geoL,m,0,-(geoL===geo.leg?0.43:0.3),0);pivot.add(l);
    if(handM)pivot.add(mesh(geo.hand,handM,0,-0.62,0));
    body.add(pivot);return pivot;
  }
  const legL=limb(-0.095,0.9,geo.leg,dress?skinM:pantsM,null);
  const legR=limb(0.095,0.9,geo.leg,dress?skinM:pantsM,null);
  const shoeM=mat(0x3a2614);
  legL.add(mesh(geo.shoe,shoeM,0,-0.865,0.045));
  legR.add(mesh(geo.shoe,shoeM,0,-0.865,0.045));
  const shoulders=mesh(new THREE.SphereGeometry(0.21,14,10),shirtM,0,1.47,0);
  shoulders.scale.set(1.35,0.62,0.85);body.add(shoulders);
  const armL=limb(-0.275,1.46,geo.arm,shirtM,skinM);
  const armR=limb(0.275,1.46,geo.arm,shirtM,skinM);
  armL.rotation.z=0.1;armR.rotation.z=-0.1;

  // weapons in right hand (hidden unless attacking / revealed)
  const knife=new THREE.Group();knife.position.set(0,-0.62,0.03);knife.visible=false;
  const kb=mesh(geo.knifeBlade,mat(0xd7dde3,{emissive:0x333a40}),0,-0.2,0);knife.add(kb);
  knife.add(mesh(geo.knifeGrip,mat(0x4a2f18),0,-0.02,0));
  armR.add(knife);
  const gun=new THREE.Group();gun.position.set(0,-0.62,0.05);gun.visible=false;
  gun.add(mesh(geo.gunBody,mat(0x2b2f36),0,0,0.1));
  const gg=mesh(geo.gunGrip,mat(0x4a2f18),0,-0.08,-0.02);gg.rotation.x=0.35;gun.add(gg);
  armR.add(gun);

  let phase=Math.random()*10,actT=0,stabT=0,shootT=0;
  function animate(dt,speed,opts={}){
    const moving=speed>0.15;
    phase+=dt*(moving?speed*2.6:1.6);
    const amp=moving?clampAmp(speed):0;
    const sw=Math.sin(phase)*amp;
    legL.rotation.x=sw;legR.rotation.x=-sw;
    armL.rotation.x=-sw*0.85;
    body.position.y=moving?Math.abs(Math.sin(phase))*0.045:Math.sin(phase*0.5)*0.008;
    body.rotation.z=moving?Math.sin(phase)*0.03:0;
    headG.rotation.y=opts.lookYaw||0;
    headG.rotation.x=opts.lookPitch||0;
    if(stabT>0){stabT-=dt;const k=stabT/0.32;
      armR.rotation.x=-2.4*Math.sin(Math.min(1,(1-k))*Math.PI);
      knife.visible=true;
      if(stabT<=0){knife.visible=false;armR.rotation.x=sw*0.85}
    }else if(shootT>0){shootT-=dt;
      armR.rotation.x=-1.5;gun.visible=true;
      if(shootT<=0){gun.visible=false;armR.rotation.x=sw*0.85}
    }else if(actT>0){actT-=dt;
      // "act normal" pose: look around, scratch head, shift weight
      const t=1-actT/2.2;
      headG.rotation.y=Math.sin(t*Math.PI*3)*0.7;
      armR.rotation.x=-2.6+Math.sin(t*Math.PI*6)*0.25;
      body.rotation.z=Math.sin(t*Math.PI*2)*0.05;
      if(actT<=0)armR.rotation.x=sw*0.85;
    }else{
      armR.rotation.x=sw*0.85;
    }
    if(opts.dead){body.rotation.x=-Math.PI/2+0.06;body.position.y=0.16}
    else if(body.rotation.x!==0){body.rotation.x*=0.8;if(Math.abs(body.rotation.x)<0.01)body.rotation.x=0}
  }
  function clampAmp(s){return Math.min(0.85,0.32+s*0.14)}
  return{g,body,headG,armR,knife,gun,animate,
    stab(){stabT=0.32},shootPose(){shootT=0.55},actNormal(){actT=2.2},
    setWeapon(w){knife.visible=w==='knife';gun.visible=w==='gun'}};
}

export function randomOutfit(rng,theme){
  const shirt=SHIRTS[(rng()*SHIRTS.length)|0];
  const pants=PANTS[(rng()*PANTS.length)|0];
  const skin=SKINS[(rng()*SKINS.length)|0];
  const dress=rng()<0.16;
  let hat,hatColor;
  const r=rng();
  if(theme==='western'){
    hat=r<0.72?'cowboy':(r<0.85?'fedora':'hair');
    hatColor=[0x7a4a21,0x4a2f18,0xa9743f,0x2e1c0e,0xc9a06a][(rng()*5)|0];
  }else if(theme==='souk'){
    hat=dress?(r<0.7?'scarf':'hair'):(r<0.4?'cap':(r<0.6?'fedora':'hair'));
    hatColor=[0xd8cfc0,0xb03a2e,0x2e7d5b,0x37474f,0xe8e0d0,0x1c1410][(rng()*6)|0];
  }else{ // office
    hat=dress?(r<0.35?'scarf':'hair'):'hair';
    hatColor=[0x1c1410,0x3a2614,0x5b4632,0x8a8a8a,0xd8cfc0][(rng()*5)|0];
  }
  const vest=theme==='western'&&rng()<0.4?[0x5b3a1e,0x3a2a1a,0x6e4a2a][(rng()*3)|0]:null;
  return{shirt,pants,skin,hat,hatColor,dress,vest};
}
