/*
 * Rex Video motiontype. Modified for absolute-time Canvas/WebGL output, 2026-12-27.
 * HyperFrames, Copyright 2026 HeyGen, Inc. Apache-2.0 (LICENSE.hyperframes.txt).
 * Modified slot-machine-roll.html and springEase.ts. No GSAP or external assets.
 * Sloteffect, Copyright (c) 2026 Jauder Ho. MIT (LICENSE.sloteffect.txt).
 * Modified src/reel.ts: sample its easing with the video clock. See SOURCES.json.
 */
export const style = {lighting:false, shadows:false};
const boundaries = granularity => new Intl.Segmenter('zh-Hans',{granularity});
const chars = boundaries('grapheme'), words = boundaries('word'), sentences = boundaries('sentence');
const glyphs = text => Array.from(chars.segment(text),s=>s.segment);
const flavors = ['分屏','滚轴','透视','弹性'];
const emphasis = ch => /^[\x20-\x7E]$/u.test(ch) ? .54 : 1;
const length = text => glyphs(text).reduce((v,c)=>v+emphasis(c),0);
const clamp = x => Math.min(1,Math.max(0,x));
const mix = (a,b,t) => a+(b-a)*t;
const smooth = p => {p=clamp(p); return p*p*(3-2*p);};
const pi=Math.PI, tau=pi*2;

function parse(prompt) {
  const quoted=/「([^「」]*)」/gu;
  const copy=Array.from(prompt.matchAll(quoted),m=>m[1]);
  const outside=prompt.replace(quoted,' ');
  if(!copy.length || /[「」]/u.test(outside) || copy.some(t=>!t.trim()||/[\x00-\x1F\x7F]/u.test(t)))
    throw Error('多句字排需要完整、非空的「」原文。每句一对或一对写多句，使用单行文字。');
  const modes=[];
  for(const m of outside.matchAll(/分屏|对开|滚轴|滚筒|滚轮|透视|隧道|弹性|弹簧|果冻/gu)){
    if(/(?:不用|不要|别|不做|去掉|避免)\s*$/u.test(outside.slice(0,m.index)))
      throw Error('请在引号外只写需要的字排风格，如“分屏、弹性”');
    const mode=({对开:'分屏',滚筒:'滚轴',滚轮:'滚轴',隧道:'透视',弹簧:'弹性',果冻:'弹性'})[m[0]]||m[0];
    if(modes.at(-1)!==mode)modes.push(mode);
  }
  return {copy,modes};
}

export function checkSource(source,prompt) {
  const orig=parse(source), plan=parse(prompt);
  const index=orig.copy.findIndex((s,i)=>s!==plan.copy[i]);
  if(index>=0 || orig.copy.length!==plan.copy.length)
    throw Error('第'+(index>=0?index+1:orig.copy.length+1)+'组字排与原文不符，须按序逐字保留每对「」内的内容、空格、标点和大小写');
  if(orig.modes.length && orig.modes.join()!==plan.modes.join())
    throw Error('字排风格或顺序与原文不符，请照写引号外的指定风格');
}

// Split long copy before measuring: the director and the renderer must agree
// on page boundaries regardless of the installed fonts. No text is discarded.
function pages(copy) {
  const result=[];
  for(const text of copy){
    const before=result.length;
    for(const s of sentences.segment(text)){
      let rest=s.segment;
      while(length(rest)>22){
        const part=glyphs(rest);
        let width=0, at=0, best=0;
        const breaks=new Set(Array.from(words.segment(rest),w=>w.index));
        for(const ch of part){
          width+=emphasis(ch);
          if(width>22)break;
          at+=ch.length;
          if(width>=11 && breaks.has(at) && !/^[，、。！？：.,!?;:]/u.test(rest.slice(at)))best=at;
        }
        const cut=best||at;
        if(!rest.slice(cut).trim()||!rest.slice(0,cut).trim())
          throw Error('连续空白超出一页范围，无法保留精确字排，请减少空格');
        result.push(rest.slice(0,cut)); rest=rest.slice(cut);
      }
      if(!rest.trim() && result.length>before)result[result.length-1]+=rest;
      else result.push(rest);
    }
    if(result.slice(before).join('')!==text)throw Error('自动分页未保留原文字素');
  }
  return result;
}

