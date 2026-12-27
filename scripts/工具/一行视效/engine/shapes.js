import * as T from 'three';
import {smooth,rand} from './sky.js';
const V=T.Vector3,Q=T.Quaternion,pi=Math.PI;
const Z=new V(0,0,1),Y=new V(0,1,0),X=new V(1,0,0);
export const point=(x=0,y=0,z=0)=>new V(x,y,z);
export function original(m,y,z=0){
 const matrix=new T.Matrix4().makeRotationX(-pi/2).multiply(new T.Matrix4().set(...m));
 return {p:new V().setFromMatrixPosition(matrix).sub(point(0,y,z)),q:new Q().setFromRotationMatrix(matrix),s:point(1,1,1)};
}
const phase=t=>{let q=Math.max(t-6.05,0);return 2*pi*(1.29*q+.18*q*q)};
export function flap(t){return (.085+.70*Math.pow(.5+.5*Math.cos(phase(t)),1.4))*smooth(6.05,6.32,t)+.19*(1-smooth(6.05,6.32,t))}
const butterfly=[
 [[.65,1],[4.2,7.4],[9.8,12.1],[15.6,14.3],[17.9,14.4],[17.2,11],[16.9,8],[15.8,5.1],[14,2.9],[11,1],[6,-.12],[.7,-.75]],
 [[.65,-.52],[5.5,-.12],[11,1],[13.95,-.9],[14.35,-3.7],[12.5,-6.25],[10.2,-8.1],[9.45,-12.8],[8.25,-9.35],[6.55,-9.58],[4.3,-8.6],[2.3,-6],[.55,-1.55]]
];
const bird=[[[.6,.2],[5,4.8],[10.5,5.7],[18,10.7],[14.8,6.1],[17.25,7.3],[13.55,2.9],[14.7,3.3],[10,-.35],[6.3,-2],[.55,-1.4]],
[[.45,-1.7],[4.8,-8.8],[2.7,-8.1],[.34,-9.6],[.24,-3.1]]];
const contours=(kind)=> (kind==='bird'?bird:butterfly).map(a=>new T.CatmullRomCurve3(a.map(([x,y])=>point(x,y,0))));
const paths={bird:contours('bird'),butterfly:contours('butterfly')};
function wingPoint(kind,lobe,side,u,v,h){
 const p=paths[kind][lobe].getPointAt(u).lerp(point(.65,lobe?-1:.5,0),1-v);
 p.x*=side;p.z=h+.68*Math.sin(v*pi);return p;
}
export function mount(kind,part,geo){
 if(kind==='laptop')return original(part.home,10,-2);
 if(kind==='rocket')return original(part.rocket,25);
 const k=part.id,j=Math.floor(k/2),side=k%2===0?1:-1;
 const d=geo.userData.size;
 const q=new Q(),s=point(1,1,1);
 if(kind==='planet'){
  const ring=k%4===0, a=k*2.39996,b=Math.acos(1-2*(k+.5)/2082),r=ring?14+rand(k)*5:10.4;
  const p=ring?point(Math.cos(a)*r,(rand(k)-.5)*.25,Math.sin(a)*r):point().setFromSphericalCoords(r,b,a);
  q.setFromUnitVectors(Z,ring?Y:p.clone().normalize());q.multiply(new Q().setFromAxisAngle(Z,a));
  s.set((ring?.75:1.03)/d.x,(ring?1.8:1.02)/d.y,.4/d.z);return {p,q,s};
 }
 const lobe=kind==='bird'?+(j%10===0):+(j%5<2),u=.035+.93*((j*.61803399)%1),v=.12+.86*Math.sqrt(rand(j*34+41));
 const rim=/铝条|发光层|散热片|背板|边框|玻璃|侧墙/.test(part.kind);
 const cap=part.kind==='键帽';
 const p=wingPoint(kind,lobe,side,u,rim?v*.87:cap?.82:v,rim?-.15:cap?.42:.16+rand(j)*.49);
 const angle=Math.atan2(p.y+(lobe?1:-.5),p.x-.65*side);
 q.setFromAxisAngle(Z,angle-pi/2);q.multiply(new Q().setFromAxisAngle(Y,.14*Math.sin(u*44)));
 const unit=cap?.80:rim?.44:.19+.26*rand(j+95);
 s.set(unit/d.x,(rim?2.3+rand(j+8)*2.6:cap?.87:unit*1.4)/d.y,(rim?.16:.23)/d.z);
 return {p,q,s,side,lobe};
}
export function matrixFor(kind,t,initial,cfg){
 const m=new T.Matrix4(),w=initial?0:smooth(6.04,9,t);
 let p=point(),q=new Q(),scale=1;
 if(initial&&cfg.glide)p.y=10-18*smooth(-.7,1.8,t);
 if(kind==='planet')q.setFromEuler(new T.Euler(.31,t*.36,-.39,'ZXY'));
 if(kind==='laptop')q.setFromEuler(new T.Euler(.025*Math.sin(2*t),.12*Math.sin(1.3*t),-.04*Math.cos(1.8*t)));
 if(kind==='rocket'){
   const lift=initial?0:smooth(6.48,9.8,t)**1.4;
   p.y=lift*64;p.z=-lift*35;q.setFromAxisAngle(Y,.16*t);
 }
 if(kind==='butterfly'||kind==='bird'){
   const fly=initial?0:smooth(6.05,9.35,t);
   p.set(Math.sin(fly*7.2)*5.2+cfg.direction*fly*55,(initial&&cfg.glide?10-18*smooth(-.7,1.8,t):0)+fly*30+Math.sin(phase(t))*.68*smooth(6.07,6.5,t),-fly*41);
   q.setFromEuler(new T.Euler(-.13-.55*fly,.25*Math.sin(t*2.2),.16*Math.cos(t*2.75)-.35*Math.sin(7*fly),'ZXY'));
   scale=1-.53*w;
 }
 return m.compose(p,q,point(scale,scale,scale));
}
export function clockWing(t,cfg,initial){
 if(initial||!cfg.wingbeats||t<6.05)return t;
 const cycles=(t-6.05)*cfg.wingbeats/2.95;
 return 6.05+(Math.sqrt(1.29**2+.72*cycles)-1.29)/.36;
}
export function wingRot(side,lobe,t,initial=false){
 const a=(initial?.35+.35*Math.sin(9*t):flap(t-.068*lobe))*(lobe?.82:1);
 return new Q().setFromAxisAngle(Y,-a*side);
}
// Extra chassis and curved gold ribs intentionally added to the sampled parts.
export function ornament(scene,kind,color,initial=false,cfg={}){
 const root=new T.Group();root.matrixAutoUpdate=false;scene.add(root);
 const wings=[],spinners=[];
 const gold=new T.MeshStandardMaterial({color,metalness:.72,roughness:.24,emissive:color,emissiveIntensity:.19});
 const ink=new T.MeshStandardMaterial({color:0x052744,roughness:.21,metalness:.72});
 const glint=new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(2.8),toneMapped:false});
 const light=new T.MeshBasicMaterial({color:0xc6ffff,toneMapped:false});
 function add(parent,geom,mat,p=point()){
   const m=new T.Mesh(geom,mat);parent.add(m);m.position.copy(p);return m;
 }
 function rail(parent,ps,r,mat=gold,closed=false){
   return add(parent,new T.TubeGeometry(new T.CatmullRomCurve3(ps,closed),Math.max(10,ps.length*2),r,7,closed),mat);
 }
 function dot(parent,p,s,mat=gold){let m=add(parent,new T.SphereGeometry(1,20,14),mat,p);m.scale.set(...s);return m}
 function gear(parent,p,r){
   const g=new T.Group();parent.add(g);g.position.copy(p);spinners.push(g);
   for(let i=0;i<3;i++)add(g,new T.TorusGeometry(r*[1,.76,.32][i],.075*r,6,48),i===1?glint:gold);
   for(let i=0;i<16;i++){
     const a=i*pi/8;add(g,new T.BoxGeometry(.22*r,.18*r,.17*r),gold,point(1.07*r*Math.cos(a),1.07*r*Math.sin(a),0)).rotation.z=a;
     if(i%2===0)add(g,new T.BoxGeometry(.72*r,.067*r,.08*r),gold,point(.53*r*Math.cos(a),.53*r*Math.sin(a),0)).rotation.z=a;
   }
   dot(g,point(),[.23*r,.23*r,.2*r],light);
 }
 if(paths[kind]){
   for(const side of [-1,1])for(const lobe of [0,1]){
     const g=new T.Group();root.add(g);wings.push({g,side,lobe});
     const pos=(u,v,h)=>wingPoint(kind,lobe,side,u,v,h);
     const line=(v,h)=>Array.from({length:97},(_,i)=>pos(i/96,v,h));
     const plate=new T.Shape(line(1,0).map(p=>new T.Vector2(p.x,p.y)));
     const mat=new T.MeshStandardMaterial({color:new T.Color(color).multiplyScalar(.105),side:T.DoubleSide,metalness:.68,roughness:.24,emissive:0x09243a,emissiveIntensity:.48});
     add(g,new T.ExtrudeGeometry(plate,{depth:.12,bevelEnabled:false}),mat,point(0,0,-.28));
     rail(g,line(1,.0),.146,gold,true);rail(g,line(.97,.22),.055,glint,true);rail(g,line(.87,.85),.083,gold,true);
     for(let i=1;i<=15;i++){
       const u=i/16,ps=Array.from({length:15},(_,j)=>pos(u+.038*Math.sin(j*pi/14),.96*j/14,.72*j/14+.14));
       rail(g,ps,.093,i%4?gold:glint);dot(g,ps[14],[.17,.17,.16],light);
     }
     if(kind==='butterfly'){
       const p=lobe?point(8.6*side,-4.5,1.05):point(10.8*side,6.6,1.12);
       dot(g,p,[2.54,2.54,.23],ink);gear(g,p.add(point(0,0,lobe?.32:1.23)),1.92);
     }
   }
   dot(root,point(0,-2.1,.5),[.82,5.26,.99],ink);
   for(let i=0;i<15;i++){const r=.46+.45*Math.sin(pi*(i+1)/17);add(root,new T.TorusGeometry(r,.15,8,36),i%3?gold:glint,point(0,1.41-i*.54,.55)).rotation.x=pi/2}
   dot(root,point(0,1.6,.85),[1.31,2.12,1.24]);gear(root,point(0,1.77,2),1.04);
   dot(root,point(0,3.9,.83),[1.01,1.12,1.12],ink);
   for(const side of [-1,1]){
     dot(root,point(.68*side,4.19,1.56),[.34,.52,.31],light);
     if(kind==='butterfly'){
       rail(root,[[.27,4.28],[1.3,6.91],[2.38,8.29],[3.64,8.98],[3.96,8.54]].map(([x,y])=>point(side*x,y,1.2)),.095);
       dot(root,point(side*3.96,8.54,1.2),[.25,.25,.28],glint);
     }
   }
   if(kind==='bird')add(root,new T.ConeGeometry(.69,2.5,6),gold,point(0,5.62,.86));
 }
 if(kind==='planet'){
   const band=cfg.whiteRing?new T.MeshStandardMaterial({color:0xffffff,emissive:0x718ea1,metalness:.5}):gold;
   dot(root,point(),[10.2,10.2,10.2],ink);
   for(let i=0;i<9;i++)add(root,new T.TorusGeometry(13.9+.59*i,.03+.14*rand(i),8,192),i%3?band:glint).rotation.x=pi/2;
   for(let i=0;i<11;i++){const a=(i-5)/6;add(root,new T.TorusGeometry(10.7*Math.sqrt(1-a*a),.082,6,128),gold,point(0,10.7*a,0)).rotation.x=pi/2}
 }
 return (t,m)=>{
   root.visible=initial?t<1.45:t>4.34;
   const k=initial?1-smooth(1,1.45,t):smooth(4.34,5.54,t);
   root.matrix.copy(m).scale(point(k,k,k));root.matrixWorldNeedsUpdate=true;
   for(const w of wings)w.g.quaternion.copy(wingRot(w.side,w.lobe,clockWing(t,cfg,initial),initial));
   for(const g of spinners)g.rotation.z=t*.77*Math.sign(g.position.x||1);
 };
}
