// Rex Video · 动态图解. Offline drawing and absolute frame time. No executable content from the director.
export const style={lighting:false,shadows:false};
const modes=['flow','split','merge','exchange','loop','compare'];
const looks=['glass','print','orbit'];
const fail=message=>{throw Error('动态图解：'+message)};
const validText=(x,len)=>typeof x==='string' && x.trim() && Array.from(x).length<=len && !/[\u0000-\u001f\u007f]/.test(x);
const validId=s=>typeof s==='string' && /^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/.test(s) && s.length<=64;
const codePattern=/^\s*[Mm][0-9. \n\r\t,\-+MmZzLlHhVvCcSsQqTtAaEe]+$/;

function read(prompt){
  let spec;
  try{spec=JSON.parse(prompt)}catch{fail('prompt 需要含 nodes 的 JSON 字符串')}
  if(!Array.isArray(spec?.nodes)) fail('nodes 需要数组');
  const {mode='flow',look='glass',title='',paths={},iconOnly=false}=spec;
  if(typeof iconOnly!=='boolean')fail('iconOnly 仅允许布尔值');
  if(!modes.includes(mode) || !looks.includes(look))fail('mode 或 look 不在菜单里');
  if(title!=='' && !validText(title,16))fail('标题最多 16 字单行原文');
  const count=spec.nodes.length;
  if(count<2 || count>5)fail('需要 2–5 个节点');
  if(['exchange','compare'].includes(mode) && count!==2)fail('双向或对照需要 2 个节点');
  if(['split','merge'].includes(mode) && count<3)fail('分流或汇合需要至少 3 个节点');
  const nodes=spec.nodes.map(pair=>{
    if(!Array.isArray(pair)||pair.length!==2||!validText(pair[0],8)||!validId(pair[1]))
      fail('每项需要 [1–8 字原文标签,图标id]，无图标用空字符串');
    return [...pair];
  });
  if(!paths || typeof paths!=='object'||Array.isArray(paths))fail('paths 格式有误');
  for(const [id,d] of Object.entries(paths)){
    if(!id || !validId(id) || typeof d!=='string'|| d.length>8192 || !codePattern.test(d))fail('paths 只接受图库路径数据');
  }
  return {mode,look,title:iconOnly?'':title,nodes,paths,iconOnly};
}

export function checkSource(source,prompt){
  const {title,nodes,mode}=read(prompt);
  const labels=nodes.map(n=>n[0]);
  if(title && !source.includes(title)){
    // A quoted noun may occur inside a continuous title. Never normalise node labels.
    const plain=source.replace(/「[^「」]+」|『[^『』]+』|“[^“”]+”|‘[^‘’]+’/gu,s=>s.slice(1,-1));
    if(!plain.includes(title))fail('标题须来自连续原文：'+title);
  }
  for(const word of labels)if(!source.includes(word))fail('标签须逐字出现在原句：'+word);
  if((mode==='flow'||mode==='loop') && /→|->|⇒/.test(source)){
    let p=0;
    for(const word of labels){
      const i=source.indexOf(word,p);
      if(i===-1)fail('请按原文箭头顺序排列各项');
      p=i+word.length;
    }
  }
}

// Times use fractions of the shot. One clock drives rays, impacts, camera and audio.
function score(mode,n){
  const edges=[], hits=[], start=Array(n).fill(0);
  const edge=(a,b,from,to)=>{edges.push({a,b,from:+from.toFixed(6),to:+to.toFixed(6)});hits.push(to)};
  if(mode==='flow'||mode==='loop'){
    const m=mode==='loop'?n:n-1, stride=.68/m;
    for(let i=0;i<m;i++){
      const begin=.11+stride*i, end=begin+stride*.88;
      edge(i,(i+1)%n,begin,end);
      if(i<n-1)start[i+1]=end-.22*stride;
    }
  }else if(mode==='merge'||mode==='split'){
    const split=mode==='split';
    for(let j=0;j<n-1;j++){
      const lag=j/(n-2);
      edge(split?0:j, split?j+1:n-1,.16+.18*lag,.54+.20*lag);
      if(split)start[j+1]=.46+.20*lag;
      else start[j]=.055*lag;
    }
    if(!split)start[n-1]=.46;
  }else if(mode==='exchange'){
    start[1]=.065;
    edge(0,1,.12,.50);edge(1,0,.39,.76);
  }else{
    start[1]=.27;hits.push(.32,.60,.78);
  }
  return {edges,hits,start};
}

