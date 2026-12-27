import * as T from 'three';
import {smooth,rand,canvasTex} from './sky.js';
import {point} from './shapes.js';
export function expand(item,start,h,cfg){
 if(cfg.from==='laptop')return;
 // Do not inherit the laptop's exploded view for unrelated models.
 h.p.copy(start.p);h.s.copy(start.s);h.q.copy(start.q);
 const side=Math.sign(h.p.x)||1;
 if(cfg.from==='planet'){
   const az=Math.round(Math.atan2(h.p.x,h.p.z)*4/Math.PI)*Math.PI/4;
   h.p.add(point(14*Math.sin(az),h.p.y*.51,14*Math.cos(az)));
   h.q.premultiply(new T.Quaternion().setFromAxisAngle(point(Math.cos(az),0,-Math.sin(az)),-.6));
 }else if(cfg.from==='rocket'){
   const az=Math.atan2(h.p.z,h.p.x);
   h.p.add(point(Math.cos(az)*11,h.p.y*.32,Math.sin(az)*11));
 }else{
   h.p.multiplyScalar(1.52);h.p.z+=4.2*Math.sin(h.p.x*.2)+rand(item.id)*3;
   if(cfg.fold){h.p.x*=.38;h.p.z+=Math.abs(start.p.x)*1.6}
   else h.p.x+=side*2;
 }
}
export function extra(scene,cfg){
 const emit=cfg.ignite&&(cfg.from==='rocket'||cfg.to==='rocket');
 const jet=new T.Group();if(emit)scene.add(jet);
 const start=cfg.from==='rocket';
 if(emit){
   const hot=canvasTex(128,256,(ctx,w,h)=>{
    const b=ctx.createLinearGradient(0,0,0,h);
    for(const [f,c]of [[0,'rgba(255,248,222,0)'],[.12,'rgba(207,251,255,.96)'],[.28,'rgba(153,231,255,.92)'],[.56,'rgba(253,146,52,.54)'],[1,'rgba(244,92,31,0)']])b.addColorStop(f,c);
    ctx.fillStyle=b;ctx.fillRect(0,0,w,h);
    ctx.globalCompositeOperation='destination-in';
    const a=ctx.createLinearGradient(0,0,w,0);
    for(const [f,c]of [[0,0],[.39,.9],[.5,1],[.61,.9],[1,0]])a.addColorStop(f,'rgba(255,255,255,'+c+')');
    ctx.fillStyle=a;ctx.fillRect(0,0,w,h);
   });
   for(let i=-1;i<=1;i++){
    const sprite=new T.Sprite(new T.SpriteMaterial({map:hot,blending:T.AdditiveBlending,depthWrite:false,transparent:true,toneMapped:false}));
    sprite.position.set(i*5,i===0?-8:-5,0);sprite.scale.set(i===0?14:7,i===0?24:16,1);jet.add(sprite);
   }
 }
 const core=new T.Group();
 if(cfg.from==='planet'){
   scene.add(core);
   core.add(new T.Mesh(new T.SphereGeometry(4.3,36,18),new T.MeshBasicMaterial({color:0xe8feff})));
   for(let i=0;i<4;i++){
     const shell=new T.Mesh(new T.SphereGeometry(5.1+i*.8,32,16),new T.MeshBasicMaterial({color:0x3eefff,transparent:true,blending:T.AdditiveBlending,opacity:.13,depthWrite:false}));
     core.add(shell);
   }
 }
 return (t,A,B)=>{
   if(emit){
     const u=start?1-smooth(.52,.94,t):smooth(6.04,6.56,t);
     jet.visible=u>0;jet.position.set(0,-23,0).applyMatrix4(start?A:B);
     jet.scale.set(Math.sqrt(u),u*(.93+.09*Math.sin(71*t)),u);
   }
   const v=smooth(.99,1.52,t)*(1-smooth(2.35,3.24,t));
   core.visible=v>0;core.scale.setScalar(v);
 };
}
// Luminance bloom from the actual bright features, stored in two low resolution buffers.
export function bloom(){
 const layer=document.createElement('canvas');layer.width=360;layer.height=640;
 const c=layer.getContext('2d');
 return (ctx,t)=>{
   c.filter='brightness(.89) contrast(330%)';c.drawImage(ctx.canvas,0,0,360,640);
   ctx.save();ctx.globalCompositeOperation='screen';
   ctx.globalAlpha=.13+.27*Math.exp(-((t-1.05)**2)*65)+.18*Math.exp(-((t-5.53)**2)*110);
   ctx.filter='blur(17px)';ctx.drawImage(layer,0,0,1080,1920);
   ctx.restore();
 };
}
