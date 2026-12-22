import * as THREE from 'three';

export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const lerp=(a,b,t)=>a+(b-a)*t;
export function mulberry(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
export function angLerp(a,b,t){let d=(b-a)%(Math.PI*2);if(d>Math.PI)d-=Math.PI*2;if(d<-Math.PI)d+=Math.PI*2;return a+d*clamp(t,0,1)}
export function angDiff(a,b){let d=Math.abs((b-a)%(Math.PI*2));return d>Math.PI?Math.PI*2-d:d}

// ---------- procedural canvas textures ----------
const texCache=new Map();
export function canvasTex(key,w,h,draw,rx=1,ry=1){
  const ck=key+'|'+rx+'x'+ry;
  if(texCache.has(ck))return texCache.get(ck);
  const c=document.createElement('canvas');c.width=w;c.height=h;
  draw(c.getContext('2d'),w,h);
  const t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rx,ry);
  t.anisotropy=4;t.colorSpace=THREE.SRGBColorSpace;
  texCache.set(ck,t);return t;
}
function grain(g,w,h,n,alpha,cols,rng){
  for(let i=0;i<n;i++){g.fillStyle=cols[(rng()*cols.length)|0];g.globalAlpha=alpha*(0.4+rng()*0.6);
    g.fillRect(rng()*w,rng()*h,1+rng()*3,1+rng()*3)}
  g.globalAlpha=1;
}
export const TEX={
  wood:(base='#8a5a33',dark='#6b4222',rx=1,ry=1)=>canvasTex('wood'+base+dark,256,256,(g,w,h)=>{
    const rng=mulberry(7);g.fillStyle=base;g.fillRect(0,0,w,h);
    const rows=5;for(let i=0;i<rows;i++){const y=i*h/rows;
      g.fillStyle=i%2?dark:base;g.globalAlpha=.55;g.fillRect(0,y,w,h/rows);g.globalAlpha=1;
      g.fillStyle='rgba(0,0,0,.45)';g.fillRect(0,y,w,3);
      for(let s=0;s<26;s++){g.strokeStyle=`rgba(40,20,5,${.08+rng()*.16})`;g.lineWidth=1+rng()*1.6;
        g.beginPath();const yy=y+4+rng()*(h/rows-8);g.moveTo(0,yy);
        g.bezierCurveTo(w*.3,yy+rng()*4-2,w*.7,yy+rng()*4-2,w,yy);g.stroke()}
      g.fillStyle='rgba(30,18,8,.8)';
      g.beginPath();g.arc(14,y+h/rows/2,3,0,7);g.arc(w-14,y+h/rows/2,3,0,7);g.fill();
    }
    grain(g,w,h,500,.12,['#000','#fff'],rng);
  },rx,ry),
  adobe:(base='#c99a63',rx=1,ry=1)=>canvasTex('adobe'+base,256,256,(g,w,h)=>{
    const rng=mulberry(11);g.fillStyle=base;g.fillRect(0,0,w,h);
    for(let i=0;i<40;i++){g.fillStyle=`rgba(${140+rng()*80|0},${95+rng()*55|0},${50+rng()*35|0},.18)`;
      g.beginPath();g.ellipse(rng()*w,rng()*h,20+rng()*60,12+rng()*34,rng()*3,0,7);g.fill()}
    grain(g,w,h,1600,.14,['#7a5326','#ffe2b0','#5d3d1a'],rng);
  },rx,ry),
  dirt:(rx=8,ry=8)=>canvasTex('dirt',256,256,(g,w,h)=>{
    const rng=mulberry(13);g.fillStyle='#c09a6c';g.fillRect(0,0,w,h);
    for(let i=0;i<60;i++){g.fillStyle=`rgba(${150+rng()*70|0},${105+rng()*45|0},${60+rng()*30|0},.25)`;
      g.beginPath();g.ellipse(rng()*w,rng()*h,14+rng()*46,8+rng()*26,rng()*3,0,7);g.fill()}
    grain(g,w,h,2600,.2,['#8a6238','#e0b57e','#6e4c26','#f2d3a0'],rng);
    g.beginPath();g.moveTo(0,h*.72);g.bezierCurveTo(w*.4,h*.78,w*.6,h*.66,w,h*.74);g.stroke();
  },rx,ry),
  tiles:(a='#d8d3c8',b='#b9c4c9',rx=6,ry=6)=>canvasTex('tiles'+a+b,256,256,(g,w,h)=>{
    const rng=mulberry(17);const n=4,s=w/n;
    for(let i=0;i<n;i++)for(let j=0;j<n;j++){g.fillStyle=(i+j)%2?a:b;g.fillRect(i*s,j*s,s,s);
      g.fillStyle='rgba(255,255,255,.10)';g.fillRect(i*s,j*s,s,5)}
    g.strokeStyle='rgba(70,80,90,.55)';g.lineWidth=3;
    for(let i=0;i<=n;i++){g.beginPath();g.moveTo(i*s,0);g.lineTo(i*s,h);g.stroke();
      g.beginPath();g.moveTo(0,i*s);g.lineTo(w,i*s);g.stroke()}
    grain(g,w,h,700,.07,['#555','#fff'],rng);
  },rx,ry),
  carpet:(rx=8,ry=8)=>canvasTex('carpet',256,256,(g,w,h)=>{
    const rng=mulberry(19);g.fillStyle='#62738a';g.fillRect(0,0,w,h);
    const n=4,s=w/n;
    for(let i=0;i<n;i++)for(let j=0;j<n;j++){g.fillStyle=(i+j)%2?'#5d6f84':'#687a90';g.fillRect(i*s,j*s,s,s)}
    grain(g,w,h,5200,.16,['#39465a','#8496ad','#2e3a4c'],rng);
  },rx,ry),
  stone:(rx=6,ry=6)=>canvasTex('stone',256,256,(g,w,h)=>{
    const rng=mulberry(23);g.fillStyle='#c9b18c';g.fillRect(0,0,w,h);
    const rows=4;for(let r=0;r<rows;r++){const y=r*h/rows,off=r%2?w/4:0;
      for(let cix=-1;cix<3;cix++){const x=cix*w/2+off;
        g.fillStyle=`rgb(${188+rng()*34|0},${162+rng()*28|0},${122+rng()*24|0})`;
        g.fillRect(x+3,y+3,w/2-6,h/rows-6);
        g.fillStyle='rgba(255,255,255,.12)';g.fillRect(x+3,y+3,w/2-6,5)}}
    grain(g,w,h,1500,.13,['#8a6f45','#f0dcb4'],rng);
  },rx,ry),
  zellige:(rx=4,ry=4)=>canvasTex('zellige',256,256,(g,w,h)=>{
    const rng=mulberry(29);const cols=['#2a7d8c','#35958a','#226a78','#45a89b','#1d5f6b'];
    const n=6,s=w/n;
    for(let i=0;i<n;i++)for(let j=0;j<n;j++){g.fillStyle=cols[(rng()*cols.length)|0];
      g.fillRect(i*s+2,j*s+2,s-4,s-4);
      g.fillStyle='rgba(255,255,255,.16)';g.fillRect(i*s+2,j*s+2,s-4,6)}
    g.fillStyle='#e8dcc0';g.fillRect(0,0,w,2);
    grain(g,w,h,500,.1,['#0b3a42','#bff3e8'],rng);
  },rx,ry),
  stripes:(a,b,rx=2,ry=1)=>canvasTex('stripes'+a+b,256,128,(g,w,h)=>{
    const n=8,s=w/n;for(let i=0;i<n;i++){g.fillStyle=i%2?a:b;g.fillRect(i*s,0,s,h)}
    const rng=mulberry(31);grain(g,w,h,600,.08,['#000','#fff'],rng);
    g.fillStyle='rgba(0,0,0,.18)';g.fillRect(0,h-12,w,12);
  },rx,ry),
  roof:(rx=3,ry=3)=>canvasTex('roof',256,256,(g,w,h)=>{
    const rng=mulberry(37);g.fillStyle='#7c4a30';g.fillRect(0,0,w,h);
    const rows=6;for(let r=0;r<rows;r++){const y=r*h/rows;
      for(let cix=0;cix<8;cix++){g.fillStyle=`rgb(${140+rng()*50|0},${78+rng()*30|0},${48+rng()*22|0})`;
        g.beginPath();g.arc(cix*w/8+w/16,y+h/rows,w/16,Math.PI,0);g.fill()}
      g.fillStyle='rgba(0,0,0,.3)';g.fillRect(0,y+h/rows-3,w,3)}
  },rx,ry),
  sign:(title,sub,bg='#4a2c14',fg='#ffd9a0')=>canvasTex('sign'+title+sub+bg,512,160,(g,w,h)=>{
    g.fillStyle=bg;g.fillRect(0,0,w,h);
    const rng=mulberry(title.length*13+3);grain(g,w,h,700,.12,['#000','#ffe9c9'],rng);
    g.strokeStyle=fg;g.lineWidth=6;g.strokeRect(10,10,w-20,h-20);
    g.fillStyle=fg;g.textAlign='center';g.textBaseline='middle';
    g.font=`900 ${sub?62:76}px Georgia,serif`;
    g.fillText(title,w/2,sub?h/2-26:h/2,w-40);
    if(sub){g.font='700 40px system-ui,sans-serif';g.globalAlpha=.92;g.fillText(sub,w/2,h/2+44,w-40);g.globalAlpha=1}
  }),
  poster:(title,sub)=>canvasTex('poster'+title,256,340,(g,w,h)=>{
    g.fillStyle='#e8d9b8';g.fillRect(0,0,w,h);
    const rng=mulberry(41);grain(g,w,h,900,.14,['#b89a68','#fff6dd'],rng);
    g.strokeStyle='#5d3d1a';g.lineWidth=5;g.strokeRect(10,10,w-20,h-20);
    g.fillStyle='#3d2710';g.textAlign='center';
    g.font='900 44px Georgia,serif';g.fillText(title,w/2,58);
    // silhouette head + hat
    g.fillStyle='#5d3d1a';
    g.beginPath();g.arc(w/2,150,42,0,7);g.fill();
    g.beginPath();g.ellipse(w/2,122,74,14,0,0,7);g.fill();
    g.fillRect(w/2-38,74,76,50);
    g.font='700 30px Georgia,serif';g.fillText(sub,w/2,238);
    g.font='900 40px Georgia,serif';g.fillText('$ 500',w/2,292);
  }),
  screen:(hue)=>canvasTex('screen'+hue,256,160,(g,w,h)=>{
    g.fillStyle=hue;g.fillRect(0,0,w,h);
    const rng=mulberry(hue.length*7);
    g.fillStyle='rgba(255,255,255,.85)';g.fillRect(0,0,w,20);
    for(let i=0;i<9;i++){g.fillStyle=`rgba(255,255,255,${.35+rng()*.5})`;
      g.fillRect(14,32+i*14,60+rng()*160,7)}
    g.fillStyle='rgba(126,231,135,.9)';g.fillRect(w-64,h-42,50,28);
  }),
};

