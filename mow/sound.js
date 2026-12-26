// Mower sound, fully synthesized: four-cylinder diesel, hydraulic whine, reels against bedknives.
const rnd=(a,b)=>a+Math.random()*(b-a);
let A=null;
export const wake=()=>A&&A.c.state!=='running'&&A.c.resume(),nap=()=>A&&A.c.suspend();
export function makeAudio(){
  if(A)return;const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
  const c=new C(),sr=c.sampleRate,a={c};
  const loop=b=>{const s=c.createBufferSource();s.buffer=b;s.loop=true;s.start();return s},gain=v=>{const g=c.createGain();g.gain.value=v;return g},filt=(t,f,q)=>{const n=c.createBiquadFilter();n.type=t;n.frequency.value=f;n.Q.value=q;return n};
  a.master=gain(0);const lim=c.createDynamicsCompressor();lim.threshold.value=-14;lim.ratio.value=8;a.master.connect(lim);lim.connect(c.destination);
  // 80 firing pulses at 80 per second; each of the four cylinders keeps its own weight and knock
  const n=sr|0,eb=c.createBuffer(1,n,sr),e=eb.getChannelData(0),per=n/80,cy=[1,.82,.94,.76];
  for(let k=0;k<80;k++){const at=Math.round((k+rnd(-.02,.02))*per),amp=cy[k%4]*rnd(.9,1.05),f=88+(k%4)*5;
    for(let j=0;j<sr*.034;j++){const t=j/sr,on=Math.min(1,j/(sr*.0005));e[(at+j+n)%n]+=amp*on*(.9*Math.exp(-t*95)*Math.sin(6.283*f*t)+.26*Math.exp(-t*380)*Math.sin(6.283*1250*t)+.17*Math.exp(-t*520)*Math.sin(6.283*2300*t)+.18*Math.exp(-t*600)*rnd(-1,1))}}
  // reel: 12 shearing ticks of filtered noise per loop
  const m=sr*2|0,nb=c.createBuffer(1,m,sr),d=nb.getChannelData(0);for(let i=0;i<m;i++)d[i]=rnd(-1,1);
  const rn=Math.round(sr*.5),rb=c.createBuffer(1,rn,sr),r=rb.getChannelData(0);for(let k=0;k<45;k++){const at=Math.round((k+rnd(-.12,.12))/45*rn);for(let j=0;j<sr*.007;j++)r[(at+j+rn)%rn]+=rnd(-1,1)*Math.exp(-j/sr*520)*rnd(.7,1)}
  a.eng=loop(eb);a.lp=filt('lowpass',900,.5);a.eg=gain(0);a.eng.connect(a.lp);a.lp.connect(a.eg);a.eg.connect(a.master);
  a.reel=loop(rb);const rf=filt('bandpass',3300,.8);a.rg=gain(0);a.reel.connect(rf);rf.connect(a.rg);a.rg.connect(a.master);
  const air=loop(nb),af=filt('bandpass',520,.5);a.ag=gain(0);air.connect(af);af.connect(a.ag);a.ag.connect(a.master);
  a.w=c.createOscillator();a.w.type='triangle';a.wg=gain(0);a.w.connect(a.wg);a.wg.connect(a.master);a.w.start();
  A=a;
}
export function sound({on,rev,reel,load}){ // rev 0 idle to 1 full throttle
  if(!A)return;const now=A.c.currentTime,set=(p,v,t=.05)=>p.setTargetAtTime(v,now,t),w=1+rnd(-.006,.006);
  set(A.master.gain,on?.8:0);set(A.eng.playbackRate,(.45+.80*rev-load*.05)*w);set(A.eg.gain,.42+.12*rev+load*.08);set(A.lp.frequency,620+1500*rev);
  set(A.rg.gain,reel*.16);set(A.reel.playbackRate,.55+.55*reel);set(A.ag.gain,.03+.10*rev);set(A.w.frequency,(260+620*rev)*w);set(A.wg.gain,.006+.014*rev);
}

export function fanfare(){ // a quick zap, then a bright rising chord
  if(!A)return;const c=A.c,t0=c.currentTime+.02;
  const note=(type,f0,f1,at,len,v)=>{const o=c.createOscillator(),g=c.createGain(),t=t0+at;o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+len*.8);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(v,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+len);o.connect(g);g.connect(A.master);o.start(t);o.stop(t+len+.05)};
  [392,523.25,659.25,783.99].forEach((f,i)=>{note('triangle',f,f,.02+i*.11,.5,.34);note('sine',f*2,f*2,.02+i*.11,.4,.12)});
  for(const f of[523.25,659.25,783.99,1046.5]){note('triangle',f,f,.48,1.7,.24);note('sine',f*2.003,f*2,.48,1.3,.07)}
  note('sawtooth',2600,180,.93,.34,.10);
}