export function describe(prompt='',seconds=8){
  const {mode,look,title,nodes,paths,iconOnly}=read(prompt);
  const {edges,hits}=score(mode,nodes.length);
  const events=[.035,...hits].map(u=>({start:+(seconds*u).toFixed(4)}));
  return {mode,look,title,nodes,...(iconOnly?{iconOnly:true}:{}),icons:nodes.map(([,id],i)=>Object.hasOwn(paths,id)?'library':localIcon(id,i).source),edges,events};
}

// See LICENSE.lucide for the four standalone preview paths.
const preview={
  "camera": "M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4zM9 13A3 3 0 1 1 15 13A3 3 0 1 1 9 13Z",
  "mic": "M12 19v3M19 10v2a7 7 0 0 1-14 0v-2M12 2H12A3 3 0 0 1 15 5V12A3 3 0 0 1 12 15H12A3 3 0 0 1 9 12V5A3 3 0 0 1 12 2Z",
  "captions": "M5 5H19A2 2 0 0 1 21 7V17A2 2 0 0 1 19 19H5A2 2 0 0 1 3 17V7A2 2 0 0 1 5 5ZM7 15h4m4 0h2M7 11h2m4 0h4",
  "clapperboard": "M12.296 3.464l3.02 3.956M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3zM3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM6.18 5.276l3.1 3.899"
};
function localIcon(id,i){
  if(Object.hasOwn(preview,id))return {d:preview[id],source:'preview'};
  // An unlabelled original polyhedron changes its symmetry per node, never a guessed icon.
  const m=3+(i+2)%5;
  let d='';for(let j=0;j<m;j++){
    const a=TAU*j/m-.5*Math.PI,b=a+TAU/m;
    d+='M12 12L'+(12+9*Math.cos(a))+' '+(12+9*Math.sin(a))+'L'+(12+9*Math.cos(b))+' '+(12+9*Math.sin(b));
  }
  return {d,source:'geometry'};
}

const TAU=Math.PI*2, clamp=x=>Math.max(0,Math.min(1,x));
const linear=(a,b,t)=>a+(b-a)*t;
const mix=(a,b,t)=>a.map((x,i)=>linear(x,b[i],t));
const ease=t=>clamp(t)**2*(3-2*clamp(t));
const unit=(t,a,b)=>clamp((t-a)/(b-a));
const smooth=(t,a,b)=>ease(unit(t,a,b));
const plus=([x,y],[dx,dy],s=1)=>[x+dx*s,y+dy*s];
const polar=(r,angle)=>[r*Math.cos(angle),r*Math.sin(angle)];
const alpha=(color,opacity)=>color+Math.round(clamp(opacity)*255).toString(16).padStart(2,'0');

// Adapted from d3-interpolate/src/zoom.js 3.0.1. Copyright 2010–2021 Mike Bostock.
// ISC notice in LICENSE-d3-interpolate. The view width is in world-space pixels.
export function zoom(a,b,rho=1.45){
  const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy),w0=a[2],w1=b[2];
  if(d<1e-6)return t=>[a[0]+dx*t,a[1]+dy*t,w0*(w1/w0)**t];
  const k=rho*rho*d,delta=w1*w1-w0*w0;
  const r0=-Math.asinh((delta+k*k)/(2*w0*k)),r1=-Math.asinh((delta-k*k)/(2*w1*k));
  return t=>{
    const r=linear(r0,r1,t),u=w0/k*(Math.cosh(r0)*Math.tanh(r)-Math.sinh(r0));
    return [a[0]+dx*u,a[1]+dy*u,w0*Math.cosh(r0)/Math.cosh(r)];
  };
}

