// CPU-only measurement for the two pinned versions of Rex Video's sculpt module.
// No arbitrary job code execution. Only the verified in-tree scene, camera and Three.js are imported.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';

const [captureArg, root, indices=''] = process.argv.slice(2);
const capture=path.resolve(captureArg);
const job=JSON.parse(fs.readFileSync(path.join(capture,'job.json'),'utf8'));
const count=job.fps*job.seconds, last=count-1;
if (!Number.isInteger(count)||count<2||count>360) throw Error('采样数超界');
const engine=path.join(root,'engine');
if(!process.env.BRUSH)throw Error('请设置本机画笔 BRUSH 以读取已核对的 Three.js');
const mod=path.join(process.env.BRUSH,'node_modules/three');
const fp = p => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const load=p=>import(pathToFileURL(p).href);
const code=path.join(root,'styles/sculpt/scene.mjs');
const digest=fp(code);
if (!['5059f20b650734ff68e40f73bb712a94e49b151b90ab5c6a870f106a9f3fd35a',
      '2429114e2d500c9f2ae01a7fa6d36d2f97fea2761665daece498a84aae8a4eac'].includes(digest)
  || digest!==job.hashes['/scene.mjs'] || fp(path.join(capture,'scene.mjs'))!==digest) throw Error('场景指纹不一致');
const vendor={
 'three/three.module.js':path.join(mod,'build/three.module.js'),
 'three/three.core.js':path.join(mod,'build/three.core.js'),
 'three/RoundedBoxGeometry.js':path.join(mod,'examples/jsm/geometries/RoundedBoxGeometry.js'),
 'motion-pack/ease.js':path.join(engine,'vendor/motion-pack/ease.js'),
 'motion-pack/cam3d.js':path.join(engine,'vendor/motion-pack/cam3d.js')
};
for(const [key,file] of Object.entries(vendor))
  if (fp(file)!==job.hashes['/vendor/'+key]) throw Error('依赖不一致 '+key);
const T=await load(vendor['three/three.module.js']);
const {RoundedBoxGeometry}=await load(vendor['three/RoundedBoxGeometry.js']);
const cam=await load(vendor['motion-pack/cam3d.js']);
// Expose existing internals only. Do not patch their body or invoke the WebGL stage.
const src=fs.readFileSync(code,'utf8')+'\nexport {assembly,frameAll};\n';
const scene=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const controls=scene.describe(job.prompt,job.seconds);
if(controls.parts.some(p=>p[5]==='glass')) throw Error('CPU 深度标记不处理透明几何');
const rootNode=new T.Group();
function put(node,xyz,parent=rootNode){node.position.set(...(xyz||[0,0,0]));parent.add(node);return node;}
const kit={T,width:job.width,height:job.height,group:(pos,parent)=>put(new T.Group(),pos,parent),
 mesh:(geo,mat,pos,parent)=>put(new T.Mesh(geo,mat),pos,parent),random:()=>.5,
 box:([x,y,z],mat,pos,parent,r)=>put(new T.Mesh(new RoundedBoxGeometry(x,y,z,3,r),mat),pos,parent)};
const rig=scene.assembly(kit,controls);
const {lens}=scene.frameAll(kit,controls,rig,last);
const camera=new T.PerspectiveCamera(40,job.width/job.height,.03,500);
const H=job.width<job.height?384:216,W=job.width<job.height?216:384;
const zbuf=new Float64Array(W*H), labels=new Int32Array(W*H), local=new Uint8Array(W*H);
function raster(v,i0,i1,i2,id){
 const a=i0*3,b=i1*3,c=i2*3;
 const x0=v[a],y0=v[a+1],x1=v[b],y1=v[b+1],x2=v[c],y2=v[c+1];
 const u=x1-x0,w=y1-y0,r=x2-x0,s=y2-y0;
 const denom=u*s-w*r;
 if(Math.abs(denom)<1e-8)return 0;
 const left=Math.max(0,Math.ceil(Math.min(x0,x1,x2)-.5));
 const right=Math.min(W-1,Math.floor(Math.max(x0,x1,x2)-.5));
 const top=Math.max(0,Math.ceil(Math.min(y0,y1,y2)-.5));
 const bottom=Math.min(H-1,Math.floor(Math.max(y0,y1,y2)-.5));
 let area=0;
 for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
   const dx=x+.5-x0,dy=y+.5-y0;
   const l=(dx*s-dy*r)/denom,m=(u*dy-w*dx)/denom;
   if(l<0||m<0||l+m>1)continue;
   const ix=y*W+x;
   const depth=v[a+2]*(1-l-m)+v[b+2]*l+v[c+2]*m;
   if(depth>=-1 && depth<=1){
     if(!local[ix]){area++;local[ix]=1;}
     if(depth<zbuf[ix]){zbuf[ix]=depth;labels[ix]=id;}
   }
 }
 return area;
}
const rows=[];
const wanted=new Set(indices.split(',').map(Number)), masks={};
for(let j=0;j<count;j++){
 const frame=Math.round(last*j/(count-1)), u=frame/last;
 rig.pose(u);
 cam.applyToThree(T,camera,{...lens(u),target:[0,0,0],screen:[540,540*job.height/job.width],near:.03,far:500},job.width,job.height,job.width/1080);
 const VP=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
 const state=[];
 zbuf.fill(Infinity); labels.fill(-1);
 for(const [id,{m}] of rig.solids.entries()){
   const p=m.geometry.attributes.position.array;
   const worldPoint=new T.Vector3(), lo=new T.Vector3(Infinity,Infinity,Infinity),hi=lo.clone().multiplyScalar(-1);
   const q=new Float64Array(p.length);
   let clip=false,left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
   for(let k=0;k<p.length;k+=3){
     worldPoint.fromArray(p,k).applyMatrix4(m.matrixWorld);
     lo.min(worldPoint);hi.max(worldPoint);
     worldPoint.applyMatrix4(VP);
     const {x,y,z}=worldPoint;
     if(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>1)clip=true;
     q[k]=(.5+x/2)*W; q[k+1]=(.5-y/2)*H;q[k+2]=z;
     left=Math.min(left,q[k]);right=Math.max(right,q[k]);top=Math.min(top,q[k+1]);bottom=Math.max(bottom,q[k+1]);
   }
   const raw=m.geometry.index?.array;
   local.fill(0);
   let area=0;
   if(raw){for(let a=0;a<raw.length;a+=3)area+=raster(q,raw[a],raw[a+1],raw[a+2],id);}
   else for(let a=0;a<q.length/3;a+=3)area+=raster(q,a,a+1,a+2,id);
   // Undo whole-model normalization for distances, not projection.
   const unscale=x=>x.sub(rig.world.position).divideScalar(rig.world.scale.x).toArray();
   state.push({id:m.parent.name,lo:unscale(lo),hi:unscale(hi),box:[left,top,right,bottom],clip,area,visible:0});
 }
 if(wanted.has(frame))masks[frame]=Buffer.from(labels.map(k=>k+1)).toString('base64');
 for(const id of labels)if(id>=0)state[id].visible++;
 rows.push({frame,parts:Object.fromEntries(state.map(s=>[s.id,{...s,ratio:s.area?s.visible/s.area:null}]))});
}
const order=rig.solids.map(({m})=>m.parent.name);
process.stdout.write(JSON.stringify({digest,width:W,height:H,fixes:controls.fixes,order,masks,rows},(k,v)=>typeof v==='number'?+v.toFixed(6):v));