// ---------- materials / geometry cache ----------
const matCache=new Map();
export function mat(color,opts={}){
  const key=color+JSON.stringify(opts);
  if(matCache.has(key))return matCache.get(key);
  const m=new THREE.MeshLambertMaterial({color,...opts});
  matCache.set(key,m);return m;
}
export function texMat(tex,color=0xffffff,opts={}){
  const key='t'+tex.uuid+color+JSON.stringify(opts);
  if(matCache.has(key))return matCache.get(key);
  const m=new THREE.MeshLambertMaterial({map:tex,color,...opts});
  matCache.set(key,m);return m;
}
const geoCache=new Map();
function boxGeo(w,h,d){const k=`b${w},${h},${d}`;if(!geoCache.has(k))geoCache.set(k,new THREE.BoxGeometry(w,h,d));return geoCache.get(k)}
function cylGeo(rt,rb,h,seg=10){const k=`c${rt},${rb},${h},${seg}`;if(!geoCache.has(k))geoCache.set(k,new THREE.CylinderGeometry(rt,rb,h,seg));return geoCache.get(k)}
function sphGeo(r,seg=12){const k=`s${r},${seg}`;if(!geoCache.has(k))geoCache.set(k,new THREE.SphereGeometry(r,seg,Math.max(8,seg-3)));return geoCache.get(k)}