// Work in world-space pixels. The long axis follows a sequence. A fan expands across it.
export function stage(plan,W,H){
  const {mode,nodes,title}=plan,n=nodes.length,wide=W>H;
  const {edges,hits,start}=score(mode,n);
  const along=(l,s)=>wide?[l,s]:[s,l];
  const places=[],tracks=[];
  const fan=mode==='split'||mode==='merge';
  const split=mode==='split';
  const centre=[W/2,H/2+(title?(wide?57:65):-16)];
  let r,cap;
  if(fan){
    const root=split?1:-1,span=[0,0,450,466,532][n-1];
    r=(wide?136:146)-(n-3)*12;
    cap=wide?Math.min(480,2*span/(n-2)-32):392;
    for(let i=0;i<n;i++){
      const hub=i===(split?0:n-1);
      const a=hub?0:2*(split?i-1:i)/(n-2)-1;
      const p=hub?along(0,-root*(wide?211:246)):along(a*span,root*((wide?228:288)-64*a*a));
      places.push({p,r:r*(hub?1.18:1),cap:hub?(wide?618:465):cap});
    }
  }else if(mode==='loop' && n>2){
    r=n===3?149:n===4?132:wide?105:118;
    const rx=wide?554:304,ry=wide?(n===5?262:245):535;
    for(let i=0;i<n;i++){
      const a=TAU*i/n-Math.PI/2+(wide?-Math.PI/2:0);
      places.push({p:[rx*Math.cos(a),ry*Math.sin(a)],r,cap:wide?410:n===5?318:375,
        tangent:[-rx*Math.sin(a),ry*Math.cos(a)]});
    }
  }else{
    r=[0,0,184,154,129,110][n];
    const span=[0,0,378,517,612,650][n];
    for(let i=0;i<n;i++){
      const swap=mode==='compare';
      const h=n===2?(swap?68:0):wide?87:160;
      const offset=h*(i%2===0?-1:1);
      places.push({p:along(span*(2*i/(n-1)-1),offset),r,
        cap:wide?Math.min(565,2*span/(n-1)-32):Math.min(660,940-2*h)});
    }
  }
  for(const e of edges){
    const A=places[e.a],B=places[e.b],p=A.p,q=B.p;
    let c1,c2;
    if(A.tangent){
      const k=4/3*Math.tan(Math.PI/(2*n));
      c1=plus(p,A.tangent,k);c2=plus(q,B.tangent,-k);
    }else if(fan){
      c1=mix(p,q,.1);c2=mix(p,q,.90);
      const cross=wide?1:0;
      c1[cross]=linear(p[cross],q[cross],.62);
      c2[cross]=linear(p[cross],q[cross],.38);
    }else{
      const bend=mode==='loop'||mode==='exchange'?252:wide?93:175;
      const side=(e.a<e.b?1:-1)*(n>2&&e.a%2? -1:1);
      c1=plus(mix(p,q,.33),along(0,bend*side));
      c2=plus(mix(p,q,.67),along(0,bend*side*(n===2?1:-.4)));
    }
    const point=(t,shift=0)=>{
      const a=mix(p,c1,t),b=mix(c1,c2,t),c=mix(c2,q,t);
      const x=mix(a,b,t),y=mix(b,c,t),z=mix(x,y,t);
      const theta=Math.atan2(y[1]-x[1],y[0]-x[0]);
      return {p:plus(z,polar(shift,theta+Math.PI/2)),theta};
    };
    // A fixed midpoint hides the arrow behind the source caption in vertical transfers.
    // Find a nearby point with space for the two chevrons and an unobscured label.
    const clearance=t=>{
      const [x,y]=point(t).p;
      let free=Infinity;
      for(const [i,{p:[a,b],r,cap}] of places.entries()){
        const w=Math.min(cap,Array.from(nodes[i][0]).length*54);
        const h=Math.min(54,cap/Array.from(nodes[i][0]).length);
        const label=Math.max(Math.abs(x-a)-w/2,Math.abs(y-b-r*1.12-24-h*.51)-h/2);
        free=Math.min(free,label,Math.hypot(x-a,y-b)-r*1.10);
      }
      return Math.min(47,free)-Math.abs(t-.5)*13;
    };
    let arrow=.5;
    for(let j=6;j<=14;j++)if(clearance(j/20)>clearance(arrow))arrow=j/20;
    tracks.push({...e,point,arrow});
  }

  // Land on meaningful beats, then pull back until the whole relation is readable.
  const keys=[];
  const shot=(t,p,z)=>keys.push([t,[p[0],p[1]+(wide?63:34),W/z]]);
  const focus=i=>places[i].p;
  if(fan){
    const lead=0;
    const end=split?Math.floor((n-2)/2)+1:n-1;
    shot(0,focus(lead),2.10);shot(.11,focus(lead),1.77);
    shot(.28,mix(focus(lead),[0,0],.75),1.08);
    shot(.48,[0,0],1.01);
    const finish=mix([0,0],focus(end),split?(wide?.11:.38):.90);
    for(const t of [.72,.77])shot(t,finish,split?(wide?1.025:1.12):1.62);
  }else if(mode==='compare'){
    shot(0,focus(0),1.76); shot(.18,focus(0),1.54);
    shot(.47,focus(1),1.52); shot(.56,focus(1),1.44);
    shot(.79,[0,0],1.02);
  }else if(mode==='exchange'||(mode==='loop'&&n===2)){
    shot(0,focus(0),1.67);shot(.11,focus(0),1.49);
    shot(.31,[0,0],1.05);shot(.50,mix([0,0],focus(1),.71),1.41);
    shot(.66,[0,0],1.05);shot(.76,mix([0,0],focus(0),.5),1.26);
  }else{
    shot(0,focus(0),n>3?2.18:1.85);
    shot(.115,focus(0),n>3?1.75:1.52);
    for(const e of tracks)shot(e.to,focus(e.b),n===2?1.52:1.45);
    shot(.786,focus(tracks.at(-1).b),1.39);
  }
  shot(.93,[0,-22],.985);shot(1,[0,-22],1);
  const cameras=keys.slice(1).map(([t,p],i)=>({a:keys[i][0],b:t,project:zoom(keys[i][1],p,wide?1.31:1.15)}));
  const camera=u=>{
    const lens=cameras.find(k=>u<=k.b)||cameras.at(-1);
    const [x,y,w]=lens.project(smooth(u,lens.a,lens.b));
    const z=W/w;
    return {x,y,z,screen:p=>plus(centre,[p[0]-x,p[1]-y],z)};
  };
  return {tracks,places,start,hits,camera,centre};
}

