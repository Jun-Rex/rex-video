// Rex Video · Dynamic ranking. The embedded portions below retain their upstream notices.
// Pinned files and changes are listed in README.md and upstream.json.
/* racing-bars
MIT License

Copyright (c) 2024-PRESENT Hatem Hosny

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
/* d3-array
Copyright 2010-2026 Mike Bostock

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
*/
/* d3-ease
Copyright 2010-2026 Mike Bostock
Copyright 2001 Robert Penner
All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of the author nor the names of contributors may be used to
  endorse or promote products derived from this software without specific prior
  written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
*/

// d3-array/src/ticks.js, through ticks; remove default export for the standalone scene.
const e10 = Math.sqrt(50),
    e5 = Math.sqrt(10),
    e2 = Math.sqrt(2);

function tickSpec(start, stop, count) {
  const step = (stop - start) / Math.max(0, count),
      power = Math.floor(Math.log10(step)),
      error = step / Math.pow(10, power),
      factor = error >= e10 ? 10 : error >= e5 ? 5 : error >= e2 ? 2 : 1;
  let i1, i2, inc;
  if (power < 0) {
    inc = Math.pow(10, -power) / factor;
    i1 = Math.round(start * inc);
    i2 = Math.round(stop * inc);
    if (i1 / inc < start) ++i1;
    if (i2 / inc > stop) --i2;
    inc = -inc;
  } else {
    inc = Math.pow(10, power) * factor;
    i1 = Math.round(start / inc);
    i2 = Math.round(stop / inc);
    if (i1 * inc < start) ++i1;
    if (i2 * inc > stop) --i2;
  }
  if (i2 < i1 && 0.5 <= count && count < 2) return tickSpec(start, stop, count * 2);
  return [i1, i2, inc];
}

function ticks(start, stop, count) {
  stop = +stop, start = +start, count = +count;
  if (!(count > 0)) return [];
  if (start === stop) return [start];
  const reverse = stop < start, [i1, i2, inc] = reverse ? tickSpec(stop, start, count) : tickSpec(start, stop, count);
  if (!(i2 >= i1)) return [];
  const n = i2 - i1 + 1, ticks = new Array(n);
  if (reverse) {
    if (inc < 0) for (let i = 0; i < n; ++i) ticks[i] = (i2 - i) / -inc;
    else for (let i = 0; i < n; ++i) ticks[i] = (i2 - i) * inc;
  } else {
    if (inc < 0) for (let i = 0; i < n; ++i) ticks[i] = (i1 + i) / -inc;
    else for (let i = 0; i < n; ++i) ticks[i] = (i1 + i) * inc;
  }
  return ticks;
}

// d3-ease/src/cubic.js, cubicOut + cubicInOut.
function cubicOut(t) {
  return --t * t * t + 1;
}

function cubicInOut(t) {
  return ((t *= 2) <= 1 ? t * t * t : (t -= 2) * t * t + 2) / 2;
}

// Adapted from RacingBars getDateSlice + getRank, without Redux or worker.
// There is one dataset and two orders. Never synthesize observations over time.
function getDateSlice(data, fixedOrder, ascending) {
  const slice = data
    .filter(d => Number.isFinite(d.value))
    .sort((a, b) => (ascending ? a.value - b.value : b.value - a.value) || a.id - b.id)
    .map((d, i) => ({ ...d, rank: fixedOrder ? d.id : i }));
  return slice;
}

// Adapted from RacingBars calculateDimensions, with pixel coordinates and a fixed zero.
function calculateDimensions(width, height, topN, maxValue, margin) {
  const x = v => margin.left + v / maxValue * (width - margin.left - margin.right);
  const y = rank => margin.top + (height - margin.top - margin.bottom) * rank / topN;
  const barPadding = (height - (margin.bottom + margin.top)) / (topN * 5);
  const barHeight = y(1) - y(0) - barPadding;
  const barY = d => y(d.rank) + barPadding / 2;
  const barWidth = d => x(d.value) - x(0);
  return {x, barY, barHeight, barWidth};
}