export function describe(prompt='',seconds=8){
  const {copy,modes}=parse(prompt);
  const cycle=modes.length?modes:flavors;
  const list=pages(copy), weight=list.map(s=>.9+.115*length(s));
  const sum=weight.reduce((x,y)=>x+y,0);
  if(!Number.isFinite(seconds)||seconds<5||seconds>12||!Number.isInteger(seconds))throw Error('字排镜头时长须为 5–12 整秒');
  if(list.length*.4>seconds)throw Error('每页至少需要 0.4 秒，请加长镜头或分镜输入，原文不截断');
  let at=0;
  const events=list.map((text,i)=>{
    const start=at;
    at=i===list.length-1?seconds:at+.4+(seconds-.4*list.length)*weight[i]/sum;
    return {start,end:at,text,mode:cycle[i%cycle.length]};
  });
  const dense=events.some(e=>length(e.text)>7*(e.end-e.start));
  return {copy,modes:cycle,events,dense};
}

// Modified HyperFrames springEase, Wobbly preset (mass 1, k 120, c 8).
function wobble(t){
  if(t<=0 || t>=1)return clamp(t);
  const w0=Math.sqrt(120), zeta=8/(2*w0);
  const simT=t*Math.max(Math.min(5/(zeta*w0),10),1);
  const wd=w0*Math.sqrt(1-zeta*zeta);
  return 1-Math.exp(-zeta*w0*simT)*(Math.cos(wd*simT)+zeta*w0/wd*Math.sin(wd*simT));
}

// Sloteffect SLOT_EASING: a full overshoot, followed by damped settling.
const landing=[0,.0208,.0752,.1525,.2439,.3422,.4417,.5382,.6286,.711,.7839,.847,.9002,.944,.9789,1.0058,
  1.0257,1.0395,1.0483,1.0529,1.0543,1.0532,1.0502,1.046,1.041,1.0357,1.0303,1.0251,1.0202,1.0157,
  1.0117,1.0083,1.0054,1.003,1.0011,.9997,.9986,.9979,.9974,.9971,.9971,.9971,.9973,.9975,.9978,
  .9981,.9984,.9986,.9989,.9991,.9994,.9995,.9997,.9998,.9999,1,1.0001,1.0001,1.0001,1.0002,1];
function reelEase(t){
  const k=clamp(t)*(landing.length-1), i=Math.floor(k);
  return mix(landing[i],landing[i+1]??1,k-i);
}

const family=['"Arial Black","PingFang SC",sans-serif','"Helvetica Neue","PingFang SC",sans-serif',
  '"Arial Black","PingFang SC",sans-serif','"Arial Rounded MT Bold","PingFang SC",sans-serif'];
const font=(mode,px)=>'900 '+px+'px '+family[mode];