const colors={
  glass:{bg:'#060e21',text:'#ecf9ff',ramp:['#36e4fa','#a891ff','#fc8bc7','#feca69','#5afbd2']},
  print:{bg:'#fff3da',text:'#121733',ramp:['#ff5432','#36b0fa','#ffcb32','#43d8ba','#ff77ae']},
  orbit:{bg:'#100822',text:'#fff7eb',ramp:['#ff8c5a','#54d5e0','#df8dfd','#eece64','#87a6ff']},
};
function gradient(g,...stops){
  stops.forEach((s,i)=>Array.isArray(s)?g.addColorStop(...s):g.addColorStop(i/(stops.length-1),s));
  return g;
}
function line(c,p,q,color,w=1){
  c.beginPath();c.moveTo(...p);c.lineTo(...q);c.strokeStyle=color;c.lineWidth=w;c.stroke();
}
function disc(c,p,r,color){
  c.beginPath();c.arc(...p,r,0,TAU);c.fillStyle=color;c.fill();
}
function halo(c,p,r,color,k){
  const g=gradient(c.createRadialGradient(...p,0,...p,r),alpha(color,k),alpha(color,k*.31),alpha(color,0));
  c.fillStyle=g;c.fillRect(p[0]-r,p[1]-r,r*2,r*2);
}
function shape(c,points,fill,stroke,w=1){
  c.beginPath();points.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();
  if(fill){c.fillStyle=fill;c.fill()}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke()}
}
function orbit(c,rx,ry,angle,start,end,color,w=1){
  c.beginPath();c.ellipse(0,0,rx,ry,angle,start,end);c.strokeStyle=color;c.lineWidth=w;c.stroke();
}
function canvasOf(w,h){
  const a=document.createElement('canvas');a.width=w;a.height=h;return a;
}

