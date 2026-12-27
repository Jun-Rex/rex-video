// The 28 real speaker rings are assigned a continuous path instead of being
// dispersed at random. Their final axes follow the upper wing joints.
import * as T from 'three';
import {smooth,sat,rand} from './sky.js';
import {point,matrixFor,wingRot} from './shapes.js';
const pi=Math.PI, Z=point(0,0,1), Y=point(0,1,0);
export function ringTarget(part){
 const n=Number(part.mesh.slice(5)),side=Math.sign(part.home[3]);
 return {p:point(side*10.8,6.6,1.42+.015*n),q:new T.Quaternion(),s:point(.66,.66,.31),side,lobe:0};
}
export function guide(part,origin,goal,t,endZ,out){
 const n=Number(part.mesh.slice(5)),side=Math.sign(part.home[3]);
 const delay=(side+1)*.042,open=smooth(1.14,2.43,t),line=smooth(1.72,2.73+delay,t);
 const arc=point(side*(12.5+Math.sin(open*pi)*2.6),3.0+Math.sin(open*Math.PI)*5.6,20);
 const onAxis=point(.75*side*(1-n/14),.4*Math.sin(n),16-n*4.24+(side<0?0:-2.12));
 // The first four annuli per speaker stay in world space until the lens
 // has crossed. They swing around on the outside of the frustum to rejoin.
 const through=n<4;
 const gather=through?smooth(3.56,4.32,t):smooth(2.77+delay,3.49+delay,t);
 const z=-89-n*1.45;onAxis.z+=(z-onAxis.z)*gather;
 const move=origin.p.clone().lerp(arc,open).lerp(onAxis,line);
 move.x+=side*10*smooth(3.25,3.9,t);
 if(through)move.x+=side*49*Math.sin(gather*pi);
 move.y+=6*smooth(3.25,3.93,t);
 const home=smooth(through?4.14:3.51+.014*n,through?5.38:4.72+delay+.015*n,t);
 move.lerp(goal.p,home);
 const q=origin.q.clone().slerp(new T.Quaternion(),open);
 q.multiply(new T.Quaternion().setFromAxisAngle(Y,side*.44*Math.sin(pi*open)));
 q.slerp(goal.q,home);
 const r=1+line*(Math.min(3.3,3+.21*n)-1)*(1-(through?.75:0)*gather);
 const s=origin.s.clone().lerp(point(r,r,.75),open).lerp(goal.s,home);
 out.compose(move,q,s);
}
// A small cloud of emissive chips follows historic left/right wingtips.
// All positions come from the requested clock, even when the frame order changes.
export function wake(scene,cfg){
 if(!['butterfly','bird','rocket'].includes(cfg.to))return ()=>{};
 const rocket=cfg.to==='rocket',N=600,g=new T.BufferGeometry();
 const a=new Float32Array(N*3),b=new Float32Array(N),sz=new Float32Array(N);
 for(let i=0;i<N;i++)sz[i]=rand(i+73);
 for(const [k,d,n] of [['position',a,3],['weight',b,1],['size',sz,1]])g.setAttribute(k,new T.BufferAttribute(d,n));
 const mat=new T.ShaderMaterial({uniforms:{color:{value:new T.Color(cfg.end)}},transparent:true,blending:T.AdditiveBlending,depthWrite:false,
 vertexShader:`attribute float weight;attribute float size;varying float w;
 void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;
 gl_PointSize=(4.+size*20.)*clamp(100./max(1.,-p.z),.5,1.7);w=weight;}`,
 fragmentShader:`uniform vec3 color;varying float w;void main(){vec2 s=gl_PointCoord-.5;float r=dot(s,s);
 gl_FragColor=vec4(mix(color,vec3(1.),.28),w*(.43*exp(-r*24.)+1.35*exp(-r*240.)));}`});
 const pts=new T.Points(g,mat);pts.frustumCulled=false;scene.add(pts);
 return t=>{
   pts.visible=t>5.71;
   if(!pts.visible)return;
   for(let i=0;i<N;i++){
     const side=i%2?-1:1,age=rand(i*43)*1.38,then=t-age;
     const p=rocket?point(side*3*rand(i),-25-age*6,0):point(side*(14+3*rand(i)),11+rand(i)*2,0).applyQuaternion(wingRot(side,0,then));
     p.applyMatrix4(matrixFor(cfg.to,then,false,cfg));p.z-=cfg.dive?132:0;
     p.x+=age*(rand(i*2)-.5)*7;p.y-=age*(5+rand(i)*4)+5*age*age;p.z+=age*8;
     p.toArray(a,i*3);b[i]=smooth(rocket?6.46:5.71,rocket?6.82:6.26,then)*(1-age/1.38)**1.5*(.49+.47*Math.sin(then*8+i));
   }
   g.attributes.position.needsUpdate=true;g.attributes.weight.needsUpdate=true;
 };
}