// Use true glyph advances, not code unit counts. Score every legal line ending
// for balanced ink, with a strong preference for intact words and punctuation.
function layout(ctx,text,mode,w,h) {
  const units=glyphs(text);
  const breaks=new Set();
  const protectedAt=new Set();
  for(const {index,segment,isWordLike} of words.segment(text)){
    breaks.add(index);
    if(!isWordLike)continue;
    // Preserve short words/numbers as units. Prefer CamelCase seams in very
    // long tokens, then allow grapheme breaks if no such seams are available.
    if(/^[\p{Script=Han}]{2,4}$/u.test(segment)){
      for(let j=1;j<segment.length;j++)protectedAt.add(index+j);
    }else if(/^[a-z0-9_.]+$/i.test(segment)){
      const seams=Array.from(segment.matchAll(/[a-z](?=[A-Z])/g),m=>m.index+1);
      const points=[0,...seams,segment.length];
      const useSeams=segment.length>14&&points.every((p,i)=>!i||p-points[i-1]<=14);
      for(let j=1;j<segment.length;j++){
        if(useSeams && seams.includes(j))breaks.add(index+j);
        else if(segment.length<=14 || useSeams)protectedAt.add(index+j);
      }
    }
  }
  // Useful production terms that Chinese ICU can split into one-character words.
  for(const m of text.matchAll(/口播|运镜|分镜|空镜|视效|动效|字幕|调色|配音|画幅|声画|片头|片尾|关键帧|画外音/gu))
    for(let j=1;j<m[0].length;j++)protectedAt.add(m.index+j);
  ctx.font=font(mode,240);
  let at=0;
  const gaps=[0],visible=[0];
  const letters=units.map((ch,index)=>{
    const mt=ctx.measureText(ch);
    const penalty=(index && /^[，。、！？；：,.!?%;:）】》”’]/u.test(ch)) ||
      /^[（【《“‘]$/u.test(units[index-1]) ? Infinity : protectedAt.has(at)?Infinity:!ch.trim()?3:breaks.has(at)?0:5;
    at+=ch.length;
    const punct=/^[，。、！？；：]$/u.test(ch);
    const advance=(punct ? .57 : Math.max(mt.width/240,.18))+[.039,.052,.044,.061][mode];
    const offset=punct?(mt.width+mt.actualBoundingBoxLeft-mt.actualBoundingBoxRight)/480:0;
    gaps.push(gaps.at(-1)+advance);
    visible.push(visible.at(-1)+Number(!!ch.trim()));
    return {ch,index,advance,penalty,offset};
  });
  const n=letters.length;
  const bw=w*[.835,.787,.759,.76][mode],bh=h*[.645,.505,.52,.573][mode];
  const ratio=mode===1?1.17:mode===3?1.1:1.033;
  const maxRows=Math.min(n,h>w?7:4);
  let choice=null;
  for(let nr=1;nr<=maxRows;nr++){
    const cost=Array.from({length:nr+1},()=>Array(n+1));
    const target=gaps[n]/nr;
    cost[0][0]={score:0,ends:[]};
    for(let r=1;r<=nr;r++)for(let b=r;b<=n;b++)for(let a=r-1;a<b;a++){
      const prev=cost[r-1][a];
      if(!prev || (a>0 && !Number.isFinite(letters[a].penalty)) || visible[a]===visible[b])continue;
      const single=nr>1 && n>3 && visible[b]-visible[a]===1;
      const score=prev.score+Math.pow(gaps[b]-gaps[a]-target,2)+(a===0?0:letters[a].penalty)+(single?16:0);
      if(!cost[r][b]||score<cost[r][b].score)cost[r][b]={score,ends:[...prev.ends,b]};
    }
    const best=cost[nr][n];
    if(!best)continue;
    let a=0;
    const rows=best.ends.map(b=>{
      const row={start:a,end:b,width:gaps[b]-gaps[a]};
      a=b;return row;
    });
    const size=Math.min(bw/Math.max(...rows.map(r=>r.width)),bh/(nr*ratio),Math.min(w,h)*.66);
    const score=size/(1+.13*best.score/nr+.015*nr);
    if(!choice||score>choice.score)choice={score,size,rows};
  }
  const {rows,size}=choice;
  const step=size*ratio;
  for(const [line,row] of rows.entries()){
    row.y=(line-(rows.length-1)/2)*step;
    // Keep the whitespace in the source and cursor advances, but center the ink.
    let start=row.start,end=row.end;
    while(!letters[start].ch.trim())start++;
    while(!letters[end-1].ch.trim())end--;
    let x=-(gaps[end]+gaps[start]-2*gaps[row.start])*size/2;
    for(let i=row.start;i<row.end;i++){
      const g=letters[i], gw=g.advance*size;
      Object.assign(g,{line,x:x+gw/2,y:row.y,gw});
      x+=gw;
    }
  }
  if(rows.map(r=>letters.slice(r.start,r.end).map(g=>g.ch).join('')).join('')!==text)
    throw Error('字排缺漏，已停在渲染前');
  return {text,mode,rows,size,step,letters,depth:step*rows.length};
}