// Parallax artwork is procedural and baked only once for each shot.
function scenery(k,look,pal){
  const {width:W,height:H,random}=k,print=look==='print',glass=look==='glass';
  const space=canvasOf(W+400,H+400),c=space.getContext('2d');
  const {width:w,height:h}=space;
  c.fillStyle=pal.bg;c.fillRect(0,0,w,h);
  if(print){
    c.save();c.translate(w*.48,h*.47);c.rotate(-.35);
    for(let i=0;i<15;i++){
      c.beginPath();c.moveTo(-2200,-410+i*12);
      c.bezierCurveTo(-260,-1540+i*68,10,1050-i*51,1950,-780+i*86);
      c.strokeStyle='#ff824435';c.lineWidth=3;c.stroke();
    }
    for(let i=-1200;i<1200;i+=19)for(let j=-1200;j<1200;j+=19){
      const z=clamp((Math.abs(i*.82+j*.42)-198)/685);
      if(z>0)disc(c,[i,j],z*4.2,'#24243a31');
    }
    c.restore();
    for(let j=0;j<23000;j++){
      c.fillStyle=j%2?'#67462d13':'#442f180e';
      c.fillRect(random(j)*w,random(j+24500)*h,1.5,1.5);
    }
  }else if(glass){
    halo(c,[w*.18,h*.20],1180,'#176693',.56);
    halo(c,[w*.93,h*.76],1140,'#5940c2',.48);
    halo(c,[w*.7,h*.52],970,'#275dc1',.24);
    c.save();c.translate(w*.5,h*.5);c.rotate(-.385);
    for(let i=-1800;i<1800;i+=64){
      line(c,[i,-1800],[i,1800],'#87c7ff0d',1);
      line(c,[-1800,i],[1800,i],'#87c7ff0d',1);
      for(let j=-1800;j<1800;j+=64)disc(c,[i,j],1.25,'#a5cfff30');
    }
    for(let side of [-1,1]){
      c.save();c.scale(side,side);
      for(let i=0;i<22;i++){
        c.beginPath();c.moveTo(-1700,50+i*33);
        c.bezierCurveTo(-240,1800-i*20,380,-850-i*34,1530,1150-i*100);
        c.lineWidth=1.7;c.strokeStyle=alpha(side>0?'#52ddff':'#bba7fa',.045+i*.0035);c.stroke();
      }
      c.restore();
    }
    c.restore();
  }else{
    c.save();c.translate(w/2,h/2);c.rotate(-.47);c.scale(1,.51);
    halo(c,[-563,-300],1290,'#892b64',.64);
    halo(c,[558,276],1230,'#3432af',.62);
    c.globalCompositeOperation='lighter';
    for(let i=0;i<85;i++){
      const x=2850*(random(i)-.5),y=395*(random(i+90)-.5);
      halo(c,[x,y],108+260*random(i+177),i%2?'#fe6645':'#5d54e8',.028+random(i+236)*.035);
    }
    c.restore();
    for(let i=0;i<2600;i++){
      const x=w*random(i),y=h*random(i+2653),r=.24+random(i+5400)**6*1.95;
      disc(c,[x,y],r,alpha('#fff5db',.25+random(i+8152)*.60));
      if(r>2.06)halo(c,[x,y],17,'#bfc4ff',.23);
    }
  }
  return (ctx,camera,t)=>{
    const x=W/2-camera.x*.19,y=H/2-camera.y*.19;
    const scale=1+(camera.z-1)*.13;
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.drawImage(space,-w/2,-h/2);ctx.restore();
    if(!print)for(let i=0;i<50;i++){
      const x=(2*W+W*random(i+379)-camera.x*.35+t*5)%W,y=(2*H+H*random(i+586)-t*11-camera.y*.35)%H;
      const k=.5+.5*Math.sin(t*1.8+i*88);
      const color=alpha('#ffffff',.12+k*.45);
      if(i%7===0){line(ctx,[x-6*k,y],[x+6*k,y],color,1.7);line(ctx,[x,y-8*k],[x,y+8*k],color,1.7)}
      else disc(ctx,[x,y],1.4+k,color);
    }
  };
}

// Disassemble the *actual* icon strokes, not a generic burst. Reassemble along the receiving icon.
function emblem(raw,index,ctx){
  const path=new Path2D(raw);
  const cell=canvasOf(96,96),g=cell.getContext('2d',{willReadFrequently:true});
  g.scale(4,4);g.lineCap='round';g.lineJoin='round';g.lineWidth=1.95;g.stroke(path);
  const pixels=g.getImageData(0,0,96,96).data,points=[];
  for(let i=0;i<96*96;i++)if(pixels[i*4+3]>140)points.push([(i%96-48)/80,((i/96|0)-48)/80]);
  if(!points.length)fail('图标路径不可绘制');
  const cells=Array.from({length:172},(_,j)=>points[Math.floor(ctx.random(index*1000+j)*points.length)]);
  function draw(c,look,color,ink,energy){
    c.save();c.scale(5,5);c.translate(-12,-12);
    c.lineCap=c.lineJoin='round';
    if(look!=='print'){
      c.save();c.translate(0,.34);c.strokeStyle='#070e20bc';c.lineWidth=2.35;c.stroke(path);c.restore();
      c.lineWidth=3.25;c.strokeStyle=alpha(color,.25+.26*energy);c.stroke(path);
      c.lineWidth=1.85;c.strokeStyle='#fffefa';c.stroke(path);
    }else{
      c.lineWidth=2.45;c.strokeStyle=ink;c.stroke(path);
    }
    c.restore();
  }
  return {draw,cells};
}

function glassBody(c,color,t,energy,i){
  const notch=18;
  c.save();
  c.rotate(.064*Math.sin(t*1.9+i));
  const polygon=[[-100+notch,-93],[100-notch,-93],[100,-93+notch],[100,93-notch],[100-notch,93],[-100+notch,93],[-100,93-notch],[-100,-93+notch]];
  const bevel=gradient(c.createLinearGradient(-102,-87,91,84),'#f6ffff',color,'#091126',color,'#dbedff');
  for(let j=3;j>=1;j--){
    c.save();c.translate(-2*j,5*j);shape(c,polygon,'#0c1831',alpha(color,.54-j*.09),1.9);c.restore();
  }
  shape(c,polygon,gradient(c.createLinearGradient(-80,-95,100,110),color,'#20354f','#09132c','#192847',color),bevel,4.2);
  c.clip();
  halo(c,[68*Math.cos(t+i),-83],170,color,.48);
  halo(c,[-80,108],160,color,.34+energy*.2);
  for(let j=0;j<4;j++){
    const k=j*3+15*Math.sin(t+i);
    line(c,[-120,-27+k],[116,-94+k],'#fdffff0f',2.0);
  }
  shape(c,[[-128,-122],[155,-112],[-121,9]],'#ffffff15');
  c.scale(.9,.89);shape(c,polygon,null,alpha(color,.74),1.4);
  c.restore();
  for(let s=0;s<4;s++){
    c.save();c.rotate(s*TAU/4);
    for(let j=0;j<11;j++){
      const dx=8.3*(j-5),dy=3+6*(.5+.5*Math.sin(.55*j+t*3+s));
      line(c,[dx,-113],[dx,-113-dy],alpha(color,.55+energy*.39),j===5?3:1.5);
    }
    c.restore();
  }
}

