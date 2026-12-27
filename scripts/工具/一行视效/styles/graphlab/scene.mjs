// Rex Video graphlab · autonomous local scene. Source pins and modifications in SOURCES.json.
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
/* manim
MIT License

Copyright (c) 2018 3Blue1Brown LLC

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
/* motion-canvas
MIT License

Copyright (c) 2022 motion-canvas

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

// d3-array/src/ticks.js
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

// Adapted from Manim rate_functions.py and Motion Canvas timingFunctions.ts.
const clip = (v, a=0, b=1) => Math.max(a, Math.min(b, v));
const ramp = (v,a,b) => clip((v-a)/(b-a));
function smooth(t, inflection=10) {
  const sigmoid = x => 1/(1+Math.exp(-x)), error = sigmoid(-inflection/2);
  return clip((sigmoid(inflection*(t-.5))-error)/(1-2*error));
}
function thereAndBackWithPause(t, ratio=1/3) {
  const a = 2/(1-ratio);
  return t<.5-ratio/2 ? smooth(a*t) : t<.5+ratio/2 ? 1 : smooth(a-a*t);
}
const easeInOutSine = value => -(Math.cos(Math.PI*value)-1)/2;
const easeOutCubic = value => 1-Math.pow(1-value,3);
const pi = Math.PI;
const fail = message => {throw Error(message);};

// Arithmetic only. Tokenize all input, then construct a small expression tree.
const ops = ['sin','cos','tan','sqrt','ln','log','exp','abs','atan','tanh','sigmoid','relu'];
const numberPattern = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
function normalize(s) {
  return s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g,t=>'^'+t.normalize('NFKC'))
    .normalize('NFKC').toLowerCase().replace(/\*\*/g,'^')
    .replace(/[−–﹣]/g,'-').replace(/[·⋅×]/g,'*').replace(/÷/g,'/')
    .replace(/π/g,'pi').replace(/√\(/g,'sqrt(');
}
function parse(raw) {
  const str=raw.trim().replace(/\s+/g,'');
  if(/\de[+\-]?\d/.test(str))fail('输入请把科学计数法改写成小数或 10 的幂');
  const tokens=str.match(/(?:\d+(?:\.\d+)?|\.\d+)|sqrt|sin|cos|atan|tanh|tan|sigmoid|relu|exp|abs|log|ln|pi|x|e|[+\-*/^()]/g)??[];
  if (!str || str.length>96 || tokens.length>60 || tokens.join('')!==str)
    fail('公式超长或有非法字符。请使用带括号的初等函数与四则运算');
  let i=0;
  const pop = t => {if(tokens[i]===t){i++;return true;}return false;};
  function closed() {
    const expr=sum();
    if(!pop(')')) fail('公式括号未闭合');
    return expr;
  }
  function primary() {
    if(pop('(')) return closed();
    const name=tokens[i++];
    if(name==='x'||name==='e'||name==='pi'||numberPattern.test(name)) return {op:name};
    if(!ops.includes(name)||!pop('('))fail('仅支持变量 x 和带括号的 '+ops.join('、'));
    return {op:name,a:closed()};
  }
  function unary() {
    if(pop('+'))return unary();
    if(pop('-'))return {op:'neg',a:unary()};
    const a=primary();
    return pop('^') ? {op:'^',a,b:unary()} : a;
  }
  function product(){
    let a=unary();
    while(i<tokens.length) {
      const op=tokens[i];
      if(op==='*'||op==='/'){
        i++;
        a={op,a,b:unary()};
      } else if(op==='('||['x','pi','e',...ops].includes(op)){
        a={op:'*',a,b:unary()};
      } else break;
    }
    return a;
  }
  function sum(){
    let a=product();
    while(['+','-'].includes(tokens[i])) a={op:tokens[i++],a,b:product()};
    return a;
  }
  const tree=sum();
  if(i!==tokens.length) fail('无法识别完整公式，请核对乘号及括号');
  return tree;
}