function polygon(c,pts,color){
  c.fillStyle=color;c.beginPath();
  for(const [x,y] of pts)c.lineTo(x,y);
  c.closePath();c.fill();
}
function disc(c,x,y,r,ink){
  c.fillStyle=ink;c.beginPath();c.arc(x,y,r,0,tau);c.fill();
}
function burst(c,x,y,r,n,ratio,phase,ink){
  const vertices=[];
  for(let i=0;i<n*2;i++){
    const a=phase+pi*i/n,b=i%2?r*ratio:r;
    vertices.push([x+Math.sin(a)*b,y+Math.cos(a)*b]);
  }
  polygon(c,vertices,ink);
}
function linear(c,x,y,X,Y,stops){
  const g=c.createLinearGradient(x,y,X,Y);
  for(const [p,col] of stops)g.addColorStop(p,col);
  return g;
}
function fillCanvas(c,w,h,col){
  c.fillStyle=col;c.fillRect(-w/2,-h/2,w,h);
}
function ink(c,g,s,face,extra=0,x=0,y=0){
  if(!g.ch.trim())return;
  x+=g.offset*s;
  c.fillStyle=face;
  if(extra>0){
    c.strokeStyle=face;c.lineWidth=extra*s;c.strokeText(g.ch,x,y+.012*s);
  }
  c.fillText(g.ch,x,y+.012*s);
}

// Two pieces of a screen print slide along a shared cut, then register.
// The seam and the expanding fan keep moving after the type has settled.
function splitPrint(c,b,{w,h,m,t,q,enter,leave,front}){
  const warm='#ff4926',dark='#171719',paper='#fff5df';
  const angle=-.23+.07*Math.sin(t*1.2);
  const cut=m*(.075*Math.cos(q*pi)+.04*Math.sin(t*1.5));
  for(const side of [1,-1]){
    const bg=side>0?dark:warm,fg=side>0?paper:dark;
    c.save();c.translate(0,cut);c.rotate(angle);
    c.beginPath();c.rect(-h-w,-side,h*2+w*2,(h+w)*side);c.clip();
    c.rotate(-angle);c.translate(0,-cut);
    if(!front){
      fillCanvas(c,w,h,bg);
      const x=side*w*((w>h?.39:.309)+.024*Math.sin(t*1.9)),y=side*h*.362;
      c.save();c.translate(x,y);c.rotate(q*.73+side*t*.075);
      const N=32;
      for(let i=0;i<N;i++){
        c.rotate(tau/N);
        const a=.06+.021*Math.sin(i*.4+t*3);
        const scale=w>h?.69:1;
        const inner=m*.04*scale,outer=m*scale*(.112+.056*Math.sin(i*tau/N*2+t));
        polygon(c,[[inner,0],[outer,-a*outer],[outer,a*outer],[inner,inner*.045]],side>0?warm:paper);
      }
      c.restore();
    }
    const z=1-.033*Math.cos(q*pi);
    c.scale(z,z);
    for(const g of b.letters){
      const lag=.17*g.index/b.letters.length;
      const travel=(1-smooth((enter-lag)/.75))*.147+leave*leave*.19;
      const delta=side*w*travel;
      const xx=g.x+delta,yy=g.y+delta*Math.tan(angle);
      ink(c,g,b.size,fg,.023,xx,yy);
    }
    c.restore();
  }
  if(front)return;
  // Matching open registration chevrons indicate opposite sheet motion.
  for(const side of [1,-1]){
    c.save();c.translate(-side*w*.355,side*h*.365);c.rotate(side<0?pi:0);
    for(let j=0;j<3;j++){
      c.fillStyle=side>0?warm:dark;
      const offset=Math.sin(t*3-j*.45)*m*.012+j*m*.044;
      c.save();c.translate(offset,0);c.scale(m*.036,m*.036);
      polygon(c,[[-.4,-.9],[.05,-.9],[.72,0],[.05,.9],[-.4,.9],[.25,0]],c.fillStyle);
      c.restore();
    }
    c.restore();
  }
}

