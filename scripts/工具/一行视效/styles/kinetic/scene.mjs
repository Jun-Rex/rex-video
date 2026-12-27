/*
 * Rex Video kinetic. Browser module with local system fonts, no requests.
 * Adaptations of HyperFrames 04202e8a4c2e7f334636bf1e3b07dd38c77e5b43.
 * 1. kinetic-center-build.html, Copyright (c) 2026 Remocn. MIT, see REMOCN-MIT.txt.
 *    Adapted from DOM words to a centered sequence of 3D glyph positions per row.
 * 2. packages/parsers/src/springEase.ts, Copyright 2026 HeyGen, Inc.
 *    Apache-2.0, see APACHE-2.0.txt. Modified by Rex Video: retain two underdamped
 *    presets and evaluate positions by time instead of exporting SVG to GSAP.
 * No third-party typefaces, bitmaps, videos, audio, CLI or GSAP are bundled.
 */
export const style = { lighting: false, shadows: false };

const segmenter = new Intl.Segmenter('zh-Hans', {granularity:'grapheme'});
const split = text => Array.from(segmenter.segment(text), row => row.segment);
const palette = {
  '酸橙绿': { dye:'#c0ff24', shine:'#f3ff93', dim:'#517b0d', ink:'#10120f', paper:'#f8f4e5', on:'#10120f' },
  '钴蓝': { dye:'#3354ff', shine:'#79aeff', dim:'#122386', ink:'#0c0b15', paper:'#f7f5ed', on:'#faf8ec' },
  '朱红': { dye:'#ff482b', shine:'#ff986a', dim:'#9c130d', ink:'#190f10', paper:'#fff3d7', on:'#190f10' }
};

export function describe(prompt) {
  const match = /「([^」]*)」|“([^”]*)”|"([^"]*)"|《([^》]*)》/u.exec(prompt);
  const text = match?.slice(1).find(s=>s!==undefined)?.trim() || '';
  if (!text || split(text).length>20 || /[\r\n\t]/.test(text))
    throw new Error('动态排版须用「」标出一行 1–20 字原文，含空格');
  const options = prompt.replace(match[0], '');
  const color = /钴蓝|深蓝|蓝色/.test(options) ? '钴蓝' : /朱红|橘红|红色/.test(options) ? '朱红' : '酸橙绿';
  return { text, color, mode:/翻转|字墙|翻牌|翻页/.test(options) ? '翻转字墙' : '弹跳海报' };
}

// Remocn's centered incremental layout. Widths are in world units.
function centerBuild(widths, gap) {
  const positionsAt = [];
  for (let count=1; count<=widths.length; count++) {
    let total = gap*(count-1);
    for (let i=0;i<count;i++) total+=widths[i];
    let cursor=-total/2;
    const positions=[];
    for (let i=0;i<count;i++) {
      positions.push(cursor+widths[i]/2);
      cursor+=widths[i]+gap;
    }
    positionsAt.push(positions);
  }
  return positionsAt;
}

// HeyGen springEase. The two selected presets are both underdamped.
const bouncy = { mass:1, stiffness:180, damping:12 };
const stiff  = { mass:1, stiffness:300, damping:20 };
function spring(t,{mass,stiffness,damping}=bouncy) {
  if(t<=0) return 0;
  if(t>=1) return 1;
  const w0 = Math.sqrt(stiffness/mass);
  const zeta = damping/(2*Math.sqrt(stiffness*mass));
  const simT = t*Math.max(Math.min(5/(zeta*w0),10),1);
  const wd = w0*Math.sqrt(1-zeta*zeta);
  return 1-Math.exp(-zeta*w0*simT)*
    (Math.cos(wd*simT)+((zeta*w0)/wd)*Math.sin(wd*simT));
}