function printBody(c,color,t,ink,i){
  c.save();c.rotate(-.115+.06*Math.sin(1.95*t+i));
  let points=[];
  if(i%3===1){
    for(let j=0;j<8;j++)points.push(polar(108,(j+.5)*TAU/8));
  }else if(i%3===2){
    points=[[-101,-81],[83,-101],[105,79],[-89,101]];
  }else{
    for(let j=0;j<28;j++)points.push(polar(j%2?92:116,j*TAU/28));
  }
  c.save();c.translate(9,11);shape(c,points,ink,ink,6.5);c.restore();
  shape(c,points,color,ink,6.8);
  c.clip();
  for(let j=0;j<18;j++){
    line(c,[-101+8*j,129],[19+8*j,14],alpha(ink,.22),2.8);
  }
  line(c,[-80,-65],[-1,-98],'#fff6eaba',5);
  c.restore();
}

function planet(c,color,t,energy,i){
  const phi=-.37+.135*Math.sin(.9*t+i),a=t*1.67+i;
  const belt=(from,to)=>{
    for(const [size,w,k] of [[1.07,1,.5],[1,4,.8],[.97,1,.61],[.95,1,.37]]){
      orbit(c,141*size,36*size,phi,from,to,alpha(color,k),w);
    }
  };
  belt(Math.PI,TAU);
  const orb=gradient(c.createRadialGradient(-57,-69,4,-20,-16,127),'#fff7db',color,'#371f4a','#080c28','#2f2350');
  c.save();disc(c,[0,0],97,orb);c.clip();c.rotate(phi);
  for(let j=0;j<17;j++){
    const dy=-136+j*14+6*Math.sin(j*4.4+t*.71);
    c.beginPath();c.moveTo(-155,dy);
    c.bezierCurveTo(-92,50+dy+9*Math.sin(t+j*.22),92,56+dy,163,dy-3);
    c.strokeStyle=j%3===1?'#100d3b21':'#fffce817';c.lineWidth=2+3*(j%3);c.stroke();
  }
  halo(c,[0,0],109,'#140b29',.7-energy*.09);
  c.restore();
  orbit(c,97,97,0,0,TAU,alpha(color,.73),1.8);
  orbit(c,99,99,0,Math.PI*.86,Math.PI*1.61,'#fff4d5',1.8);
  const x=Math.cos(a)*142,y=Math.sin(a)*37;
  const p=[x*Math.cos(phi)-y*Math.sin(phi),x*Math.sin(phi)+y*Math.cos(phi)];
  belt(0,Math.PI);
  if(Math.sin(a)>0||Math.hypot(x,y)>105){
    halo(c,p,24,color,.7);disc(c,p,7.3,'#fff9e5');
  }
}

function token(c,item,plan,t,active,energy,reveal){
  const {p,r,i,icon,color}=item,pal=colors[plan.look];
  c.save();c.translate(...p);
  const s=r/100*active*(1+.1*energy);
  c.scale(s,s);
  if(plan.look==='print')printBody(c,color,t,pal.text,i);
  else{
    halo(c,[0,0],203+energy*55,color,.39+.22*energy);
    if(plan.look==='glass')glassBody(c,color,t,energy,i);
    else planet(c,color,t,energy,i);
  }
  c.globalAlpha*=reveal;
  icon.draw(c,plan.look,color,pal.text,energy);
  c.restore();
}