// HyperFrames slot-machine-roll: the down reel starts at -row, up at 0.
// Use only user glyphs on the second row. The upstream zero would fabricate text.
function roller(c,b,{w,h,m,t,q,enter,leave,front}){
  const s=b.size;
  const cyan='#9cffda',night='#061d27',acid='#e4ff54';
  if(!front)fillCanvas(c,w,h,night);
  const len=b.depth, gap=Math.max(.025*h,len*.07), pitch=len+gap;
  const blockHeight=len+Math.min(.033*h,gap*.92);
  const count=Math.ceil(.6*h/pitch)+1;
  for(let j=-count;j<=count;j++){
    const pos=j*pitch;
    if(Math.abs(pos)>h*.6+pitch)continue;
    c.save();c.translate(0,pos);
    if(!front && j===0)fillCanvas(c,w,blockHeight,acid);
    else if(!front){
      c.strokeStyle='#497777';c.lineWidth=1.8;
      c.beginPath();c.moveTo(-w*.47,-pitch/2);c.lineTo(w*.47,-pitch/2);c.stroke();
    }
    for(const g of b.letters){
      if(!g.ch.trim())continue;
      const dir=g.index%2?-1:1;
      const lag=Math.min(.28,g.index*.06);
      const a=reelEase((enter-lag)/.72);
      const row=b.step, base=dir>0?0:-row;
      const drift=j===0?0:((t*.91+g.index*.113+Math.abs(j)*.22)%1);
      const shift=j===0?a-leave*leave:drift;
      const offset=base-dir*row*shift;
      c.save();c.translate(g.x,g.y);
      c.beginPath();c.rect(-g.gw*.51,-row*.5,g.gw*1.02,row);c.clip();
      const alpha=j===0?1:Math.max(.16,.71-.08*Math.abs(j));
      c.globalAlpha=alpha;
      for(const dy of [0,row]){
        const yy=offset+dy;
        if(Math.abs(yy)>row)continue;
        if(j===0)ink(c,g,s,night,.023,0,yy);
        else{
          c.lineWidth=s*.009;c.strokeStyle=cyan;c.strokeText(g.ch,g.offset*s,yy+s*.012);
        }
      }
      c.restore();
    }
    c.restore();
  }
  if(front)return;
  for(const side of [-1,1]){
    c.save();c.scale(side,1);
    const x=w*.454;
    for(let i=-36;i<=36;i++){
      const y=(i+(t*.65%1))*m*.04;
      if(Math.abs(y)<blockHeight*.55)continue;
      c.fillStyle=cyan;c.globalAlpha=.52;
      c.fillRect(x,y,m*(i%4===0?.026:.01),m*.004);
    }
    c.globalAlpha=1;
    polygon(c,[[x,-.035*m],[x,.035*m],[x-.031*m,0]],night);
    c.restore();
  }
  fillCanvas(c,w,h,linear(c,0,-h/2,0,h/2,[
    [0,'#000b1aec'],[.16,'#00193040'],[.38,'#c1ffff0d'],[.54,'#a4ffff00'],[.8,'#00192e51'],[1,'#000b1af0']]));
}

