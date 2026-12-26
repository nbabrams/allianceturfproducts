// Straight line mowing: one fairway, one pass, a Baroness LM551 and a flag to aim at.
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
import {makeMower,SPEC} from './mower.js';
import {makeAudio,sound,wake,nap,fanfare} from './sound.js';

/* ---------- feel: the numbers to tune ---------- */
const FEEL={
  maxSteer:.15,    // rear wheel angle at full lock while mowing, radians
  expo:1.55,       // softer near the center
  lag:.30,         // seconds the hydraulics take to follow your hands
  settle:.22,      // seconds the heavy machine takes to follow the wheels
  bump:.010,       // small kicks from uneven turf
  keyTap:.28,      // arrow keys: how far a tap turns the wheel (0 to 1)
  keyHold:.60,     // and how far a long hold turns it
  keyTime:1.3,     // seconds of holding to get there
  keyEase:.70      // slopes and bumps are this strong when steering with keys, since keys are less precise
};
const START=0;
/* Three holes. run: meters of cut. speed: m/s (12 km/h is the real working limit). tilt: two side slopes as [steepness, how often, offset].
   roll: hills along the line. pull: how hard a slope turns the nose downhill. creep: how much it slides the machine. wide: half width of the fairway.
   slack: how much drift and wobble is forgiven before points come off (1 is normal).
   sand: bunkers as [x, z, half width, half depth, how deep, outline]. */
const HOLES={
  easy:{name:'Easy',no:3,run:82.3,speed:3.0,tilt:[[.048,.075,-.6],[.015,.17,1]],roll:[.40,.05],pull:.38,creep:.44,wide:15,slack:.55,oak:.88,gap:1.35,fog:.0030,sand:[[-11.4,91.5,5.4,3.5,.8,2.1]]},
  medium:{name:'Medium',no:7,run:100.6,speed:3.33,tilt:[[.074,.085,-.9],[.032,.19,1]],roll:[.56,.12],pull:.46,creep:.62,wide:13,slack:1,oak:.68,gap:1,fog:.0036,sand:[[10.6,64,3.4,6.6,.75,.4],[-10.8,109.5,5.6,3.7,.85,2.1]]},
  hard:{name:'Hard',no:16,run:118.9,speed:3.33,tilt:[[.090,.100,-1.3],[.050,.225,2.2]],roll:[.85,.34],pull:.50,creep:.62,wide:10.6,slack:1,oak:.22,gap:.86,fog:.0056,sand:[[9.4,37,2.7,5.2,.8,.4],[-9.5,69,2.9,6,.9,1.3],[9.7,97,3,5,.85,2.6],[-10.2,127.5,4.8,3.4,.95,2.1]]}
};
let H=HOLES.medium,RUN=H.run,AIM=RUN+21.4;
const VERDICT=[[90,'You laid a laser.'],[78,'Clean from the clubhouse.'],[60,'Blame it on the dew.'],[35,'Members are asking questions.'],[-1,'Nice contour cut.']];

const $=id=>document.getElementById(id),go=$('go');
const rnd=(a=1,b)=>b===undefined?Math.random()*a:a+Math.random()*(b-a),clamp=(v,a,b)=>v<a?a:v>b?b:v,ease=(k,dt)=>1-Math.exp(-k*dt),smooth=(a,b,v)=>{v=clamp((v-a)/(b-a),0,1);return v*v*(3-2*v)};
const phone=matchMedia('(pointer:coarse)').matches,calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const Q=phone?{grass:26000,patch:10,shadow:1536,ratio:1.75}:{grass:52000,patch:13,shadow:2048,ratio:2};
// score curve: higher EASE is more generous; 0 and 100 stay put
const EASE=1.25,curve=(s,p=EASE)=>Math.round(100*(1-Math.pow(1-Math.min(100,Math.max(0,s))/100,p)));
const S={curve:0,best:0,snd:true,view:0,hole:'easy',bests:{}};const VIEWS=['Behind','Driver','Front'];try{Object.assign(S,JSON.parse(localStorage.getItem('mow-straight')||'{}'))}catch(e){}
if(!HOLES[S.hole])S.hole='easy';if(!S.bests||typeof S.bests!=='object')S.bests={};if(S.best){S.bests.medium=Math.max(S.best,S.bests.medium||0);S.best=0}
const migrate=()=>{if(S.curve===3)return;const was={1:1.43,2:1.736}[S.curve]||1;for(const k in S.bests)S.bests[k]=Math.min(k==='easy'?95:99,curve(Math.min(99.5,+S.bests[k]||0),EASE/was));S.curve=3}; // earlier bests move to the new scale once
migrate();
const save=()=>{try{localStorage.setItem('mow-straight',JSON.stringify(S))}catch(e){}};

/* ---------- the ground: shared by the wheels, the trees and the shaders ---------- */
const tilt=z=>smooth(6,22,z)*(H.tilt[0][0]*Math.sin(z*H.tilt[0][1]+H.tilt[0][2])+H.tilt[1][0]*Math.sin(z*H.tilt[1][1]+H.tilt[1][2]))*(1-smooth(AIM-22,AIM-6,z));
const roll=z=>H.roll[0]*Math.sin(z*.05+.4)+H.roll[1]*Math.sin(z*.13);
// putting green around the flag, and two bunkers: center x, z, half width, half depth, how deep, how the outline wanders
let GREEN=[0,AIM+2.5,12.5,10.5],SAND=H.sand;
const wander=(a,o)=>1+.11*Math.sin(3*a+o)+.06*Math.sin(5*a+o*2);
const ring=(x,z,[cx,cz,rx,rz],o)=>{const u=(x-cx)/rx,v=(z-cz)/rz;return Math.hypot(u,v)*wander(Math.atan2(v,u),o)};
const shape=(x,z)=>{let h=.55*(1-smooth(.85,1.55,ring(x,z,GREEN,.8)));for(const b of SAND){const d=ring(x,z,b,b[5]);if(d<2)h+=-b[4]*(1-smooth(.45,1,d))+.20*Math.exp(-(((d-1.13)/.13)**2))}return h};
const height=(x,z)=>roll(z)+tilt(clamp(z,-30,150))*14*Math.tanh(x/14)+shape(x,z);
const edge=z=>H.wide+1.6*Math.sin(z*.05+1)+.7*Math.sin(z*.13);

const yards=h=>Math.round(h.run*1.0936);

/* ---------- loading ---------- */
const TOTAL=4441347;let got=0;
async function bytes(name){const r=await fetch('assets/'+name);if(!r.ok)throw new Error(name+' '+r.status);const rd=r.body.getReader(),parts=[];let n=0;
  for(;;){const{done,value}=await rd.read();if(done)break;parts.push(value);n+=value.length;got+=value.length;document.querySelector('#bar i').style.width=Math.min(100,got/TOTAL*100)+'%'}
  const out=new Uint8Array(n);let o=0;for(const p of parts){out.set(p,o);o+=p.length}return out.buffer}
async function packed(name){const b=atob(JSON.parse(new TextDecoder().decode(await bytes(name))).base64),o=new Uint8Array(b.length);for(let i=0;i<b.length;i++)o[i]=b.charCodeAt(i);return o.buffer}
async function picture(name){const url=URL.createObjectURL(new Blob([await bytes(name+'.webp')],{type:'image/webp'})),t=await new T.TextureLoader().loadAsync(url);URL.revokeObjectURL(url);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;t.colorSpace=T.SRGBColorSpace;return t}
function model(buf){const keep=self.createImageBitmap;self.createImageBitmap=undefined;const p=new GLTFLoader().parseAsync(buf,'');self.createImageBitmap=keep;return p}

