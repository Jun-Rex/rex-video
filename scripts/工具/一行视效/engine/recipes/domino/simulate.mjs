/** Bake a 3D rigid-body chain and ordering evidence, offline. */
import {createRequire} from 'node:module';
import fs from 'node:fs';
import {performance} from 'node:perf_hooks';
const require=createRequire(import.meta.url);
const R=require(process.env.RAPIER_PATH||'@dimforge/rapier3d-compat');
await R.init();
const p0={unit:.03,gravity:9.81, hz:1200, iterations:8, duration:1.5,
 width:.27, height:1.91, depth:1.04, radius:.465, count:11, spacing:1, edge:.165, water:-.61, floor:-1.335,
 slope:.46, transition:1.5, runout:1.63, release:-7.38, meshDX:.025,
 trackMu:.86, groundE:.02, marbleMu:.34, marbleE:.31, tileMu:.41,tileE:.03,
 tileRho:1650, marbleRho:2450,corner:0, lift:0, lip:-.68, standard:true, allowance:.00008, prediction:.001, drag:12};
const output=process.argv[2]; if(!output)throw Error('node simulate.mjs NEW_FOLDER [settings.json]');
const config=process.argv[3]?JSON.parse(fs.readFileSync(process.argv[3])):{};
const p={...p0,...config};
const {unit,gravity,hz,iterations,duration,width:D,height:H,depth:F,radius:r,count:N,spacing,water,floor,slope:s,transition:tr,runout,release,meshDX,corner}=p;
const edge=spacing*(N-1)+p.edge;
const start=performance.now();fs.mkdirSync(output);
const save=(filename,obj)=>fs.writeFileSync(output+'/'+filename,JSON.stringify(obj,null,2));
const world=new R.World({x:0,y:-gravity/unit,z:0});
if(p.standard)world.switchToStandardPgsSolver();
world.timestep=1/hz;
if(p.standard)world.numInternalPgsIterations=iterations;
else world.numSolverIterations=iterations;
world.integrationParameters.allowedLinearError=p.allowance;
world.integrationParameters.predictionDistance=p.prediction;
const {ColliderDesc:C,RigidBodyDesc:B}=R;
const add=(id,desc,cDesc,mu,e,d=0)=>{
 const body=world.createRigidBody(desc);
 const collider=world.createCollider(cDesc.setFriction(mu).setRestitution(e).setDensity(d*unit**3),body);
 return {id,body,collider};
};
const ground=(id,desc,shape)=>add(id,desc,shape,p.trackMu,p.groundE);
const platform=ground(-1,B.fixed().setTranslation((edge-2.5)/2,-1,0),C.cuboid((edge+2.5)/2,1,1.02));
const basin=ground(-2,B.fixed().setTranslation(5,floor-.2,0),C.cuboid(30,.2,8));
const track=x=>{const q=Math.max(0,-x-runout);return p.lift+(q<tr?s*q*q/(2*tr):s*(q-.5*tr))};
const worldVerts=[],inds=[];
const n=Math.ceil(tr/meshDX);
const xs=[-12,...Array.from({length:n+1},(_,i)=>-runout-tr+tr*i/n)];