// A vanishing-point grid and a foil face grow out of the same focal plane.
function tunnel(c,b,{w,h,m,t,q,enter,leave,random,front}){
  const s=b.size;
  const cx=m*(-.24+.18*q), cy=m*(.12+.055*Math.sin(t*.87));
  if(!front){
    const halo=c.createRadialGradient(cx,cy,.01*m,cx,cy,1.09*m);
    halo.addColorStop(0,'#cac5ff');halo.addColorStop(.14,'#6645ee');
    halo.addColorStop(.32,'#3030de');halo.addColorStop(.58,'#0e1261');halo.addColorStop(1,'#030621');
    fillCanvas(c,w,h,halo);
    c.save();c.translate(cx,cy);c.rotate(-.09+.18*q);
    c.lineCap='round';
    const speed=t*.56+smooth(enter)*.62+leave*.46;
    for(let i=0;i<72;i++){
      const angle=i*tau/72,dx=Math.cos(angle),dy=Math.sin(angle);
      const start=.03*m;
      const end=m*1.8;
      c.strokeStyle=i%4?'#91c6ff30':'#b0e0ff6b';
      c.lineWidth=i%4?1.2:2;
      c.beginPath();c.moveTo(dx*start,dy*start);c.lineTo(dx*end,dy*end);c.stroke();
    }
    for(let j=0;j<13;j++){
      const z=(j+(speed%1))/13;
      c.strokeStyle='rgba(154,211,255,'+(.57*Math.sin(z*pi))+')';
      c.lineWidth=.8+z*2.1;
      c.beginPath();c.arc(0,0,m*.092/(1.035-z),0,tau);c.stroke();
    }
    for(let i=0;i<140;i++){
      const a=random(i)*tau;
      const u=(random(i+192)+speed*.33)%1;
      const r=m*.052/(1.037-u);
      const dx=Math.cos(a)*r,dy=Math.sin(a)*r;
      const tail=1+(.2+leave*.6+(1-enter)*.7)*random(i+383);
      c.strokeStyle=i%7===0?'#ff80ea':'#d8faff';
      c.lineWidth=1+2*random(i+578);
      c.beginPath();c.moveTo(dx,dy);c.lineTo(dx*tail,dy*tail);c.stroke();
    }
    c.restore();
  }
  if(front){
    c.save();
    c.rotate(-.11+.054*q);
    const scale=.899+.071*q-.56*(1-enter)**2+.11*leave*leave;
    c.scale(scale,scale);
    for(let d=18;d>=0;d--){
      const r=d/18;
      const z=1-r*(.31+.08*Math.cos(3*q));
      c.save();c.translate(cx*(1-z),cy*(1-z));c.scale(z,z);
      for(const g of b.letters){
        const a=smooth((enter-.14*g.index/b.letters.length)/.83);
        const x=g.x+cx*.74*(1-a),y=g.y+cy*.74*(1-a);
        const atScale=.085+.915*a;
        c.font=font(b.mode,s*atScale);
        const col=d===0?linear(c,0,y-s*.5,0,y+s*.5,[
          [0,'#95ebff'],[.23,'#fffefa'],[.457,'#d1e0ff'],[.47,'#738cfa'],
          [.55,'#bacbff'],[.78,'#fcffff'],[1,'#b6a1ff']]):
          d===1?'#ff8feb':d===2?'#1b0535':d===17?'#08e0ff':
            'hsl('+(226+28*r)+',92%,'+(17+22*r+10*Math.cos(9*r+t*3))+'%)';
        ink(c,g,s*atScale,col,.022+(d===1?.021:0),x,y);
      }
      c.restore();
    }
    c.restore();
    return;
  }
  for(let i=0;i<8;i++){
    const x=(random(i+721)-.5)*w*.94;
    const y=(i%2?1:-1)*h*(.28+.157*random(i+784));
    const rad=(.013+.023*Math.pow(.5+.5*Math.sin(5*t+i),4))*m;
    burst(c,x,y,rad,4,.1,.17,'#e3feff');
  }
}