async function build(){
const PICS=['turf','oak','pine','bark'];
const[skyB,manB,treeB,...pics]=await Promise.all([packed('sky.json'),packed('man.json'),packed('trees.json'),...PICS.map(picture)]);
const X={};PICS.forEach((n,i)=>X[n]=pics[i]);const man=await model(manB);
if(document.fonts&&document.fonts.load)await Promise.race([document.fonts.load('700 36px "DM Sans"'),new Promise(r=>setTimeout(r,800))]).catch(()=>{});

/* ---------- renderer and light ---------- */
const cv=$('view'),R=new T.WebGLRenderer({canvas:cv,antialias:true,powerPreference:'high-performance'});
let ratio=Math.min(devicePixelRatio||1,Q.ratio);R.setPixelRatio(ratio);
R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=1.12;R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;
const scene=new T.Scene(),cam=new T.PerspectiveCamera(50,1,.1,600);
const sky=new RGBELoader().parse(skyB);
const skyTex=d=>{const t=new T.DataTexture(d,sky.width,sky.height,T.RGBAFormat,T.HalfFloatType);t.minFilter=t.magFilter=T.LinearFilter;t.flipY=true;t.mapping=T.EquirectangularReflectionMapping;t.colorSpace=T.LinearSRGBColorSpace;t.needsUpdate=true;return t};
let top=0,bi=0;const env=sky.data.slice(),cap=T.DataUtils.toHalfFloat(12);
for(let i=0;i<sky.data.length;i+=4){if(sky.data[i+1]>top){top=sky.data[i+1];bi=i/4}for(let j=0;j<3;j++)if(env[i+j]>cap)env[i+j]=cap}
const pm=new T.PMREMGenerator(R);scene.environment=pm.fromEquirectangular(skyTex(env)).texture;pm.dispose();scene.background=skyTex(sky.data);
const sunPhi=((bi%sky.width+.5)/sky.width-.5)*2*Math.PI,WANT=.62; // morning sun ahead and to the left
scene.backgroundRotation.y=scene.environmentRotation.y=sunPhi-WANT;
const SUN=new T.Vector3(Math.cos(WANT)*Math.cos(.55),Math.sin(.55),Math.sin(WANT)*Math.cos(.55)).normalize();
scene.environmentIntensity=1.15;scene.backgroundIntensity=.95;scene.fog=new T.FogExp2(0xb9bfae,.0036);
const sun=new T.DirectionalLight(0xffe6c0,4.2);sun.castShadow=true;sun.shadow.mapSize.set(Q.shadow,Q.shadow);sun.shadow.bias=-.0004;sun.shadow.normalBias=.02;sun.shadow.radius=2;
const EX=6.5;Object.assign(sun.shadow.camera,{left:-EX,right:EX,top:EX,bottom:-EX,near:1,far:60});scene.add(sun,sun.target);
function size(){const w=innerWidth,h=innerHeight;R.setSize(w,h,false);cam.aspect=w/h;cam.fov=w<h?58:44;cam.updateProjectionMatrix()}

/* ---------- the cut: where the front and rear reels ran, sampled along the fairway ---------- */
let ZL=RUN+16;const NP=2048,Z0=-4,pathD=new Uint16Array(NP*4),HF=T.DataUtils.toHalfFloat;
const pathT=new T.DataTexture(pathD,NP,1,T.RGBAFormat,T.HalfFloatType);pathT.minFilter=pathT.magFilter=T.LinearFilter;
const raw={f:new Float32Array(NP),r:new Float32Array(NP)};
const U={uT:{value:0},uC:{value:new T.Vector2()},uR:{value:Q.patch},uPath:{value:pathT},uCut:{value:new T.Vector4(-9,-9,-9,-9)}}; // front start, front now, rear start, rear now
const patch=(m,f)=>{m.onBeforeCompile=s=>{Object.assign(s.uniforms,U);f(s)};const key=f.toString()+(/COMMON/.test(f.toString())?H.name:'');m.customProgramCacheKey=()=>key;return m};
const F4=v=>v.toFixed(4),COMMON=()=>`
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float gTilt(float z){return smoothstep(6.,22.,z)*(${F4(H.tilt[0][0])}*sin(z*${F4(H.tilt[0][1])}+${F4(H.tilt[0][2])})+${F4(H.tilt[1][0])}*sin(z*${F4(H.tilt[1][1])}+${F4(H.tilt[1][2])}))*(1.-smoothstep(${F4(AIM-22)},${F4(AIM-6)},z));}
float gEdge(float z){return ${F4(H.wide)}+1.6*sin(z*.05+1.)+.7*sin(z*.13);}
float gRing(vec2 p,vec4 e,float o){vec2 q=(p-e.xy)/e.zw;float a=atan(q.y,q.x);return length(q)*(1.+.11*sin(3.*a+o)+.06*sin(5.*a+o*2.));}
float gGreen(vec2 p){return gRing(p,vec4(${GREEN.map(v=>v.toFixed(2)).join()}),.8);}
float gSand(vec2 p){return ${SAND.map(b=>`gRing(p,vec4(${b.slice(0,4).map(v=>v.toFixed(2)).join()}),${b[5].toFixed(2)})`).reduce((a,b)=>`min(${a},${b})`)};}
float gShape(vec2 p){float h=.55*(1.-smoothstep(.85,1.55,gGreen(p))),d;${SAND.map(b=>`d=gRing(p,vec4(${b.slice(0,4).map(v=>v.toFixed(2)).join()}),${b[5].toFixed(2)});h+=-${b[4].toFixed(2)}*(1.-smoothstep(.45,1.,d))+.20*exp(-pow((d-1.13)/.13,2.));`).join('')}return h;}
// signed distance into the rough: fairway ends short of the green, which keeps its own collar
float gRough(vec2 p){float n=(vn(p*1.7)-.5)*.35;return min(max(abs(p.x)-gEdge(p.y),p.y-${F4(AIM-10.5)}+1.2*sin(p.x*.35)),(gGreen(p)-1.07)*11.)+n;}
float gH(vec2 p){return ${F4(H.roll[0])}*sin(p.y*.05+.4)+${F4(H.roll[1])}*sin(p.y*.13)+gTilt(clamp(p.y,-30.,150.))*14.*tanh(p.x/14.)+gShape(p);}
uniform sampler2D uPath;uniform vec4 uCut;
// x: how fully cut (0 to 1), y: position across the cut in meters
vec2 cutAt(vec2 p,float px){vec2 c=texture2D(uPath,vec2((p.y-(${Z0.toFixed(1)}))/${ZL.toFixed(1)},.5)).xy;float w=${(SPEC.unit/2).toFixed(3)}+.004,e=px+.006;
  float f=step(uCut.x,p.y)*step(p.y,uCut.y),r=step(uCut.z,p.y)*step(p.y,uCut.w);float a=p.x-c.x,b=p.x-c.y;
  float u=min(min(abs(a),abs(a-.99)),abs(a+.99)),v=min(abs(b-.495),abs(b+.495));
  return vec2(max(f*(1.-smoothstep(w-e,w+e,u)),r*(1.-smoothstep(w-e,w+e,v))),a);}`;

/* ---------- the course: ground, grass, trees and flag, rebuilt for each hole ---------- */
let crs=null;
function course(){
if(crs){scene.remove(crs);crs.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose()})}
crs=new T.Group();scene.add(crs);scene.fog.density=H.fog;
/* ---------- ground ---------- */
{const g=new T.PlaneGeometry(260,300,phone?120:170,phone?380:460);g.rotateX(-Math.PI/2);g.translate(0,0,90);const p=g.attributes.position;for(let i=0;i<p.count;i++){const t=p.getX(i)/130,x=(t*.32+Math.sign(t)*Math.abs(t)**2.4*.68)*130,z=p.getZ(i),far=Math.max(0,Math.abs(x)-26)+Math.max(0,z-AIM-18);p.setX(i,x);p.setY(i,height(x,z)+13*smooth(0,85,far))}g.computeVertexNormals();
  const m=patch(new T.MeshStandardMaterial({map:X.turf,roughness:1}),s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vP;').replace('#include <begin_vertex>','#include <begin_vertex>\nvP=position.xz;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vP;'+COMMON())
    .replace('#include <map_fragment>',`
      float px=length(fwidth(vP))*.5,near=1.-smoothstep(.02,.35,px);
      float big=vn(vP*.12)*.6+vn(vP*.5)*.4,ed=gRough(vP),gd=gGreen(vP),sd=gSand(vP)+(vn(vP*4.)-.5)*.05;
      vec3 a=texture2D(map,vP*.55).rgb,b=texture2D(map,vP.yx*.083+.3).rgb;vec3 tx=mix(a,b,.45);
      float rough=smoothstep(-.12,.12,ed),deep=smoothstep(4.5,8.,ed);
      // uncut fairway carries dew: paler, cooler, flat. The cut stripe is clean and rich.
      vec3 fair=tx*vec3(1.55,1.75,1.15)*mix(.86,1.12,big);
      vec3 dew=mix(fair,vec3(.215,.30,.15),.46+.12*vn(vP*7.));
      vec2 c=cutAt(vP,px);
      float comb=.5+.5*sin(c.y*46.);
      vec3 cut=tx*vec3(1.02,1.42,.62)*mix(.92,1.06,big)*(1.-.10*comb*near);
      vec3 col=mix(dew,cut,c.x);
      vec3 ro=tx*vec3(1.05,1.25,.62)*mix(.62,1.08,big);ro=mix(ro,ro*vec3(.78,.74,.6),deep);
      col=mix(col,ro,rough);
      // the putting green: tight, bright, cross-cut in narrow stripes, inside a darker collar
      vec2 gp=vec2(vP.x+vP.y,vP.x-vP.y)*.7071;float ck=smoothstep(-.06,.06,sin(gp.x*2.1))*.5+smoothstep(-.06,.06,sin(gp.y*2.1))*.5;
      vec3 pg=mix(vec3(.125,.30,.065),vec3(.205,.40,.10),ck)*(.9+.2*tx.g/.33);
      vec3 cl=tx*vec3(.95,1.35,.62);
      float ge=max(px/8.,.012);col=mix(col,cl,1.-smoothstep(1.13-ge,1.13+ge,gd));col=mix(col,pg,1.-smoothstep(1.-ge,1.+ge,gd));
      // sand, raked, with a dark turf lip
      float se=max(px/5.,.015);float rk=.5+.5*sin(length(vP-vec2(3.,40.))*22.+vn(vP*2.)*2.);
      vec3 sa=vec3(.74,.65,.47)*(.90+.12*vn(vP*9.)+.10*vn(vP*41.)*near)*(1.-.10*rk*near)*mix(.80,1.,smoothstep(.98,.72,sd));
      col=mix(col,ro*.62,(1.-smoothstep(1.03,1.16,sd))*.85);col=mix(col,sa,1.-smoothstep(1.-se,1.+se,sd));
      col=mix(col,vec3(.01),1.-smoothstep(.054,.06+px,length(vP-vec2(0.,${AIM.toFixed(1)}))));
      diffuseColor.rgb*=col;`)
    .replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.directSpecular*=.12;reflectedLight.indirectSpecular*=.12;');
  });
  const o=new T.Mesh(g,m);o.receiveShadow=true;crs.add(o)}