for(const [idx,x] of xs.entries()){
 for(const z of [-1.02,1.02])worldVerts.push(x,track(x),z);
 if(idx>0){const a=idx*2-2;inds.push(a,a+1,a+2,a+2,a+1,a+3)}
}
const lip=p.lift>0?ground(-4,B.fixed().setTranslation((p.lip-runout)/2,p.lift/2,0),C.cuboid((p.lip+runout)/2,p.lift/2,1.02)):null;
const incline=ground(-3,B.fixed(),C.trimesh(Float32Array.from(worldVerts),Uint32Array.from(inds)));
const marble=add(0,B.dynamic().setCanSleep(false).setTranslation(release,track(release)+r*Math.hypot(1,s),0),C.ball(r),p.marbleMu,p.marbleE,p.marbleRho);
const dyn=[marble];
for(let i=1;i<=N;i++){
 const shape=corner>0?C.roundCuboid(D/2-corner,H/2-corner,F/2-corner,corner):C.cuboid(D/2,H/2,F/2);
 dyn.push(add(i,B.dynamic().setCanSleep(false).setTranslation((i-1)*spacing,H/2,0),shape,p.tileMu,p.tileE,p.tileRho));
}
const asVec=v=>[v.x,v.y,v.z];
function pose({body}){
 const q=body.rotation();return [...asVec(body.translation()),q.x,q.y,q.z,q.w,...asVec(body.linvel()),...asVec(body.angvel())];
}
function basis(q){
 const [x,y,z,w]=q.slice(3,7);
 return [[1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w)],
         [2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w)],
         [2*(x*z+y*w),2*(y*z-x*w),1-2*(x*x+y*y)]];
}
function extent(a){const b=basis(a);return (D/2-corner)*Math.abs(b[0][1])+(H/2-corner)*Math.abs(b[1][1])+(F/2-corner)*Math.abs(b[2][1])+corner}
const frames=[],firstImpulse=[],maxDepth={},activeWater=new Set(),immersions=[],stats={},firstKick={},pairNames={};
const colliders=[...dyn,platform,basin,incline,...(lip?[lip]:[])];
const byH=new Map(colliders.map(c=>[c.collider.handle,c]));
const masses=dyn.map(x=>x.body.mass());const state=()=>dyn.map(pose);
let last=state();frames.push(last);
for(let i=1;i<=Math.round(hz*duration);i++){
 const time=i/hz;
 for(const id of activeWater){
   const body=dyn[id].body, a=last[id],hh=extent(a),fraction=Math.min(1,Math.max(0,(water-(a[1]-hh))/(2*hh)));
   const v=body.linvel();
   const scale=masses[id]*fraction;
   body.resetForces(true);
   body.addForce({x:-scale*p.drag*v.x,y:scale*(gravity/unit*1000/p.tileRho-p.drag*v.y),z:-scale*p.drag*v.z},true);
   body.setAngularDamping(p.drag*.5*fraction);
 }
 world.step();
 const q=state();frames.push(q);
 for(const c of dyn)world.contactPairsWith(c.collider,other=>{
   const target=byH.get(other.handle);if(c.id>target.id&&target.id>=0)return;
   const name=c.id+'_'+target.id;
   world.contactPair(c.collider,other,m=>{
      let impulse=0,depth=-Infinity;
      for(let n=0;n<m.numContacts();n++){
       impulse+=m.contactImpulse(n)*unit;
       depth=Math.max(depth,-m.contactDist(n));
      }
      if(depth>(maxDepth[name]?.depth||0))maxDepth[name]={time,depth};
      if(impulse>0){
       stats[name]??={sum:0,peak:0,n:0,first:time};
       const record=stats[name];
       record.sum+=impulse;record.n++;
       if(impulse>record.peak){record.peak=impulse;record.peakTime=time}
       if(!firstKick[name]&&impulse>1e-6){
         firstKick[name]=true;
         firstImpulse.push({a:c.id,b:target.id,time,step:i,impulse,preRelativeSpeed:Math.hypot(...last[c.id].slice(7,10).map((v,j)=>v-(last[target.id]?.[j+7]||0)))*unit});
       }
      }
   });
 });
 for(let id=1;id<=N;id++){
  if(activeWater.has(id))continue;
  const f=q[id],y=f[1]-extent(f);
  if(y<water){
    const l=last[id],prev=l[1]-extent(l),k=(prev-water)/(prev-y);
    activeWater.add(id);
    immersions.push({id,time:(i-1+k)/hz,step:i,pos:f.slice(0,3),v:f.slice(7,10).map(x=>unit*x),tilt:Math.acos(basis(f)[1][1])*180/Math.PI});
  }
 }
 last=q;
}
const events=firstImpulse.filter(e=>e.b>=0||e.b===-2);
const summary={rapier:R.version(),p,solver:{outer:world.numSolverIterations,internal:world.numInternalPgsIterations,dt:world.timestep},masses,events,immersions,firstImpulse,maxDepth,stats,last,wallSeconds:(performance.now()-start)/1000};
save('summary.json',summary);
if(!process.env.SUMMARY_ONLY)fs.writeFileSync(output+'/steps.json',JSON.stringify(frames));
console.log('rapier',R.version(),'elapsed',summary.wallSeconds,'masses',masses.slice(0,2));
console.log('first',events.map(e=>[e.a,e.b,e.time.toFixed(4),e.impulse.toFixed(6)]),'immersions',immersions);
console.log('maxDepth',Object.entries(maxDepth).sort((a,b)=>b[1].depth-a[1].depth).slice(0,3));
console.log('last',last.map((v,i)=>[i,...v.slice(0,3).map(v=>+v.toFixed(2)),Math.round(Math.acos(Math.min(1,basis(v)[1][1]))*180/Math.PI)]));
world.free();