const tau=2*Math.PI;
const clamp = x=>Math.max(0,Math.min(1,x));
const mix = (a,b,p)=>a+(b-a)*p;
const font = '900 360px "Helvetica Neue", "PingFang SC", "Hiragino Sans GB", "Heiti SC",sans-serif';
function canvas(w,h) {
  const el=document.createElement('canvas');
  el.width=w;el.height=h;
  return el.getContext('2d');
}
function tex(T,ctx) {
  const t=new T.CanvasTexture(ctx.canvas);
  t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
  return t;
}
function glyphWidth(ctx,g) {
  if (/^\s$/u.test(g)) return .36;
  const metrics=ctx.measureText(g);
  return Math.max(.35,metrics.width/360,(metrics.actualBoundingBoxRight+metrics.actualBoundingBoxLeft)/360);
}
function lettering(T,g,face,outline,edge) {
  const c=canvas(512,512);
  c.font=font;
  c.lineJoin='round';
  const m=c.measureText(g);
  const w=m.actualBoundingBoxLeft+m.actualBoundingBoxRight;
  const h=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;
  const z=Math.min(1.17,402/Math.max(w,h,1));
  c.translate(256,256);c.scale(z,z);
  const x=(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2;
  const y=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
  if(outline) {
    c.strokeStyle=outline;c.lineWidth=41;c.strokeText(g,x,y);
  }
  c.fillStyle=face;
  c.strokeStyle=face;c.lineWidth=edge;
  c.strokeText(g,x,y);c.fillText(g,x,y);
  return tex(T,c);
}
// Balance centered lines while avoiding word breaks and dangling punctuation.
// Long unbroken tokens may still wrap to keep the whole phrase visible.
function plan(chars,widths,flip,wide) {
  const n=chars.length, gap=flip ? .048 : .032;
  const cols=Math.min(wide?(flip?8:10):(flip?4:5), Math.ceil(Math.sqrt(n*(wide?3.7:.78))));
  const total=widths.reduce((s,x)=>s+x);
  const rows=Math.max(1,Math.ceil(total/cols));
  const breaks=new Set();
  const words=new Intl.Segmenter("zh-Hans",{granularity:"word"});
  for (const token of words.segment(chars.join(""))) {
    breaks.add(token.index);
  }
  const splitCost=chars.map((ch,j)=>{
    if (/^[、，。！？；：,.!?;:）】》”’]$/u.test(ch)) return 20;
    if (j && /^[（【《“‘]$/u.test(chars[j-1])) return 20;
    if (breaks.has(chars.slice(0,j).join("").length)) return 0;
    return /[a-zA-Z0-9]/.test(ch) ? 16 : .25;
  });
  const best=Array.from({length:rows+1},()=>Array(n+1).fill(null));
  best[0][0]={cost:0,lines:[]};
  for(let r=1;r<=rows;r++) {
    for(let end=r;end<=n;end++) {
      for(let i=r-1;i<end;i++) {
        const prev=best[r-1][i];
        if (!prev)continue;
        const run=widths.slice(i,end);
        if (!chars.slice(i,end).join("").trim()) continue;
        if (!flip && !chars[i].trim()) run[0]=0;
        if (!flip && !chars[end-1].trim()) run[run.length-1]=0;
        const sum=run.reduce((a,b)=>a+b);
        const cost=prev.cost+(sum-total/rows)**2+(end<n?splitCost[end]:0);
        if (!best[r][end]||best[r][end].cost>cost)
          best[r][end]={cost,lines:[...prev.lines,{start:i,run}]};
      }
    }
  }
  const lines=best[rows][n]?.lines??[{start:0,run:widths}];
  return lines.map(({start,run})=>({
    start,count:run.length,at:centerBuild(run,gap),
    width:run.reduce((s,x)=>s+x)+gap*(run.length-1)
  }));
}

function backdrop(k,p,flip) {
  const {T,scene,width:w,height:h,random}=k;
  const ctx=canvas(w,h), m=Math.min(w,h);
  ctx.fillStyle=p.ink;ctx.fillRect(0,0,w,h);
  ctx.translate(w/2,h/2);
  ctx.strokeStyle=p.shine;
  ctx.globalAlpha=.125;
  ctx.lineWidth=1.2;
  for (let j=0;j<24;j++) {
    ctx.beginPath();
    ctx.arc(0,0,m*(.17+.033*j),0,tau);ctx.stroke();
  }
  ctx.fillStyle=p.paper;
  for(let i=0;i<24000;i++){
    ctx.globalAlpha=.015+.07*random(3*i+1);
    ctx.fillRect((random(3*i+2)-.5)*w,(random(3*i+3)-.5)*h,2,2);
  }
  // Registration marks on the unprinted margin.
  const x=w*.445,y=h*.455;
  for(const ix of [-1,1]) for(const iy of [-1,1]){
    ctx.strokeStyle=p.paper;ctx.globalAlpha=.65;ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(ix*x-13,iy*y);ctx.lineTo(ix*x+13,iy*y);
    ctx.moveTo(ix*x,iy*y-13);ctx.lineTo(ix*x,iy*y+13);ctx.stroke();
    if(!flip){
      ctx.fillStyle=p.dye;
      for(let a=0;a<12;a++)ctx.fillRect(ix*(x-36-6*a),iy*y-5,2,10);
    }
  }
  scene.background=tex(T,ctx);
}

function sculpt(k,p,wide) {
  const {T,group,mesh}=k;
  const art=group();
  const mat = new T.ShaderMaterial({
    side:T.DoubleSide,
    uniforms:{dye:{value:new T.Color(p.dye)},shine:{value:new T.Color(p.shine)},phase:{value:0}},
    vertexShader:`varying vec3 N,V;varying vec2 UV;
      void main(){vec4 q=modelViewMatrix*vec4(position,1.);
       N=normalize(normalMatrix*normal);V=-q.xyz;UV=uv;gl_Position=projectionMatrix*q;}`,
    fragmentShader:`varying vec3 N,V;varying vec2 UV;uniform vec3 dye,shine;uniform float phase;
      void main(){
        vec3 n=normalize(N), v=normalize(V),r=reflect(-v,n);
        float line=abs(fract(18.*UV.y+phase-2.*UV.x)-.5);
        float width=fwidth(line);
        float pin=1.-smoothstep(.035-width,.035+width,line);
        float light=pow(abs(sin(r.y*4.+r.x+phase*4.)),5.);
        float edge=pow(1.-abs(dot(n,v)),2.);
        float core=dot(n,normalize(vec3(-.6,.6,.4)))*.5+.5;
        vec3 color=mix(.13*dye,dye,core*core*.8);
        color=mix(color,shine,light*.36+.6*edge);
        color=mix(color,.022*dye,.85*pin);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const knot=mesh(new T.TorusKnotGeometry(1,.222,360,64,2,3),mat,[0,0,0],art);
  art.scale.set(wide?3.45:2.30,wide?2.36:3.58,1.6);
  art.position.z=-2.9;
  return u=>{
    knot.rotation.set(.33+.65*Math.sin(tau*u),.88*Math.sin(tau*u*.74),u*tau*.68+.1);
    mat.uniforms.phase.value=1.75*u;
  };
}

export default function build(k) {
  const {T,scene,width,height,prompt,mesh,group,box,view}=k;
  const {text,color,mode}=describe(prompt);
  const p=palette[color],flip=mode==='翻转字墙',wide=width>height;
  const chars=split(text), n=chars.length;
  const measure=canvas(1,1);measure.font=font;
  const widths=chars.map(g=>flip?1:glyphWidth(measure,g));
  const lines=plan(chars,widths,flip,wide);
  const stride=flip?1.24:1.035;
  const cw=wide?10.66:6, ch=wide?6:10.66;
  const unit=Math.min(cw*(flip ? .785 : .80)/Math.max(...lines.map(r=>r.width)),
     ch*(flip ? .70 : .66)/(lines.length*stride));
  const stack=group();
  stack.scale.setScalar(unit);
  backdrop(k,p,flip);
  const ribbon=flip?null:sculpt(k,p,wide);
  if(flip) {
    scene.add(new T.HemisphereLight(0xfff8ec,0x6e6c7d,1.7));
    const light=new T.DirectionalLight(0xffffff,2);
    light.position.set(-3,6,6);scene.add(light);
    const rim=new T.DirectionalLight(p.shine,2.1);
    rim.position.set(5,-3,1);scene.add(rim);
  }
  const body=new T.MeshStandardMaterial({color:'#282930',roughness:.48,metalness:.21});
  const plain=c=>new T.MeshBasicMaterial({color:c});
  const plane=new T.PlaneGeometry(1,1);
  const actors=chars.map((g,i)=>{
    const r=lines.findIndex(l=>i>=l.start&&i<l.start+l.count);
    const line=lines[r],j=i-line.start;
    const holder=group(undefined,stack);
    const y=((lines.length-1)/2-r)*stride;
    const x=line.at.at(-1)[j];
    const hasInk=g.trim().length>0;
    function letter(parent,face,outline,z,scale) {
      if(!hasInk)return;
      const m=new T.MeshBasicMaterial({map:lettering(T,g,face,outline,flip?9:13),alphaTest:.45});
      const node=mesh(plane,m,[0,0,z],parent);
      node.scale.setScalar(scale);
    }
    if(flip) {
      box([1,1.17,.19],body,undefined,holder,.06);
      for(const side of [0,1]){
        const panel=group(undefined,holder);panel.rotation.x=Math.PI*side;
        const hot=side===1;
        box([.98,1.148,.037],plain(hot?p.dye:p.paper),[0,0,.086],panel,.018);
        letter(panel,hot?p.on:p.ink,null,.107,.98);
        box([.98,.013,.003],body,[0,0,.11],panel);
        for(const d of [-1,1])box([.039,.072,.02],body,[d*.473,0,.112],panel,.005);
      }
    } else {
      const accent=r===lines.length-1 && (lines.length>1||i===n-1);
      const bright=color==='钴蓝'?'#7395ff':p.dye;
      letter(holder,accent?bright:p.paper,p.ink,0,1.15);
      const echo=group(undefined,holder);
      echo.position.set(.052,-.078,-.042);
      letter(echo,p.ink,p.ink,0,1.15);
    }
    return {holder,x,y,r,j,i,line};
  });

  const firstDuration=10/30,pushDuration=13/30;
  const total=firstDuration+(n-1)*pushDuration;
  const rowTimes=Array.from({length:n},(_,i)=>i===0?0:(firstDuration+(i-1)*pushDuration)/total);
  const distance=ch/(2*Math.tan(Math.PI/9));
  return ({u})=>{
    view({az:flip?9*Math.sin(1.4*Math.PI*u+.6):0,elev:flip?7*Math.cos(1.3*Math.PI*u):0,
      dist:distance*(1+.034*Math.cos(tau*u)),fov:40,roll:0});
    if(ribbon)ribbon(u);
    stack.rotation.z=flip ? .035*Math.sin(tau*u):.093+.04*Math.sin(tau*u);
    for(const {holder:a,i,line,j,x,y,r} of actors) {
      const lag=i/Math.max(1,n-1);
      if(flip){
        const arrival=spring((u+.055-.155*lag)/.27,stiff);
        const spin1=spring((u-.205-.19*lag)/.266,stiff);
        const spin2=spring((u-.600-.16*(1-lag))/.22,stiff);
        a.position.set(x,y,-(1-arrival)*1.95);
        a.rotation.x=Math.PI*(-.43*(1-arrival)+spin1+spin2);
        a.scale.setScalar(.12+.88*arrival);
      }else{
        const v=u/.33+.08;
        const enter=clamp((v-rowTimes[i])/(.36+.48/n));
        const arrive=spring(enter);
        let center=line.at[j][j];
        for(let col=j+1;col<line.count;col++){
          const step=clamp((v-rowTimes[line.start+col])/(pushDuration/total));
          center+=(line.at[col][j]-line.at[col-1][j])*(1-(1-step)**4);
        }
        const offset=u-.455-.205*lag;
        const pulse=offset<=0?0:Math.sin(Math.PI*clamp(offset/.168))**2;
        a.visible=enter>0;
        a.position.set(center+.48*(1-arrive)+.08*Math.sin(tau*u+r)*pulse,
          y+.36*(1-arrive)+.107*pulse,.125*pulse+.25*(1-arrive));
        a.rotation.z=(1-arrive)*.35+.065*pulse;
        a.rotation.y=.54*(1-arrive)+.17*pulse;
        a.scale.setScalar(.29+.71*arrive+.075*pulse);
      }
    }
  };
}