/* ---------- grass blades around the mower: short on the fairway, shorter once cut, long in the rough ---------- */
{const P=[],C=[],I=[],B=6;
  for(let b=0;b<B;b++){const a=b/B*6.283+rnd(.8),r=rnd(.01,.09),h=rnd(.6,1.1),w=.006,lean=rnd(.012,.045),cx=Math.cos(a)*r,cz=Math.sin(a)*r,q=rnd(6.283),tx=Math.cos(q)*w,tz=Math.sin(q)*w,lx=Math.cos(a)*lean,lz=Math.sin(a)*lean,n=P.length/3;
    P.push(cx-tx,0,cz-tz,cx+tx,0,cz+tz,cx-tx*.8+lx*.35,h*.55,cz-tz*.8+lz*.35,cx+tx*.8+lx*.35,h*.55,cz+tz*.8+lz*.35,cx+lx,h,cz+lz);const k=rnd(.8,1.2);for(const c of[.72,.72,.92,.92,1.1])C.push(c*k,c*k,c*k);I.push(n,n+1,n+2,n+1,n+3,n+2,n+2,n+3,n+4)}
  const g=new T.InstancedBufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('color',new T.Float32BufferAttribute(C,3));g.setAttribute('normal',new T.Float32BufferAttribute(P.map((_,i)=>i%3===1?1:0),3));g.setIndex(I);
  const O=new Float32Array(Q.grass*4);for(let i=0;i<Q.grass;i++){O[i*4]=rnd(2*Q.patch);O[i*4+1]=rnd(2*Q.patch);O[i*4+2]=rnd(6.283);O[i*4+3]=rnd()}
  g.setAttribute('aO',new T.InstancedBufferAttribute(O,4));g.instanceCount=Q.grass;
  const m=patch(new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.8}),s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 aO;uniform vec2 uC;uniform float uR,uT;varying vec3 vTint;'+COMMON())
    .replace('#include <begin_vertex>',`
      vec2 w=mod(aO.xy-uC+uR,2.*uR)-uR+uC;float c=cos(aO.z),s0=sin(aO.z),fade=1.-smoothstep(.55,.98,length(w-uC)/uR);
      float ed=gRough(w),rough=smoothstep(-.12,.12,ed);vec2 ct=cutAt(w,.01);
      float ht=mix(mix(.034+.014*aO.w,.010,ct.x),.055+.05*aO.w,rough)*fade*smoothstep(1.02,1.1,gSand(w))*mix(.25,1.,smoothstep(1.,1.15,gGreen(w)));
      vec3 transformed=vec3(position.x*c-position.z*s0,position.y*ht,position.x*s0+position.z*c);transformed.xz*=mix(.9,1.2,rough)*step(.02,fade);
      float bend=position.y*position.y;transformed.xz+=vec2(sin(uT*1.6+w.x*.9+w.y*.6),cos(uT*1.3+w.y*.8))*.10*bend*ht;transformed.z+=ct.x*bend*.02;
      transformed+=vec3(w.x,gH(w),w.y);float big=vn(w*.12)*.6+vn(w*.5)*.4;
      vec3 dew=mix(vec3(.15,.215,.085),vec3(.24,.32,.145),clamp(aO.w*.8+big*.4-.2,0.,1.)),cu=mix(vec3(.045,.085,.014),vec3(.078,.125,.022),aO.w);
      vTint=mix(mix(dew,cu,ct.x),mix(vec3(.055,.095,.018),vec3(.12,.155,.035),clamp(big*.9+aO.w*.4-.1,0.,1.)),rough);`);
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vTint;').replace('#include <color_fragment>','diffuseColor.rgb=vColor*vTint;')
    .replace('#include <normal_fragment_begin>','float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
    .replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.directSpecular*=.1;reflectedLight.indirectSpecular*=.15;')});
  const o=new T.Mesh(g,m);o.frustumCulled=false;o.receiveShadow=true;crs.add(o)}