function network(c,e,items,plan,u,t){
  const A=items[e.a],B=items[e.b],print=plan.look==='print',ink=colors[plan.look].text;
  const v=unit(u,e.from,e.to);
  const draw=smooth(v,0,.80);
  if(!draw)return;
  const paint=gradient(c.createLinearGradient(...A.p,...B.p),A.color,B.color);
  const stroke=(offset,w,color,strength)=>{
    c.beginPath();
    for(let j=0;j<=48;j++){
      const p=j*draw/48,d=Math.sin(Math.PI*p)*offset;
      const point=e.point(p,d).p;
      if(j===0)c.moveTo(...point);else c.lineTo(...point);
    }
    c.save();c.globalAlpha*=strength;c.lineWidth=w;c.strokeStyle=color;c.stroke();c.restore();
  };
  if(print){stroke(0,24,ink,.96);stroke(0,15,paint,.99)}
  else{
    stroke(0,44,paint,.082);stroke(0,22,paint,.13);stroke(0,6,paint,.86);
    for(const d of [-1,1])stroke((13+5*Math.sin(t*4.6))*d,1.9,paint,.59);
  }
  if(draw>e.arrow){
    c.save();c.globalAlpha*=smooth(draw,e.arrow,e.arrow+.18);
    const {p,theta}=e.point(e.arrow);
    c.translate(...p);c.rotate(theta);
    for(const x of [-12,7]){
      const z=x+3*Math.sin(5*t);
      const v=[[z-8,-15],[z+8,0],[z-8,15]];
      for(const [color,w] of [[print?'#fff3da':'#09122a',11],[print?ink:'#e6fcff',5.5]]){
        c.beginPath();c.moveTo(...v[0]);c.lineTo(...v[1]);c.lineTo(...v[2]);
        c.strokeStyle=color;c.lineWidth=w;c.stroke();
      }
    }
    c.restore();
  }
  if(v<.60)return;
  for(let i=0;i<3;i++){
    const z=(i/3+t*.5)%1,p=e.point(z).p;
    const k=smooth(v,.6,.85)*Math.sin(z*Math.PI)**2;
    if(!print)halo(c,p,29,A.color,.54*k);
    disc(c,p,4,alpha(print?ink:'#ffffff',k));
  }
}

function transfer(c,e,items,plan,u,random){
  if(u<e.from||u>e.to)return;
  const A=items[e.a],B=items[e.b],print=plan.look==='print';
  const v=unit(u,e.from,e.to),amp=Math.sin(Math.PI*v);
  const base=e.point(ease(v));
  if(!print)halo(c,base.p,153,A.color,amp*.62);
  c.save();c.globalAlpha*=smooth(v,0,.08)*(1-smooth(v,.92,1));
  const count=A.icon.cells.length;
  for(let j=0;j<count;j++){
    const rand=random(4321+j),dir=random(8111+j)-.5;
    const k=ease(unit(v,.30*rand,.70+.30*rand)),spread=Math.sin(Math.PI*k);
    const phase=7*k+21*rand;
    const {p,theta}=e.point(k,spread*dir*(99+57*Math.sin(phase)));
    let q=plus(p,A.icon.cells[j],A.r*(1-smooth(k,0,.36)));
    q=plus(q,B.icon.cells[j],B.r*smooth(k,.64,1));
    const color=print?(j%4===0?'#14162e':k<.46?A.color:B.color):j%3?'#f2ffff':k<.52?A.color:B.color;
    const w=2.3+3.9*random(911+j);
    line(c,q,plus(q,polar(-(1+spread*(15+28*rand)),theta+.27*dir)),color,w);
  }
  c.restore();
}

function compare(c,camera,W,H,plan,u,t){
  const vertical=W>H,ink=colors[plan.look].text,print=plan.look==='print';
  const p=camera.screen([0,0]);
  c.save();c.translate(...p);c.rotate((vertical?0:Math.PI/2)+.15*(smooth(u,.08,.42)*2-1));
  const d=3*Math.max(W,H);
  c.fillStyle=alpha(colors[plan.look].ramp[1],print?.176:.106);c.fillRect(0,-d,d,d*2);
  line(c,[0,-d],[0,d],alpha(ink,.46),print?6:2);
  for(let i=0;i<3;i++){
    const q=[0,((t*.32+i/3)%1-.5)*2370];
    if(!print)halo(c,q,65,'#ffffff',.44);
    disc(c,q,6,ink);
  }
  c.restore();
}