const colors = ['#ff7959','#8bcafa','#dcfb50','#c49eff','#55e1c4','#ffbb59'];
const number = '(?:0|[1-9]\\d{0,8})(?:\\.\\d{1,4})?';
const pair = new RegExp('^([\\p{Script=Han}A-Za-z][\\p{Script=Han}A-Za-z0-9 .+_-]*?)\\s*(?:为|[:=])?\\s*('+number+')\\s*([%a-zA-Z\\p{Script=Han}]*)$','u');
const titleRe = /^(?:标题(?:为|是)?\s*:?\s*)?[「『“《"]([^」』”》"]+)[」』”》"]$/u;
function validate(ok, message) {
  if (!ok) throw Error('动态图表：'+message);
}

export function describe(prompt) {
  validate(typeof prompt==='string' && prompt.length>0, '缺少输入');
  let text = prompt.normalize('NFKC').trim();
  // Recognize only standalone shot metadata. Never scan an arbitrary
  // sentence for numbers, since frame counts and durations may coexist.
  const intro=/^(?:(?:请|给我|帮我|制作|画|做|生成|用|个|张|段|条|一条|一个|一段|一张|一镜|的|横屏|横版|竖屏|竖版|[0-9一二两三四五六七八九十]+\s*秒|[ ,])*)(?=动态图表|动态排行|条形图|柱状图|数据动效|数据排名)/;
  text = text.replace(intro,'');
  let title='',unit='',ascending=false,direction=false;
  const items = [],suffixes=new Set();
  for (const chunk of text.split(/[,、;。\n]/)) {
    const line = chunk.trim().replace(/^(?:动态图表|动态排行|条形图|柱状图|数据动效|数据排名|数据为|数据如下|数值为|数据项|数据)(?:$|\s*:\s*)/,'');
    if (/^(?:(?:横屏|竖屏|横版|竖版)\s*)?[0-9一二两三四五六七八九十]+\s*秒(?:\s*(?:横屏|横版|竖屏|竖版))?$/.test(line)) continue;
    if (!line || /^(?:横屏|横版|竖屏|竖版|不要字幕|不加字幕|不用字幕|不加字|无字幕|不另压字幕|仅图表|一镜到底|排序|排名)$/.test(line)) continue;
    const heading=line.match(titleRe) || line.match(/^标题(?:为|是)?\s*:?\s*([^「『“《"]+)$/);
    if(heading){
      validate(!title && heading[1].trim() && [...heading[1].trim()].length<=16,'单个标题限 1 至 16 字');
      title=heading[1].trim();
      continue;
    }
    const quantity=line.match(/^单位(?:为|是)?\s*:?\s*([%a-zA-Z\p{Script=Han}]{1,6})$/u);
    if(quantity){validate(!unit,'重复单位');unit=quantity[1];continue}
    const order=line.match(/^按?(?:从|由)?(低到高|小到大|低至高|小至大|升序|高到低|大到小|高至低|大至小|降序)(?:进行)?(?:排序|排列|排名)?$/);
    if(order){
      validate(!direction,'请只选一个排序方向');
      ascending=/低到高|小到大|低至高|小至大|升序/.test(order[1]);
      direction=true;
      continue;
    }
    const parts = line.match(pair);
    validate(parts, '各项请写成“名称 数字”，用逗号分隔，不支持负数或数字分组');
    const [,rawName,raw,suffix]=parts;
    const name=rawName.trim();
    validate([...name].length<=10 && !/[-+.负]$/.test(name),'名称请用 1 至 10 字，负数不支持');
    validate(!/\d$/.test(name) || /\d(?:\s+|\s*[:=为]\s*)\d/.test(line),'名称尾部数字请用冒号分隔');
    validate(!items.some(d=>d.name===name), '重复项目 '+name);
    suffixes.add(suffix);
    const id=items.length;
    items.push({id,name,raw,value:Number(raw),color:colors[id]});
  }
  validate(items.length>=2 && items.length<=6, '需要 2 至 6 项数值');
  title=title||'数据对比';
  if(unit) {
    validate([...suffixes].every(s=>!s||unit===s),'单位不一致');
  } else {
    validate(suffixes.size===1,'请在每个数值标明同一单位，或使用单位字段');
    unit=[...suffixes][0];
  }
  validate([...unit].length<=6,'单位限 6 字');
  const sorted = getDateSlice(items,false,ascending);
  const original = getDateSlice(items,true,ascending).sort((a,b)=>a.rank-b.rank);
  const max=Math.max(...items.map(d=>d.value));
  return {title,unit,ascending,original,sorted,max,
    changed:sorted.some(d=>d.id!==d.rank),
    tied:sorted[0].value===sorted[1].value};
}

// Strict comparison of the user text and Glimmer's proposed scene.
// Strings keep the user's precision and source order, including trailing zeros.
export function checkSource(source, generated) {
  const a=describe(source),b=describe(generated);
  validate(a.title===b.title, '标题与原句不同');
  validate(a.unit===b.unit, '单位与原句不同');
  validate(a.ascending===b.ascending, '排序方向与原句不同');
  validate(a.original.length===b.original.length, '项目数量与原句不同');
  a.original.forEach((item,i)=>{
    const got=b.original[i];
    validate(item.name===got.name, '第'+(i+1)+'项名称或顺序与原句不同');
    validate(item.raw===got.raw, item.name+' 数值或精度与原句不同');
  });
  return true;
}

export const style={lighting:false,shadows:false};
const clamp = x => Math.max(0,Math.min(1,x));
const ramp = (a,b,t) => clamp((t-a)/(b-a));
const TAU = Math.PI * 2;
const black='#0e1114',white='#f5f6f0',gray='#a0a5a7';
const mono = '"SF Mono", Menlo, monospace';
const sans = '"Helvetica Neue", "PingFang SC", sans-serif';

// Distinct markers remain matched to source IDs when the order changes.
function mark(c,id,x,y,r,color,turn=0) {
  c.save(); c.translate(x,y); c.rotate(turn); c.fillStyle=color;
  c.beginPath();
  if(id===0){ // sunburst
    for(let i=0;i<24;i++){
      const a=i*TAU/24,s=(i%2?.62:1)*r;
      c.lineTo(Math.cos(a)*s,Math.sin(a)*s);
    }
  }else if(id===1){ // stacked lozenges
    for(let i=-1;i<=1;i++){
      c.moveTo(-r,i*r*.58);c.lineTo(0,(i*.58-.36)*r);c.lineTo(r,i*r*.58);c.lineTo(0,(i*.58+.36)*r);c.closePath();
    }
  }else if(id===2){ // turbine
    for(let i=0;i<6;i++){
      c.moveTo(0,0);c.quadraticCurveTo(.82*r,-.62*r,r,-.04*r);
      c.quadraticCurveTo(.42*r,-.09*r,0,0);c.rotate(TAU/6);
    }
  }else if(id===3){
    c.arc(0,0,r,0,TAU); c.moveTo(.44*r,0); c.arc(0,0,.44*r,0,TAU,true);
  }else if(id===4){
    for(let i=0;i<4;i++){
      c.moveTo(r,0);c.arc(.52*r,0,.47*r,0,TAU);c.rotate(TAU/4);
    }
  }else{
    c.moveTo(-r,0);c.lineTo(0,-r);c.lineTo(r,0);c.lineTo(0,r);
  }
  c.closePath();c.fill();c.restore();
}

function label(c,text,x,y,size,color,weight=600,align='left',family=sans,maxWidth=Infinity) {
  c.save();
  c.font=weight+' '+size+'px '+family;
  const fit=Math.min(1,maxWidth/Math.max(1,c.measureText(text).width));
  if(fit<1) c.font=weight+' '+Math.floor(size*fit)+'px '+family;
  c.textAlign=align;c.textBaseline='middle';
  c.fillStyle=color;c.fillText(text,x,y);
  const measured=c.measureText(text).width;
  c.restore();
  return measured;
}
function line(c,x0,y0,x1,y1,color,width=1) {
  c.strokeStyle=color;c.lineWidth=width;
  c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1);c.stroke();
}
function box(c,x,y,w,h,color) {
  c.fillStyle=color;c.fillRect(x,y,w,h);
}

// Contours trace a rotating folded ring around the selected category.
function rosette(c,x,y,r,color,t) {
  c.save();c.translate(x,y);c.rotate(-.15+.48*t);
  for(let j=0;j<74;j++){
    const a=j*TAU/74;
    const b=a+.9*Math.sin(3*a+3*t);
    c.save();c.rotate(a);
    c.scale(1,.72+.19*Math.cos(b));
    c.translate(r*.6,0);
    c.rotate(b*.61+.51*t);
    c.beginPath();c.ellipse(0,0,r*.44,r*.16,0,0,TAU);
    c.strokeStyle=color;c.globalAlpha=.48+.43*Math.cos(b)*Math.cos(b);c.lineWidth=Math.max(1,r*.011);c.stroke();
    c.restore();
  }
  c.restore();
}

export default function build({T,scene,prompt,width:W,height:H}) {
  const data=describe(prompt);
  const {title,unit,ascending,original,sorted,tied,changed,max}=data;
  const wide=W>H, count=sorted.length,lead=sorted[0],accent=lead.color;
  const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
  const c=canvas.getContext('2d',{alpha:false});
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace; texture.generateMipmaps=false;
  texture.minFilter=T.LinearFilter;scene.background=texture;
  const marginX=wide?112:84;
  const titleY=wide?143:239;
  const panel=wide?W*.347:marginX;
  const top=wide?206:838,bottom=wide?854:1484;
  const step=(bottom-top)/count;
  const numChars=Math.max(...original.map(d=>d.raw.length));
  const numW=Math.max(wide?153:132, Math.min(wide?310:273,numChars*(wide?34:31)));
  const labelChars=Math.max(...original.map(d=>[...d.name].length));
  const namesW=Math.max(wide?212:181,Math.min(wide?350:281,(wide?58:51)*labelChars+76));
  const gridStart=panel+namesW,gridEnd=W-marginX-numW;
  const scale=calculateDimensions(W,H,count,max||1,{top,bottom:H-bottom,left:gridStart,right:W-gridEnd});
  const barH=Math.min(wide?60:58,scale.barHeight*.46);
  const center=d=>scale.barY(d)+scale.barHeight/2;
  const tickLabels=ticks(0,max,Math.max(2,Math.floor((gridEnd-gridStart)/(numChars>6?200:121))));
  const drawRow=(d,alpha,barReveal,emphasize)=>{
    const y=center(d),col=d.color;
    c.save();c.globalAlpha=alpha;
    mark(c,d.id,panel+24,y,23,col);
    label(c,d.name,panel+68,y+1,wide?48:45,white,600,'left',sans,namesW-90);
    const w=scale.barWidth(d);
    if(w>0){
      const grad=c.createLinearGradient(gridStart,y,gridStart+w,y);
      grad.addColorStop(0,col+'90');grad.addColorStop(1,col);
      box(c,gridStart,y-barH/2,w,barH,grad);
      box(c,gridStart+Math.max(0,w-5),y-barH/2,Math.min(5,w),barH,white);
      if(barReveal<1) {
        // Highlight sweeps the true length. No intermediate invented values.
        const shine=c.createLinearGradient(gridStart,0,gridStart+w,0);
        shine.addColorStop(Math.max(0,barReveal-.28),'#ffffff00');
        shine.addColorStop(barReveal,'#ffffff72');
        shine.addColorStop(Math.min(1,barReveal+.13),'#ffffff00');
        box(c,gridStart,y-barH/2,w,barH,shine);
      }
      if(emphasize && d.value===lead.value){
        c.save();c.beginPath();c.rect(gridStart,y-barH/2,w,barH);c.clip();
        for(let dx=w-barH*1.5;dx<w+barH*.5;dx+=13)
          line(c,gridStart+dx,y+barH/2,gridStart+dx+barH*.54,y-barH/2,black+'65',4);
        c.restore();
      }
    }
    label(c,d.raw,W-marginX,y,wide?52:48,emphasize&&d.value===lead.value?col:white,650,'right',mono,numW-20);
    c.restore();
  };
  return ({u})=>{
    box(c,0,0,W,H,black);
    const heroX=marginX,heroY=wide?650:532;
    const roll=cubicInOut(ramp(.27,.67,u));
    const leaderIn=cubicOut(ramp(.51,.76,u));
    const spinX=wide?315:790,spinY=wide?391:528,spinR=wide?162:149;
    rosette(c,spinX,spinY,spinR,accent,u);
    mark(c,lead.id,spinX,spinY,spinR*.17,accent,Math.sin(u*TAU)*.24);
    const titleWidth=wide?panel-heroX-76:W-2*marginX;
    label(c,title,heroX,titleY,wide?82:92,white,750,'left',sans,titleWidth);
    if(wide)line(c,panel-47,99,panel-47,889,white+'2d',2);
    else line(c,marginX,336,W-marginX,336,white+'3d',2);
    const quantity=unit||'数值';
    const rulerY=top-55;
    label(c,changed && u<.30?'原序':ascending?'低 → 高':'高 → 低',panel,rulerY,32,gray,500);
    label(c,quantity,W-marginX,rulerY,34,white,600,'right',sans,numW-15);
    const gridReveal=1-.9*Math.sin(roll*Math.PI);
    for(const tick of tickLabels){
      const x=scale.x(tick);
      c.save();c.globalAlpha=gridReveal;
      c.setLineDash(tick===0?[]:[4,9]);
      line(c,x,top,x,bottom,tick===0?'#798789':'#424c54',2);
      label(c,String(tick),x,rulerY,29,gray,500,'center',mono,Math.min(155,(gridEnd-gridStart)/Math.max(1,tickLabels.length-1)-8));
      c.restore();
    }
    for(let i=0;i<=count;i++)line(c,panel,top+step*i,W-marginX,top+step*i,'#2f373d',1.9);
    const hasMove=changed && roll>0 && roll<1;
    const oldFade=1-ramp(.28,.36,u);
    const newFade=changed?ramp(.57,.65,u):1;
    if(changed&&oldFade>0)for(const d of original)
      drawRow(d,oldFade,cubicOut(ramp(.008+.012*d.id,.18+.012*d.id,u)),false);
    if(hasMove){
      const a=ramp(.30,.365,u)*(1-ramp(.54,.64,u));
      for(const d of sorted){
        const y0=center(original[d.id]),y1=center(d);
        const travel=ramp(.325+.014*d.rank,.54+.012*d.rank,u);
        const yAt=x=>y0+(y1-y0)*cubicInOut(x);
        c.save();c.globalAlpha=a;
        const pathX=x=>panel+24+(W-marginX-panel-48)*x;
        c.beginPath();c.moveTo(pathX(0),y0);
        for(let i=1;i<=70;i++){
          const x=i/70;
          c.lineTo(pathX(x),yAt(x));
        }
        c.strokeStyle=d.color+'3c';c.lineWidth=3;c.stroke();
        const p=cubicInOut(travel);
        const grad=c.createLinearGradient(pathX(p-.32),0,pathX(p),0);
        grad.addColorStop(0,d.color+'00');grad.addColorStop(1,d.color);
        c.beginPath();
        for(let i=0;i<=40;i++){
          const x=Math.max(0,p-.32*(1-i/40));
          c.lineTo(pathX(x),yAt(x));
        }
        c.strokeStyle=grad;c.lineWidth=16;c.stroke();
        mark(c,d.id,pathX(p),yAt(p),28,d.color,travel*TAU);
        c.restore();
      }
    }
    const barBegin=changed?.575:.012,barEnd=changed?.758:.30;
    if(newFade>0)for(const d of sorted)
      drawRow(d,newFade,cubicOut(ramp(barBegin+.009*d.rank,barEnd+.009*d.rank,u)),true);
    const heroWidth=wide?panel-marginX-94:531;
    const base=wide?741:576;
    const unitWidth=unit?Math.min(116, unit.length*42+8):0;
    const widthCap=wide?heroWidth-unitWidth:529-unitWidth;
    const descriptor=tied?(ascending?'并列最低':'并列最高'):lead.name;
    const glyphX=heroX+20;
    mark(c,lead.id,glyphX,heroY-67,20,accent);
    label(c,descriptor,glyphX+43,heroY-66,wide?48:49,white,600,'left',sans,heroWidth-74);
    const digits=lead.raw;
    const leadSize=wide?172:182;
    const motion=(1-leaderIn)*10;
    const amtWidth=label(c,digits,heroX-4,base+(wide?-3:22)+motion,leadSize,accent,690,'left',sans,widthCap);
    if(unit)label(c,unit,heroX+amtWidth+12,base+(wide?30:55)+motion,42,white,550,'left',sans,unitWidth);
    const unitX=heroX+1,unitY=wide?863:716;
    // Fine-grained pacing line. Not used to encode a data value.
    const lineL=unitX,lineR=wide?panel-100:W-marginX;
    line(c,lineL,unitY,lineR,unitY,'#3c4549',3);
    line(c,lineL,unitY,lineL+(lineR-lineL)*cubicOut(u),unitY,accent,3);
    texture.needsUpdate=true;
  };
}