/* ---------- trees along both sides ---------- */
{const hl=new DataView(treeB).getUint32(0,true),TREES=JSON.parse(new TextDecoder().decode(new Uint8Array(treeB,4,hl))),base=4+hl;
  const bark=new T.MeshStandardMaterial({map:X.bark,roughness:1,color:0x9c8a78});X.bark.repeat.set(1,.4);
  const geo=p=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(Float32Array.from(new Int16Array(treeB,base+p.p[0],p.p[1]),v=>v/32767*p.s),3));g.setAttribute('normal',new T.BufferAttribute(Float32Array.from(new Int8Array(treeB,base+p.n[0],p.n[1]),v=>v/127),3));g.setAttribute('uv',new T.BufferAttribute(Float32Array.from(new Int16Array(treeB,base+p.u[0],p.u[1]),v=>v/p.q),2));g.setIndex(new T.BufferAttribute(new Uint16Array(treeB,base+p.i[0],p.i[1]),1));return g};
  const list={oakM:[],pinL:[],bus2:[]};let sd=7*H.no;const r=(a,b)=>{sd=(sd*16807)%2147483647;return a+(b-a)*sd/2147483647};
  for(const s of[1,-1])for(let z=-28;z<AIM+28;z+=(phone?8.5:6.5)*H.gap)for(const row of[0,1]){const k=r(0,1)<H.oak?'oakM':'pinL',x=s*(edge(z)+r(8,13)+row*r(9,14)),zz=z+r(-2.5,2.5);list[k].push([x,zz,r(.7,1.12),r(0,6)]);if(r(0,1)<.75)list.bus2.push([x+s*r(3,8),zz+r(-3,3),r(1,2),r(0,6)])}
  for(let i=0;i<30;i++){const x=(i-14.5)*4.2+r(-1.5,1.5);list[r(0,1)<H.oak?'oakM':'pinL'].push([x,AIM+30+r(0,16)-Math.abs(x)*.2,r(.75,1.15),r(0,6)]);if(i%2)list.bus2.push([x+r(-2,2),AIM+25+r(0,5),r(1.2,2.2),r(0,6)])}
  for(let i=0;i<22;i++){const x=(i-10.5)*4.6+r(-1.5,1.5);list[r(0,1)<H.oak?'oakM':'pinL'].push([x,-36-r(0,9),r(.75,1.1),r(0,6)]);list.bus2.push([x+r(-2,2),-32-r(0,4),r(1.4,2.4),r(0,6)])}
  const O=new T.Object3D(),col=new T.Color(),tint={oakM:0xffffff,pinL:0xa9bb8c,bus2:0xd9e6b4};
  for(const e of TREES){const L=list[e.id];if(!L.length)continue;const b=geo(e.b),l=geo(e.l);l.computeBoundingSphere();const c=l.boundingSphere.center,p=l.attributes.position,n=l.attributes.normal,v=new T.Vector3(),w=new T.Vector3();
    for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).sub(c).normalize();w.fromBufferAttribute(n,i);if(w.dot(v)<0)w.negate();w.lerp(v,.7).normalize();n.setXYZ(i,w.x,w.y,w.z)}
    const lm=patch(new T.MeshStandardMaterial({map:e.id==='pinL'?X.pine:X.oak,alphaTest:.4,side:T.DoubleSide,roughness:.95,color:tint[e.id]}),s=>{
      s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nuniform float uT;varying float vLow;').replace('#include <begin_vertex>',`#include <begin_vertex>\nvLow=position.y;{vec3 q=position+instanceMatrix[3].xyz;transformed+=vec3(sin(uT*1.5+q.y*1.3+q.z),sin(uT*2.+q.x*1.7)*.6,cos(uT*1.4+q.x))*.04;}`);
      s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying float vLow;').replace('#include <map_fragment>',`#include <map_fragment>\n{vec2 dx=dFdx(vMapUv*640.),dy=dFdy(vMapUv*640.);float lod=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy))));diffuseColor.a*=1.+lod*.2;}diffuseColor.rgb*=mix(.5,1.15,smoothstep(1.,9.,vLow));`)
      .replace('#include <normal_fragment_begin>','float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
      .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>\n#if NUM_DIR_LIGHTS > 0\nfloat bk=max(0.,-dot(normal,directionalLights[0].direction));reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*vec3(1.1,1.2,.6)*bk*.45*RECIPROCAL_PI;\n#endif\nreflectedLight.directSpecular*=.1;reflectedLight.indirectSpecular*=.2;`)});
    for(const[g,m]of[[b,bark],[l,lm]]){const o=new T.InstancedMesh(g,m,L.length);L.forEach((q,i)=>{const far=Math.max(0,Math.abs(q[0])-26)+Math.max(0,q[1]-AIM-18);O.position.set(q[0],height(q[0],q[1])+13*smooth(0,85,far)-.1,q[1]);O.rotation.set(0,q[3],0);O.scale.setScalar(q[2]);O.updateMatrix();o.setMatrixAt(i,O.matrix);if(m===lm)o.setColorAt(i,col.setHSL(.2+(i*37%10)*.006,.18,.62+(i*53%10)*.03))});o.frustumCulled=false;crs.add(o)}}
  // soft shade under the tree line, painted as large dark discs
  const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),q=g.createRadialGradient(32,32,2,32,32,32);q.addColorStop(0,'rgba(8,14,4,.62)');q.addColorStop(1,'rgba(8,14,4,0)');g.fillStyle=q;g.fillRect(0,0,64,64);
  const all=[...list.oakM,...list.pinL],sh=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}),all.length);
  all.forEach((t,i)=>{const x=t[0]-SUN.x*5,z=t[1]-SUN.z*5;O.position.set(x,height(x,z)+.12,z);O.rotation.set(0,0,Math.atan(tilt(z)*.4));O.scale.set(13*t[2],1,13*t[2]);O.updateMatrix();sh.setMatrixAt(i,O.matrix)});sh.frustumCulled=false;crs.add(sh)}

/* ---------- the flag to aim at ---------- */
const flag=new T.Group();{const y=height(0,AIM);flag.position.set(0,y,AIM);const pole=new T.Mesh(new T.CylinderGeometry(.035,.035,4.4,10),new T.MeshStandardMaterial({color:0xf4f1e6,roughness:.5}));pole.position.y=2.2;flag.add(pole);
  const g=new T.PlaneGeometry(1.9,1.15,14,4);g.translate(-.95,3.8,0);const m=patch(new T.MeshStandardMaterial({color:0xd01522,side:T.DoubleSide,roughness:.7,emissive:0x5a0509}),s=>{s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nuniform float uT;').replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.z+=sin(position.x*3.2+uT*5.)*.13*min(1.,-position.x);transformed.y+=sin(position.x*2.+uT*4.)*.05*-position.x;')});flag.add(new T.Mesh(g,m))}
crs.add(flag);
}

/* ---------- mower and driver ---------- */
const M=makeMower();scene.add(M.root);M.root.rotation.order='YXZ';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),q0=new T.Quaternion(),bone={};
const rider=man.scene;M.root.add(rider);
rider.traverse(o=>{if(o.isBone)bone[o.name.replace(/^Bip01_?/,'')]=o;if(o.isMesh){o.castShadow=o.receiveShadow=true;o.frustumCulled=false;const m=o.material;if(m.name.includes('opacity')){m.alphaTest=.45;m.transparent=false;m.side=T.DoubleSide}if(m.name.includes('body'))m.color.setScalar(1.25)}});
const wq=b=>b.getWorldQuaternion(new T.Quaternion()),wp=b=>b.getWorldPosition(V());
function setW(b,q){b.parent.getWorldQuaternion(q0).invert();b.quaternion.copy(q0.multiply(q));b.updateMatrixWorld(true)}
const turnW=(b,d)=>setW(b,d.clone().multiply(wq(b))),aim=(b,from,to)=>turnW(b,new T.Quaternion().setFromUnitVectors(from.normalize(),to.normalize()));
const basis=(a,b)=>{const x=a.clone().normalize(),y=b.clone().addScaledVector(x,-b.dot(x)).normalize();return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,V().crossVectors(x,y)))};
const hand={};
{M.root.updateMatrixWorld(true);
  for(const s of['L','R']){const h=bone[s+'_Hand'],o=wp(h);hand[s]={rel:basis(wp(bone[s+'_Finger2']).sub(o),wp(bone[s+'_Finger1']).sub(wp(bone[s+'_Finger4']))).invert().multiply(wq(h)),curl:new Map()}}
  // sit: hips on the cushion, knees over its edge, boots on the deck
  const hip=wp(bone.Pelvis);rider.position.add(V(0,1.375,-.40).sub(hip));M.root.updateMatrixWorld(true);
  for(const[s,x]of[['L',.13],['R',-.13]]){const th=bone[s+'_Thigh'],ca=bone[s+'_Calf'],ft=bone[s+'_Foot'],a=wp(th),k=wp(ca),f=wp(ft),l1=a.distanceTo(k),l2=k.distanceTo(f),t=V(x*1.35,.925,.27),d=V().subVectors(t,a),D=Math.min(d.length(),l1+l2-.01);d.normalize();
    const pole=V(x*1.2,1,.35);pole.addScaledVector(d,-pole.dot(d)).normalize();const c=clamp((l1*l1+D*D-l2*l2)/(2*l1*D),-1,1),kn=a.clone().addScaledVector(d,l1*c).addScaledVector(pole,l1*Math.sqrt(1-c*c));
    const toe=wp(bone[s+'_Toe0']).sub(f);aim(th,k.clone().sub(a),kn.clone().sub(a));aim(ca,wp(ft).sub(wp(ca)),t.clone().sub(wp(ca)));aim(ft,wp(bone[s+'_Toe0']).sub(wp(ft)),V(x*.5,toe.y*.6+.0,Math.hypot(toe.x,toe.z)))}
  turnW(bone.Spine,new T.Quaternion().setFromAxisAngle(V(1,0,0),-.03));
  // plain work cap
  const cap=new T.Group(),cm=new T.MeshStandardMaterial({color:0x23282e,roughness:.85,side:T.DoubleSide}),dome=new T.SphereGeometry(.112,28,14,0,6.283,0,1.5);dome.scale(.93,.98,1.1);cap.add(new T.Mesh(dome,cm));
  const br=new T.CircleGeometry(.098,24,0,Math.PI);br.scale(.92,.95,1);br.rotateX(Math.PI/2-.0);const bp=br.attributes.position;for(let i=0;i<bp.count;i++){bp.setY(i,-2.6*bp.getX(i)*bp.getX(i)-bp.getZ(i)*.18)}br.computeVertexNormals();const bm=new T.Mesh(br,cm);bm.position.set(0,.012,.095);cap.add(bm);
  cap.traverse(o=>o.castShadow=true);const hd=wp(bone.Head);cap.position.set(hd.x,hd.y+.125,hd.z+.018);cap.rotation.x=.06;M.root.add(cap);cap.updateMatrixWorld(true);bone.Head.attach(cap);
}
const gripL=[['L',1],['R',-1]];
function arms(){ // both hands stay on the wheel as it turns
  M.wheel.updateWorldMatrix(true,false);const wm=M.wheel.matrixWorld,ax=V(0,1,0).transformDirection(wm);
  for(const[s,k]of gripL){const g=V(k*.176,0,.075).applyMatrix4(wm),tan=V(-k*.41,0,.91).transformDirection(wm),out=V(k*.91,0,.41).transformDirection(wm);
    const fd=ax.clone().multiplyScalar(-.86).addScaledVector(tan,.50).normalize(),wr=g.clone().addScaledVector(fd,-.088).addScaledVector(out,.035).addScaledVector(ax,-.040);
    const ua=bone[s+'_UpperArm'],fa=bone[s+'_Forearm'],ha=bone[s+'_Hand'],sh=wp(ua),el=wp(fa),l1=sh.distanceTo(el),l2=el.distanceTo(wp(ha)),to=V().subVectors(wr,sh),D=Math.min(to.length(),l1+l2-.004);to.normalize();
    const pole=V(k*.55,-1,-.25).transformDirection(M.root.matrixWorld);pole.addScaledVector(to,-pole.dot(to)).normalize();const c=clamp((l1*l1+D*D-l2*l2)/(2*l1*D),-1,1),e=sh.clone().addScaledVector(to,l1*c).addScaledVector(pole,l1*Math.sqrt(1-c*c));
    aim(ua,el.sub(sh),e.sub(sh));aim(fa,wp(ha).sub(wp(fa)),wr.sub(wp(fa)));const up=tan.clone().multiplyScalar(.86).addScaledVector(ax,.50);setW(ha,basis(fd,up).multiply(hand[s].rel));
    if(!hand[s].curl.size){const a=up.addScaledVector(fd,-up.dot(fd)).normalize();for(const f of['1','2','3','4'])for(const[j,r]of[['',.55],['1',1.3],['2',1.05]]){const b=bone[s+'_Finger'+f+j];if(b){turnW(b,new T.Quaternion().setFromAxisAngle(a,-k*r));hand[s].curl.set(b,b.quaternion.clone())}}}
    for(const[b,q]of hand[s].curl)b.quaternion.copy(q)}
}