// Forward-mode automatic differentiation. Non-smooth points carry no slope.
// Pass a path-local scratch array while sampling to detect poles between samples.
function compile(tree){
  const {op,a,b}=tree;
  if(!a){
    if(op==='x')return x=>[x,1];
    const n=op==='pi'?pi:op==='e'?Math.E:Number(op);
    return ()=>[n,0];
  }
  const left=compile(a),right=b&&compile(b);
  return (x,guards)=>{
    const [p,dp]=left(x,guards),[q,dq]=right?right(x,guards):[0,0];
    if(!Number.isFinite(p)||!Number.isFinite(q))return [NaN,NaN];
    // Track changes in the *argument*, not just the sampled wave. An integer
    // number of oscillations per sample would otherwise alias to a flat line.
    if(guards&&['sin','cos','tan'].includes(op))guards.phase.push(p);
    switch(op){
      case '+':return [p+q,dp+dq];
      case '-':return [p-q,dp-dq];
      case '*':return [p*q,p*dq+q*dp];
      case '/':
        if(guards)guards.push(Math.sign(q));
        return [p/q,(dp*q-p*dq)/(q*q)];
      case '^':{
        if(p===0&&q<=0)return [NaN,NaN];
        if(guards)guards.push(q<0?Math.sign(p):null);
        const value=p**q;
        const slope=dq===0 ? (q===0?0:q*p**(q-1)*dp)
                           : value*(dq*Math.log(p)+q*dp/p);
        return [value,slope];
      }
      case 'neg':return [-p,-dp];
      case 'sin':return [Math.sin(p),Math.cos(p)*dp];
      case 'cos':return [Math.cos(p),-Math.sin(p)*dp];
      case 'tan':{
        const c=Math.cos(p);
        if(guards)guards.push(Math.sign(c));
        return [Math.abs(c)<1e-12?NaN:Math.tan(p),dp/(c*c)];
      }
      case 'sigmoid':{
        const v=1/(1+Math.exp(-p));
        return [v,v*(1-v)*dp];
      }
      case 'relu':return [Math.max(p,0),Math.abs(p)<1e-13&&dp!==0?NaN:p>0?dp:0];
      case 'atan':return [Math.atan(p),dp/(1+p*p)];
      case 'tanh':return [Math.tanh(p),dp/(Math.cosh(p)**2)];
      case 'exp':return [Math.exp(p),Math.exp(p)*dp];
      case 'ln':return [Math.log(p),dp/p];
      case 'log':return [Math.log10(p),dp/(p*Math.LN10)];
      case 'sqrt':return [Math.sqrt(p),dp/(2*Math.sqrt(p))];
      case 'abs':return [Math.abs(p),Math.abs(p)<1e-13&&dp!==0?NaN:Math.sign(p)*dp];
    }
  };
}
const limit = String.raw`[+\-]?(?:(?:\d+(?:\.\d+)?|\.\d+)(?:\*?pi)?|pi|e)(?:/\d+(?:\.\d+)?)?`;
function constant(t) {
  const value=compile(parse(t))(NaN)[0];
  if(!Number.isFinite(value)||Math.abs(value)>1e4) fail('坐标端点需要在 ±10000 内');
  return value;
}
function interval(s,kind) {
  const start='(?:'+kind+')(?:轴)?(?:的)?(?:范围|区间|取值|取)?(?:为|是|在|属于)?(?:∈|:|=)?';
  const bracket=new RegExp(start+'\\[('+limit+'),('+limit+')\\]');
  const plain=new RegExp(start+'(?:从|由)?('+limit+')(?:移动到|滑到|变化到|走到|到|至|~|→|\\.\\.)(?:[xy]=?)?('+limit+')');
  const r=bracket.exec(s)||plain.exec(s);
  if(!r)return null;
  const pair=r.slice(1,3).map(constant);
  if(pair[1]-pair[0]<.001)fail('请给出从小到大的区间，跨度至少为 0.001');
  return pair;
}
function extract(prompt) {
  let raw=normalize(prompt);
  // Canonical Chinese names without an explicit equation have one defined form.
  if(!raw.includes('=')) {
    const names=[...raw.matchAll(/(正弦|余弦)(?:函数|曲线)/g)];
    if(names.length===1&&!/(振幅|相位|周期|平移|偏移|倍频|波长)/.test(raw))
      raw=raw.replace(names[0][0],names[0][1]==='正弦'?'y=sin(x),':'y=cos(x),');
  }
  // A range beginning with y=[…] is not an additional formula.
  const lhs=/(?:\bf\s*\(\s*x\s*\)|(?<![a-z])y)\s*=\s*(?!\s*\[)/g;
  const assignments=[...raw.matchAll(lhs)];
  if(assignments.length!==1)fail('单镜只画一个显式函数，请写 y=表达式，范围和动作另用逗号分开');
  const rhs=raw.slice(assignments[0].index+assignments[0][0].length)
    .split(/\s+[xy]\s*(?=轴|从|范围|区间|取|∈|[=\[]|在\[)/)[0]
    .split(/[,;。:、！？!?\n「」“”"『』】\u4e00-\u9fff]/)[0]
    .replace(/\s*[,。]$/,'').trim();
  if(/(?:[x)\d])(?:的)?(?:平方|立方|次方|加上|减去|乘以|除以)/.test(raw))fail('请把全部数学运算写进表达式，如 x^2+1');
  const tree=parse(rhs);
  const s=raw.replace(/\s+/g,'');
  const scan=interval(s,'积分|扫面|扫描|动点|切点|面积');
  let xr=interval(s,'(?<![a-z])x|横轴|定义域|(?<!积分)(?<!扫面)(?<!扫描)(?<!动点)(?<!切点)(?<!面积)区间');
  const yr=interval(s,'(?<![a-z])y|纵轴|值域');
  if(!xr) {
    const bare=new RegExp('(?:从|由)('+limit+')(?:到|至)('+limit+')(?![\\d秒帧])').exec(s);
    if(bare&&!scan&&!yr)xr=bare.slice(1).map(constant);
  }
  if(!xr&&/(?:x(?:轴)?(?:范围|区间|从|取|∈|=\[)|横轴从|定义域)/.test(s))
    fail('横轴范围请写 x范围[a,b] 或 x从a到b');
  if(!yr&&/(?:y(?:轴)?(?:范围|区间|从|取|∈|=\[)|纵轴从|值域)/.test(s))
    fail('纵轴范围请写 y范围[c,d]');
  if(/(?:积分|扫描|扫面|动点|切点|面积)区间/.test(s)&&!scan)
    fail('扫描范围请写 积分区间[a,b] 或 动点区间[a,b]');
  const targetMatch=new RegExp('(?<![a-z])x=('+limit+')(?=处|时|点|的|附近|停|[,。]|$)').exec(s);
  const target=targetMatch?constant(targetMatch[1]):null;
  const formula=rhs.replace(/\s+/g,'');
  const tangent=/(切线|斜率|导数|求导|导函数|切点)/.test(s)&&!/(?:不[要用画做显示]*|无|去掉)(?:切线|斜率|导数)/.test(s);
  const integration=/(积分|扫面|曲线下|面积)/.test(s)&&!/(?:不[要用画做显示]*|无|去掉)(?:积分|扫面|面积)/.test(s);
  const geometric=integration&&(/(几何面积|绝对面积|总面积)/.test(s)||(/面积/.test(s)&&!/(积分|正负|有向|带符号)/.test(s)));
  const theme=/(白底|纸张|纸白|米白|白纸|浅色|纸面)/.test(s)?'paper':/(黑板|粉笔|墨绿)/.test(s)?'chalk':'midnight';
  const camera=/(固定|静止|定镜|不运镜|锁定)/.test(s)?'fixed':/(推近|拉近|推进|放大)/.test(s)?'push':/(跟随|跟拍|追随)/.test(s)?'follow':'fixed';
  return {tree,formula,tangent,integration,geometric,theme,camera,xr,yr,scan,target};
}
function defaultX({formula,target,scan}) {
  if(scan)return [...scan];
  const x=/sigmoid\(/.test(formula)?[-6,6]:/(?:ln|log)\(/.test(formula)?[.1,5]:/sqrt\(/.test(formula)?[0,5]:
    /(?<!a)tan\(/.test(formula)?[-1.2,1.2]:/(sin|cos)\(/.test(formula)?[-pi,pi]:[-2,2];
  if(target!=null){ x[0]=Math.min(x[0],target);x[1]=Math.max(x[1],target); }
  return x;
}
function samples(fn,[lo,hi]){
  const n=2048,dx=(hi-lo)/n;
  let last,low=Infinity,high=-Infinity,diff=0,variation=0;
  const points=[];
  for(let i=0;i<=n;i++){
    const x=i===n?hi:lo+dx*i;
    const guards=[];guards.phase=[];
    const [y]=fn(x,guards);
    if(!Number.isFinite(y)||Math.abs(y)>1e6||last&&guards.some((v,j)=>v!=null&&last.guards[j]!=null&&v!==last.guards[j]))
      fail('区间含无定义点、极点或数值过大，请缩小 x 范围');
    if(last){
      if(guards.phase.some((v,j)=>Math.abs(v-last.guards.phase[j])>.35))
        fail('三角函数变化过密，请缩小 x 范围');
      diff=Math.max(diff,Math.abs(y-last.y));
      variation+=Math.abs(y-last.y);
    }
    low=Math.min(low,y);high=Math.max(high,y);
    points.push({x,y});
    last={guards,y};
  }
  const span=high-low;
  if(span>0&&(diff>.08*span||variation>45*span))fail('曲线过陡或频率过高，请缩小 x 范围');
  return {points,low,high};
}
function controls(prompt,seconds) {
  if(!Number.isInteger(seconds)||seconds<5||seconds>12)fail('单镜需要 5 至 12 整秒');
  const input=extract(prompt);
  const {formula,tree,tangent,integration,geometric,theme,camera,target}=input;
  const fn=compile(tree);
  const xRange=input.xr??defaultX(input);
  const [lo,hi]=xRange;
  if(hi-lo<.001)fail('请给出递增横轴');
  const scan=input.scan??[lo,target??hi];
  if(target!==null&&target!==scan[1])fail('指定切点应为扫描终点');
  if(scan[0]<lo||scan[1]>hi||scan[1]<lo)fail('扫描区间或切点超出横轴范围');
  const {low,high,points}=samples(fn,xRange);
  const zero=integration||high===low||Math.min(Math.abs(low),Math.abs(high))<3*(high-low);
  const min=zero?Math.min(0,low):low,max=zero?Math.max(0,high):high,pad=(max-min)*.105||1;
  const yRange=input.yr??[min-pad,max+pad];
  if(yRange[0]>low+1e-10||yRange[1]<high-1e-10||integration&&(yRange[0]>0||yRange[1]<0))
    fail('请扩大 y 范围以容纳整条曲线，积分画面还须容纳零轴');
  if(!Number.isFinite(1/(yRange[1]-yRange[0]))||yRange[1]-yRange[0]<1e-9)fail('纵轴变化太小，请把表达式放大或指定更大的 y 范围');
  const result={formula,xRange,yRange,scan,tangent,integration,geometric,theme,camera,seconds};
  // Label wide lobes only. Pick an interior sample rather than an unbounded
  // maximum at the edge; the label is neither an extra point nor a datum.
  const lobes=[];
  if(integration&&!geometric){
    let lobe=[];
    function flush(){
      if(lobe.length>narrow){
        const inner=lobe.slice(Math.floor(lobe.length*.24),Math.ceil(lobe.length*.76));
        lobes.push(inner.reduce((a,b)=>Math.abs(a.y)>Math.abs(b.y)?a:b));
      }
      lobe=[];
    }
    const narrow=.115*points.length;
    for(const point of points){
      if(point.x<scan[0]||point.x>scan[1])continue;
      if(lobe.length&&Math.sign(lobe[0].y)!==Math.sign(point.y))flush();
      lobe.push(point);
    }
    flush();
  }
  return {result,fn,points,tree,lobes};
}
export function describe(prompt='',seconds=8) {
  return controls(prompt,seconds).result;
}
export function checkSource(source,prompt) {
  const a=extract(source),b=extract(prompt);
  if(JSON.stringify(a.tree)!==JSON.stringify(b.tree))fail('数学式与原句不符，逐字保留 y 或 f(x) 的表达式');
  for(const key of ['xr','yr','scan','target']){
    if(a[key]!==null&&JSON.stringify(a[key])!==JSON.stringify(b[key]))fail('公式的坐标范围、切点或积分区间应与原句一致');
  }
  if((a.tangent&&!b.tangent)||(a.integration&&!b.integration)||a.geometric!==b.geometric)
    fail('请保留原句指定的切线、积分或几何面积');
}

// Composite Simpson rule on the actual swept interval. Numbers are marked approximate.
function integral(fn,a,b,absolute) {
  if(a===b)return 0;
  const n=4096,h=(b-a)/n;
  const value=x=>absolute?Math.abs(fn(x)[0]):fn(x)[0];
  let sum=value(a)+value(b);
  for(let i=1;i<n;i++)sum+=(i%2?4:2)*value(a+i*h);
  return h*sum/3;
}
function state({fn,result},u) {
  const {scan:[a,b],integration,geometric}=result;
  const progress=ramp(u,.035,.91);
  const phase=.6*progress+.4*easeInOutSine(progress);
  const x=phase===1?b:a+phase*(b-a);
  const [y,d]=fn(x);
  const slope=Number.isFinite(d)?d:null;
  const area=integration?integral(fn,a,x,geometric):null;
  if(!Number.isFinite(y)||integration&&!Number.isFinite(area))fail('当前取样点无定义');
  return {x,y,slope,area,phase};
}
// Public numeric witness, also useful when driving another caption or renderer.
export function measure(prompt,u=1) {
  return state(controls(prompt,8),clip(u));
}
export const style={lighting:false,shadows:false};

// Equation typesetting uses the same tree as the arithmetic. Keep exponents,
// fractions and multiplication order explicit, including -(x²) vs (-x)².
const serif='"Times New Roman", Georgia, serif';
const sans='"PingFang SC", "Noto Sans CJK SC", sans-serif';
const mono='"Menlo", "DejaVu Sans Mono", monospace';
const math=(size,italic=true)=>(italic?'italic ':'')+size+'px '+serif;
function equation(c,root,size) {
  function glyph(text,size,italic=false){
    const f=math(size,italic);
    c.font=f;
    const w=c.measureText(text).width;
    return {w,up:size*.62,down:size*.55,draw(x,y){
      c.font=f;c.textAlign='left';c.textBaseline='middle';c.fillText(text,x,y);
    }};
  }
  function row(...parts){
    return {w:parts.reduce((sum,p)=>sum+p.w,0),
      up:Math.max(...parts.map(p=>p.up)),down:Math.max(...parts.map(p=>p.down)),
      draw(x,y){for(const p of parts){p.draw(x,y);x+=p.w;}}};
  }
  function node(n,s){
    const {op,a,b}=n;
    if(!a)return glyph(op==='pi'?'π':op,s,/^(x|e|pi)$/.test(op));
    const parenthesize=p=>row(glyph('(',s),p,glyph(')',s));
    const part=(child,group)=>group?parenthesize(node(child,s)):node(child,s);
    if(op==='neg')return row(glyph('−',s),part(a,['+','-'].includes(a.op)));
    if(op==='/'){
      const top=node(a,s*.76),bot=node(b,s*.76);
      const w=Math.max(top.w,bot.w)+s*.19;
      return {w,up:top.up+top.down+s*.075,down:bot.up+bot.down+s*.075,
        draw(x,y){
          top.draw(x+(w-top.w)/2,y-top.down-s*.075);
          bot.draw(x+(w-bot.w)/2,y+bot.up+s*.075);
          c.fillRect(x,y-s*.019,w,s*.038);
        }};
    }
    if(op==='^'){
      const left=part(a,['+','-','*','^','neg','/'].includes(a.op));
      const power=node(b,s*.61),lift=power.down+s*.16;
      return {w:left.w+power.w+s*.05,up:Math.max(left.up,lift+power.up),down:left.down,
        draw(x,y){left.draw(x,y);power.draw(x+left.w+s*.05,y-lift);}};
    }
    if(op==='*'){
      const p=part(a,['+','-'].includes(a.op)),q=part(b,['+','-','neg'].includes(b.op));
      const simple=numberPattern.test(a.op)&&(b.op==='x'||b.op==='pi'||b.op==='^'&&b.a.op==='x'||ops.includes(b.op));
      return simple?row(p,q):row(p,glyph(' · ',s),q);
    }
    if(op==='+'||op==='-'){
      return row(node(a,s),glyph(op==='+'?' + ':' − ',s),
        part(b,b.op==='neg'||op==='-'&&['+','-'].includes(b.op)));
    }
    if(op==='abs')return row(glyph('|',s),node(a,s),glyph('|',s));
    if(op==='sqrt'){
      const p=node(a,s*.9),radical=glyph('√',s*1.08);
      return {w:radical.w+p.w+s*.07,up:Math.max(s*.62,p.up+s*.06),down:Math.max(radical.down,p.down),
        draw(x,y){radical.draw(x,y);p.draw(x+radical.w,y);
          c.fillRect(x+radical.w-s*.03,y-p.up-s*.025,p.w+s*.1,s*.035);}};
    }
    const label={log:'log₁₀',sigmoid:'sigmoid',relu:'ReLU'}[op]??op;
    return row(glyph(label,s*.87),parenthesize(node(a,s)));
  }
  return row(glyph('y',size,true),glyph(' = ',size),node(root,size));
}
function fmt(n,precision=2){
  if(n===null)return '—';
  const z=Math.abs(n)<1e-12?0:n;
  const scientific=Math.abs(z)>=10000||(z!==0&&Math.abs(z)<.005);
  return (scientific?z.toExponential(2):z.toFixed(precision)).replace(/^-/, '−');
}
function axisLabel(n) {
  for(const div of [1,2,3,4,6,8]){
    const k=Math.round(n*div/pi);
    if(k!==0&&Math.abs(n-k*pi/div)<1e-12)return (k<0?'−':'')+(Math.abs(k)===1?'':Math.abs(k))+'π'+(div===1?'':'/'+div);
  }
  return Number(n.toPrecision(12)).toString().replace(/^-/, '−');
}
const looks={
  midnight:{bg:'#070d1e',wash:'#123351',fg:'#f2f9ff',sub:'#a2bad3',grid:'#acc9ef',
    line:'#59f6eb',pos:'#35dfd9',neg:'#ff718d',tan:'#ffbd58',dot:'#fff9e8'},
  chalk:{bg:'#0a2420',wash:'#22493d',fg:'#fff7df',sub:'#bed1c3',grid:'#c2d9bf',
    line:'#fff6dc',pos:'#83edbf',neg:'#ff8872',tan:'#ffcc56',dot:'#ffffff'},
  paper:{bg:'#f3eee3',wash:'#fffdf7',fg:'#182d47',sub:'#586b78',grid:'#375972',
    line:'#006e86',pos:'#148c93',neg:'#dd4660',tan:'#c8550a',dot:'#001f37'}
};
function stroke(c,color,width,dash=[]) {
  c.setLineDash(dash);c.strokeStyle=color;c.lineWidth=width;c.stroke();c.setLineDash([]);
}
function line(c,x,y,X,Y,color,width=2,dash=[]) {
  c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);stroke(c,color,width,dash);
}
function circle(c,x,y,r,color,weight=0) {
  c.beginPath();c.arc(x,y,r,0,pi*2);
  if(weight)stroke(c,color,weight);else{c.fillStyle=color;c.fill();}
}
function text(c,s,x,y,size,fill,align='left',font=sans,maxWidth=Infinity,bold=500) {
  c.font=bold+' '+size+'px '+font;c.textAlign=align;c.textBaseline='middle';c.fillStyle=fill;
  c.fillText(s,x,y,Math.min(c.measureText(s).width,maxWidth)+.01);
}
function alpha(color,f) {return color+Math.round(255*clip(f)).toString(16).padStart(2,'0');}

// Manim Axes.get_area, clipped to the exact current endpoint. One path, two
// gradient halves, divided at y=0 so negative lobes never look positive.
function plotPath(c,map,points,[a,b],ya,yb,closed=false) {
  const {X,Y}=map;
  c.beginPath();
  if(closed){c.moveTo(X(a),Y(0));c.lineTo(X(a),Y(ya));}
  else c.moveTo(X(a),Y(ya));
  for(const {x,y} of points)if(x>a&&x<b)c.lineTo(X(x),Y(y));
  c.lineTo(X(b),Y(yb));
  if(closed){c.lineTo(X(b),Y(0));c.closePath();}
}
function shaded(c,map,model,now,p){
  const {points,result,fn}=model;
  const {X,Y,top,bottom}=map;
  const a=result.scan[0],y0=Y(0);
  if(now.x===a)return;
  c.save();
  plotPath(c,map,points,[a,now.x],fn(a)[0],now.y,true);
  c.clip();
  for(const positive of [true,false]){
    const color=positive||result.geometric?p.pos:p.neg;
    const end=positive?top:bottom;
    if(end===y0||positive&&end>y0||!positive&&end<y0)continue;
    const g=c.createLinearGradient(0,y0,0,end);
    g.addColorStop(0,color+'23');g.addColorStop(1,color+'bd');
    c.fillStyle=g;c.fillRect(X(a),y0,X(now.x)-X(a),end-y0);
    c.save();c.beginPath();c.rect(X(a),y0,X(now.x)-X(a),end-y0);c.clip();
    c.beginPath();
    const h=Math.abs(end-y0),delta=positive?1:-1;
    for(let i=X(a)-h;i<X(now.x)+h;i+=24){
      c.moveTo(i,y0);c.lineTo(i+delta*h*.4,end);
    }
    stroke(c,color+'68',1.65);
    c.restore();
  }
  c.restore();
  if(!result.geometric){
    for(const {x,y} of model.lobes){
      const open=clip((X(now.x)-X(x)-12)/45);
      if(open>0&&Math.abs(Y(y)-y0)>110){
        const color=y>0?p.pos:p.neg;
        const cx=X(x),cy=(Y(y)+y0)*.5;
        c.save();c.globalAlpha=open*.92;
        circle(c,cx,cy,25,p.bg+'da');
        line(c,cx-10,cy,cx+10,cy,color,4);
        if(y>0)line(c,cx,cy-10,cx,cy+10,color,4);
        c.restore();
      }
    }
  }
}
function tangent(c,map,now,p,alphaLevel) {
  if(now.slope===null)return;
  const {X,Y,sx,sy,left,right,top,bottom}=map;
  const x=X(now.x),y=Y(now.y);
  // Normalize in screen space while preserving the actual data-space slope.
  const angle=Math.atan2(-sy*now.slope,sx),dx=Math.cos(angle),dy=Math.sin(angle);
  const length=Math.min(405,(right-left)*.43)*(.72+.28*alphaLevel);
  const g=c.createLinearGradient(x-length*dx,y-length*dy,x+length*dx,y+length*dy);
  for(const [t,a] of [[0,0],[.2,.85],[.5,1],[.8,.85],[1,0]])g.addColorStop(t,alpha(p.tan,a));
  c.save();c.globalAlpha=alphaLevel;
  // Manim's slope triangle on the tangent itself, choosing the unclipped side.
  const room=dir=>Math.min((dir>0?right-x:x-left)/Math.max(1e-5,dx),
    (dir*dy>0?bottom-y:y-top)/Math.max(1e-5,Math.abs(dy)));
  const dir=room(1)>=room(-1)?1:-1;
  const reach=dir*Math.min(188,room(dir)*.86)*smooth(clip(Math.abs(room(1)-room(-1))/150));
  const bx=x+reach*dx,by=y+reach*dy;
  if(Math.abs(bx-x)>10&&Math.abs(by-y)>10){
    c.beginPath();c.moveTo(x,y);c.lineTo(bx,y);c.lineTo(bx,by);
    c.fillStyle=p.tan+'23';c.fill();stroke(c,p.tan+'b7',2,[6,7]);
  }
  c.shadowColor=p.tan+'8f';c.shadowBlur=11;
  line(c,x-length*dx,y-length*dy,x+length*dx,y+length*dy,g,5.7);
  c.restore();
}
function viewport(model,now,u,wide){
  const {xRange:[xmin,xmax],yRange:[ymin,ymax],camera}=model.result;
  const [left,right,top,bottom]=wide?[790,1772,173,853]:[157,919,505,1189];
  // Use spare margins for the camera, not a crop: even at full zoom the
  // two endpoints and the entire swept area stay inside the ruled frame.
  const travel=thereAndBackWithPause(u,.42);
  const zoom=camera==='follow' ? .80+.105*travel :
    camera==='push' ? .75+.225*smooth(ramp(u,.07,.88),6) : .965;
  const bias=camera==='follow'?travel*(.5-now.phase)*.86:0;
  const sx=(right-left)*zoom/(xmax-xmin),sy=(bottom-top)*zoom/(ymax-ymin);
  const X=x=>left+(x-xmin)*sx+(right-left)*(1-zoom)*(.5+bias);
  const Y=y=>bottom-(y-ymin)*sy-(bottom-top)*(1-zoom)*.5;
  return {left,right,top,bottom,X,Y,sx,sy};
}
function grid(c,map,model,p,wide){
  const {result:{xRange,yRange}}=model;
  const {left:L,right:R,top:T,bottom:B,X,Y}=map;
  const x0=X(0),y0=Y(0);
  const xt=ticks(...xRange,wide?7:5),yt=ticks(...yRange,6);
  const axis=p.grid+'ae',major=p.grid+'35',minor=p.grid+'14';
  const fine=(arr,F,gridLine)=>{
    if(arr.length<2)return;
    const d=F(arr[1])-F(arr[0]);
    const n=Math.abs(d)<115?2:4;
    for(let i=-1;i<arr.length;i++)for(let j=1;j<n;j++)gridLine(F(arr[0])+d*(i+j/n));
  };
  fine(xt,X,x=>{if(x>L&&x<R)line(c,x,T,x,B,minor,1.1);});
  fine(yt,Y,y=>{if(y>T&&y<B)line(c,L,y,R,y,minor,1.1);});
  const xWidth=xt.length>1?X(xt[1])-X(xt[0]):135;
  for(const n of xt){
    const x=X(n);
    if(x<L-.1||x>R+.1)continue;
    if(n!==0)line(c,x,T,x,B,major,1.45);
    if(y0>=T&&y0<=B)line(c,x,y0-6,x,y0+6,axis,2);
    line(c,x,B+6,x,B+15,axis,2);
    text(c,axisLabel(n),x,B+47,29,p.sub,'center',mono,Math.min(124,xWidth-10));
  }
  for(const n of yt){
    const y=Y(n);
    if(y<T-.1||y>B+.1)continue;
    if(n!==0)line(c,L,y,R,y,major,1.45);
    if(x0>=L&&x0<=R)line(c,x0-6,y,x0+6,y,axis,2);
    line(c,L-7,y,L-15,y,axis,2);
    text(c,axisLabel(n),L-27,y,29,p.sub,'right',mono,106);
  }
  // Axis letters sit outside the graph and cannot pass through a moving curve.
  if(x0>=L-.01&&x0<=R+.01){
    line(c,x0,B+4,x0,T-17,axis,2.65);
    line(c,x0-7,T-5,x0,T-17,axis,2.65);line(c,x0+7,T-5,x0,T-17,axis,2.65);
    text(c,'y',x0,T-51,42,p.fg,'center',serif,70,'italic');
  }else text(c,'y',L-31,T-47,42,p.fg,'center',serif,70,'italic');
  if(y0>=T-.01&&y0<=B+.01){
    line(c,L-5,y0,R+18,y0,axis,2.65);
    line(c,R+7,y0-7,R+18,y0,axis,2.65);line(c,R+7,y0+7,R+18,y0,axis,2.65);
    text(c,'x',R+53,y0,42,p.fg,'center',serif,70,'italic');
  }else text(c,'x',R+53,B+38,42,p.fg,'center',serif,70,'italic');
}
function graph(c,model,now,map,p,u,wide) {
  const {result,points,fn}=model;
  const {X,Y,left:L,right:R,top:T,bottom:B}=map;
  const x=X(now.x),y=Y(now.y),a=result.scan[0];
  const paper=result.theme==='paper';
  const chalk=result.theme==='chalk';
  grid(c,map,model,p,wide);
  c.save();
  c.beginPath();c.rect(L-9,T-9,R-L+18,B-T+18);c.clip();
  if(result.integration)shaded(c,map,model,now,p);
  // Coordinate projection onto the ruled edges.
  line(c,L,y,x,y,p.line+'6b',2,[5,8]);
  line(c,x,B,x,y,p.line+'8b',2,[5,8]);
  if(result.integration){
    line(c,x,Y(0),x,y,p.fg+'a9',2.8);
    line(c,X(a),Y(0),X(a),Y(fn(a)[0]),p.line+'9f',2.6);
  }
  const vis=plotPath.bind(null,c,map,points);
  vis(result.xRange,points[0].y,points.at(-1).y);
  stroke(c,p.line+(paper?'79':'53'),4.5);
  vis([a,now.x],fn(a)[0],now.y);
  if(!paper&&!chalk){
    c.save();c.shadowColor=p.line+'bd';c.shadowBlur=21;stroke(c,p.line+'9f',10);
    c.restore();
  }
  stroke(c,p.line,7);
  if(chalk){
    c.save();c.translate(1.8,-1.25);
    vis([a,now.x],fn(a)[0],now.y);stroke(c,p.line+'75',8,[4,7]);c.restore();
  }
  if(result.tangent)tangent(c,map,now,p,.45+.55*easeOutCubic(ramp(u,0,.11)));
  c.restore();
  const pulse=easeOutCubic((u*4)%1);
  const glow=c.createRadialGradient(x,y,4,x,y,75);
  glow.addColorStop(0,p.line+'51');glow.addColorStop(1,p.line+'00');
  circle(c,x,y,75,glow);
  circle(c,x,y,17+29*pulse,alpha(p.line,.74*(1-pulse)),3);
  circle(c,x,y,18,p.bg);circle(c,x,y,16,p.line,4);
  circle(c,x,y,9,p.dot);
}
function headings(c,model,p,wide){
  const {tangent,integration,geometric}=model.result;
  const left=wide?102:86;
  const ax=wide?165:179;
  const area=geometric?'几何面积':'定积分';
  const name=tangent?(integration?'切线与'+area:'切线斜率'):(integration?area:'函数图像');
  // Header mark repeats the actual curve at miniature scale.
  const pts=model.points,ys=pts.map(pt=>pt.y),lo=Math.min(...ys),hi=Math.max(...ys);
  c.beginPath();
  for(let i=0;i<pts.length;i+=8){
    const X=left+88*i/(pts.length-1),Y=hi===lo?ax:ax+20-40*(pts[i].y-lo)/(hi-lo);
    if(i===0)c.moveTo(X,Y);else c.lineTo(X,Y);
  }
  stroke(c,p.line,4.5);
  text(c,name,left+119,ax,wide?39:43,p.sub,'left',sans,480,600);
  const expr=equation(c,model.tree,wide?92:110);
  const scale=Math.min(1,(wide?532:897)/expr.w,(wide?137:175)/(expr.up+expr.down));
  c.save();c.translate(left,(wide?300:310)+(expr.up-expr.down)*scale/2);
  c.scale(scale,scale);c.fillStyle=p.fg;expr.draw(0,0);c.restore();
}
function feedback(c,model,now,p,wide){
  const {result:{tangent,integration,geometric,scan}}=model;
  const left=wide?102:86;
  const width=wide?510:905;
  const y=wide?434:1342;
  circle(c,left+11,y,10,p.line);circle(c,left+11,y,16,p.line+'65',2.5);
  const coord='('+fmt(now.x)+', '+fmt(now.y)+')';
  text(c,'P',left+47,y,wide?46:53,p.line,'left',serif,50,'italic');
  text(c,'≈ '+coord,left+93,y+2,wide?37:43,p.fg,'left',mono,width-96);
  line(c,left,y+57,left+width,y+57,p.grid+'47',2);
  const items=[];
  if(tangent)items.push(['切线斜率',now.slope,p.tan]);
  if(integration)items.push([(geometric?'几何面积':'定积分')+'  ['+axisLabel(scan[0])+', x]',now.area,p.pos]);
  if(!items.length)items.push(['横坐标  x',now.x,p.line],['纵坐标  y',now.y,p.fg]);
  const count=items.length;
  for(let i=0;i<count;i++){
    const [title,value,accent]=items[i];
    const color=integration&&i===count-1&&value<-.00000001?p.neg:accent;
    const x=left+(wide?0:i*478),base=wide?(count===1?620:571+i*187):1486;
    const maxWidth=wide?width:count===1?width:420;
    const size=wide?count===1?104:79:count===1?111:82;
    line(c,x,base,x+32,base,color,7);
    text(c,title,x+54,base,wide?34:36,p.sub,'left',sans,maxWidth-55,550);
    if(value===null)text(c,'斜率未定',x,base+89,48,p.fg,'left',sans,maxWidth,550);
    else {
      text(c,'≈',x,base+91,49,p.sub,'left',serif,48);
      text(c,fmt(value),x+64,base+94,size,color,'left',mono,maxWidth-62,600);
    }
  }
}

export default function build({T,scene,prompt,width:W,height:H,seconds=8,random}) {
  const model=controls(prompt,seconds);
  const wide=W>H,p=looks[model.result.theme];
  const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
  const c=canvas.getContext('2d',{alpha:false});
  c.lineCap='round';c.lineJoin='round';
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.generateMipmaps=false;
  texture.minFilter=T.LinearFilter;
  scene.background=texture;
  const backing=document.createElement('canvas');backing.width=W;backing.height=H;
  const b=backing.getContext('2d',{alpha:false});
  const grad=b.createRadialGradient(W*.68,H*.47,0,W*.58,H*.48,W*.84);
  grad.addColorStop(0,p.wash);grad.addColorStop(1,p.bg);
  b.fillStyle=grad;b.fillRect(0,0,W,H);
  if(model.result.theme!=='midnight'){
    b.fillStyle=p.grid+'16';
    for(let i=0;i<31000;i++)b.fillRect(random(i*2)*W,random(i*2+1)*H,1.5,1.5);
  }
  b.lineJoin='round';b.lineCap='round';headings(b,model,p,wide);
  return ({u})=>{
    const now=state(model,u);
    const map=viewport(model,now,u,wide);
    c.drawImage(backing,0,0);
    graph(c,model,now,map,p,u,wide);
    feedback(c,model,now,p,wide);
    texture.needsUpdate=true;
  };
}
