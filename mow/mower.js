// Baroness LM551 fairway mower, modeled by hand from product photos and published sizes.
// Meters. Origin: on the ground under the front axle. +z is forward, +x is the driver's left.
import * as T from 'three';
import {mergeGeometries,toCreasedNormals} from 'three/addons/utils/BufferGeometryUtils.js';

export const SPEC={wheelbase:1.58,cut:2.54,unit:.56,frontReel:.72,rearReel:-.9,frontX:[0,.99,-.99],rearX:[.495,-.495],frontR:.337,rearR:.254};
const V=(x,y,z)=>new T.Vector3(x,y,z);

function canvasTex(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);t.anisotropy=8;return t}

export function makeMower(){
  const root=new T.Group(),spin=[],units=[],steer=[],wheels=[];
  const red=new T.MeshPhysicalMaterial({color:0xad0a11,roughness:.36,clearcoat:1,clearcoatRoughness:.12,envMapIntensity:1.1});
  const redU=new T.MeshStandardMaterial({color:0xa30c12,roughness:.42,envMapIntensity:1.1});
  const black=new T.MeshStandardMaterial({color:0x17191b,roughness:.42,metalness:.35});
  const gray=new T.MeshStandardMaterial({color:0x33363a,roughness:.62});
  const dark=new T.MeshStandardMaterial({color:0x24272a,roughness:.5,metalness:.2});
  const seatM=new T.MeshStandardMaterial({color:0x141516,roughness:.55});
  const steel=new T.MeshStandardMaterial({color:0xc4c8ca,roughness:.3,metalness:.9});
  const hoseM=new T.MeshStandardMaterial({color:0x0d0e0f,roughness:.6});
  const smoke=new T.MeshStandardMaterial({color:0x202428,roughness:.2,transparent:true,opacity:.72,side:T.DoubleSide});
  const rubberBump=canvasTex(512,256,(g,w,h)=>{g.fillStyle='#fff';g.fillRect(0,0,w,h);g.strokeStyle='#000';g.lineWidth=7;for(let x=-40;x<w+40;x+=32){g.beginPath();for(let i=0;i<=8;i++)g.lineTo(x+(i%2?15:0),i*h/8);g.stroke()}});
  rubberBump.wrapS=T.RepeatWrapping;
  const tread=new T.MeshStandardMaterial({color:0x1b1c1d,roughness:.92,bumpMap:rubberBump,bumpScale:5,map:null}),wall=new T.MeshStandardMaterial({color:0x1a1b1c,roughness:.85});

  // parts are collected per material, then merged into one mesh each
  const bins=new Map();
  const put=(parent,mat,g,p,r)=>{if(g.index)g=g.toNonIndexed();for(const k of Object.keys(g.attributes))if(!['position','normal','uv'].includes(k))g.deleteAttribute(k);
    const m=new T.Matrix4();if(p||r)m.compose(p||V(0,0,0),r?new T.Quaternion().setFromEuler(r):new T.Quaternion(),V(1,1,1));g.applyMatrix4(m);
    if(!bins.has(parent))bins.set(parent,new Map());const b=bins.get(parent);if(!b.has(mat))b.set(mat,[]);b.get(mat).push(g)};
  const box=(w,h,d)=>new T.BoxGeometry(w,h,d),cyl=(r,l,s=16,r2=r)=>new T.CylinderGeometry(r,r2,l,s);
  const E=(x,y,z)=>new T.Euler(x,y,z),HZ=E(0,0,Math.PI/2);
  const pipe=(pts,r,seg=24,rs=8,curve=true)=>{const v=pts.map(p=>V(...p));let c;if(curve)c=new T.CatmullRomCurve3(v,false,'centripetal');else{c=new T.CurvePath();for(let i=1;i<v.length;i++)c.add(new T.LineCurve3(v[i-1],v[i]))}return new T.TubeGeometry(c,seg,r,rs)};
  // rounded slab: extruded rounded rectangle
  const slab=(w,h,d,r=.03,b=.012)=>{const s=new T.Shape(),x=w/2-b,y=d/2-b,q=Math.min(r,x,y);s.moveTo(-x+q,-y);s.lineTo(x-q,-y);s.quadraticCurveTo(x,-y,x,-y+q);s.lineTo(x,y-q);s.quadraticCurveTo(x,y,x-q,y);s.lineTo(-x+q,y);s.quadraticCurveTo(-x,y,-x,y-q);s.lineTo(-x,-y+q);s.quadraticCurveTo(-x,-y,-x+q,-y);
    const g=new T.ExtrudeGeometry(s,{depth:h-2*b,bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:3,curveSegments:6});g.translate(0,0,-(h-2*b)/2);g.rotateX(-Math.PI/2);return g};
  // loft through mirrored half sections, flat faceted like the pressed hood
  const loft=(secs,caps=true)=>{const P=[],ring=secs.map(([z,h])=>[...h.map(([x,y])=>[x,y,z]),...h.slice().reverse().map(([x,y])=>[-x,y,z])]);
    const tri=(a,b,c)=>P.push(...a,...b,...c),n=ring[0].length;
    for(let i=0;i<ring.length-1;i++)for(let j=0;j<n;j++){const k=(j+1)%n,a=ring[i][j],b=ring[i][k],c=ring[i+1][j],d=ring[i+1][k];tri(a,b,c);tri(b,d,c)}
    if(caps)for(const[i,f]of[[0,0],[ring.length-1,1]]){const r=ring[i];for(let j=1;j<n-1;j++)f?tri(r[0],r[j],r[j+1]):tri(r[0],r[j+1],r[j])}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(P.length/3*2),2));return toCreasedNormals(g,.42)};

  /* body */
  const B=new T.Group();root.add(B);
  // hood: sections run back to front so that faces point outward
  put(B,red,loft([
    [-1.76,[[.40,.84],[.42,1.10],[.415,1.36],[.33,1.405]]],
    [-1.70,[[.43,.82],[.455,1.10],[.445,1.375],[.35,1.43]]],
    [-1.25,[[.435,.82],[.475,1.24],[.44,1.45],[.35,1.505]]],
    [-.92,[[.435,.82],[.49,1.02],[.43,1.475],[.34,1.54]]],
    [-.76,[[.42,.82],[.46,1.00],[.40,1.45],[.31,1.52]]],
    [-.70,[[.37,.83],[.40,1.00],[.35,1.38],[.27,1.44]]]]));
  // lip of the hood over the radiator housing
  put(B,red,loft([[-1.88,[[.36,1.365],[.365,1.38],[.34,1.395],[.2,1.40]]],[-1.72,[[.44,1.36],[.45,1.385],[.36,1.435],[.2,1.45]]]]));
  put(B,dark,loft([[-1.95,[[.36,.74],[.37,.9],[.34,1.2],[.31,1.33]]],[-1.84,[[.43,.72],[.44,.9],[.40,1.3],[.36,1.37]]],[-1.72,[[.44,.72],[.445,.9],[.44,1.3],[.40,1.37]]]]));
  const grille=canvasTex(256,256,(g,w,h)=>{g.fillStyle='#1d2022';g.fillRect(0,0,w,h);g.fillStyle='#050606';for(let y=6;y<h;y+=10)for(let x=(y/10|0)%2*5+4;x<w;x+=10){g.beginPath();g.arc(x,y,3.3,0,7);g.fill()}});grille.colorSpace=T.SRGBColorSpace;
  put(B,new T.MeshStandardMaterial({map:grille,roughness:.6}),new T.PlaneGeometry(.52,.44),V(0,1.02,-1.955),E(.09,Math.PI,0));
  for(const s of[1,-1])for(const y of[.86,1.22])put(B,steel,box(.012,.07,.05),V(s*.446,y,-1.76));
  // frame rails and rear bumper loop
  for(const s of[1,-1])put(B,black,box(.09,.10,2.25),V(s*.30,.75,-.80));
  put(B,black,box(.7,.07,.12),V(0,.75,.25));put(B,black,box(.86,.06,.07),V(0,.74,-.71));
  put(B,black,pipe([[.38,.72,-1.75],[.40,.72,-2.02],[.2,.72,-2.08],[-.2,.72,-2.08],[-.40,.72,-2.02],[-.38,.72,-1.75]],.016,40));
  for(const q of[0,1,2])put(B,hoseM,pipe([[.34-q*.05,.62,-1.45],[.42-q*.04,.60-q*.03,-1.95],[.12,.56-q*.03,-2.2+q*.03],[-.25,.57-q*.03,-2.12+q*.02],[-.34,.6,-1.5]],.014,36,6));
  // engine and hydraulics seen below the hood
  put(B,black,box(.5,.24,.8),V(0,.62,-1.28));put(B,dark,cyl(.09,.5),V(0,.47,-1.0),HZ);put(B,black,box(.55,.16,.4),V(0,.55,-.2));put(B,black,cyl(.055,1.5),V(0,.337,0),HZ);put(B,black,cyl(.045,1.0),V(0,.27,-1.58),HZ);
  put(B,black,box(.62,.26,.5),V(0,.60,.24));put(B,dark,box(.34,.12,.12),V(0,.52,.52));put(B,steel,cyl(.02,.3,8),V(.2,.60,.52),HZ);
  // deck
  put(B,black,box(.98,.035,.78),V(0,.80,.26));put(B,red,slab(.80,.17,.56,.05),V(0,.915,-.42));
  // fenders with their soft crown
  for(const s of[1,-1]){const f=slab(.50,.20,.74,.13,.05);const p=f.attributes.position;for(let i=0;i<p.count;i++){const y=p.getY(i),x=p.getX(i)*s;if(y>0)p.setY(i,y+.05-.22*Math.max(0,x)*(1)-Math.abs(p.getZ(i))*.09)}put(B,gray,toCreasedNormals(f,.7),V(s*.72,.86,.0))}
  put(B,black,cyl(.045,.03),V(-.66,1.0,-.12));
  // steering cowl, badge, column
  put(B,red,loft([[.33,[[.17,.86],[.165,1.05],[.13,1.235],[.08,1.25]]],[.45,[[.18,.86],[.17,1.04],[.13,1.20],[.08,1.22]]],[.66,[[.16,.86],[.15,.93],[.12,1.0],[.07,1.01]]],[.69,[[.14,.86],[.13,.91],[.1,.96],[.06,.965]]]]));
  const badge=canvasTex(256,80,(g,w,h)=>{g.clearRect(0,0,w,h);g.fillStyle='#111';g.beginPath();g.ellipse(w/2,h/2,w/2-3,h/2-3,0,0,7);g.fill();g.fillStyle='#fff';g.font='700 36px "DM Sans",Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('BARONESS',w/2,h/2+2,w-44)});badge.colorSpace=T.SRGBColorSpace;
  put(B,new T.MeshStandardMaterial({map:badge,transparent:true,roughness:.4}),new T.PlaneGeometry(.13,.04),V(0,1.075,.597),E(-.80,0,0));
  put(B,steel,pipe([[0,1.18,.38],[0,1.58,.165]],.018,2,10,false));
  // twin smoked guard windows in their tube frame
  for(const s of[1,-1]){const o=[[s*.06,.80],[s*.17,.88],[s*.42,.88],[s*.50,.79],[s*.42,.68],[s*.14,.68]],w=new T.Shape(o.map(p=>new T.Vector2(...p)));put(B,smoke,new T.ShapeGeometry(w),V(0,0,.76),E(.0,0,0));
    put(B,black,pipe([...o,o[0]].map(p=>[p[0],p[1],.762]),.011,60,6,false));put(B,black,pipe([[0,.90,.75],[s*.42,.90,.75],[s*.72,.60,.70]],.017,20,8,false));put(B,black,cyl(.045,.12),V(s*.72,.60,.70),HZ);put(B,new T.MeshStandardMaterial({color:0xe8b400,roughness:.5}),cyl(.012,.07),V(s*.60,.80,.40))}
  // roll bar: square section posts that curve forward into the roof beam
  const bar=pts=>{const v=pts.map(p=>V(...p)),c=new T.CatmullRomCurve3(v,false,'centripetal'),P=[],N=40;let prev;for(let i=0;i<=N;i++){const p=c.getPoint(i/N),t=c.getTangent(i/N),side=V(1,0,0),up=V(0,0,0).crossVectors(t,side).normalize(),q=[[1,1],[1,-1],[-1,-1],[-1,1]].map(([a,b])=>p.clone().addScaledVector(side,a*.030).addScaledVector(up,b*.036));if(prev)for(let k=0;k<4;k++){const a=prev[k],b=prev[(k+1)%4],e=q[k],d=q[(k+1)%4];for(const w of[a,e,b,b,e,d])P.push(w.x,w.y,w.z)}prev=q}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(P.length/3*2),2));g.computeVertexNormals();return g};
  black.side=T.DoubleSide;
  for(const s of[1,-1]){put(B,black,bar([[s*.43,.74,-.69],[s*.43,1.2,-.69],[s*.39,1.8,-.71],[s*.385,2.08,-.70],[s*.385,2.25,-.62],[s*.385,2.335,-.44],[s*.385,2.35,-.2],[s*.385,2.345,-.05]]));
    put(B,black,pipe([[s*.385,2.31,-.17],[s*.385,2.16,-.2],[s*.385,1.92,-.40],[s*.39,1.85,-.52],[s*.39,1.84,-.68]],.012,24,6))}
  put(B,black,box(.86,.075,.07),V(0,2.345,-.06));
  // mesh screen
  const net=canvasTex(512,256,(g,w,h)=>{g.clearRect(0,0,w,h);g.strokeStyle='#0c0d0e';g.lineWidth=2.6;for(let i=0;i<=40;i++){const x=i/40*w;g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke()}for(let i=0;i<=18;i++){const y=i/18*h;g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke()}});net.colorSpace=T.SRGBColorSpace;
  put(B,new T.MeshStandardMaterial({map:net,transparent:true,side:T.DoubleSide,roughness:.7,depthWrite:false}),new T.PlaneGeometry(1.22,.54),V(0,1.92,-.80));
  {const x=.61,y0=1.65,y1=2.19,r=.04,z=-.80;put(B,black,pipe([[-x+r,y0,z],[x-r,y0,z],[x,y0+r,z],[x,y1-r,z],[x-r,y1,z],[-x+r,y1,z],[-x,y1-r,z],[-x,y0+r,z],[-x+r,y0,z]],.013,90,6,false));for(const s of[1,-1])put(B,black,pipe([[s*.37,y0,z],[s*.37,y1,z]],.010,2,6,false))}
  // suspension seat
  for(let i=0;i<5;i++)put(B,seatM,slab(.34-(i%2)*.03,.034,.32-(i%2)*.03,.04),V(0,1.02+i*.032,-.33));
  put(B,seatM,slab(.50,.11,.50,.10,.035),V(0,1.225,-.29));put(B,seatM,slab(.46,.10,.52,.12,.035),V(0,1.50,-.575),E(Math.PI/2-.16,0,0));put(B,seatM,slab(.28,.08,.17,.06,.03),V(0,1.80,-.63),E(Math.PI/2-.16,0,0));
  put(B,seatM,slab(.07,.06,.34,.03,.02),V(.30,1.43,-.33));
  // control console on the driver's right
  put(B,dark,loft([[-.48,[[.07,1.30],[.075,1.36],[.07,1.42],[.05,1.44]]],[-.2,[[.075,1.24],[.085,1.34],[.08,1.43],[.05,1.45]]],[.0,[[.06,1.33],[.075,1.38],[.07,1.42],[.05,1.435]]]]),V(-.36,0,0));
  put(B,steel,pipe([[-.36,1.43,-.05],[-.36,1.53,-.02]],.006,2,6,false));put(B,redU,new T.SphereGeometry(.02,12,8),V(-.36,1.54,-.018));put(B,black,pipe([[-.36,1.43,-.3],[-.36,1.52,-.31]],.007,2,6,false));

  /* steering wheel */
  const sw=new T.Group();sw.position.set(0,1.60,.155);sw.rotation.x=-(Math.PI/2-.49)+Math.PI/2;root.add(sw); // local y runs up the column
  const swi=new T.Group();sw.rotation.x=-.49;sw.add(swi);
  put(swi,seatM,new T.TorusGeometry(.185,.015,10,40).rotateX(Math.PI/2));for(const a of[0,2.09,4.19]){const q=a+Math.PI/2;put(swi,seatM,pipe([[0,-.02,0],[Math.cos(q)*.18,0,Math.sin(q)*.18]],.011,2,6,false))}put(swi,seatM,cyl(.04,.04),V(0,-.01,0));

  /* wheels */
  const wheel=(x,z,r,w,front)=>{const hub=new T.Group();hub.position.set(x,r,z);root.add(hub);const o=new T.Group();hub.add(o);const s=Math.sign(x),rim=front?.165:.135;
    const pr=[[rim,-w*.42],[r*.80,-w*.5],[r*.93,-w*.485],[r*.985,-w*.42]].map(p=>new T.Vector2(...p)),a=new T.LatheGeometry(pr,48),b=new T.LatheGeometry(pr.map(p=>new T.Vector2(p.x,-p.y)).reverse(),48);
    put(o,wall,a,null,HZ);put(o,wall,b,null,HZ);const t=new T.LatheGeometry([[r*.985,-w*.42],[r,-w*.3],[r,w*.3],[r*.985,w*.42]].map(p=>new T.Vector2(...p)),64),u=t.attributes.uv;for(let i=0;i<u.count;i++)u.setX(i,u.getX(i)*(front?3:2.4));put(o,tread,t,null,HZ);
    put(o,black,cyl(rim+.004,w*.7,32),null,HZ);put(o,dark,cyl(rim*.72,.02,24),V(s*w*.36,0,0),HZ);put(o,steel,cyl(.03,.03,12),V(s*w*.38,0,0),HZ);for(let i=0;i<5;i++){const q=i/5*6.283;put(o,steel,cyl(.010,.02,6),V(s*w*.375,Math.cos(q)*rim*.5,Math.sin(q)*rim*.5),HZ)}
    wheels.push({o,r});if(!front)steer.push(hub)};
  for(const s of[1,-1]){wheel(s*.90,0,SPEC.frontR,.34,true);wheel(s*.60,-SPEC.wheelbase,SPEC.rearR,.29,false)}

  /* five cutting units */
  const blades=(()=>{const P=[],n=9,w=.54,S=14;for(let b=0;b<n;b++)for(let i=0;i<S;i++){const f=k=>{const a=b/n*6.283+k/S*1.0,c=Math.cos(a),s=Math.sin(a),x=(k/S-.5)*w;return[[x,c*.036,s*.036],[x,c*.080,s*.080]]},[a,c]=f(i),[d,e]=f(i+1);P.push(...a,...c,...d,...c,...e,...d)}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.computeVertexNormals();return g})();
  const bladeM=new T.MeshStandardMaterial({color:0x9a2a26,roughness:.4,metalness:.5,side:T.DoubleSide});
  const roller=(()=>{const p=[];for(let i=0;i<=44;i++){const y=(i/44-.5)*.56,r=i%2?.036:.028;p.push(new T.Vector2(r,y-.004),new T.Vector2(r,y+.004))}return new T.LatheGeometry(p,14)})();
  const unit=(x,z,front)=>{const u=new T.Group();u.position.set(x,0,z);root.add(u);units.push({u,x,z,front});const so=x<-.01||(!front&&x<0)?-1:1;
    for(const s of[1,-1]){const h=new T.Shape([[-.17,.05],[-.15,.17],[-.02,.235],[.10,.215],[.17,.10],[.13,.045],[0,.03]].map(p=>new T.Vector2(...p)));const g=new T.ExtrudeGeometry(h,{depth:.018,bevelEnabled:false});g.rotateY(-Math.PI/2);put(u,redU,g,V(s*.295+.009,0,0));put(u,steel,cyl(.007,.20,6),V(s*.315,.15,.15));put(u,steel,box(.02,.08,.05),V(s*.312,.09,-.13))}
    put(u,redU,box(.58,.024,.13),V(0,.225,-.02),E(.14,0,0));put(u,redU,box(.58,.10,.014),V(0,.17,-.15),E(-.22,0,0));put(u,redU,cyl(.024,.58,12),V(0,.255,.05),HZ);put(u,redU,cyl(.028,.10,12),V(0,.29,.05));
    put(u,steel,cyl(.011,.60,8),V(0,.105,.165),HZ);put(u,steel,box(.56,.018,.05),V(0,.04,-.05));
    put(u,black,roller.clone(),V(0,.037,.185),HZ);put(u,steel,cyl(.032,.56,16),V(0,.033,-.165),HZ);
    put(u,steel,cyl(.055,.10,14),V(so*.36,.13,0),HZ);put(u,steel,box(.07,.09,.09),V(so*.41,.15,0));put(u,dark,cyl(.04,.05,12),V(-so*.335,.13,0),HZ);
    const r=new T.Mesh(blades,bladeM);r.position.set(0,.115,0);u.add(r);spin.push(r);
    // lift arm and looping hoses (static, they read as slack)
    if(front){put(B,black,pipe([[x*.72,.56,.55],[x*.9,.50,.58],[x,.32,z+.05]],.024,16));if(x)for(const q of[0,1])put(B,hoseM,pipe([[so*.55,.66-q*.03,.45],[so*(1.0+q*.02),.66-q*.04,.55],[so*(1.40-q*.05),.42,.62],[so*(1.41-q*.03),.17,.70]],.017,28,6));else for(const q of[0,1])put(B,hoseM,pipe([[.12,.58,.45],[.32+q*.03,.52,.66],[.43,.32,.78],[.41,.18,.74]],.014,20,6))}
    else{put(B,black,pipe([[x*.5,.52,-.5],[x,.45,-.72],[x,.31,z+.05]],.024,16));for(const q of[0,1])put(B,hoseM,pipe([[so*.46,.86,-.80],[so*(.66+q*.03),.78,-.86],[so*(.90-q*.03),.48,-.93],[so*(.90-q*.02),.18,-.9]],.016,24,6))}};
  for(const x of SPEC.frontX)unit(x,SPEC.frontReel,true);for(const x of SPEC.rearX)unit(x,SPEC.rearReel,false);

  for(const[parent,mats]of bins)for(const[mat,list]of mats){const m=new T.Mesh(mergeGeometries(list),mat);m.castShadow=!mat.transparent||mat.map===net;m.receiveShadow=true;if(mat.map===net){m.castShadow=false}parent.add(m)}
  root.traverse(o=>{if(o.isMesh&&o.geometry===blades)o.castShadow=false});
  return{root,body:B,units,spin,steer,wheels,wheel:swi,wheelMount:sw,tick(dt,v,reel,steerA){for(const w of wheels)w.o.rotation.x+=v*dt/w.r;for(const s of spin)s.rotation.x+=reel*38*dt;for(const h of steer)h.rotation.y=steerA;swi.rotation.y=-steerA*5}};
}