/* ---------- clippings thrown by the reels ---------- */
const NC=phone?160:300,cp=new Float32Array(NC*3).fill(-50),cvl=new Float32Array(NC*3),cg=new T.BufferGeometry();cg.setAttribute('position',new T.BufferAttribute(cp,3));
const clip=new T.Points(cg,new T.PointsMaterial({color:0x6f9a2c,size:.022,sizeAttenuation:true}));clip.frustumCulled=false;scene.add(clip);let ci=0;
function clippings(dt,rate){for(let k=0;k<rate;k++){const u=M.units[Math.random()*5|0],p=V(u.x+rnd(-.26,.26),.10,u.z+.1).applyMatrix4(M.root.matrixWorld),i=ci++%NC*3;cp[i]=p.x;cp[i+1]=p.y;cp[i+2]=p.z;cvl[i]=rnd(-.5,.5);cvl[i+1]=rnd(.5,1.5);cvl[i+2]=P.v+rnd(.1,1.4)}
  for(let i=0;i<NC*3;i+=3){if(cp[i+1]<-40)continue;cvl[i+1]-=7*dt;cp[i]+=cvl[i]*dt;cp[i+1]+=cvl[i+1]*dt;cp[i+2]+=cvl[i+2]*dt;if(cp[i+1]<height(cp[i],cp[i+2]))cp[i+1]=-50}cg.attributes.position.needsUpdate=true}

/* ---------- the perfect line, shown only in the final view ---------- */
const ideal=new T.Group();scene.add(ideal);function lines(){for(const o of [...ideal.children]){o.geometry.dispose();ideal.remove(o)}const m=ideal.userData.m||new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,depthWrite:false,fog:false,polygonOffset:true,polygonOffsetFactor:-3});ideal.userData.m=m;
  for(const s of[1,-1]){const P=[],w=.035,N=200;for(let i=0;i<N;i++){if(i%2)continue;const a=SPEC.frontReel+i/N*RUN,b=a+RUN/N,x=s*(SPEC.cut/2+.12);const f=(x,z)=>[x,height(x,z)+.03,z];const A=f(x-w,a),B=f(x+w,a),C=f(x-w,b),D=f(x+w,b);P.push(...A,...C,...B,...B,...C,...D)}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));ideal.add(new T.Mesh(g,m))}ideal.visible=false}

/* ---------- one run ---------- */
const P={};let mode='wait',clock=0,trace=[],endT=0,score=null,shown=0;
function reset(){endWin();Object.assign(P,{x:0,z:START,a:.030,v:0,steer:0,ang:0,rate:0,reel:0,rev:.12,t:0,fi:-1,ri:-1,kick:0});trace=[];score=null;pathD.fill(HF(0));pathT.needsUpdate=true;U.uCut.value.set(-9,-9,-9,-9);ideal.visible=false;ideal.userData.m.opacity=0;cp.fill(-50);inp.key=0;firstCam=true}
const inp={keys:false,pad:0,key:0,held:0,dir:0,L:0,R:0,pid:null};
const idx=z=>(z-Z0)/ZL*NP-.5;
function lay(ch,x,z,last){const i=Math.min(NP-1,Math.floor(idx(z))+1);const A=ch?raw.r:raw.f;if(last<0){for(let k=0;k<NP;k++){A[k]=x;pathD[k*4+ch]=HF(x)}pathT.needsUpdate=true;return i}
  if(i>last){const a=A[last];for(let k=last+1;k<=i;k++){A[k]=a+(x-a)*(k-last)/(i-last)}for(let k=last;k<NP;k++){if(k>i)A[k]=x;pathD[k*4+ch]=HF(A[k])}pathT.needsUpdate=true}return Math.max(i,last)}
const N3=(t,o)=>Math.sin(t*2.1+o)+Math.sin(t*3.7+o*2.3)*.6+Math.sin(t*.9+o*.7)*.8;
function drive(dt){
  P.t+=dt;const going=mode==='mow'&&P.t>1.1,done=mode==='end';
  const want=going?H.speed:0;P.v+=(want-P.v)*ease(done?1.6:1.5,dt);if(done&&P.v<.02)P.v=0;
  P.rev+=((mode==='mow'?1:done?.12:.12)-P.rev)*ease(2.2,dt);P.reel+=((mode==='mow'&&P.t>.5?1:0)-P.reel)*ease(3,dt);
  const kt=(inp.R?1:0)-(inp.L?1:0);if(kt)inp.keys=true;else if(inp.pid!==null)inp.keys=false;const soft=inp.keys?FEEL.keyEase:1;inp.held=kt&&kt===inp.dir?inp.held+dt:0;inp.dir=kt;const kw=kt*(FEEL.keyTap+(FEEL.keyHold-FEEL.keyTap)*smooth(.3,FEEL.keyTime,inp.held));inp.key+=clamp(kw-inp.key,-dt*5,dt*5);
  const s=mode==='mow'?clamp(inp.pad+inp.key,-1,1):0,cmd=Math.sign(s)*Math.pow(Math.abs(s),FEEL.expo)*FEEL.maxSteer;
  P.steer+=(cmd-P.steer)*ease(1/FEEL.lag,dt);
  const tl=tilt(P.z),want2=-P.v*Math.tan(P.steer)/SPEC.wheelbase;P.rate+=(want2-P.rate)*ease(1/FEEL.settle,dt);
  if(mode==='mow')P.a+=(P.rate-tl*H.pull*soft*P.v/H.speed+N3(P.t,2)*FEEL.bump*soft*P.v/H.speed)*dt;else P.a+=P.rate*dt;P.a=clamp(P.a,-.8,.8);
  P.x+=(Math.sin(P.a)*P.v-tl*H.creep*soft*P.v/H.speed)*dt;P.z+=Math.cos(P.a)*P.v*dt;P.x=clamp(P.x,-16,16);
  if(mode==='mow'){const sn=Math.sin(P.a),cs=Math.cos(P.a),fx=P.x+sn*SPEC.frontReel,fz=P.z+cs*SPEC.frontReel,rx=P.x+sn*SPEC.rearReel,rz=P.z+cs*SPEC.rearReel,c=U.uCut.value;
    if(c.x<-8){c.x=c.y=fz;c.z=c.w=rz}
    P.fi=lay(0,fx,fz,P.fi);P.ri=lay(1,rx,rz,P.ri);c.y=Math.max(c.y,fz);c.w=Math.max(c.w,rz);
    const k=trace.length;if(!k||fz-trace[k-1][1]>.2)trace.push([fx,fz]);
    if(P.z>=RUN){mode='end';endT=0;score=judge(trace);if(score.pts>(S.bests[S.hole]||0)){S.bests[S.hole]=score.pts;save();showHoles()}}}
}
/* Straightness: distance from the straight line between where you dropped the reels and the flag, plus how much the heading wanders. */
function judge(tr){const[x0,z0]=tr[0],m=(0-x0)/(AIM-z0),e=tr.map(([x,z])=>(x-(x0+m*(z-z0)))*Math.cos(Math.atan(m)));
  const rms=a=>Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length),h=[];for(let i=6;i<tr.length;i++)h.push(Math.atan2(e[i]-e[i-6],tr[i][1]-tr[i-6][1])*57.3);
  const drift=rms(e),wob=rms(h),worst=Math.max(...e.map(Math.abs));
  const lose=55*Math.pow(clamp((drift-.10*H.slack)/1.2,0,1),.75)+45*Math.pow(clamp((wob-1.05*H.slack)/4.5,0,1),.85);
  return{pts:curve(100-lose),drift:e.reduce((s,v)=>s+Math.abs(v),0)/e.length,worst,wob}}