function rubber(c,b,{w,h,m,t,q,enter,leave,front}){
  const inkBlue='#161440',bubble='#ff93cc',cobalt='#4834ff',lemon='#fcff59',paper='#fff4da';
  const s=b.size;
  if(!front){
    fillCanvas(c,w,h,bubble);
    // A single rubber cord uncoils, passes behind the type and exits the frame.
    c.save();c.rotate(-.17);c.lineJoin='round';
    for(const [sw,color,dy] of [[.087,inkBlue,.014],[.078,cobalt,0],[.01,'#9788ff',-.023]]){
      c.beginPath();c.strokeStyle=color;c.lineWidth=sw*m;
      for(let i=-180;i<=180;i++){
        const a=i/36+t*.24;
        const x=w*(a*.154+.312*Math.sin(a*2.27));
        const y=h*(.355*Math.cos(a*2.27)+.063*Math.sin(a*4.54-q))+m*dy;
        c.lineTo(x,y);
      }
      c.stroke();
    }
    c.restore();
    for(const sign of [-1,1]){
      const x=-sign*w*.34, y=sign*h*.357+m*.019*Math.sin(4*t+sign);
      for(const [r,color,dy] of [[.135,inkBlue,.014],[.13,inkBlue,0],[.118,lemon,0]]){
        burst(c,x,y+m*dy,m*r*(w>h?.75:.91),9,.69,sign*t*.31,color);
      }
      disc(c,x,y,m*.026,inkBlue);
      burst(c,-x,y,m*.068,4,.42,t*.4,paper);
    }
    return;
  }
  c.save();c.rotate(-.089+.028*Math.sin(q*pi));
  // Whole-line anticipation at the handoff. All letters travel together.
  const pinch=Math.max(leave*leave,smooth((.62-enter)/.25));
  c.scale(1-.22*pinch,1-.15*pinch);
  const positions=[];
  for(const row of b.rows){
    const glyphRow=b.letters.slice(row.start,row.end).map(g=>{
      const phase=g.index/b.letters.length;
      const a=wobble((enter-.28*phase)/.72);
      const ripple=Math.exp(-(((q-phase*.39-.37)*7)**2));
      const stretch=1-.27*ripple+.13*Math.sin(phase*pi*2)*Math.sin(pi*enter);
      const y=g.y-(a-1)*s*.39-s*.085*ripple-s*.135*leave*leave;
      return {g,a,y,stretch,ripple};
    });
    // Reserve space for every neighbour's squeeze before drawing any glyph.
    const span=glyphRow.reduce((v,l)=>v+l.g.gw*l.stretch,0);
    const center=-span/2;
    let cursor=center;
    for(const l of glyphRow){
      const gw=l.g.gw*l.stretch;
      positions.push({...l,x:cursor+gw/2});cursor+=gw;
    }
  }
  for(const [dy,width,color] of [[.075,.127,inkBlue],[.051,.103,cobalt],[0,.094,inkBlue],[0,.016,paper]]){
    for(const {g,x,y,a,stretch,ripple} of positions){
      c.save();c.translate(x+s*dy*.41,y+s*dy);
      c.rotate((a-1)*.26+.037*Math.sin(5*q+g.index));
      c.scale(stretch*Math.max(.35,1+.22*(a-1)),Math.max(.35,1+.5*(a-1)+ripple*.216));
      ink(c,g,s,dy===0&&width<.05&&g.line%2?lemon:color,width);
      c.restore();
    }
  }
  c.restore();
}

const programs=[splitPrint,roller,tunnel,rubber];
function surface(T,w,h,alpha=false){
  const el=document.createElement('canvas');
  el.width=w;el.height=h;
  const ctx=el.getContext('2d',{alpha});
  const tex=new T.CanvasTexture(el);
  tex.minFilter=T.LinearFilter;tex.generateMipmaps=false;tex.premultiplyAlpha=alpha;
  return {ctx,tex};
}

