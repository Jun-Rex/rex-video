import {expand,extra,bloom} from './secondary.js';
import {ringTarget,guide,wake} from './flight.js';
import * as T from 'three';
import {RoomEnvironment} from './vendor/three/RoomEnvironment.js';
import {setupLightingRig} from './vendor/motlab/lookdev3d.js';
import {orbit,impactShake,beatPunch,applyToThree} from './vendor/motion-pack/cam3d.js';
import {sky,dust,wallpaper,canvasTex,rand,sat,smooth} from './sky.js';
import {clockWing,point,original,mount,matrixFor,ornament,wingRot} from './shapes.js';
const pi=Math.PI, M=T.Matrix4, Q=T.Quaternion, V=T.Vector3, Y=point(0,1,0);
const mix=(a,b,u)=>a+(b-a)*u;
// MIT, breakdown/template.html:43,214-216. The same easing and order drive our mesh control.
const inOut3=x=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
const split=(t,k)=>inOut3(sat((t-.45-.07*k)/1.25));
function setupCamera(cfg){
 const base={target:[0,0,0],near:.25,far:450,screen:[540,960],shake:[0,0],punch:0,dist:82,elev:21,fov:51,az:24};
 if(cfg.mode==='rex')return t=>({...base,elev:mix(22,5,smooth(2,7,t)),az:26-37*t/9,dist:84+37*smooth(.52,1.51,t)-37*smooth(5.5,8.1,t),target:[0,0,0]});
 if(cfg.mode==='layers')return t=>({...base,az:33-10*smooth(0,4.2,t),dist:95+40*smooth(.45,2,t),elev:34-8*smooth(.45,2,t)});
 const camera=t=>{
  const travel=cfg.dive?smooth(2.15,3.98,t):0;
  const rise=smooth(6.1,9,t),fly=['butterfly','bird'].includes(cfg.to);
  const e=smooth(.94,1.74,t),f=smooth(1.85,3.3,t),a=smooth(3.75,5.8,t);
  return {...base,dist:cfg.pull?89+38*smooth(0,8.7,t):92-9*smooth(0,1,t)+33*e-33*f+3*a+6*rise,
   target:[0,fly?9*rise:cfg.to==='rocket'?15*rise:0,-132*travel],fov:51+16*smooth(2.1,3,t)-17*smooth(3.23,4.79,t),
   elev:(cfg.low?-14:cfg.from==='laptop'?23:8)*(1-f)+7*e*(1-f)+5*Math.sin(t)*a+(cfg.to==='laptop'?24*a:0),
   az:27-44*e+17*f+19*Math.sin((t-3.85)*1.61)*a*(1-rise),
   roll:-5+8*e+(cfg.dive?42:0)*Math.sin(pi*travel)-3*a+6*Math.sin(6*rise)*rise,
   screen:[540,970+95*smooth(4.8,6,t)-45*rise]};
 };
 return impactShake(beatPunch(orbit(camera,{at:1.2,dur:1.6,deg:cfg.spin?360:0}),{hits:[1,5.55],amount:.048}),{hits:[1,5.55],px:15,decay:.21});
}
function keyAtlas(data){
 return canvasTex(1280,1152,(g)=>{
  for(const [name,m] of Object.entries(data.meshes))if(m.key){
   const i=+name.slice(3),k=m.key,x=(i%10)*128,y=Math.floor(i/10)*128;
   g.fillStyle={dark:'#131923',light:'#949fa9',orange:'#f39024'}[k.tone];g.fillRect(x,y,128,128);
   g.fillStyle=k.tone==='light'?'#1a1b24':'#edf5ff';g.textAlign='center';g.textBaseline='middle';
   g.font='bold '+(k.label.length>2?24:42)+'px sans-serif';g.fillText(k.label,x+64,y+64,108);
  }
 });
}
function prepare(data,scene,cfg){
 const map=wallpaper(cfg.end),keys=keyAtlas(data),mats={};
 for(const [name,d] of Object.entries(data.materials)){
   const m=new T.MeshStandardMaterial({color:new T.Color(...d.color),roughness:Math.max(.17,d.roughness),metalness:d.metalness});
   if(name==='glass')Object.assign(m,{transparent:true,opacity:.09,depthWrite:false});
   if(name==='screen')Object.assign(m,{emissiveMap:map,emissive:new T.Color(0xffffff),emissiveIntensity:1.05});
   if(name==='keys'){m.map=keys;m.color.set(0xffffff)}
   if(name==='pcb')m.color.set(0x0b5a57);
   if(name==='chip')m.color.set(0x2b2d3e);
   if(['alu','blast','edge','ring','steel','bezel'].includes(name)){m.roughness=.31;m.metalness=.81;m.color.set(cfg.start).multiplyScalar(.63)}
   if(name==='glass')m.opacity=.028;
   if(name==='screen'){m.roughness=.64;m.metalness=.02;}
   m.userData.base=m.color.clone(); mats[name]=m;
 }
 const pool={},target=new T.Color(cfg.end).multiplyScalar(.72);
 for(const [name,d] of Object.entries(data.meshes)){
   const g=new T.BufferGeometry();
   for(const [key,array,n] of [['position',d.p,3],['normal',d.n,3],['uv',d.uv,2]])if(array)g.setAttribute(key,new T.Float32BufferAttribute(array,n));
   g.setIndex(d.i);g.computeBoundingBox();g.userData.size=g.boundingBox.getSize(point()).max(point(.05,.05,.05));
   if(d.mats.length>1)for(const group of d.groups)g.addGroup(...group);
   const mat=d.mats.map(x=>mats[x]);
   const mesh=new T.InstancedMesh(g,mat.length===1?mat[0]:mat,data.parts.filter(p=>p.mesh===name).length);
   mesh.frustumCulled=false;scene.add(mesh);pool[name]={mesh,used:0};
 }
 return {pool,tint(t){
    const k=cfg.mode==='film'?smooth(2.36,5.5,t):0;
    mats.screen.emissiveIntensity=cfg.to==='laptop'?1.05*smooth(6.66,7.04,t):cfg.from==='laptop'?1.05*(1-k):0;
    for(const [name,m] of Object.entries(mats)){
      m.color.copy(m.userData.base).lerp(target,k*(name==='keys'?.48:['fan','silic','black','rubber','resis','chip','ind','sub'].includes(name)?.17:.86));
      if(name==='screen'&&cfg.to==='laptop')m.color.setHex(0x020617);
      if(name!=='screen'){m.emissive.copy(target);m.emissiveIntensity=k*.075}
      if(cfg.mode==='film'&&cfg.to==='butterfly'&&name==='ring'){
         m.color.lerp(target,.78);m.emissive.copy(target);m.emissiveIntensity=.15+1.6*smooth(1.08,2.31,t)*(1-smooth(3.6,4.4,t));
      }
    }
 }};
}
function arrange(cfg,data,pool){
 return data.parts.map(item=>{
   const {id:i}=item,{mesh}=pool[item.mesh],slot=pool[item.mesh].used++;
   const start=mount(cfg.from,item,mesh.geometry),end=mount(cfg.to,item,mesh.geometry),h=original(item.hover,21,-12);
   if(cfg.mode==='film')expand(item,start,h,cfg);
   const guided=cfg.mode==='film'&&cfg.dive&&cfg.to==='butterfly'&&cfg.from==='laptop'&&item.kind==='喇叭环';
   if(guided)Object.assign(end,ringTarget(item));
   const alpha=rand(i*7)*2*pi,r=11+rand(i*2+3)*25,z=rand(i*7+5);
   const tunnel=point(r*Math.cos(alpha),r*Math.sin(alpha),cfg.dive?35-z*125:h.p.z);
   const rank=cfg.to==='planet'?(i%4===0?.94+.06*rand(i):rand(i)*.52):sat(.58*rand(i)+.42*end.p.length()/20);
   return {item,mesh,slot,start,end,h,tunnel,alpha,rank,guided,axis:point(rand(i)-.5,rand(i+512)-.5,rand(i*4)-.5).normalize()};
 });
}
function transform(obj,world,t,initial=false){
 const rot=obj.side?wingRot(obj.side,obj.lobe,t,initial):new Q();
 const p=obj.p.clone().applyQuaternion(rot).applyMatrix4(world);
 return {p,q:new Q().setFromRotationMatrix(world.clone().extractRotation(world)).multiply(rot).multiply(obj.q),s:obj.s.clone().multiplyScalar(new V().setFromMatrixScale(world).x)};
}
export async function init(cfg){
 const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
 renderer.setSize(1080,1920);document.body.appendChild(renderer.domElement);
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(),camera=setupCamera(cfg);
 setupLightingRig(T,scene,renderer,'studio-3pt',{RoomEnvironment,background:false,fog:false,target:[0,0,0],radius:26,envIntensity:.36,exposure:.9,intensityScale:.69});
 renderer.shadowMap.enabled=false;
 const back=sky(scene,cfg),specks=dust(scene,cfg),trails=cfg.mode==='film'?wake(scene,cfg):()=>{};
 const key=new T.DirectionalLight(0x40bfff,1.53);key.position.set(-21,13,-27);scene.add(key);
 const data=await (await fetch('./assets/rex.json')).json();
 const poses=cfg.mode==='rex'?new Float32Array(await (await fetch('./assets/poses.bin')).arrayBuffer()):null;
 const {pool,tint}=prepare(data,scene,cfg),objects=arrange(cfg,data,pool);
 const fromArt=cfg.mode==='film'&&ornament(scene,cfg.from,cfg.start,true,cfg),toArt=cfg.mode==='film'&&ornament(scene,cfg.to,cfg.end,false,cfg);
 const lightPass=bloom(),extras=cfg.mode==='film'?extra(scene,cfg):()=>{};
 const objMat=new M(),rotation=new Q(),N=objects.length;
 const endZ=cfg.dive?-132:0;
 function render(f){
   const t=9*f/(cfg.fps*cfg.seconds),travel=cfg.dive?smooth(2.15,3.98,t):0;
   const c=camera(t);applyToThree(T,cam,c,1080,1920,1);
   back(t,cfg.mode==='film'?travel:0);specks(t);tint(t);trails(t);
   if(cfg.mode==='film'){
      const silhouette=cfg.moon&&['butterfly','bird'].includes(cfg.to)?smooth(7.36,8.35,t):0;
      renderer.toneMappingExposure=.90-.78*silhouette;
   }
   const A=matrixFor(cfg.from,t,true,cfg),B=matrixFor(cfg.to,t,false,cfg);B.elements[14]+=endZ;
   if(cfg.mode==='film'){fromArt(t,A);toArt(t,B);extras(t,A,B)}
   const rframe=Math.round(269*f/(cfg.seconds*cfg.fps-1));
   for(const o of objects){
     const {item,slot,mesh,start,end,h}=o;const i=item.id;
     if(cfg.mode==='rex'){
       const idx=(rframe*N+i)*12,vec=poses.subarray(idx,idx+12);
       const a=smooth(.62,1.34,t),b=smooth(5.3,8,t);
       objMat.set(...vec,0,0,0,1).premultiply(new M().makeRotationX(-pi/2));
       objMat.elements[13]-=10+11*a+4*b;objMat.elements[14]+=2+10*a-12*b;
     }else if(cfg.mode==='layers'){
       const k=4-Math.min(4,Math.floor((h.p.y+21)/8.42)),ex=split(t,k);
       objMat.compose(start.p.clone().lerp(h.p,ex),start.q,start.s);
     }else{
       const a=transform(start,A,t,true),b=transform(end,B,clockWing(t,cfg,false));
       if(o.guided){
          guide(item,a,b,t,endZ,objMat);
          mesh.setMatrixAt(slot,objMat);continue;
       }
       const u=Math.max(0,(t-1)*(cfg.slow?19:35)-item.mass*1.23);
       const n=Math.min(43,Math.floor(u)),e=mix(data.burst[n],data.burst[n+1],sat(u-n));
       const blast=cfg.from==='laptop'&&cfg.dive;
       const dart=blast&&item.mass<.32&&i%7===1;
       const move=smooth(dart?1.035:blast?1.28:1.69,dart?1.64:2.77+rand(i)*.31,t);
       const build=split(t-(2.74+o.rank*.89),Math.floor(o.rank*4));
       const p=a.p.lerp(h.p,e),v=o.tunnel.clone();
       if(blast){
         const jolt=smooth(1,1.38,t)*(1-smooth(1.43,2.57,t));
         p.x+=jolt*7*Math.sin(o.alpha);p.y+=jolt*4*Math.cos(o.alpha);
         p.z+=jolt*(dart?38:16)*rand(i);
       }
       if(cfg.vortex){v.set(20*Math.cos(o.alpha),38*(rand(i)-.5),20*Math.sin(o.alpha));v.applyAxisAngle(Y,Math.sign(o.start.p.x)*t*3)}
       v.applyAxisAngle(point(0,0,1),.77*(t-2.8)+.72*Math.sin(pi*build));
       v.y+=1.35*Math.sin(o.alpha+t*1.87);
       p.lerp(v,move).lerp(b.p,build);
       const s=a.s.lerp(h.s,e).lerp(point(.67,.67,.67),move).lerp(b.s,build);
       const q=a.q.slerp(h.q,Math.min(e,1));
       if(blast)q.multiply(rotation.setFromAxisAngle(o.axis,1.44*rand(i)*smooth(1.04,1.79,t)*(1-smooth(1.79,2.9,t))));
       q.slerp(b.q,build).multiply(rotation.setFromAxisAngle(o.axis,(.42+rand(i+1024))*move*(t-1.65)*1.86*(1-build)));
       objMat.compose(p,q,s);
     }
     mesh.setMatrixAt(slot,objMat);
   }
   for(const entry of Object.values(pool))entry.mesh.instanceMatrix.needsUpdate=true;
   renderer.render(scene,cam);
   }
 const final=document.createElement('canvas');final.width=1080;final.height=1920;
 const ctx=final.getContext('2d');
 window.draw=f=>{
   const t=9*f/(cfg.fps*cfg.seconds);
   const samples=cfg.mode==='film'&&t>.99&&t<5.55?5:cfg.mode==='film'&&t>6?3:1;
   ctx.clearRect(0,0,1080,1920);ctx.globalCompositeOperation='lighter';ctx.globalAlpha=1/samples;
   for(let j=0;j<samples;j++){
     render(f+((j+.5)/samples-.5)*.48);
     ctx.drawImage(renderer.domElement,0,0);
   }
   if(cfg.mode==='film')lightPass(ctx,t);
   if(renderer.getContext().isContextLost())throw Error('Lost WebGL context');
   return {data:final.toDataURL('image/jpeg',.964).split(',')[1],stats:{calls:renderer.info.render.calls,tri:renderer.info.render.triangles,eye:cam.position.toArray().map(x=>+x.toFixed(1))}};
 };
 const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
 return {renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown',parts:N,unique:new Set(objects.map(o=>o.item.id)).size};
}