const feet=m=>{const n=Math.round(m*39.37);return n<1?'under 1 in':n<12?n+' in':Math.floor(n/12)+' ft'+(n%12?' '+n%12+' in':'')};

function settle(dt){ // stand the machine on the ground under its wheels
  const sn=Math.sin(P.a),cs=Math.cos(P.a),W=SPEC.wheelbase,at=(l,z)=>height(P.x+cs*l+sn*z,P.z-sn*l+cs*z),f=(at(.9,0)+at(-.9,0))/2,r=(at(.6,-W)+at(-.6,-W))/2,ro=Math.atan2(at(.9,0)-at(-.9,0),1.8);
  const j=calm?0:.0012*P.rev;M.root.position.set(P.x,f+(calm?0:N3(P.t*3,1)*.0022*P.v/3.3),P.z);M.root.rotation.set(Math.atan2(r-f,W)+(calm?0:N3(P.t*2.4,4)*.0016*P.v/3.3),P.a,ro+(calm?0:N3(P.t*2.2,7)*.0022*P.v/3.3));
  M.body.position.set(rnd(-j,j),rnd(-j,j),0);const up=(1-smooth(0,.7,P.reel))*.12;for(const u of M.units)u.u.position.y=up+(calm?0:N3(P.t*2.6,u.x*5+u.z)*.004*P.v/3.3);
  M.tick(dt,P.v,P.reel,P.steer);M.root.updateMatrixWorld(true);arms()}

/* ---------- camera ---------- */
const eye=V(),look=V(),SPIN=calm?0:4.6;let camA=0,firstCam=true;
function camera(dt){
  const tall=innerWidth<innerHeight,e=V(),l=V();camA+=(P.a-camA)*ease(firstCam?1e9:4.5,dt);
  const sn=Math.sin(camA),cs=Math.cos(camA),gy=height(P.x,P.z),pov=mode==='mow'&&S.view===1;let k=9;
  bone.Head.scale.setScalar(pov?.001:1);
  if(mode==='wait'){const a=2.55+(calm?0:Math.sin(clock*.16)*.22),d=tall?6.6:5.6;e.set(P.x-Math.sin(a)*d,gy+1.75,P.z-.4-Math.cos(a)*d);l.set(P.x+(tall?0:-1.1),gy+(tall?.35:.75),P.z-.4)}
  else if(pov){e.set(0,2.02,-.30).applyMatrix4(M.root.matrixWorld);l.set(0,tall?1.02:1.22,6).applyMatrix4(M.root.matrixWorld);k=1e4}
  else if(mode==='mow'&&S.view===2){const d=tall?6.8:6;e.set(P.x+sn*d+cs*1.7,gy+1.9,P.z+cs*d-sn*1.7);l.set(P.x-sn*1.5,gy+(tall?.7:1.05),P.z-cs*1.5);k=14}
  else if(mode==='mow'){const b=tall?7.5:7.6,u=tall?3.75:3.35;e.set(P.x-sn*(b+.6),gy+u,P.z-cs*(b+.6));l.set(P.x+sn*12,gy+(tall?.45:.15)+(height(P.x+sn*12,P.z+cs*12)-gy)*.5,P.z+cs*12);k=P.t<1.4?3.2:14}
  else if(endT<SPIN){ // one lap around the machine
    const q=smooth(0,SPIN,endT),a=Math.PI+q*Math.PI*2,d=(tall?6.4:5.6)+Math.cos(q*6.283)*.9,h=2.15+Math.cos(q*6.283)*.75;
    e.set(P.x+Math.sin(P.a+a)*d,gy+h,P.z-.4+Math.cos(P.a+a)*d);l.set(P.x,gy+(tall?.95:1.05),P.z-.4);k=endT<.9?4:16}
  else{const t=endT-SPIN,q=smooth(0,3.1,t);e.set(0,height(0,0)+7.5,-13).lerp(V(P.x-sn*7,gy+3.5,P.z-cs*7),1-q);e.y+=Math.sin(q*Math.PI)*9;l.set(0,height(0,30),tall?17:26).lerp(V(P.x+sn*12,gy+.8,P.z+cs*12),1-q);k=t<1.2?5:20}
  if(firstCam){eye.copy(e);look.copy(l);firstCam=false}else{const f=ease(k,dt);eye.lerp(e,f);look.lerp(l,f)}cam.position.copy(eye);cam.up.set(0,1,0);if(pov)cam.up.transformDirection(M.root.matrixWorld);cam.lookAt(look);const fv=pov?(tall?76:58):(tall?58:44);if(cam.fov!==fv){cam.fov=fv;cam.updateProjectionMatrix()}
  const c=mode==='end'?eye:P,ahead=Q.patch*.32;U.uC.value.set(c.x+sn*ahead,c.z+cs*ahead);if(mode==='wait')U.uC.value.set(P.x,P.z);
  const s=2*EX/Q.shadow*6,tx=Math.round(P.x/s)*s,tz=Math.round((P.z-.4)/s)*s;sun.target.position.set(tx,gy,tz);sun.position.copy(SUN).multiplyScalar(30).add(sun.target.position)}

/* ---------- controls ---------- */
{const el=$('steer'),kn=el.firstElementChild;let x0=0,off=false;const set=v=>{inp.pad=clamp(v,-1,1);const b=el.getBoundingClientRect();kn.style.transform=`translateX(${inp.pad*(b.width/2-38)}px)`;el.setAttribute('aria-valuenow',Math.round(inp.pad*100))};
  const down=(t,rel)=>t.addEventListener('pointerdown',e=>{if(inp.pid!==null)return;e.preventDefault();inp.pid=e.pointerId;off=rel;x0=e.clientX;try{t.setPointerCapture(e.pointerId)}catch(_){}if(!rel)mv(e)});
  const mv=e=>{const b=el.getBoundingClientRect(),r=b.width/2-38;set(off?(e.clientX-x0)/r:(e.clientX-b.left-b.width/2)/r)};
  const up=e=>{if(e.pointerId!==inp.pid)return;inp.pid=null;set(0)};down(el,false);down(cv,true);
  for(const t of[el,cv]){t.addEventListener('pointermove',e=>{if(e.pointerId===inp.pid)mv(e)});for(const n of['pointerup','pointercancel','lostpointercapture'])t.addEventListener(n,up)}}
