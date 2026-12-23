// WebAudio SFX + ambience. Mostly procedural; the whistle is a real
// public-domain human whistle recording bundled in whistle-data.js.
//
// SPATIAL AUDIO (Amine 2026-12-23): world sounds (whistle, gunshot, stab,
// footsteps of others) go through a PannerNode (HRTF) so direction can be
// identified BY LISTENING. The old code panned by world-X difference only,
// which was wrong whenever the camera faced north/south. The listener sits
// at the player's head and faces where the CAMERA faces, updated per frame.
import {WHISTLE_MP3_B64} from './whistle-data.js';
let ctx=null,master=null,volume=0.8,ambientNodes=[];
let whistleBuf=null,whistleDecoding=false;
export const whistleStats={decoded:false,plays:0,duration:0};
// test-visible counters: every world/private sound actually started
export const audioStats={world:{},private:{},stealWorld:0,stealPrivate:0};
function bump(bucket,kind){audioStats[bucket][kind]=(audioStats[bucket][kind]||0)+1}
function loadWhistle(){
  if(!ctx||whistleBuf||whistleDecoding)return;
  whistleDecoding=true;
  try{
    const bin=atob(WHISTLE_MP3_B64),bytes=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
    ctx.decodeAudioData(bytes.buffer.slice(0)).then(buf=>{
      whistleBuf=buf;whistleStats.decoded=true;whistleStats.duration=buf.duration;
    }).catch(()=>{whistleDecoding=false});
  }catch(e){whistleDecoding=false}
}
export function setVolume(v){volume=v;if(master)master.gain.value=v*0.9}
export function initAudio(){
  if(ctx){if(ctx.state==='suspended')ctx.resume();loadWhistle();return}
  try{
    ctx=new (window.AudioContext||window.webkitAudioContext)();
    master=ctx.createGain();master.gain.value=volume*0.9;
    const comp=ctx.createDynamicsCompressor();
    master.connect(comp);comp.connect(ctx.destination);
    loadWhistle();
  }catch(e){ctx=null}
}
// Listener = player head position + camera forward. Called every frame.
export function setListener(x,y,z,fx,fy,fz){
  if(!ctx)return;
  const L=ctx.listener,t=ctx.currentTime;
  if(L.positionX){
    L.positionX.setTargetAtTime(x,t,0.03);
    L.positionY.setTargetAtTime(y,t,0.03);
    L.positionZ.setTargetAtTime(z,t,0.03);
    L.forwardX.setTargetAtTime(fx,t,0.03);
    L.forwardY.setTargetAtTime(fy,t,0.03);
    L.forwardZ.setTargetAtTime(fz,t,0.03);
    L.upX.setTargetAtTime(0,t,0.03);
    L.upY.setTargetAtTime(1,t,0.03);
    L.upZ.setTargetAtTime(0,t,0.03);
  }else if(L.setPosition){
    L.setPosition(x,y,z);L.setOrientation(fx,fy,fz,0,1,0);
  }
}
// One panner per world sound. HRTF gives true left/right/front/back;
// inverse distance: near = loud, far = quiet, gone past maxDistance.
function pannerAt(pos,refDistance=3.5,maxDistance=55,rolloff=1.1){
  const p=ctx.createPanner();
  p.panningModel='HRTF';
  p.distanceModel='inverse';
  p.refDistance=refDistance;p.maxDistance=maxDistance;p.rolloffFactor=rolloff;
  if(p.positionX){
    p.positionX.value=pos.x;p.positionY.value=pos.y??1.5;p.positionZ.value=pos.z;
  }else p.setPosition(pos.x,pos.y??1.5,pos.z);
  p.connect(master);
  return p;
}
function env(g,t0,a,peak,dur){
  g.gain.setValueAtTime(0.0001,t0);
  g.gain.exponentialRampToValueAtTime(Math.max(peak,0.0002),t0+a);
  g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
}
// dest=null -> master (private/own-ears). dest=panner -> world sound.
function tone(freq,dur,type='sine',peak=0.2,slideTo=null,delay=0,dest=null){
  if(!ctx)return;const t0=ctx.currentTime+delay;
  const o=ctx.createOscillator(),g=ctx.createGain();
  o.type=type;o.frequency.setValueAtTime(freq,t0);
  if(slideTo)o.frequency.exponentialRampToValueAtTime(slideTo,t0+dur);
  env(g,t0,0.012,peak,dur);
  o.connect(g);g.connect(dest||master);o.start(t0);o.stop(t0+dur+0.05);
}
const noiseBufs={};
function noiseBuf(dur){
  const key=Math.round(dur*20);
  if(noiseBufs[key])return noiseBufs[key];
  const len=Math.max(1,(dur*ctx.sampleRate)|0);
  const buf=ctx.createBuffer(1,len,ctx.sampleRate);
  const d=buf.getChannelData(0);
  for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*(1-i/len);
  noiseBufs[key]=buf;return buf;
}
function noise(dur,peak=0.25,filterFreq=1200,type='lowpass',delay=0,dest=null,q=0.8){
  if(!ctx)return;const t0=ctx.currentTime+delay;
  const src=ctx.createBufferSource();src.buffer=noiseBuf(dur);
  const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=filterFreq;f.Q.value=q;
  const g=ctx.createGain();env(g,t0,0.008,peak,dur);
  src.connect(f);f.connect(g);g.connect(dest||master);src.start(t0);
}
function playWhistleAt(dest,vol=1){
  loadWhistle();
  if(whistleBuf){
    const src=ctx.createBufferSource();src.buffer=whistleBuf;
    const g=ctx.createGain();g.gain.value=1.15*vol;
    src.connect(g);g.connect(dest||master);src.start();
    whistleStats.plays++;
    return;
  }
  for(let i=0;i<3;i++)tone(2350+((i%2)*260),0.16,'square',0.10*vol,2350,i*0.17,dest);
  noise(0.5,0.05*vol,3200,'bandpass',0,dest,2.5);
}
export const SFX={
  ui(){tone(660,0.09,'triangle',0.12,880)},
  // STEAL IS SILENT TO THE WORLD (Amine 2026-12-23): this is ONLY a very
  // soft private tick in the thief's own ears. It is never positional,
  // never sent to other clients, and there is no coin/chime broadcast.
  stealPrivate(){
    bump('private','steal');audioStats.stealPrivate++;
    tone(1180,0.07,'sine',0.045,1560);
  },
  coin(){tone(1568,0.1,'square',0.07);tone(2093,0.18,'square',0.06,null,0.06)},
  // own whistle: centred, own ears
  whistleOwn(){if(!ctx)return;bump('private','whistle');playWhistleAt(null,1)},
  // someone else whistled at world position pos {x,y,z}: hear the direction
  whistleAt(pos){
    if(!ctx)return;bump('world','whistle');
    playWhistleAt(pannerAt(pos,4,60,0.95),1);
  },
  stabOwn(){bump('private','stab');
    noise(0.16,0.3,2600,'bandpass',0,null,1.4);tone(180,0.22,'sine',0.28,60,0.03)},
  stabAt(pos){
    if(!ctx)return;bump('world','stab');
    const d=pannerAt(pos,2.2,26,1.3);
    noise(0.16,0.34,2600,'bandpass',0,d,1.4);tone(180,0.22,'sine',0.3,60,0.03,d);
  },
  shootOwn(){bump('private','shoot');
    noise(0.28,0.55,900);noise(0.1,0.35,3400,'highpass');tone(120,0.2,'sine',0.4,45)},
  shootAt(pos){
    if(!ctx)return;bump('world','shoot');
    const d=pannerAt(pos,6,75,0.9);
    noise(0.28,0.6,900,'lowpass',0,d);noise(0.1,0.38,3400,'highpass',0,d);
    tone(120,0.2,'sine',0.42,45,0,d);
  },
  stepOwn(run=false){noise(0.07,run?0.09:0.05,run?700:520)},
  stepAt(pos,run=false){
    if(!ctx)return;bump('world','step');
    noise(0.07,run?0.16:0.1,run?700:520,'lowpass',0,pannerAt(pos,1.6,17,1.5));
  },
  hurt(){tone(320,0.3,'sawtooth',0.16,140);noise(0.2,0.18,700)},
  death(){tone(392,0.5,'triangle',0.2,196);tone(262,0.7,'triangle',0.18,131,0.22)},
  elim(){tone(523,0.22,'triangle',0.2);tone(392,0.22,'triangle',0.2,null,0.2);tone(262,0.5,'triangle',0.22,null,0.4)},
  win(){[523,659,784,1046].forEach((f,i)=>tone(f,0.34,'triangle',0.2,null,i*0.14))},
  lose(){[392,330,262,196].forEach((f,i)=>tone(f,0.36,'triangle',0.18,null,i*0.16))},
  act(){tone(440,0.16,'sine',0.1,523);tone(523,0.2,'sine',0.1,440,0.18)},
  alarm(){tone(980,0.14,'square',0.09);tone(980,0.14,'square',0.09,null,0.2)},
  count(final=false){tone(final?1046:659,final?0.5:0.22,'triangle',0.22)},
};
// Offline proof of direction: render a test tone through the SAME panner
// settings at positions relative to a listener facing -Z (camera forward),
// return per-channel RMS. Used by tests/audio.mjs via __AN hook.
export async function spatialProbe(){
  const cases={
    left:{x:-6,y:1.5,z:0},right:{x:6,y:1.5,z:0},
    front:{x:0,y:1.5,z:-6},back:{x:0,y:1.5,z:6},
    near:{x:0,y:1.5,z:-2},far:{x:0,y:1.5,z:-24},
    frontLeft:{x:-5,y:1.5,z:-5},backRight:{x:5,y:1.5,z:5},
  };
  const out={};
  for(const[name,pos]of Object.entries(cases)){
    const oc=new OfflineAudioContext(2,44100*0.5,44100);
    const L=oc.listener;
    if(L.positionX){L.positionX.value=0;L.positionY.value=1.6;L.positionZ.value=0;
      L.forwardX.value=0;L.forwardY.value=0;L.forwardZ.value=-1;
      L.upX.value=0;L.upY.value=1;L.upZ.value=0;}
    const p=oc.createPanner();
    p.panningModel='HRTF';p.distanceModel='inverse';
    p.refDistance=4;p.maxDistance=60;p.rolloffFactor=0.95;
    if(p.positionX){p.positionX.value=pos.x;p.positionY.value=pos.y;p.positionZ.value=pos.z}
    const o=oc.createOscillator();o.type='sine';o.frequency.value=2200;
    const g=oc.createGain();g.gain.value=0.8;
    o.connect(g);g.connect(p);p.connect(oc.destination);
    o.start(0);o.stop(0.45);
    const buf=await oc.startRendering();
    const rms=ch=>{const d=buf.getChannelData(ch);let s=0;
      for(let i=2000;i<d.length;i++)s+=d[i]*d[i];return Math.sqrt(s/(d.length-2000))};
    out[name]={L:+rms(0).toFixed(4),R:+rms(1).toFixed(4)};
  }
  return out;
}
export function startAmbience(theme){
  stopAmbience();
  if(!ctx)return;
  const len=2*ctx.sampleRate;
  const buf=ctx.createBuffer(1,len,ctx.sampleRate);
  const d=buf.getChannelData(0);let last=0;
  for(let i=0;i<len;i++){const w=Math.random()*2-1;last=(last+0.02*w)/1.02;d[i]=last*3.2}
  const src=ctx.createBufferSource();src.buffer=buf;src.loop=true;
  const f=ctx.createBiquadFilter();f.type='lowpass';
  f.frequency.value=theme==='office'?320:520;
  const g=ctx.createGain();g.gain.value=theme==='office'?0.035:0.06;
  src.connect(f);f.connect(g);g.connect(master);src.start();
  ambientNodes=[src,g];
  const lfo=ctx.createOscillator(),lg=ctx.createGain();
  lfo.frequency.value=0.13;lg.gain.value=theme==='office'?40:130;
  lfo.connect(lg);lg.connect(f.frequency);lfo.start();
  ambientNodes.push(lfo);
}
export function stopAmbience(){
  for(const n of ambientNodes){try{n.stop?n.stop():n.disconnect()}catch(e){}}
  ambientNodes=[];
}
export function chirp(theme){
  if(!ctx)return;
  if(theme==='office'){tone(1250,0.09,'sine',0.03,1560);return}
  const base=2100+Math.random()*900;
  tone(base,0.12,'sine',0.035,base*1.3);
  tone(base*1.15,0.1,'sine',0.03,base*0.9,0.16);
}
