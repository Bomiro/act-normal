// WebAudio SFX + ambience. Mostly procedural; the whistle is a real
// public-domain human whistle recording bundled in whistle-data.js.
import {WHISTLE_MP3_B64} from './whistle-data.js';
let ctx=null,master=null,volume=0.8,ambientNodes=[];
let whistleBuf=null,whistleDecoding=false;
export const whistleStats={decoded:false,plays:0,duration:0};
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
function env(g,t0,a,peak,dur){
  g.gain.setValueAtTime(0.0001,t0);
  g.gain.exponentialRampToValueAtTime(Math.max(peak,0.0002),t0+a);
  g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
}
function tone(freq,dur,type='sine',peak=0.2,slideTo=null,delay=0,pan=0){
  if(!ctx)return;const t0=ctx.currentTime+delay;
  const o=ctx.createOscillator(),g=ctx.createGain();
  o.type=type;o.frequency.setValueAtTime(freq,t0);
  if(slideTo)o.frequency.exponentialRampToValueAtTime(slideTo,t0+dur);
  env(g,t0,0.012,peak,dur);
  let out=g;
  if(pan&&ctx.createStereoPanner){const p=ctx.createStereoPanner();p.pan.value=Math.max(-1,Math.min(1,pan));g.connect(p);out=p}
  o.connect(g);out.connect(master);o.start(t0);o.stop(t0+dur+0.05);
}
function noise(dur,peak=0.25,filterFreq=1200,type='lowpass',delay=0,pan=0,q=0.8){
  if(!ctx)return;const t0=ctx.currentTime+delay;
  const len=Math.max(1,(dur*ctx.sampleRate)|0);
  const buf=ctx.createBuffer(1,len,ctx.sampleRate);
  const d=buf.getChannelData(0);
  for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*(1-i/len);
  const src=ctx.createBufferSource();src.buffer=buf;
  const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=filterFreq;f.Q.value=q;
  const g=ctx.createGain();env(g,t0,0.008,peak,dur);
  let out=g;
  if(pan&&ctx.createStereoPanner){const p=ctx.createStereoPanner();p.pan.value=Math.max(-1,Math.min(1,pan));g.connect(p);out=p}
  src.connect(f);f.connect(g);out.connect(master);src.start(t0);
}
export const SFX={
  ui(){tone(660,0.09,'triangle',0.12,880)},
  steal(){tone(880,0.14,'triangle',0.2);tone(1318,0.2,'triangle',0.18,null,0.07);noise(0.12,0.06,5000,'highpass')},
  coin(){tone(1568,0.1,'square',0.07);tone(2093,0.18,'square',0.06,null,0.06)},
  whistle(pan=0,vol=1){
    if(!ctx)return;
    loadWhistle();
    if(whistleBuf){
      // real human whistle recording (public domain, see whistle-data.js)
      const src=ctx.createBufferSource();src.buffer=whistleBuf;
      const g=ctx.createGain();g.gain.value=0.95*vol;
      let out=g;
      if(pan&&ctx.createStereoPanner){const p=ctx.createStereoPanner();
        p.pan.value=Math.max(-1,Math.min(1,pan));g.connect(p);out=p}
      src.connect(g);out.connect(master);src.start();
      whistleStats.plays++;
      return;
    }
    // fallback only until the recording finishes decoding
    for(let i=0;i<3;i++)tone(2350+((i%2)*260),0.16,'square',0.10*vol,2350,i*0.17,pan);
    noise(0.5,0.05*vol,3200,'bandpass',0,pan,2.5);
  },
  stab(){noise(0.16,0.3,2600,'bandpass',0,0,1.4);tone(180,0.22,'sine',0.28,60,0.03)},
  shoot(pan=0,vol=1){noise(0.28,0.55*vol,900,'lowpass',0,pan);noise(0.1,0.35*vol,3400,'highpass',0,pan);
    tone(120,0.2,'sine',0.4*vol,45,0,pan)},
  hurt(){tone(320,0.3,'sawtooth',0.16,140);noise(0.2,0.18,700)},
  death(){tone(392,0.5,'triangle',0.2,196);tone(262,0.7,'triangle',0.18,131,0.22)},
  elim(){tone(523,0.22,'triangle',0.2);tone(392,0.22,'triangle',0.2,null,0.2);tone(262,0.5,'triangle',0.22,null,0.4)},
  win(){[523,659,784,1046].forEach((f,i)=>tone(f,0.34,'triangle',0.2,null,i*0.14))},
  lose(){[392,330,262,196].forEach((f,i)=>tone(f,0.36,'triangle',0.18,null,i*0.16))},
  step(run=false){noise(0.07,run?0.1:0.055,run?700:520,'lowpass')},
  act(){tone(440,0.16,'sine',0.1,523);tone(523,0.2,'sine',0.1,440,0.18)},
  alarm(){tone(980,0.14,'square',0.09);tone(980,0.14,'square',0.09,null,0.2)},
  count(final=false){tone(final?1046:659,final?0.5:0.22,'triangle',0.22)},
};
export function startAmbience(theme){
  stopAmbience();
  if(!ctx)return;
  // soft filtered noise bed + occasional distant chirps handled by interval in main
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
  // gentle wind LFO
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