const KEY={ArrowLeft:'L',KeyA:'L',ArrowRight:'R',KeyD:'R'};
addEventListener('keydown',e=>{if(e.code==='Escape')$('shot').hidden=true;if(e.code==='Enter'&&!e.repeat&&!e.target.closest('button,a')&&$('shot').hidden){if(!$('start').hidden)go.click();else if(!$('end').hidden)$('re').click()}if(e.code==='KeyV'&&mode==='mow'&&!e.repeat)nextView();const k=KEY[e.code];if(k){e.preventDefault();inp[k]=1}});addEventListener('keyup',e=>{const k=KEY[e.code];if(k)inp[k]=0});
addEventListener('blur',()=>{inp.L=inp.R=0});addEventListener('contextmenu',e=>{if(e.target.id!=='pic')e.preventDefault()});
document.addEventListener('visibilitychange',()=>document.hidden?nap():wake());addEventListener('pointerup',wake);
const showSnd=()=>{$('snd').setAttribute('aria-label',S.snd?'Sound on':'Sound off');$('snd').classList.toggle('off',!S.snd);$('snd').setAttribute('aria-pressed',S.snd)};showSnd();$('snd').onclick=()=>{S.snd=!S.snd;save();showSnd();$('snd').blur()};
cv.addEventListener('click',()=>{if(mode!=='end')return;if(endT<SPIN)endT=SPIN;else if(!$('end').hidden)more(false)});
const showView=()=>{$('view-b').textContent='View: '+VIEWS[S.view]},nextView=()=>{S.view=(S.view+1)%3;save();showView();firstCam=true;if(mode==='mow')tip(S.view===2?'The flag is behind you. Trust your hands.':'',2.6)};if(!VIEWS[S.view])S.view=0;showView();$('view-b').onclick=()=>{nextView();$('view-b').blur()};
let tipT=0;const tip=(t,s=4)=>{const e=$('tip');if(t)e.textContent=t;e.style.opacity=t?1:0;tipT=t?clock+s:0};
function play(){reset();mode='mow';shown=0;$('start').hidden=$('end').hidden=true;$('hud').hidden=false;$('steer').hidden=false;tip('Line up on the flag');document.activeElement.blur()}
$('again').onclick=play;$('re').onclick=play;
function pick(k){S.hole=k;H=HOLES[k];RUN=H.run;AIM=RUN+21.4;ZL=RUN+16;GREEN=[0,AIM+2.5,12.5,10.5];SAND=H.sand;course();lines();reset();mode='wait';save();showHoles()}
function showHoles(){$('holes').innerHTML=Object.entries(HOLES).map(([k,h])=>`<button data-k="${k}" aria-pressed="${k===S.hole}"><b>${h.name}</b><span>${yards(h)} yards</span><span>${S.bests[k]?'Best '+(+S.bests[k]):'Not mowed yet'}</span></button>`).join('')}
$('holes').onclick=e=>{const b=e.target.closest('button');if(b&&b.dataset.k!==S.hole)pick(b.dataset.k)};
$('other').onclick=()=>{$('end').hidden=true;$('start').hidden=false;reset();mode='wait'};
const wide=matchMedia('(min-width:900px) and (min-height:560px)');
function more(on){$('end').classList.toggle('open',on||wide.matches);$('moreb').setAttribute('aria-expanded',on);$('moreb').firstElementChild.textContent=on?'Show my line':'More'}
wide.addEventListener('change',()=>more(false));$('moreb').onclick=()=>more(!$('end').classList.contains('open'));
{let y=null;$('end').addEventListener('pointerdown',e=>{y=e.clientY});addEventListener('pointerup',e=>{if(y!==null&&!wide.matches){const d=e.clientY-y;if(d<-28)more(true);else if(d>28)more(false)}y=null});addEventListener('pointercancel',()=>{y=null})} // swipe up, swipe down
function hud(){
  if(mode==='mow'&&inp.pid===null){const el=$('steer');el.firstElementChild.style.transform=`translateX(${inp.key*(el.clientWidth/2-38)}px)`}
  if(mode==='mow'){const n=clamp(Math.ceil((RUN-P.z)*1.0936),0,yards(H));if($('left').textContent!=n)$('left').textContent=n;if(tipT&&clock>tipT)tip('')}
  if(mode==='end'){if($('hud').hidden===false&&endT>.4)$('hud').hidden=true;const m=ideal.userData.m;const t=endT-SPIN;ideal.visible=t>2.6;m.opacity=smooth(2.7,3.8,t)*.75;
    if(t>3.1&&$('end').hidden){$('end').hidden=false;$('say').textContent='';$('facts').textContent='';$('best').textContent=`${H.name} hole, best ${S.bests[S.hole]||0}`;more(false)}
    if(t>3.1){const n=Math.round(score.pts*smooth(3.1,calm?3.11:4.4,t));$('pts').textContent=n;if(t>=4.4&&!shown){shown=1;if(score.pts>=LASER)win();else $('say').textContent=VERDICT.find(v=>score.pts>=v[0])[1];
      $('facts').innerHTML=`<span>Average drift <b>${feet(score.drift)}</b></span><span>Worst <b>${feet(score.worst)}</b></span><span>Wobble <b>${score.wob<1?'none to speak of':score.wob<1.8?'slight':score.wob<3?'noticeable':'heavy'}</b></span>`}}}}

/* ---------- you laid a laser ---------- */
const LASER=VERDICT[0][0],starSvg=(()=>{let s='';const p=i=>{const a=i*Math.PI/5-Math.PI/2,r=i%2?21:48;return (Math.cos(a)*r).toFixed(1)+','+(Math.sin(a)*r).toFixed(1)};for(let i=0;i<10;i++)s+=`<path d="M0,0L${p(i)}L${p(i+1)}Z" fill="${['#ffe58a','#d99a1c'][i%2]}"/>`;return s+`<path d="M${[...Array(10).keys()].map(p).join('L')}Z" fill="none" stroke="#fff3c0" stroke-width="1.6" stroke-linejoin="round"/>`})();
$('star').innerHTML=$('gold').innerHTML=starSvg;
// a real beam shoots down the stripe to the flag
const beam=new T.Group();beam.visible=false;scene.add(beam);
const BN=160;for(const[w,c,o]of[[.07,0xffffff,1],[.24,0xff2a38,.6],[.62,0xff1020,.25]]){const g=new T.BufferGeometry(),I=[];g.setAttribute('position',new T.BufferAttribute(new Float32Array((BN+1)*6),3));for(let k=0;k<BN;k++){const a=k*2;I.push(a,a+2,a+1,a+1,a+2,a+3)}g.setIndex(I);const m=new T.Mesh(g,new T.MeshBasicMaterial({color:c,transparent:true,opacity:o,depthWrite:false,fog:false,toneMapped:false,side:T.DoubleSide,blending:o<1?T.AdditiveBlending:T.NormalBlending}));m.frustumCulled=false;m.renderOrder=o<1?1:2;m.userData={w,o};beam.add(m)}
function layBeam(){const[x0,z0]=trace[0];for(const m of beam.children){const p=m.geometry.attributes.position,w=m.userData.w;for(let k=0;k<=BN;k++){const t=k/BN,z=z0+(AIM-z0)*t,x=x0*(1-t);for(const s of[0,1]){const X=x+(s?w:-w);p.setXYZ(k*2+s,X,height(X,z)+.10,z)}}p.needsUpdate=true}}
const showBeam=f=>{for(const m of beam.children)m.geometry.setDrawRange(0,Math.floor(clamp(f,0,1)*BN)*6)};
let winT=-1;
function win(){winT=endT;const w=$('win');$('bits').innerHTML=calm?'':Array.from({length:phone?34:54},(_,i)=>{const a=rnd(6.283),d=rnd(28,75);return`<i style="--x:${(Math.cos(a)*d).toFixed(0)}vmin;--y:${(Math.sin(a)*d+18).toFixed(0)}vmin;--r:${rnd(-900,900)|0}deg;animation-delay:${rnd(.05,.45).toFixed(2)}s;background:${['#ffd45e','#c4a44a','#fff3c0','#c41e2a','#6f9a2c'][i%5]}"></i>`}).join('');
  w.classList.remove('out');w.hidden=false;{const b=$('star').getBoundingClientRect();w.style.setProperty('--cy',b.top+b.height/2+'px')}fanfare();try{navigator.vibrate&&navigator.vibrate([40,60,120])}catch(e){}
  layBeam();showBeam(0);beam.visible=true}
function endWin(){winT=-1;beam.visible=false;$('win').hidden=true;$('gold').setAttribute('hidden','')}
function celebrate(){if(winT<0)return;const t=endT-winT;showBeam(smooth(.85,1.35,t));if(!calm)for(const m of beam.children)if(m.userData.o<1)m.material.opacity=m.userData.o*(1+.22*Math.sin(clock*38));
  if(t>3.6&&!$('win').classList.contains('out')){$('win').classList.add('out');$('say').textContent=VERDICT[0][1];$('gold').removeAttribute('hidden')}if(t>4.1)$('win').hidden=true}