// Only scenery participates in the signed-distance wipe. A transparent
// foreground holds exactly one page, selected at the event's frame boundary.
// Mixing two text textures could otherwise splice a new, unintended phrase.
const fragmentShader=`
  varying vec2 vUv;
  uniform sampler2D older,newer,headline;
  uniform vec2 modes, tilt;
  uniform float progress,activePage;
  vec4 plate(sampler2D art, vec2 uv, float mode, float bend){
    vec2 p=uv-0.5;
    float light=1.;
    if(mode>0.5&&mode<1.5){
      float a=asin(clamp(1.975*p.y,-.999,.999));
      p.y=a*.337;
      p.x*=.96+.21*(1.-cos(a));
      light=.98-.40*pow(abs(a)*.75,3.);
    }
    if(mode>1.5&&mode<2.5){
      float z=1.+bend*p.x*(1.-smoothstep(.32,.52,abs(p.x)));
      p*=z*.95;
    }
    vec4 rgba=texture2D(art,p+.5);
    return vec4(rgba.rgb*light,rgba.a);
  }
  void main(){
    vec2 p=vUv;
    float stripe=floor(p.y*5.);
    float edge=p.x*.74+(1.-p.y)*.105+.065*mod(stripe,3.);
    if(modes.y==1.)edge=p.y*.78+.12*p.x+.03*mod(floor(p.x*7.),3.);
    if(modes.y==2.)edge=length((p-.5)*vec2(1.1,1.0))*1.33;
    if(modes.y==3.)edge=(1.-p.x)*.82+.066*sin(p.y*18.)+.07;
    float d=edge-(progress*1.18-.08);
    vec3 col=plate(older,p,modes.x,tilt.x).rgb;
    if(progress>0.){
      vec3 next=plate(newer,p,modes.y,tilt.y).rgb;
      vec3 base=mix(col,next,activePage);
      col=mix(next,col,smoothstep(-.001,.001,d));
      float width=.042*sin(progress*3.14159265);
      vec3 band=modes.y==1.?vec3(.9,1.,.32):modes.y==3.?vec3(1.,.55,.77):vec3(1.,.968,.89);
      col=mix(col,band,1.-smoothstep(width,width+.002,abs(d)));
      // Keep sufficient contrast behind unoutlined black, cream or cyan ink.
      float contrast=mix(modes.x,modes.y,activePage)<1.5 ? .72 : 0.;
      col=mix(col,base,contrast);
    }
    vec4 letters=plate(headline,p,mix(modes.x,modes.y,activePage),mix(tilt.x,tilt.y,activePage));
    col=col*(1.-letters.a)+letters.rgb;
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
    gl_FragColor=vec4(clamp(col+grain*.011,0.,1.),1.);
  }
`;

export default function build(k){
  const {T,width:w,height:h,seconds,prompt,mesh,random}=k;
  const m=Math.min(w,h);
  const {events}=describe(prompt,seconds);
  const sheets=[surface(T,w,h),surface(T,w,h),surface(T,w,h,true)];
  const jobs=events.map(e=>({...e,layout:layout(sheets[0].ctx,e.text,flavors.indexOf(e.mode),w,h)}));
  const uniforms={older:{value:sheets[0].tex},newer:{value:sheets[1].tex},modes:{value:new T.Vector2()},
    tilt:{value:new T.Vector2()},progress:{value:0},headline:{value:sheets[2].tex},activePage:{value:0}};
  const plane=mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,
    vertexShader:'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}',fragmentShader}));
  plane.frustumCulled=false;
  function draw(index,slot,t){
    const {start,end,layout:b}=jobs[index], dur=end-start;
    const q=clamp((t-start)/dur);
    const enter=clamp((t-start)/Math.min(.85,dur*.53)+.438);
    const leave=index===jobs.length-1?0:smooth((q-.81)/.26);
    const {ctx:c,tex}=sheets[slot];
    const front=slot===2;
    if(front)c.clearRect(0,0,w,h);
    c.save();c.translate(w/2,h/2);
    c.lineJoin='round';c.textBaseline='middle';c.textAlign='center';c.font=font(b.mode,b.size);
    const layer=front?b:{...b,letters:[],rows:[]};
    programs[b.mode](c,layer,{w,h,m,t,q,enter,leave,random,front});
    c.restore();tex.needsUpdate=true;
    if(front)return;
    uniforms.modes.value.setComponent(slot,b.mode);
    uniforms.tilt.value.setComponent(slot,.25+.46*(1-enter)-.43*q-.37*leave);
  }
  return ({t})=>{
    const i=Math.max(0,jobs.findLastIndex(j=>t>=j.start));
    let from=i,blend=0;
    for(const j of [i-1,i]){
      if(j<0||j>=jobs.length-1)continue;
      const a=jobs[j],b=jobs[j+1];
      const span=Math.min(.24,(a.end-a.start)*.155,(b.end-b.start)*.155);
      if(t>=a.end-span && t<a.end+span){
        from=j;
        blend=smooth((t-a.end+span)/(2*span));
        break;
      }
    }
    draw(from,0,t);
    if(blend>0)draw(from+1,1,t);
    draw(i,2,t);
    uniforms.activePage.value=i-from;
    uniforms.progress.value=blend;
  };
}