// Builder context: group + colliders + routes etc.
export class Builder{
  constructor(){this.group=new THREE.Group();this.colliders=[];this.losBlockers=[]}
  add(mesh,x=0,y=0,z=0,ry=0){mesh.position.set(x,y,z);mesh.rotation.y=ry;this.group.add(mesh);return mesh}
  box(w,h,d,material,x,y,z,ry=0,shadow=true){
    const m=new THREE.Mesh(boxGeo(w,h,d),material);
    m.castShadow=shadow;m.receiveShadow=true;
    return this.add(m,x,y,z,ry);
  }
  cyl(rt,rb,h,material,x,y,z,seg=10,shadow=true){
    const m=new THREE.Mesh(cylGeo(rt,rb,h,seg),material);
    m.castShadow=shadow;m.receiveShadow=true;
    return this.add(m,x,y,z);
  }
  sph(r,material,x,y,z,shadow=true){
    const m=new THREE.Mesh(sphGeo(r),material);
    m.castShadow=shadow;m.receiveShadow=true;
    return this.add(m,x,y,z);
  }
  cone(r,h,material,x,y,z,seg=12){
    const m=new THREE.Mesh(new THREE.ConeGeometry(r,h,seg),material);
    m.castShadow=true;m.receiveShadow=true;
    return this.add(m,x,y,z);
  }
  plane(w,h,material,x,y,z,ry=0,rx=0){
    const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),material);
    m.receiveShadow=true;m.rotation.x=rx;
    return this.add(m,x,y,z,ry);
  }
  collide(x,z,w,d){this.colliders.push({x1:x-w/2,z1:z-d/2,x2:x+w/2,z2:z+d/2})}
  los(x,z,w,d){this.losBlockers.push({x1:x-w/2,z1:z-d/2,x2:x+w/2,z2:z+d/2})}
  solid(w,h,d,material,x,y,z,ry=0){
    const m=this.box(w,h,d,material,x,y,z,ry);
    if(Math.abs(Math.sin(ry))>0.7)this.collide(x,z,d,w);else this.collide(x,z,w,d);
    if(h>1.5){if(Math.abs(Math.sin(ry))>0.7)this.los(x,z,d,w);else this.los(x,z,w,d)}
    return m;
  }
}

export function shadowize(root){
  root.traverse(o=>{if(o.isMesh){o.receiveShadow=true;if(o.castShadow===undefined)o.castShadow=true}});
}