/* ---------- the score card people can share ---------- */
const CARD_URL='allianceturfproducts.com/mow';
const logoImg=new Image();logoImg.src='assets/atp-logo.svg';let card=null,cardUrl='';
async function makeCard(){
  await Promise.all([logoImg.decode().catch(()=>{}),document.fonts?document.fonts.load('600 100px Oswald').catch(()=>{}):0]);
  const W=1080,HT=1350,c=document.createElement('canvas');c.width=W;c.height=HT;const x=c.getContext('2d'),gy=height(P.x,P.z),laser=score.pts>=LASER;
  // photograph the machine from the front with its stripe running away behind it
  const keep={v:ideal.visible,b:beam.visible,h:bone.Head.scale.x};ideal.visible=false;bone.Head.scale.setScalar(1);
  if(laser){beam.visible=true;showBeam((P.z-2-trace[0][1])/(AIM-trace[0][1]))}
  R.setPixelRatio(1);R.setSize(W,HT,false);cam.aspect=W/HT;cam.fov=46;cam.up.set(0,1,0);cam.position.set(P.x+2.5,gy+3.0,P.z+6.6);cam.lookAt(P.x-.25,gy+.62,P.z-2.4);cam.updateProjectionMatrix();
  U.uC.value.set(P.x,P.z);sun.target.position.set(P.x,gy,P.z-.4);sun.position.copy(SUN).multiplyScalar(30).add(sun.target.position);R.render(scene,cam);x.drawImage(cv,0,0,W,HT);
  ideal.visible=keep.v;beam.visible=keep.b;if(laser)showBeam(1);bone.Head.scale.setScalar(keep.h);R.setPixelRatio(ratio);size();cam.position.copy(eye);cam.lookAt(look);R.render(scene,cam);
  let q=x.createLinearGradient(0,0,0,330);q.addColorStop(0,'rgba(12,12,10,.86)');q.addColorStop(1,'rgba(12,12,10,0)');x.fillStyle=q;x.fillRect(0,0,W,330);
  q=x.createLinearGradient(0,HT-620,0,HT);q.addColorStop(0,'rgba(12,12,10,0)');q.addColorStop(.42,'rgba(12,12,10,.86)');q.addColorStop(1,'rgba(12,12,10,.96)');x.fillStyle=q;x.fillRect(0,HT-620,W,620);
  if(logoImg.naturalWidth)x.drawImage(logoImg,60,54,400,400*88.01/293.96);
  const F=(s,w=600)=>`${w} ${s}px Oswald,"Arial Narrow",sans-serif`,D=(s,w=500)=>`${w} ${s}px "DM Sans",system-ui,sans-serif`;x.textBaseline='alphabetic';x.fillStyle='#fff';
  x.font=F(290);const n=String(score.pts);x.fillText(n,52,HT-250);const nw=x.measureText(n).width+52;
  x.font=D(40);x.fillStyle='#f5f3f0';x.fillText('out of 100',nw+34,HT-318);x.font=D(40,700);x.fillText(`${H.name} hole, ${yards(H)} yards`,nw+34,HT-262);
  if(laser){const s=['#ffe58a','#d99a1c'],cx=W-165,cy=HT-420,k=i=>{const a=i*Math.PI/5-Math.PI/2,r=i%2?52:118;return[cx+Math.cos(a)*r,cy+Math.sin(a)*r]};x.save();x.shadowColor='rgba(0,0,0,.5)';x.shadowBlur=24;x.beginPath();for(let i=0;i<10;i++)x.lineTo(...k(i));x.closePath();x.fillStyle=s[1];x.fill();x.restore();for(let i=0;i<10;i++){x.beginPath();x.moveTo(cx,cy);x.lineTo(...k(i));x.lineTo(...k(i+1));x.closePath();x.fillStyle=s[i%2];x.fill()}}
  const say=VERDICT.find(v=>score.pts>=v[0])[1].toUpperCase();let fs=104;do{x.font=F(fs);fs-=4}while(x.measureText(say).width>W-116);x.fillStyle=laser?'#ffd45e':'#fff';x.fillText(say,58,HT-118);
  x.fillStyle='#c41e2a';x.fillRect(58,HT-92,W-116,5);x.font=D(34);x.fillStyle='#f5f3f0';x.fillText('Can you mow a straighter line?',58,HT-38);x.font=D(34,700);x.textAlign='right';x.fillText(CARD_URL,W-58,HT-38);
  return new Promise(r=>c.toBlob(r,'image/jpeg',.9))}
let dl=null;const inClaude=!!self.claude;if(inClaude&&self.claude.use)self.claude.use('downloads').then(d=>{dl=d;if(d&&card)$('save').hidden=false}).catch(()=>{});
const cardFile=()=>new File([card],'mowing-score.jpg',{type:'image/jpeg'}),hush=t=>$('note').textContent=t;
$('share').onclick=async()=>{if(winT>=0){$('win').hidden=true;$('say').textContent=VERDICT[0][1];$('gold').removeAttribute('hidden')}$('share').disabled=true;try{card=await makeCard();if(cardUrl)URL.revokeObjectURL(cardUrl);cardUrl=URL.createObjectURL(card);$('pic').src=cardUrl;
  let can=false;try{can=!inClaude&&!!navigator.canShare&&navigator.canShare({files:[cardFile()]})}catch(e){}$('send').hidden=!can;$('save').hidden=inClaude?!dl:can&&phone;hush($('send').hidden&&$('save').hidden?'Press and hold the picture to save it.':'');$('shot').hidden=false}catch(e){console.error(e)}$('share').disabled=false};
$('send').onclick=()=>navigator.share({files:[cardFile()],title:'Mow a straight line',text:`I scored ${score.pts} out of 100 mowing a straight line. Can you beat it?`}).catch(e=>{if(e.name!=='AbortError')hush('Sharing did not work. Press and hold the picture instead.')});
$('save').onclick=async()=>{if(inClaude){try{await dl.save({filename:'mowing-score.jpg',data:card});hush('Saved.')}catch(e){hush('Not saved.')}}else{const a=document.createElement('a');a.href=cardUrl;a.download='mowing-score.jpg';document.body.append(a);a.click();a.remove()}};
const shut=()=>{$('shot').hidden=true};$('shut').onclick=shut;$('shot').onclick=e=>{if(e.target===$('shot'))shut()};

/* ---------- every frame ---------- */
let acc=0;function step(dt){clock+=dt;U.uT.value=clock;acc+=dt;while(acc>=1/120){drive(1/120);acc-=1/120}if(mode==='end')endT+=dt;settle(dt);clippings(dt,mode==='mow'&&P.v>1?(phone?2:4):0);camera(dt);hud();celebrate();sound({on:S.snd&&mode!=='wait'&&!(mode==='end'&&endT>18),rev:P.rev,reel:P.reel*(P.v>.5?1:.6),load:Math.abs(tilt(P.z))*4})}
const LOW=phone?1.1:.8;let last=0,slow=0,cnt=0;
function frame(now){requestAnimationFrame(frame);const d=(now-last)/1000||0;last=now;step(Math.min(.05,d));R.render(scene,cam);if(d<.5){slow+=d;if(++cnt===60){if(slow/60>.042&&ratio>LOW){ratio=Math.max(LOW,ratio*.85);R.setPixelRatio(ratio);size()}slow=cnt=0}}}
addEventListener('resize',size);size();pick(S.hole);
if(self.__test)self.__g={step,drive,judge,render:()=>R.render(scene,cam),R,scene,cam,P,M,inp,FEEL,S,play,pick,win,makeCard,get mode(){return mode},get score(){return score},tilt,setCam(e,l){cam.position.set(...e);cam.lookAt(...l)},bone};
else requestAnimationFrame(frame);
return play;
}
const boot=d=>{if(d&&d.bests){Object.assign(S,{curve:0},d);migrate();if(!HOLES[S.hole])S.hole='easy'}build().then(play=>{$('bar').hidden=true;go.disabled=false;go.textContent='Start mowing';go.onclick=()=>{makeAudio();wake();play()}}).catch(e=>{console.error(e);go.textContent='Could not load. Please reopen.'})};
const hot=self.claude&&self.claude.hot;if(hot&&hot.snapshot)hot.snapshot(()=>S);if(hot&&hot.ready)hot.ready(boot);else boot(hot&&hot.data);
