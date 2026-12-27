// Rex Video terminal. Commands and quoted strings are data only. No command, interpreter or HTML sink.
// Highlight rules adapted from PrismJS v1.30.0 (MIT). See SOURCES.json.
/*
MIT LICENSE

Copyright (c) 2012 Lea Verou

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/
export const style = {lighting:false,shadows:false};
const segmenter=new Intl.Segmenter('zh-Hans',{granularity:'grapheme'});
const split=s=>Array.from(segmenter.segment(s),v=>v.segment);
const pairs=/「([^」]*)」|『([^』]*)』|“([^”]*)”|【([^】]*)】|"([^"]*)"/gu;
const continuation=/^[\s，,、]*$/;
const shows=/(?:显示|输出|出现|回显|浮现|弹出|打出大字|大字|提示|结果|文字|结尾|呈现)(?:文字|内容|为|是|出|大字)?[：:\s]*$/u;

// Bare commands must have an explicit Chinese cue and a single, unambiguous
// boundary. Keep whitespace inside the command and quoted shell arguments intact.
function bare(prompt){
  const masked=prompt.replace(pairs,m=>'\uFFFC'.repeat(m.length));
  const starts=[...masked.matchAll(/(?:(?:敲出|敲入|键入|输入|打出|敲下)(?:终端命令|命令行|命令)?|终端命令|命令行|命令|终端(?=[ \t]*[：:]))(?:是|为)?[ \t]*[：:]?[ \t]*(?=[A-Za-z0-9_.~/])/gu)];
  if(!starts.length)return null;
  if(starts.length!==1||/[\r\n]/u.test(prompt))throw Error('多条命令或多行代码请逐行用「」标明');
  const offset=starts[0].index+starts[0][0].length;
  const tail=masked.slice(offset);
  const cut=tail.search(/[，。；！？、]|,(?=[ \t]*[\p{Script=Han}])/u);
  const body=tail.slice(0,cut<0?undefined:cut);
  if(!/^[A-Za-z0-9_.~/][\x20-\x7e\t\uFFFC]*$/u.test(body)||/["「」『』“”【】]/u.test(body))
    throw Error('命令边界不明确，请用「」标出完整原文');
  const end=offset+body.replace(/[ \t]+$/u,'').length;
  const code=prompt.slice(offset,end),suffix=prompt.slice(end);
  // Display text is opt-in. A later decoration, quoted argument or negative
  // instruction cannot turn into a command or a simulated result.
  const first=suffix.matchAll(pairs).next().value;
  const lead=first?suffix.slice(0,first.index):'';
  const display=/^[ \t]*[，,。；！？、][ \t]*(?:再)?(?:显示|输出|回显|大字|打出大字)(?:文字|内容|为|是|出|大字)?[：:\s]*$/u;
  const text=first&&display.test(lead)?first.slice(1).find(v=>v!==undefined):null;
  return validate(code,text,prompt.slice(0,offset)+suffix);
}

function validate(code,text,outside){
  if(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u200b\u2028-\u202e\u2066-\u2069\ufeff]/u.test(code+(text??'')))
    throw Error('请移除控制符或隐藏方向标记，换行请用 LF');
  if(!code.trim()||code.length>640||split(code.replace(/\t/g,'    ')).length>120||code.split('\n').length>6)
    throw Error('代码应为 1–6 行，至多 120 字，计入换行和空格，制表符占 4 字');
  if(text!==null&&(!text.trim()||text.length>160||split(text).length>20||/[\n\t]/u.test(text)))
    throw Error('显示文字须为 1–20 字的一行原文');
  return {code,text,outside};
}
function fields(prompt){
  const single=bare(prompt);
  if(single)return single;
  const parts=[];
  let pos=0, outside='';
  for(const match of prompt.matchAll(pairs)){
    const lead=prompt.slice(pos,match.index);
    parts.push({lead,value:match.slice(1).find(x=>x!==undefined)});
    outside+=lead;
    pos=match.index+match[0].length;
  }
  outside+=prompt.slice(pos);
  if(!parts.length||/[「」『』“”【】"]/u.test(outside))
    throw Error('终端须用成对的「」标出命令或代码，可接显示「文字」');
  if(parts.length===1&&shows.test(parts[0].lead)&&!/(?:命令|代码)/.test(parts[0].lead))
    throw Error('请先给出要输入的命令或代码，不能只有显示文字');
  const text=parts.length>1&&shows.test(parts.at(-1).lead)?parts.pop().value:null;
  if(parts.slice(1).some(p=>!continuation.test(p.lead)))
    throw Error('多行代码请连续写「首行」「次行」，最后可接显示「文字」');
  const code=parts.map(p=>p.value).join('\n');
  return validate(code,text,outside);
}
export function describe(prompt='',seconds=8){
  const {code,text,outside}=fields(prompt);
  const lang=/python|派森/i.test(outside)?'python':/\b(?:js|javascript)\b/i.test(outside)?'javascript':
    /终端命令|命令行|shell|bash/i.test(outside)?'shell':
    /^(?:\s*(?:def |from |import |print\(|for .*:))/m.test(code)?'python':
    /\b(?:const|let|function)\s+|console\./.test(code)?'javascript':'shell';
  const color=/琥珀|暖橙|橙色/.test(outside)?'琥珀':'冰绿';
  const strike=+(seconds*(text!==null ? .63 : .76)).toFixed(3);
  return {code,text,lang,color,strike};
}
export function checkSource(source,prompt){
  const b=fields(prompt),single=bare(source);
  if(single){
    if(single.code===b.code&&single.text===b.text)return;
    throw Error('终端命令和显示文字须逐字保留原文，不可推测输出');
  }
  // For a multi-shot request, group consecutive code lines with their own caption.
  const groups=[];
  let last=0;
  for(const m of source.matchAll(pairs)){
    const lead=source.slice(last,m.index);
    if(!groups.length||!(continuation.test(lead)||shows.test(lead)))groups.push('');
    groups[groups.length-1]+=lead+m[0];
    last=m.index+m[0].length;
  }
  for(const group of groups){
    if(groups.length>1&&!/(?:终端|命令|代码|输入|键入|敲出|Python|JavaScript|shell)/i.test(group.split(/[「『“【"]/u)[0]))continue;
    const a=fields(groups.length===1?source:group);
    if(a.code===b.code&&a.text===b.text)return;
  }
  throw Error('终端代码和显示文字必须与原句逐字一致，保留缩进和换行，不可推测输出');
}

// PrismJS components/prism-{python,javascript,bash}.js. Flatten lexical categories
// into a small sticky scan over source offsets. No DOM/worker or nested grammars.
const rules={
  python:{
    comment:/#.*/y,
    string:/(?:[frub]|fr|rf|br|rb)?("|')(?:\\.|(?!\1)[^\\\r\n])*\1/iy,
    keyword:/\b(?:_(?=\s*:)|and|as|assert|async|await|break|case|class|continue|def|del|elif|else|except|exec|finally|for|from|global|if|import|in|is|lambda|match|nonlocal|not|or|pass|print|raise|return|try|while|with|yield)\b/y,
    literal:/\b(?:False|None|True)\b/y,
    number:/\b0(?:b(?:_?[01])+|o(?:_?[0-7])+|x(?:_?[a-f0-9])+)\b|(?:\b\d+(?:_\d+)*(?:\.(?:\d+(?:_\d+)*)?)?|\B\.\d+(?:_\d+)*)(?:e[+-]?\d+(?:_\d+)*)?j?(?!\w)/iy,
    op:/[-+%=]=?|!=|:=|\*\*?=?|\/\/?=?|<[<=>]?|>[=>]?|[&|^~]/y
  },
  javascript:{
    comment:/\/\/.*/y,
    string:/("|'|\x60)(?:\\.|(?!\1)[^\\\r\n])*\1/y,
    keyword:/\b(?:as|async|await|break|case|catch|class|const|continue|debugger|default|delete|do|else|enum|export|extends|finally|for|from|function|get|set|if|implements|import|in|instanceof|interface|let|new|null|of|package|private|protected|public|return|static|super|switch|this|throw|try|typeof|undefined|var|void|while|with|yield)\b/y,
    literal:/\b(?:false|true|NaN|Infinity)\b/y,
    number:/\b\d+(?:_\d+)*(?:\.(?:\d+(?:_\d+)*)?)?(?:[Ee][+-]?\d+(?:_\d+)*)?/y,
    op:/--|\+\+|\*\*=?|=>|&&=?|\|\|=?|[!=]==|<<=?|>>>?=?|[-+*/%&|^!=<>]=?|\.{3}|\?\?=?|\?\.?|[~:]/y
  },
  shell:{
    comment:/(?<!\S)#.*/y,
    string:/("|')(?:\\.|(?!\1)[^\\\r\n])*\1/y,
    keyword:/(?<![^\s;|&])(?:case|do|done|elif|else|esac|fi|for|function|if|in|select|then|until|while)(?=$|[)\s;|&])/y,
    literal:/\$[a-zA-Z_]\w*|(?:--?)[\w-]+/y,
    number:/\b0x[\dA-Fa-f]+\b|(?:\b\d+(?:\.\d*)?|\B\.\d+)(?:[Ee]-?\d+)?/y,
    op:/\d?<>|>\||\+=|=[=~]?|!=?|<<[<-]?|[&\d]?>>|\d[<>]&?|[<>][&=]?|&[>&]?|\|[&|]?/y
  }
};
function lex(line,lang){
  const scan=Object.entries(rules[lang]),chars=[];
  let stop=0,kind;
  for(const {segment:g,index} of segmenter.segment(line)){
    if(index>=stop){
      kind='plain';
      for(const [name,r] of scan){
        r.lastIndex=index;
        if(r.test(line)){kind=name;stop=r.lastIndex;break;}
      }
      if(kind==='plain'){
        const word=/[\p{L}_$][\p{L}\p{N}_$]*/uy;
        word.lastIndex=index;
        if(word.test(line)){
          stop=word.lastIndex;
          const call=lang==='shell'?/(^|[|;&])\s*$/.test(line.slice(0,index)):/^\s*\(/.test(line.slice(stop));
          if(call)kind='call';
        }
      }
    }
    chars.push({g,kind});
  }
  return chars;
}

// Allocate a little more time to delimiters and line breaks. Each frame can
// be evaluated independently, including seeks and reverse preview.
function score(c){
  const rows=c.code.split('\n').map(s=>lex(s,c.lang));
  let total=0;
  const letters=[];
  for(const row of rows){
    for(const char of row){
      char.at=total;
      total+=/\s/.test(char.g)?.65:/[(){};,:]/.test(char.g)?1.75:1;
      letters.push(char);
    }
    total+=3;
  }
  const end=Math.min(c.strike-.34,.28+.34*(letters.length-1));
  for(const ch of letters)ch.at=.28+(end-.28)*ch.at/Math.max(1,letters.at(-1).at);
  const taps=[];
  for(const ch of letters)if(ch.g.trim()&&(!taps.length||ch.at-taps.at(-1)>.185))taps.push(ch.at);
  return {rows,taps};
}
export function events(prompt,seconds){
  const c=describe(prompt,seconds),{taps}=score(c);
  return [...taps,c.strike].map(start=>({start:+start.toFixed(4),kind:start===c.strike?'strike':'type'}));
}

const palettes={
  '冰绿':{base:'#051118',accent:'#65ffce',flare:'#14dbbb',rim:'#4caeff',edge:'#223b46',
    plain:'#e7f9ff',keyword:'#d7acff',literal:'#ffc487',number:'#ffc486',
    string:'#a3efff',comment:'#9bb5ca',op:'#ffadc9',call:'#65ffce'},
  '琥珀':{base:'#100e18',accent:'#ffbd67',flare:'#ff6324',rim:'#ad78ff',edge:'#3c303d',
    plain:'#fff7f2',keyword:'#ff9f83',literal:'#aaffd8',number:'#aaffd8',
    string:'#ebc8ff',comment:'#c7a8bd',op:'#bbbeff',call:'#ffc970'}
};

// A switch with a fixed socket and moving cap, not a perspective-warped bitmap.
function switchKey(k,p){
  const {T,scene,box,group}=k;
  const root=group(),cap=group([0,0,0],root);
  scene.add(new T.HemisphereLight(0xeef6ff,0x525867,.84));
  function sun(x,y,z,color,intensity){
    const light=new T.DirectionalLight(color,intensity);
    light.position.set(x,y,z);
    scene.add(light);
    return light;
  }
  sun(-.42,.86,1.4,0xecfaff,1.65);
  sun(-1,-.18,-.24,p.rim,3.8);
  sun(.5,-.48,-.06,p.accent,2.5);
  const light=new T.PointLight(p.accent,40000,580);
  light.position.set(105,-208,30);root.add(light);
  const metal=(color,specular,shininess)=>new T.MeshPhongMaterial({color,specular,shininess});
  const dark=metal(0x111b29,0x8ba4c1,34),silver=metal(0x607182,0xffffff,75);
  const trim=metal(0x324251,0xb6d9ff,25), ceramic=metal(0x131923,0x607595,58);
  const glow=new T.MeshBasicMaterial({color:p.accent});
  const face=new T.MeshBasicMaterial({color:0xf1fff9});
  const slab=(w,d,z,m,r,parent=root)=>box([w,w,d],m,[0,0,z],parent,r);
  slab(369,30,-71,dark,12);
  slab(373,5,-55,silver,2);
  slab(369,18,-44,trim,8);
  slab(332,8,-33,dark,3);
  slab(286,26,-23,ceramic,10);
  slab(236,6,-7,glow,3);
  slab(221,67,26,silver,14,cap);
  slab(294,24,53,dark,11,cap);
  slab(301,11,68,glow,5,cap);
  slab(311,83,110,trim,28,cap);
  slab(290,33,142,ceramic,15,cap);
  const rod=(r,d,x,y,z,m,parent)=>{
    const bolt=k.cylinder(r,d,m,[x,y,z],parent);bolt.rotation.x=Math.PI/2;
  };
  for(const sx of [-1,1])for(const sy of [-1,1]){
    const x=174*sx,y=174*sy;
    rod(8,3,x,y,-34,dark,root);rod(5,3,x,y,-33,silver,root);
    const head=box([7,2,1],ceramic,[x,y,-31],root);head.rotation.z=sx*sy*.7;
    rod(10,73,sx*128,sy*128,1,trim,root);
    rod(12,5,sx*128,sy*128,2,glow,root);
  }
  for(let i=-5;i<=5;i++){
    box([10,2.3,12],i===0?glow:ceramic,[i*17,-184,-44],root,1);
    box([5,1.4,23],dark,[i*16,-155.5,110],cap,.65);
  }
  // Inlaid, backlit shell prompt.
  for(const [x,y,length,a] of [[-58,27,92,-.72],[-58,-27,92,.72],[50,-51,84,0]]){
    for(const [d,z,m] of [[33,157,dark],[26,159,glow],[15,161,face]]){
      const bar=box([length,d,5],m,[x,y,z],cap,2);
      bar.rotation.z=a;
    }
  }
  return (t,pose,x,y,scale)=>{
    const {enter,press,kick,flash}=pose;
    root.rotation.order='ZXY';
    root.rotation.set(-.56+.07*Math.sin(.95*t)+.08*press,
      -.3+.58*(1-enter)+.12*Math.sin(.8*t),.12-.14*(1-enter)-.025*kick);
    root.scale.setScalar(scale*(1+.18*(1-enter)+.028*flash));
    root.position.y=7*Math.sin(1.4*t);
    cap.position.z=-46*press-9*kick;
    light.intensity=35000+220000*flash+50000*kick;
    k.view({elev:0,az:0,dist:1850,near:100,far:3100,
      fov:360/Math.PI*Math.atan(k.height/3700),screen:[x*1080/k.width,y*1080/k.width]});
  };
}

const mono='"Menlo","SFMono-Regular","DejaVu Sans Mono","PingFang SC",monospace';
const sans='"PingFang SC","Hiragino Sans GB","Helvetica Neue",sans-serif';
function layout(ctx,rows,text,wide){
  const left=wide?731:78, right=wide?1784:1000, gutter=wide?76:64;
  const width=right-left, room=width-gutter;
  let best;
  // Prefer a readable unbroken phrase. Reserve one half-cell for the caret.
  for(let size=wide?92:76;size>=32;size-=2){
    ctx.font='600 '+size+'px '+mono;
    const result=[];
    const limit=room-size*.56;
    for(const [line,letters] of rows.entries()){
      let n=0;
      do{
        const run=[];
        let x=0;
        for(const ch of letters.slice(n)){
          const w=ctx.measureText(ch.g==='\t'?'    ':ch.g).width;
          if(x+w>limit)break;
          run.push({...ch,x,w});x+=w;
        }
        if(!run.length&&letters.length)throw Error('单字超宽，无法排版');
        if(n+run.length<letters.length){
          const space=run.findLastIndex(ch=>ch.g===' ');
          // Never split a filename or switch when it would fit the next row.
          const next=letters[n+run.length];
          if(space>=0&&run.slice(0,space).some(ch=>ch.g.trim())&&next.g!==' ')run.splice(space+1);
        }
        result.push({run,line,cont:n!==0});
        n+=run.length;
      }while(n<letters.length);
    }
    const step=Math.round(size*1.48);
    const maxHeight=wide?(text?396:597):(text?554:775);
    if(result.length*step>maxHeight)continue;
    const wraps=result.length-rows.length;
    const cut=result.filter((r,i)=>r.cont&&r.run[0]?.g.trim()&&result[i-1].run.at(-1)?.g.trim()).length;
    const weight=size-19*wraps-24*cut-(wraps&&rows.length===1?9:0)-Math.max(0,46-size);
    if(!best||weight>best.weight)best={result,size,step,weight};
  }
  if(!best)throw Error('代码太密，请缩短命令或分镜演示');
  const {result,size,step}=best;
  const words=split(text||'');
  let outSize=wide?119:115;
  const widthOf=letters=>ctx.measureText(letters.join('')).width;
  const boundaries=new Set(Array.from(new Intl.Segmenter('zh-Hans',{granularity:'word'}).segment(text||''),v=>v.index));
  let out=[];
  for(;words.length&&outSize>=52;outSize-=2){
    ctx.font='800 '+outSize+'px '+sans;
    if(widthOf(words)<width-8){out=[words.join('')];break;}
    if(outSize>(wide?98:86))continue;
    const cuts=Array.from({length:words.length-1},(_,i)=>i+1)
      .filter(i=>!/[，。！？：、,.!?]/u.test(words[i]))
      .map(i=>({i,a:widthOf(words.slice(0,i)),b:widthOf(words.slice(i))}))
      .filter(p=>Math.max(p.a,p.b)<width-8)
      .map(c=>({...c,cost:Math.abs(c.a-c.b)+(boundaries.has(words.slice(0,c.i).join('').length)?0:outSize*3)}))
      .sort((a,b)=>a.cost-b.cost);
    if(cuts.length){out=[words.slice(0,cuts[0].i).join(''),words.slice(cuts[0].i).join('')];break;}
  }
  if(words.length&&!out.length)throw Error('请缩短显示文字');
  const outH=out.length?out.length*outSize*1.18+80:0;
  const block=result.length*step+102+outH;
  const top=(wide?514:Math.min(1280,1600-block*.5))-block*.5;
  return {left,right,width,gutter,result,size,step,top,out,outSize};
}

function screen(k){
  const canvas=document.createElement('canvas');
  canvas.width=k.width;canvas.height=k.height;
  return canvas.getContext('2d',{alpha:false});
}
function halo(ctx,x,y,r,color,alpha){
  const wash=ctx.createRadialGradient(x,y,0,x,y,r);
  wash.addColorStop(0,color);wash.addColorStop(1,color+'00');
  ctx.save();ctx.globalAlpha=alpha;ctx.fillStyle=wash;ctx.fillRect(x-r,y-r,2*r,2*r);ctx.restore();
}
function wire(ctx,points,color,alpha=1,width=2){
  ctx.save();ctx.globalAlpha=alpha;ctx.strokeStyle=color;ctx.lineWidth=width;
  ctx.beginPath();
  for(const [x,y] of points)ctx.lineTo(x,y);
  ctx.stroke();ctx.restore();
}
function ground(k,p,x,y,s,wide){
  const ctx=screen(k),{width:w,height:h}=k;
  ctx.fillStyle=p.base;ctx.fillRect(0,0,w,h);
  halo(ctx,x-190,y-300,900,p.rim,.19);
  halo(ctx,x+110,y+100,660,p.flare,.24);
  halo(ctx,w+110,h+120,820,p.rim,.12);
  ctx.fillStyle='#b5d7fb';
  for(let i=0;i<w;i+=33)for(let j=0;j<h;j+=33){
    ctx.globalAlpha=.1*k.random(i*h+j);
    ctx.fillRect(i,j,2,2);
  }
  ctx.save();ctx.translate(x,y);ctx.scale(s,s);
  for(let n=0;n<180;n++){
    const a=n*Math.PI/90,m=n%5===0;
    const v=[Math.cos(a),Math.sin(a)];
    wire(ctx,[v.map(d=>d*296),v.map(d=>d*(m?312:301))],p.accent,m?.34:.23,m?2:1);
  }
  ctx.restore();ctx.globalAlpha=1;
  // Fanned signal traces point toward the switch. No chart or measurement implied.
  for(let i=0;i<35;i++){
    const a=(i-17)*12;
    const bend=(i-17)*.7;
    const line=wide?[[x+a,-10],[x+a,y-412+Math.abs(a)*.1],[x+a*.65,y-337+bend],[x+a*.65,y]]:
      [[-20,y+a],[78,y+a],[186,y+a*.62],[x,y+a*.62]];
    for(const mirror of [1,-1]){
      const points=line.map(([i,j])=>wide?[i,y+mirror*(j-y)]:[x+mirror*(i-x),j]);
      wire(ctx,points,p.rim,i%5?.075:.21,1.6);
    }
  }
  return ctx.canvas;
}
function waves(ctx,p,x,y,scale,t,pose){
  const {flash,phase,kick}=pose;
  halo(ctx,x,y+80,490*scale,p.flare,.22+.45*flash+.11*kick);
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
  ctx.lineCap='round';
  for(let j=0;j<4;j++){
    const a=j*Math.PI*.5-t*.27;
    ctx.beginPath();ctx.arc(0,0,286,a,a+1.09);
    ctx.strokeStyle=p.accent;ctx.globalAlpha=.24+.5*flash;ctx.lineWidth=1.6;ctx.stroke();
    ctx.beginPath();ctx.arc(0,0,286,a,a+.118);ctx.lineWidth=5;ctx.globalAlpha=.85;ctx.stroke();
  }
  for(const delay of [0,.18,.31]){
    const u=(phase-delay)/1.12;if(u<=0||u>=1)continue;
    ctx.beginPath();ctx.arc(0,0,181+316*(1-(1-u)**3),0,Math.PI*2);
    ctx.globalAlpha=(1-u)**2;ctx.strokeStyle=p.accent;ctx.lineWidth=7-6*u;ctx.stroke();
  }
  ctx.restore();
}
function drawType(ctx,k,c,p,plan,t,pose){
  const {left,right,width,gutter,result,size,step,top,out,outSize}=plan;
  const {spring,E,seg}=k;
  const settled=pose.enter;
  const outputY=top+102+result.length*step+37;
  const reveal=E.hero(seg(pose.phase,.02,.68));
  ctx.save();ctx.translate(left,top+(1-settled)*25);
  ctx.textBaseline='middle';ctx.fillStyle=p.accent;
  ctx.font='600 29px '+sans;
  const header=c.lang==='shell'?'终端示意':(c.lang==='python'?'Python':'JavaScript')+' 代码示意';
  ctx.fillText(header,0,0);
  const guide=ctx.measureText(header).width+24;
  wire(ctx,[[guide,0],[width,0]],p.accent,.28,1.2);
  const stroke=guide+(width-guide)*seg(t,.28,c.strike);
  wire(ctx,[[guide,0],[stroke,0]],p.accent,.82,2.3);
  ctx.fillRect(stroke-4,-4,8,8);
  ctx.translate(0,75+.5*step);
  let cursorX=0,cursorY=0;
  for(const [i,row] of result.entries()){
    const y=i*step;
    const isActive=!i||row.run.some(ch=>ch.at<=t);
    if(!isActive)continue;
    ctx.globalAlpha=.75;
    if(!row.cont){
      ctx.fillStyle=p.comment;ctx.font='500 '+Math.min(36,Math.floor(size*.74))+'px '+mono;
      if(c.lang==='shell'){
        const h=Math.min(15,size*.26);
        wire(ctx,[[2,y-h],[h+6,y],[2,y+h]],p.accent,.9,4);
      }else ctx.fillText(String(row.line+1),4,y);
    }else wire(ctx,[[3,y-6],[3,y],[18,y]],p.comment,.7,2.6);
    ctx.font='600 '+size+'px '+mono;
    for(const ch of row.run){
      if(ch.at>t)break;
      cursorX=ch.x+ch.w;cursorY=y;
      if(!ch.g.trim())continue;
      const pop=E.enter(seg(t-ch.at,0,.13));
      ctx.fillStyle=p[ch.kind];ctx.globalAlpha=.48+.52*pop;
      ctx.fillText(ch.g,gutter+ch.x,y+.14*size*(1-pop));
    }
  }
  const strength=pose.phase<0?1:.6+.35*Math.cos(pose.phase*5);
  ctx.globalAlpha=strength*(1-(out.length?reveal:0));ctx.fillStyle=p.accent;
  ctx.shadowBlur=16;ctx.shadowColor=p.flare;
  ctx.fillRect(gutter+cursorX+5,cursorY-.48*size,.22*size,size*.97);
  ctx.restore();
  if(!out.length||!reveal)return;
  const n=E.soft(seg(pose.phase,0,.45));
  wire(ctx,[[left,outputY],[left+width*n,outputY]],p.flare,.68,2);
  for(const [i,line] of out.entries()){
    const age=pose.phase-.09-.08*i;
    if(age<0)continue;
    const u=spring(age,{zeta:.86,f:1.65});
    ctx.save();ctx.globalAlpha=seg(age,0,.18);
    ctx.translate(left,outputY+outSize*(.99+i*1.18)+47*(1-u));
    ctx.scale(.93+.07*u,.93+.07*u);
    ctx.textBaseline='middle';ctx.font='800 '+outSize+'px '+sans;
    const ink=ctx.createLinearGradient(0,-outSize*.52,0,outSize*.42);
    ink.addColorStop(0,'#fafff7');ink.addColorStop(1,p.accent);
    ctx.fillStyle=ink;ctx.fillText(line,0,0);ctx.restore();
  }
}
export default function build(k){
  const {T,width:w,height:h,scene}=k;
  const c=describe(k.prompt,k.seconds),p=palettes[c.color],wide=w>h;
  const {rows,taps}=score(c),ctx=screen(k);
  const plan=layout(ctx,rows,c.text,wide);
  const x=wide?359:540,y=wide?525:Math.min(580,plan.top*.53);
  const scale=wide ? .985 : Math.min(1.2,(plan.top-80)/665);
  const background=ground(k,p,x,y,scale,wide);
  const texture=new T.CanvasTexture(ctx.canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;
  scene.background=texture;
  const key=switchKey(k,p);
  return ({t})=>{
    const phase=t-c.strike;
    const hit=taps.findLast(at=>at<=t);
    const kick=hit===undefined?0:k.spring(t-hit)-k.spring(t-hit-.073);
    const pose={
      enter:k.spring(t,'panel'),kick,phase,
      press:k.spring(phase+.12)-k.spring(phase-.056),
      flash:k.smooth(-.06,.04,phase)*(1-k.smooth(.04,.63,phase))
    };
    ctx.drawImage(background,0,0);
    waves(ctx,p,x,y,scale,t,pose);
    drawType(ctx,k,c,p,plan,t,pose);
    texture.needsUpdate=true;
    key(t,pose,x,y,scale);
  };
}