const font='"PingFang SC","Hiragino Sans GB","Noto Sans CJK SC",sans-serif';
function setType(c,word,maxSize,cap){
  c.textAlign='center';c.textBaseline='middle';
  c.font='800 '+maxSize+'px '+font;
  const size=Math.min(maxSize,maxSize*cap/c.measureText(word).width);
  c.font='800 '+size+'px '+font;
  return [c.measureText(word).width,size];
}
function label(c,item,plan,camera,opacity,W,H){
  const {p,r,cap,name}=item,wide=W>H,print=plan.look==='print',pal=colors[plan.look];
  const [x,y]=camera.screen([p[0],p[1]+r*1.12]);
  const [w,h]=setType(c,name,Math.min(76,54*camera.z),cap*camera.z);
  const yy=y+Math.max(17,24*camera.z)+h*.51;
  const margin=Math.min(x-w/2,W-x-w/2,yy-h/2-(plan.title?(wide?153:243):0),H-yy-h/2);
  const a=smooth(margin,2,48)*opacity;
  if(a<.001)return;
  c.save();c.globalAlpha=a;c.translate(x,yy);
  c.lineJoin='round';c.lineWidth=h*.21;
  c.strokeStyle=alpha(pal.bg,.87);c.strokeText(name,0,0);
  if(!print){c.shadowBlur=13;c.shadowColor=pal.bg}
  c.fillStyle=pal.text;c.fillText(name,0,0);c.restore();
}
function heading(c,plan,W,H,t){
  if(!plan.title)return;
  const wide=W>H,pal=colors[plan.look],print=plan.look==='print';
  c.save();const y=wide?89:164;
  c.fillStyle=gradient(c.createLinearGradient(0,0,0,y+105),alpha(pal.bg,.98),alpha(pal.bg,.95),[.65,alpha(pal.bg,.89)],alpha(pal.bg,0));
  c.fillRect(0,0,W,y+105);
  c.translate(W/2,y);
  const [w,h]=setType(c,plan.title,wide?72:89,W*.84);
  c.fillStyle=pal.text;
  if(print){
    c.save();c.rotate(-.046);
    c.fillStyle=pal.ramp[2];c.fillRect(-w*.55,h*.14,w*1.1,h*.39);c.restore();
  }
  c.fillText(plan.title,0,0);
  if(!print){
    const x=w*.57;
    for(const s of [-1,1]){
      const p=[s*(x+8*Math.sin(2*t)),0];
      halo(c,p,29,pal.ramp[0],.61);
      shape(c,[[p[0]-8,0],[p[0],-12],[p[0]+8,0],[p[0],12]],pal.ramp[0]);
    }
  }
  c.restore();
}

export default function build(k){
  const {T,scene,width:W,height:H,prompt,random,spring}=k;
  const canvas=canvasOf(W,H),c=canvas.getContext('2d',{alpha:false});
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;
  scene.background=texture;
  const plan=read(prompt),pal=colors[plan.look],art=scenery(k,plan.look,pal);
  const {places,tracks,start,camera,centre}=stage(plan,W,H);
  const items=places.map((place,i)=>{
    const [name,id]=plan.nodes[i];
    const data=Object.hasOwn(plan.paths,id)?plan.paths[id]:localIcon(id,i).d;
    return {...place,i,name,color:pal.ramp[i],icon:emblem(data,i,k),at:start[i],
      incoming:tracks.filter(e=>e.b===i),outgoing:tracks.filter(e=>e.a===i)};
  });
  c.lineCap='round';c.lineJoin='round';
  return ({t,u})=>{
    const cam=camera(u);
    art(c,cam,t);
    if(plan.mode==='compare')compare(c,cam,W,H,plan,u,t);
    const state=items.map(item=>{
      const {at,incoming,outgoing}=item;
      const impact=Math.max(0,...incoming.map(e=>Math.exp(-(((u-e.to)/.034)**2))));
      const spent=Math.max(0,...outgoing.map(e=>{
        const v=unit(u,e.from,e.to);
        return smooth(v,0,.22)*(1-smooth(v,.34,.82));
      }));
      const revealed=incoming.length&&at!==0&&plan.mode!=='exchange'
        ? smooth(u,at,incoming[0].to):1;
      const age=(u-at)*k.seconds;
      const enter=at===0?.76+.24*spring(t+.025,'headline'):spring(age,'headline');
      const opacity=at===0?1:smooth(age,0,.12);
      return {opacity,scale:Math.max(0,enter),impact,lit:revealed*(1-.82*spent)};
    });
    c.save();c.translate(...centre);c.scale(cam.z,cam.z);c.translate(-cam.x,-cam.y);
    for(const e of tracks)network(c,e,items,plan,u,t);
    for(const item of items){
      const v=state[item.i];if(!v.opacity||!v.scale)continue;
      c.save();c.globalAlpha=v.opacity;
      token(c,item,plan,t,v.scale,v.impact,v.lit);c.restore();
    }
    for(const e of tracks)transfer(c,e,items,plan,u,random);
    c.restore();
    if(!plan.iconOnly){
      for(const item of items)label(c,item,plan,cam,state[item.i].opacity,W,H);
      heading(c,plan,W,H,t);
    }
    texture.needsUpdate=true;
  };
}
