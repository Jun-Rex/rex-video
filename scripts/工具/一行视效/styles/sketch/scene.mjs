// Rex Video sketch | Single-file whiteboard for studio/kit.js. No run-time imports.
// Embedded MIT code and icon geometry are at the end. See SOURCES.json.
export const style = { lighting: false, shadows: false };

const glyphs = text => Array.from(new Intl.Segmenter('zh', {granularity:'grapheme'}).segment(text), s=>s.segment);
const quoted = /「([^」]*)」|『([^』]*)』|“([^”]*)”|【([^】]*)】|"([^"]*)"/gu;
const arrow = /\s*(?:→|->|=>|➡️?|⟶)\s*/u;
const heading = /(?:标题|题目|主题|抬头)\s*[:：为是]?\s*$/u;
const syntax = '请给 2–6 步原文，如 手绘白板，标题「剪片」，「拍画面」→「剪视频」→「导出」';
function parse(text) {
  const parts=Array.from(text.matchAll(quoted));
  const outline=text.replace(quoted,'\uFFFC');
  if(/[「」『』“”【】"]/.test(outline))throw Error('白板引号未成对，请把每一步用独立的「」包好');
  let title='', steps=[];
  for(const m of parts){
    const label=m.slice(1).find(v=>v!==undefined);
    if(heading.test(text.slice(0,m.index))){
      if(title || !label.trim()) throw Error('只支持一个非空标题');
      title=label;
    }else steps.push(label);
  }
  if(steps.length && arrow.test(outline)){
    for(const m of outline.matchAll(new RegExp(arrow,'gu'))){
      if(outline[m.index-1]!=='\uFFFC' || outline[m.index+m[0].length]!=='\uFFFC')
        throw Error('白板步骤有遗漏，请为每一步单独加「」');
    }
  }
  if(steps.length===1 && arrow.test(steps[0]))steps=steps[0].split(arrow);
  if(!steps.length && arrow.test(text)){
    const rest=text.replace(quoted,'').replace(/^.*?(?:白板手绘|手绘白板|白板动画|手绘流程|白板流程|流程白板|手绘步骤|白板讲解|手绘讲解)/u,'')
      .replace(/^[，,、：:\s]*(?:(?:标题|题目|主题|抬头|步骤|流程)\s*[:：为是]?[，,、：:\s]*)*/u,'');
    steps=rest.split(arrow);
  }
  if(steps.length<2 || steps.length>6 || steps.some(v=>!v.trim())) throw Error(syntax);
  if([title,...steps].some(v=>glyphs(v).length>20 || /[\r\n\t]/u.test(v)))throw Error('白板标题和每步各限 20 字单行，不能截断原文');
  return {title,steps};
}

export function checkSource(source,prompt) {
  const expected=parse(source), supplied=parse(prompt);
  if(expected.title!==supplied.title || JSON.stringify(expected.steps)!==JSON.stringify(supplied.steps))
    throw Error('白板标题和每一步必须逐字保留原文，顺序、数字、单位、标点都不能改');
}

const subjects=[
  ['file-export',/导出|输出文件|渲染/], ['scissors',/剪|切分|裁切/], ['subtitles',/字幕|转写|听写/],
  ['trash',/删|丢弃|清空/], ['music',/音乐|配乐|音效/], ['camera',/拍摄|拍照|实拍|拍画面|开拍|相机/],
  ['microphone',/口播|录音|配音|人声|麦克风/], ['video',/录制|录像|录屏|镜头/], ['photo',/照片|图片|插画|封面|图像/],
  ['speakerphone',/发布|分发|推广|宣传|分享/], ['pencil',/书写|写|绘制|画图|描绘|草稿/],
  ['bulb',/构思|想法|创意|灵感|选题/], ['search',/搜索|搜集|检索|查找|调研|找素材|观察|查资料/],
  ['movie',/视频|短片|电影|成片|看片|审片/], ['file-text',/文档|稿|脚本|文件(?!夹)|简历|文本/],
  ['folder',/整理|归档|文件夹|收集文件/], ['chart-bar',/图表|统计|复盘|数据分析|对比/], ['cloud',/云朵|云端|云层|凝结/],
  ['upload',/上传/], ['download',/下载/], ['message-circle',/提示词|聊天|消息|回复|对话|沟通|提问|问答|反馈/],
  ['cpu',/芯片|显卡|GPU|CPU/i], ['brain',/思考|推理|模型|思路|记忆/], ['database',/数据|存储/],
  ['device-laptop',/笔记本电脑|电脑|计算机/], ['coffee',/咖啡|冲泡|手冲/], ['sun',/太阳|阳光|日照|光照|晒/],
  ['droplet',/浇水|浇花|加水|注水|降雨|雨滴|水滴|雨水|滴水/], ['leaf',/叶子|长叶|叶片|树叶/],
  ['seedling',/种子|播种|种下|发芽|萌芽|幼苗/], ['plant-2',/开花|花朵|结果实/], ['plant',/盆栽|花盆|移栽|栽种|种植/],
  ['wind',/通风|风干|吹风/], ['flame',/加热|烧开|点火|火焰/], ['book',/阅读|读书|课本|学习/],
  ['bus',/公交|巴士/], ['map-pin',/目的地|抵达|到达|定位|地点/], ['shopping-cart',/购物|下单|采购|买/],
  ['package',/包装|快递|打包|发货|收货/], ['mail',/邮件|邮箱|寄信/], ['calendar',/日历|预约|排期/],
  ['clock',/计时|等待|时间|分钟|小时/], ['checklist',/清单|列表|计划/], ['clipboard-check',/检查|验收|核实|核对|校验|确认/],
  ['settings',/设置|参数|配置/], ['tool',/工具|维修|修理/], ['rocket',/发射|火箭|升空/], ['globe',/地球|全球/], ['check',/完成|通过/]
];
export function describe(prompt='', seconds=8) {
  const {title,steps}=parse(prompt);
  const symbols=steps.map(s=>subjects.find(([,pattern])=>pattern.test(s))?.[0]??'pip');
  const weights=steps.map(s=>.92+glyphs(s).length*.044);
  const unit=.81/weights.reduce((a,b)=>a+b);
  let at=0;
  const events=steps.map((text,i)=>{
    const start=at; at+=unit*weights[i];
    return {start:start*seconds,end:at*seconds,text};
  });
  return {title,steps,symbols,events};
}

const ink='#1d2c41', red='#db483c', yellow='#ffca42';
const paints=['#ffbe38','#49cabe','#ff805b','#93bafa','#9ed071','#cea5f4'];
const font='"Hannotate SC","HanziPen SC","Kaiti SC","PingFang SC",sans-serif';
const clamp=x=>Math.max(0,Math.min(1,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>clamp(t)**2*(3-2*clamp(t));
const segment=(t,a,b)=>clamp((t-a)/(b-a));
const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const between=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t)];

function paper(random) {
  const tile=document.createElement('canvas');
  tile.width=tile.height=360;
  const g=tile.getContext('2d');
  const pic=g.createImageData(360,360);
  for(let p=0;p<pic.data.length;p+=4){
    let fuzz=Math.round((random(p+502)-.5)*12);
    pic.data.set([251+fuzz,249+fuzz,240+fuzz,255],p);
  }
  g.putImageData(pic,0,0);
  g.fillStyle='#5686a64f';
  for(let x=20;x<360;x+=40)for(let y=20;y<360;y+=40){
    g.beginPath();g.arc(x,y,1.65,0,2*Math.PI);g.fill();
  }
  return tile;
}

// Parameterise rough Béziers by arc length, so the pencil touches the ink even on bends.
function stroke(ops) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','path');
  svg.setAttribute('d',ops.map(o=>({move:'M',bcurveTo:'C',lineTo:'L'}[o.op])+o.data.join(' ')).join(' '));
  const path=new Path2D(svg.getAttribute('d')), len=svg.getTotalLength();
  return {len,path,point(p){
    const a=svg.getPointAtLength(p*len);
    return [a.x,a.y];
  }};
}

function drawPath(c, mark, p, width, color) {
  if(p<=0)return;
  c.save();
  c.strokeStyle=color;c.lineWidth=width;
  if(p<1)c.setLineDash([p*mark.len,mark.len+2]);
  c.stroke(mark.path);
  c.restore();
}

function drawing(seed) {
  let id=0;
  const opts=(roughness)=>({seed:((seed*349+ ++id*81047)&0x7fffffff)||1,roughness,
    bowing:1.3,maxRandomnessOffset:2.7,curveTightness:.12,disableMultiStroke:true});
  const line=(a,b,amount=1)=>stroke(_doubleLine(...a,...b,opts(amount)));
  const curve=(points,amount=1)=>stroke(_curveWithOffset(points,1.4,opts(amount)));
  return {line,curve};
}

// Split separate SVG subpaths before adding pencil wobble. Tiny dots keep round caps.
function iconPaths(symbol, index, center, size, angle, pen) {
  const scale=size/24, a=Math.cos(angle), b=Math.sin(angle);
  const transform=(x,y)=>[center[0]+((x-12)*a-(y-12)*b)*scale,center[1]+((x-12)*b+(y-12)*a)*scale];
  let raw=icons[symbol];
  if(!raw){
    const pips=[[[12,12]],[[9,9],[15,15]],[[8,8],[12,12],[16,16]],[[8,8],[16,8],[8,16],[16,16]],
      [[8,8],[16,8],[12,12],[8,16],[16,16]],[[8,7],[8,12],[8,17],[16,7],[16,12],[16,17]]];
    raw=['M3 12a9 9 0 1 1 18 0a9 9 0 1 1 -18 0',...pips[index].map(([x,y])=>'M'+x+' '+y+'h.01')];
  }
  const paths=[];
  for(const d of raw){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','path');
    svg.setAttribute('d',d);
    const length=svg.getTotalLength(), count=Math.ceil(length/(/[m]/.test(d)?.2:.78));
    let points=[];
    function finish(){
      if(!points.length)return;
      const dot=distance(points[0],points.at(-1))<scale*.3 && points.length<4;
      const closed=!dot && distance(points[0],points.at(-1))<scale*1.6;
      if(points.length===1)points.push([points[0][0]+.3,points[0][1]]);
      const mark=pen.curve(points,dot?.15:Math.min(1.2,size/290));
      paths.push({...mark,closed,dot});points=[];
    }
    for(let j=0;j<=count;j++){
      const {x,y}=svg.getPointAtLength(length*j/count);
      const pt=transform(x,y);
      if(points.length && distance(points.at(-1),pt)>1.1*scale)finish();
      points.push(pt);
    }
    finish();
  }
  return paths;
}

function icon(c, node, p) {
  const {size,color,paths,center:[x,y]}=node;
  const total=paths.reduce((n,v)=>n+v.len+size*.085,0);
  let at=0, tip=paths[0].point(0);
  const fill=smooth(segment(p,.47,1));

  // A fast wax-pencil wash and irregular hatching sit behind the line art.
  if(fill>0){
    c.save();
    c.translate(x,y);c.scale(.68+.32*fill,.68+.32*fill);c.translate(-x,-y);
    c.fillStyle=color;
    c.globalAlpha=.43*fill;
    c.beginPath(); c.ellipse(x+.045*size,y+.03*size,size*.435,size*.4,-.42,0,Math.PI*2); c.fill();
    c.globalAlpha=.65*fill;
    for(const [m,h] of node.hatches.entries())drawPath(c,h,segment(fill,m*.07,.44+m*.07),size*.052,color);
    c.restore();
  }
  // Put fills below every stroke, even when a closed outline follows a vein or detail.
  c.save();
  for(const [index,v] of paths.entries()){
    if(v.closed && total*p>at+v.len*.8){
      c.globalAlpha=smooth(segment(total*p,at+v.len*.8,at+v.len));
      c.fillStyle=index%2===0 || paths.length===2 && !paths[0].closed?color:'#fffcf2';
      c.fill(v.path);
    }
    at+=v.len+size*.085;
  }
  c.restore();
  at=0;
  for(let j=0;j<paths.length;j++){
    const v=paths[j], end=at+v.len, next=end+size*.085;
    const u=segment(total*p,at,end), q=segment(total*p,end,next);
    if(u>0){
      drawPath(c,v,u,size*(v.dot?.114:.036),ink);
      drawPath(c,v,u,size*.012,'#34435c');
    }
    if(total*p>=at && total*p<=next){
      tip=v.point(u);
      if(q>0 && j+1<paths.length)tip=between(tip,paths[j+1].point(0),smooth(q));
    }
    at=next;
  }
  if(p>=1)tip=paths.at(-1).point(1);
  return tip;
}
// Keep graphemes intact. Prefer balanced lines and avoid splitting English tokens.
function typeset(c,text,x,y,maxW,maxH,maxSize,pen,angle=0){
  const letters=glyphs(text);
  c.font='700 100px '+font;
  const widths=letters.map(g=>c.measureText(g).width/100);
  const sum=widths.reduce((a,b)=>a+b,0);
  let best;
  for(let lines=1;lines<=Math.min(letters.length,4);lines++){
    const rows=[];let start=0, remaining=sum;
    for(let row=0;row<lines;row++){
      let end=start+1, w=widths[start], score=Infinity;
      const target=remaining/(lines-row);
      for(let j=start,width=0;j<=letters.length-(lines-row);j++){
        width+=widths[j];
        if(row===lines-1 && j<letters.length-1)continue;
        const split=/[a-zA-Z0-9]/.test(letters[j]) && /[a-zA-Z0-9%]/.test(letters[j+1]||'');
        const punct=/[（《「“]/.test(letters[j]) || /[，。？！：、；）”」》,.!?]/.test(letters[j+1]||'');
        const cost=Math.abs(target-width)+(split?1.45:0)+(punct?1.85:0);
        if(cost<score){end=j+1;w=width;score=cost}
      }
      rows.push({text:letters.slice(start,end).join(''),width:w});start=end;remaining-=w;
    }
    const size=Math.min(maxSize,maxW/Math.max(...rows.map(r=>r.width)),maxH/(1.19*lines));
    const quality=size*(1-.075*(lines-1));
    if(!best||quality>best.quality)best={quality,size,rows};
  }
  const {rows,size}=best;
  let offset=0;
  for(let i=0;i<rows.length;i++){
    const r=rows[i];
    r.width*=size;
    r.left=x-r.width/2;r.center=y+(i-(rows.length-1)/2)*size*1.19;
    r.start=offset/sum;offset+=r.width/size;r.end=offset/sum;
    r.highlighter=pen.line([r.left-size*.1,r.center+size*.3],[r.left+r.width+size*.08,r.center+size*.22],1.6);
  }
  return {x,y,rows,size,angle};
}

function lettering(c,label,p,paint,accent=ink) {
  const {x,y,rows,size,angle}=label;
  c.save();
  c.translate(x,y);c.rotate(angle);c.translate(-x,-y);
  c.font='700 '+size+'px '+font;
  c.textBaseline='middle'; c.textAlign='left';
  let tip=[rows[0].left,rows[0].center];
  for(const r of rows){
    if(p<r.start)break;
    const portion=segment(p,r.start,r.end);
    const at=r.left+r.width*portion;
    drawPath(c,r.highlighter,smooth(portion),size*.32,paint);
    c.save();
    if(portion<1){
      c.beginPath();c.rect(r.left-size*.2,r.center-size*.69,at-r.left+size*.2,size*1.35);c.clip();
    }
    c.fillStyle=c.strokeStyle=accent;
    c.lineWidth=.014*size;
    c.strokeText(r.text,r.left,r.center,r.width);
    c.fillText(r.text,r.left,r.center,r.width);
    c.restore();
    tip=[at,r.center+.15*size*Math.sin(2*Math.PI*(at-r.left)/size)];
  }
  c.restore();
  return [x+(tip[0]-x)*Math.cos(angle)-(tip[1]-y)*Math.sin(angle),
          y+(tip[1]-y)*Math.cos(angle)+(tip[0]-x)*Math.sin(angle)];
}

function layout(c,plan,W,H,pen){
  const {title,steps,symbols}=plan, n=steps.length;
  const wide=W>H, snake=wide && n>4;
  const cols=snake?3:n;
  const top=title?(wide?(snake?188:250):340):(wide?60:115);
  const rowH=(H-top-(wide?95:120))/(wide?(snake?2:1):n);
  const cell=(W-130)/cols;
  const nodes=steps.map((text,i)=>{
    const rev=snake && i>=3, sign=i%2?-1:1;
    const band=top+rowH*((wide?(rev?1:0):i)+.5);
    const size=wide?Math.min(cell*.63,rowH*.55):Math.min(345,rowH*.79);
    const col=rev?5-i:i;
    const x=wide?65+cell*(col+.5):(sign===1?242:838);
    const y=wide?band-rowH*.155+sign*(snake?0:25):band;
    const tx=wide?x:(sign===1?721:359);
    const textW=wide?cell*.852:520;
    const labelTop=y+size*.52+15;
    const textH=wide?Math.min(rowH*.36,band+rowH*.5-labelTop):rowH*.63;
    const label=typeset(c,text,tx,y,textW,textH,wide?(snake?68:88):91,pen,sign*-.025);
    if(wide){
      const dy=labelTop+label.rows.length*label.size*.595-y;
      label.y+=dy;
      for(const r of label.rows){
        r.center+=dy;
        r.highlighter=pen.line([r.left-label.size*.1,r.center+label.size*.3],[r.left+r.width+label.size*.08,r.center+label.size*.22],1.6);
      }
    }
    const hatches=[];
    for(let m=-4;m<=4;m++){
      const half=Math.sqrt(1-(m*.21)**2)*size*.40;
      const cx=x+size*m*.046,cy=y+size*m*.081;
      hatches.push(pen.line([cx-half*.8,cy+half*.5],[cx+half*.8,cy-half*.5],2.2));
    }
    const paths=iconPaths(symbols[i],i,[x,y],size,sign*-.09,pen);
    const palette={droplet:'#69bbf2',sun:yellow,'plant-2':'#92c87c',leaf:'#80cb6d',plant:'#f1a065',seedling:'#6dcb99',flame:'#ff8958'};
    return {size,center:[x,y],label,color:palette[symbols[i]]||paints[i],paths,hatches};
  });
  const head=title?typeset(c,title,W/2,top*.515,W*.82,top*.64,wide?(snake?94:115):122,pen,-.028):null;
  const arrows=nodes.slice(1).map((to,i)=>{
    const from=nodes[i], [x,y]=from.center,[X,Y]=to.center;
    const s=Math.sign(X-x)||1, r=from.size*.51;
    let points;
    if(!wide){
      const half=(y+Y)/2;
      const bend=Math.min(65,(Y-y-r*1.8)*.23);
      points=[[x+s*r*.31,y+r*.94],[x+s*r*.91,half-bend],[W/2,half-2],
        [X-s*r*.95,half+bend],[X-s*r*.38,Y-r*.94]];
    }else if(snake && i===2){
      const side=W-70;
      points=[[x+r*.95,y],[side-21,y+26],[side,y+rowH*.54],[side-12,Y-51],[X+r*.95,Y]];
    }else{
      const lift=i%2?-.085:-.112;
      const half=(x+X)/2;
      points=[[x+s*r,y-r*.11],[half-s*cell*.11,mix(y,Y,.32)+cell*lift*.84],
        [half,(y+Y)/2+cell*lift],[half+s*cell*.11,mix(y,Y,.68)+cell*lift*.84],[X-s*r,Y-r*.12]];
    }
    const end=points.at(-1), before=points.at(-2);
    const theta=Math.atan2(end[1]-before[1],end[0]-before[0]);
    const arm=wide?43:38;
    const barb=[-.54,.54].map(a=>[end[0]-Math.cos(theta+a)*arm,end[1]-Math.sin(theta+a)*arm]);
    return {shaft:pen.curve(points,1.25),head:pen.curve([barb[0],end,barb[1]],1.25)};
  });
  return {nodes,head,arrows,snake,wide,top};
}

function connector(c,arrow,p) {
  const along=smooth(segment(p,0,.78)), barb=smooth(segment(p,.78,1));
  drawPath(c,arrow.shaft,along,9,red);
  drawPath(c,arrow.head,barb,10,red);
  return barb>0?arrow.head.point(barb):arrow.shaft.point(along);
}

function polygon(c,paint,...points){
  c.fillStyle=paint;
  c.beginPath();c.moveTo(...points[0]);
  for(const p of points.slice(1))c.lineTo(...p);
  c.closePath();c.fill();
}

// Draw the tool itself, including raised tip and varying penumbra, in screen units.
function pencil(c,x,y,t,scale,lift,angle) {
  c.save();
  c.translate(x,y);c.rotate(angle+.026*Math.sin(t*4.4)+.014*Math.sin(t*8)+lift*.045);
  c.scale(scale,scale);
  c.save();
  c.shadowColor='#57361466'; c.shadowBlur=17+19*lift;
  c.shadowOffsetX=12+15*lift;c.shadowOffsetY=18+23*lift;
  polygon(c,'#4c3319',[0,0],[73,-24],[466,-24],[477,-18],[477,18],[466,24],[73,24]);
  c.restore();
  polygon(c,'#dca467',[0,0],[73,-24],[92,0],[73,24]);
  polygon(c,'#f8d7a3',[0,0],[73,-24],[81,-10],[80,0]);
  polygon(c,'#bb7e42',[0,0],[84,10],[73,24]);
  polygon(c,'#222733',[0,0],[22,-7],[25,1],[20,7]);
  polygon(c,'#ffa900',[73,-24],[389,-24],[389,24],[73,24],[75,10],[69,-7]);
  polygon(c,'#ffe08a',[73,-24],[389,-24],[389,-12],[72,-10],[68,-15]);
  polygon(c,'#b86b1d',[75,10],[389,9],[389,24],[73,24],[68,18]);
  c.fillStyle='#f6bf23';c.fillRect(82,-6,302,14);
  const metal=c.createLinearGradient(0,-24,0,24);
  for(const [offset,color] of [[0,'#9c9ea1'],[.18,'#faf8f2'],[.53,'#a7a99f'],[.71,'#e1e4e0'],[1,'#545953']])
    metal.addColorStop(offset,color);
  c.fillStyle='#d95650';c.beginPath();c.roundRect(416,-23,61,46,12);c.fill();
  c.fillStyle='#ff9089';c.fillRect(422,-17,48,8);
  c.fillStyle=metal;c.fillRect(384,-25,51,50);
  for(const n of [389,394,425,430]){
    c.fillStyle='#55595c';c.fillRect(n,-25,2,50);
    c.fillStyle='#f5f4ef';c.fillRect(n+2,-25,2,50);
  }
  c.restore();
}
export default function build(k){
  const {T,scene,prompt,seconds,width:W,height:H}=k;
  const canvas=document.createElement('canvas');
  canvas.width=W;canvas.height=H;
  const c=canvas.getContext('2d',{alpha:false});
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.generateMipmaps=false; texture.minFilter=T.LinearFilter;
  scene.background=texture;
  const plan=describe(prompt,seconds), pen=drawing(k.seed);
  const {nodes,head,arrows,wide,snake,top}=layout(c,plan,W,H,pen);
  const paperFill=c.createPattern(paper(k.random),'repeat');
  const n=nodes.length, events=plan.events;
  const sparks=nodes.map(({center:[x,y],size},i)=>{
    const flip=wide||i%2===0?-1:1;
    return [0,.43,.86].map(a=>{
      const point=r=>[x+flip*Math.cos(.38+a)*size*r,y-Math.sin(.38+a)*size*r];
      return pen.line(point(.49),point(a===.43?.635:.58),1);
    });
  });

  // Track the expanding ink bounds. Earlier steps and the heading stay legible.
  const topMargin=head?top:55;
  const poses=[];
  let xmin=W,xmax=0,ymin=H,ymax=0;
  for(const [j,node] of nodes.entries()){
    const [x,y]=node.center,r=node.size*.605;
    const {x:tx,y:ty,rows,size}=node.label;
    const txr=Math.max(...rows.map(row=>row.width))*.5+size*.11;
    const tyr=rows.length*.595*size;
    xmin=Math.min(xmin,x-r,tx-txr);
    xmax=Math.max(xmax,x+r,tx+txr,snake&&j>=3?W-60:0);
    ymin=Math.min(ymin,y-r,ty-tyr);
    ymax=Math.max(ymax,y+r,ty+tyr);
    const scale=Math.min((W-70)/(xmax-xmin),(H-topMargin-66)/(ymax-ymin),wide?1.74:1.13);
    poses.push({scale,dx:(W-scale*(xmin+xmax))/2,dy:(H+topMargin-35-scale*(ymin+ymax))/2});
  }
  const blend=(a,b,p)=>({scale:mix(a.scale,b.scale,p),dx:mix(a.dx,b.dx,p),dy:mix(a.dy,b.dy,p)});
  const startScale=Math.min((W*.65)/nodes[0].size, (H-topMargin)*.77/nodes[0].size, 3.2);
  const opening={scale:startScale,dx:W*.5-startScale*nodes[0].center[0],
    dy:(H+topMargin)*.5-startScale*nodes[0].center[1]};
  const overview={scale:1,dx:0,dy:0};
  return ({t,u})=>{
    let i=events.findIndex(e=>e.end>t);
    if(i<0)i=n-1;
    const active=nodes[i], [x,y]=active.center;
    const p=segment(t,events[i].start,events[i].end);
    const settle=smooth(segment(u,.745,.91));
    const move=smooth(segment(p,.62,1));
    const tracking=blend(poses[i],poses[Math.min(n-1,i+1)],move);
    const pose=i===0?blend(opening,tracking,smooth(segment(p,.06,.51))):tracking;
    const {scale,dx,dy}=blend(pose,overview,settle);
    c.save();
    c.translate(dx,dy);c.scale(scale,scale);
    c.lineCap=c.lineJoin='round';
    c.fillStyle=paperFill;c.fillRect(-W,-H,3*W,3*H);

    let tip=[x,y],lift=0;
    for(let j=0;j<=i;j++){
      const node=nodes[j], q=j<i?1:p;
      const start=j===0?-.19:.055;
      const revealed=segment(q,start,.40);
      if(q<start){
        tip=between(arrows[j-1].head.point(1),node.paths[0].point(0),smooth(q/start));
        lift=Math.sin(q/start*Math.PI);
        continue;
      }
      const drawn=icon(c,node,revealed);
      const switchToText=segment(q,.40,.48);
      const letter=lettering(c,node.label,segment(q,.48,.716),node.color+'a6');
      tip=between(drawn,letter,smooth(switchToText));
      lift=Math.sin(switchToText*Math.PI);
      const celebrate=segment(q,.37,.52);
      for(const [m,path] of sparks[j].entries())drawPath(c,path,segment(celebrate,m*.17,.65+m*.17),7,ink);
      if(q>=.716 && j<n-1){
        const travel=segment(q,.716,.849);
        if(travel<1){
          const anchor=arrows[j].shaft.point(0);
          // Rotate around the outside of the label before returning to the arrow.
          const half=Math.max(...node.label.rows.map(row=>row.width))/2+24;
          if(snake && j>=3){
            const bottom=node.label.y+node.label.rows.length*node.label.size*.595+26;
            const left=Math.min(node.label.x-half,anchor[0]);
            const x=mix(letter[0],left,smooth(segment(travel,.11,.60)));
            const y=mix(letter[1],bottom,smooth(travel*4));
            tip=[mix(x,anchor[0],smooth(segment(travel,.77,1))),
              mix(y,anchor[1],smooth(segment(travel,.51,.86)))];
          }else{
            const edge=Math.max(letter[0]+16,node.label.x+half);
            const x=mix(letter[0],edge,smooth(travel*3));
            const y=mix(letter[1],anchor[1],smooth(segment(travel,0,.56)));
            tip=[mix(x,anchor[0],smooth(segment(travel,.34,1))),y+(wide?-1:1)*25*Math.sin(travel*Math.PI)];
          }
        }else tip=connector(c,arrows[j],segment(q,.849,1));
        lift=Math.sin(travel*Math.PI);
      }
    }
    c.restore();
    if(head){
      c.save();c.lineJoin=c.lineCap='round';lettering(c,head,1,yellow);c.restore();
    }
    const out=smooth(segment(u,events.at(-1).start/seconds+(events.at(-1).end-events.at(-1).start)*.72/seconds,.872));
    if(out<1){
      const px=mix(dx+tip[0]*scale,W+160,smooth(segment(out,.3,1)));
      const py=mix(dy+tip[1]*scale,H+225,out);
      const lowered=smooth(segment(p,.39,.50))*(i===n-1?1:1-smooth(segment(p,.695,.782)));
      let angle=wide?mix(.025,.72,lowered):.78;
      if(snake&&i>=3){
        const arrive=smooth(segment(p,.01,.37));
        angle=mix(i===3?.025:2.6,1.46,arrive)+(i===n-1?0:1.14*smooth(segment(p,.725,.823)));
      }
      pencil(c,px,py,t,wide?.92:1,Math.max(out,lift),angle);
    }
    texture.needsUpdate=true;
  };
}
// Rough.js 4.6.6, math.ts and renderer.ts excerpts. See SOURCES.json.
/* rough
MIT License

Copyright (c) 2019 Preet Shihn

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
class Random {
    seed;
    constructor(seed){
        this.seed = seed;
    }
    next() {
        if (this.seed) {
            return (2 ** 31 - 1 & (this.seed = Math.imul(48271, this.seed))) / 2 ** 31;
        } else {
            throw Error("Rough stroke seed must be nonzero");
        }
    }
}
function random(ops) {
    if (!ops.randomizer) {
        ops.randomizer = new Random(ops.seed || 0);
    }
    return ops.randomizer.next();
}
function _offset(min, max, ops, roughnessGain = 1) {
    return ops.roughness * roughnessGain * (random(ops) * (max - min) + min);
}
function _offsetOpt(x, ops, roughnessGain = 1) {
    return _offset(-x, x, ops, roughnessGain);
}
function _doubleLine(x1, y1, x2, y2, o, filling = false) {
    const singleStroke = filling ? o.disableMultiStrokeFill : o.disableMultiStroke;
    const o1 = _line(x1, y1, x2, y2, o, true, false);
    if (singleStroke) {
        return o1;
    }
    const o2 = _line(x1, y1, x2, y2, o, true, true);
    return o1.concat(o2);
}
function _line(x1, y1, x2, y2, o, move, overlay) {
    const lengthSq = Math.pow(x1 - x2, 2) + Math.pow(y1 - y2, 2);
    const length = Math.sqrt(lengthSq);
    let roughnessGain = 1;
    if (length < 200) {
        roughnessGain = 1;
    } else if (length > 500) {
        roughnessGain = 0.4;
    } else {
        roughnessGain = -0.0016668 * length + 1.233334;
    }
    let offset = o.maxRandomnessOffset || 0;
    if (offset * offset * 100 > lengthSq) {
        offset = length / 10;
    }
    const halfOffset = offset / 2;
    const divergePoint = 0.2 + random(o) * 0.2;
    let midDispX = o.bowing * o.maxRandomnessOffset * (y2 - y1) / 200;
    let midDispY = o.bowing * o.maxRandomnessOffset * (x1 - x2) / 200;
    midDispX = _offsetOpt(midDispX, o, roughnessGain);
    midDispY = _offsetOpt(midDispY, o, roughnessGain);
    const ops = [];
    const randomHalf = ()=>_offsetOpt(halfOffset, o, roughnessGain);
    const randomFull = ()=>_offsetOpt(offset, o, roughnessGain);
    const preserveVertices = o.preserveVertices;
    if (move) {
        if (overlay) {
            ops.push({
                op: 'move',
                data: [
                    x1 + (preserveVertices ? 0 : randomHalf()),
                    y1 + (preserveVertices ? 0 : randomHalf())
                ]
            });
        } else {
            ops.push({
                op: 'move',
                data: [
                    x1 + (preserveVertices ? 0 : _offsetOpt(offset, o, roughnessGain)),
                    y1 + (preserveVertices ? 0 : _offsetOpt(offset, o, roughnessGain))
                ]
            });
        }
    }
    if (overlay) {
        ops.push({
            op: 'bcurveTo',
            data: [
                midDispX + x1 + (x2 - x1) * divergePoint + randomHalf(),
                midDispY + y1 + (y2 - y1) * divergePoint + randomHalf(),
                midDispX + x1 + 2 * (x2 - x1) * divergePoint + randomHalf(),
                midDispY + y1 + 2 * (y2 - y1) * divergePoint + randomHalf(),
                x2 + (preserveVertices ? 0 : randomHalf()),
                y2 + (preserveVertices ? 0 : randomHalf())
            ]
        });
    } else {
        ops.push({
            op: 'bcurveTo',
            data: [
                midDispX + x1 + (x2 - x1) * divergePoint + randomFull(),
                midDispY + y1 + (y2 - y1) * divergePoint + randomFull(),
                midDispX + x1 + 2 * (x2 - x1) * divergePoint + randomFull(),
                midDispY + y1 + 2 * (y2 - y1) * divergePoint + randomFull(),
                x2 + (preserveVertices ? 0 : randomFull()),
                y2 + (preserveVertices ? 0 : randomFull())
            ]
        });
    }
    return ops;
}
function _curveWithOffset(points, offset, o) {
    if (!points.length) {
        return [];
    }
    const ps = [];
    ps.push([
        points[0][0] + _offsetOpt(offset, o),
        points[0][1] + _offsetOpt(offset, o)
    ]);
    ps.push([
        points[0][0] + _offsetOpt(offset, o),
        points[0][1] + _offsetOpt(offset, o)
    ]);
    for(let i = 1; i < points.length; i++){
        ps.push([
            points[i][0] + _offsetOpt(offset, o),
            points[i][1] + _offsetOpt(offset, o)
        ]);
        if (i === points.length - 1) {
            ps.push([
                points[i][0] + _offsetOpt(offset, o),
                points[i][1] + _offsetOpt(offset, o)
            ]);
        }
    }
    return _curve(ps, null, o);
}
function _curve(points, closePoint, o) {
    const len = points.length;
    const ops = [];
    if (len > 3) {
        const b = [];
        const s = 1 - o.curveTightness;
        ops.push({
            op: 'move',
            data: [
                points[1][0],
                points[1][1]
            ]
        });
        for(let i = 1; i + 2 < len; i++){
            const cachedVertArray = points[i];
            b[0] = [
                cachedVertArray[0],
                cachedVertArray[1]
            ];
            b[1] = [
                cachedVertArray[0] + (s * points[i + 1][0] - s * points[i - 1][0]) / 6,
                cachedVertArray[1] + (s * points[i + 1][1] - s * points[i - 1][1]) / 6
            ];
            b[2] = [
                points[i + 1][0] + (s * points[i][0] - s * points[i + 2][0]) / 6,
                points[i + 1][1] + (s * points[i][1] - s * points[i + 2][1]) / 6
            ];
            b[3] = [
                points[i + 1][0],
                points[i + 1][1]
            ];
            ops.push({
                op: 'bcurveTo',
                data: [
                    b[1][0],
                    b[1][1],
                    b[2][0],
                    b[2][1],
                    b[3][0],
                    b[3][1]
                ]
            });
        }
        if (closePoint && closePoint.length === 2) {
            const ro = o.maxRandomnessOffset;
            ops.push({
                op: 'lineTo',
                data: [
                    closePoint[0] + _offsetOpt(ro, o),
                    closePoint[1] + _offsetOpt(ro, o)
                ]
            });
        }
    } else if (len === 3) {
        ops.push({
            op: 'move',
            data: [
                points[1][0],
                points[1][1]
            ]
        });
        ops.push({
            op: 'bcurveTo',
            data: [
                points[1][0],
                points[1][1],
                points[2][0],
                points[2][1],
                points[2][0],
                points[2][1]
            ]
        });
    } else if (len === 2) {
        ops.push(..._line(points[0][0], points[0][1], points[1][0], points[1][1], o, true, true));
    }
    return ops;
}

// Tabler Icons, original 24 x 24 outline paths.
/* tabler
MIT License

Copyright (c) 2020-2026 Paweł Kuna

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
const icons = {
  'book': ["M3 19a9 9 0 0 1 9 0a9 9 0 0 1 9 0","M3 6a9 9 0 0 1 9 0a9 9 0 0 1 9 0","M3 6l0 13","M12 6l0 13","M21 6l0 13"],
  'brain': ["M15.5 13a3.5 3.5 0 0 0 -3.5 3.5v1a3.5 3.5 0 0 0 7 0v-1.8","M8.5 13a3.5 3.5 0 0 1 3.5 3.5v1a3.5 3.5 0 0 1 -7 0v-1.8","M17.5 16a3.5 3.5 0 0 0 0 -7h-.5","M19 9.3v-2.8a3.5 3.5 0 0 0 -7 0","M6.5 16a3.5 3.5 0 0 1 0 -7h.5","M5 9.3v-2.8a3.5 3.5 0 0 1 7 0v10"],
  'bulb': ["M3 12h1m8 -9v1m8 8h1m-15.4 -6.4l.7 .7m12.1 -.7l-.7 .7","M9 16a5 5 0 1 1 6 0a3.5 3.5 0 0 0 -1 3a2 2 0 0 1 -4 0a3.5 3.5 0 0 0 -1 -3","M9.7 17l4.6 0"],
  'bus': ["M4 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0","M16 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0","M4 17h-2v-11a1 1 0 0 1 1 -1h14a5 7 0 0 1 5 7v5h-2m-4 0h-8","M16 5l1.5 7l4.5 0","M2 10l15 0","M7 5l0 5","M12 5l0 5"],
  'calendar': ["M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12","M16 3v4","M8 3v4","M4 11h16"],
  'camera': ["M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2","M9 13a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"],
  'chart-bar': ["M3 13a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -6","M15 9a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -10","M9 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -14","M4 20h14"],
  'check': ["M5 12l5 5l10 -10"],
  'checklist': ["M9.615 20h-2.615a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8","M14 19l2 2l4 -4","M9 8h4","M9 12h2"],
  'clipboard-check': ["M9 5h-2a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-12a2 2 0 0 0 -2 -2h-2","M9 5a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2a2 2 0 0 1 -2 2h-2a2 2 0 0 1 -2 -2","M9 14l2 2l4 -4"],
  'clock': ["M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0","M12 7v5l3 3"],
  'cloud': ["M6.657 18c-2.572 0 -4.657 -2.007 -4.657 -4.483c0 -2.475 2.085 -4.482 4.657 -4.482c.393 -1.762 1.794 -3.2 3.675 -3.773c1.88 -.572 3.956 -.193 5.444 1c1.488 1.19 2.162 3.007 1.77 4.769h.99c1.913 0 3.464 1.56 3.464 3.486c0 1.927 -1.551 3.487 -3.465 3.487h-11.878"],
  'coffee': ["M3 14c.83 .642 2.077 1.017 3.5 1c1.423 .017 2.67 -.358 3.5 -1c.83 -.642 2.077 -1.017 3.5 -1c1.423 -.017 2.67 .358 3.5 1","M8 3a2.4 2.4 0 0 0 -1 2a2.4 2.4 0 0 0 1 2","M12 3a2.4 2.4 0 0 0 -1 2a2.4 2.4 0 0 0 1 2","M3 10h14v5a6 6 0 0 1 -6 6h-2a6 6 0 0 1 -6 -6v-5","M16.746 16.726a3 3 0 1 0 .252 -5.555"],
  'cpu': ["M5 6a1 1 0 0 1 1 -1h12a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-12a1 1 0 0 1 -1 -1l0 -12","M9 9h6v6h-6l0 -6","M3 10h2","M3 14h2","M10 3v2","M14 3v2","M21 10h-2","M21 14h-2","M14 21v-2","M10 21v-2"],
  'database': ["M4 6a8 3 0 1 0 16 0a8 3 0 1 0 -16 0","M4 6v6a8 3 0 0 0 16 0v-6","M4 12v6a8 3 0 0 0 16 0v-6"],
  'device-laptop': ["M3 19l18 0","M5 7a1 1 0 0 1 1 -1h12a1 1 0 0 1 1 1v8a1 1 0 0 1 -1 1h-12a1 1 0 0 1 -1 -1l0 -8"],
  'download': ["M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2","M7 11l5 5l5 -5","M12 4l0 12"],
  'droplet': ["M7.502 19.423c2.602 2.105 6.395 2.105 8.996 0c2.602 -2.105 3.262 -5.708 1.566 -8.546l-4.89 -7.26c-.42 -.625 -1.287 -.803 -1.936 -.397a1.376 1.376 0 0 0 -.41 .397l-4.893 7.26c-1.695 2.838 -1.035 6.441 1.567 8.546"],
  'file-export': ["M14 3v4a1 1 0 0 0 1 1h4","M11.5 21h-4.5a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v5m-5 6h7m-3 -3l3 3l-3 3"],
  'file-text': ["M14 3v4a1 1 0 0 0 1 1h4","M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2","M9 9l1 0","M9 13l6 0","M9 17l6 0"],
  'flame': ["M12 10.941c2.333 -3.308 .167 -7.823 -1 -8.941c0 3.395 -2.235 5.299 -3.667 6.706c-1.43 1.408 -2.333 3.294 -2.333 5.588c0 3.704 3.134 6.706 7 6.706c3.866 0 7 -3.002 7 -6.706c0 -1.712 -1.232 -4.403 -2.333 -5.588c-2.084 3.353 -3.257 3.353 -4.667 2.235"],
  'folder': ["M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2"],
  'globe': ["M7 9a4 4 0 1 0 8 0a4 4 0 0 0 -8 0","M5.75 15a8.015 8.015 0 1 0 9.25 -13","M11 17v4","M7 21h8"],
  'leaf': ["M5 21c.5 -4.5 2.5 -8 7 -10","M9 18c6.218 0 10.5 -3.288 11 -12v-2h-4.014c-9 0 -11.986 4 -12 9c0 1 0 3 2 5h3l.014 0"],
  'mail': ["M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10","M3 7l9 6l9 -6"],
  'map-pin': ["M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0","M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0"],
  'message-circle': ["M3 20l1.3 -3.9c-2.324 -3.437 -1.426 -7.872 2.1 -10.374c3.526 -2.501 8.59 -2.296 11.845 .48c3.255 2.777 3.695 7.266 1.029 10.501c-2.666 3.235 -7.615 4.215 -11.574 2.293l-4.7 1"],
  'microphone': ["M9 5a3 3 0 0 1 3 -3a3 3 0 0 1 3 3v5a3 3 0 0 1 -3 3a3 3 0 0 1 -3 -3l0 -5","M5 10a7 7 0 0 0 14 0","M8 21l8 0","M12 17l0 4"],
  'movie': ["M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12","M8 4l0 16","M16 4l0 16","M4 8l4 0","M4 16l4 0","M4 12l16 0","M16 8l4 0","M16 16l4 0"],
  'music': ["M3 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0","M13 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0","M9 17v-13h10v13","M9 8h10"],
  'package': ["M12 3l8 4.5l0 9l-8 4.5l-8 -4.5l0 -9l8 -4.5","M12 12l8 -4.5","M12 12l0 9","M12 12l-8 -4.5","M16 5.25l-8 4.5"],
  'pencil': ["M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4","M13.5 6.5l4 4"],
  'photo': ["M15 8h.01","M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-12","M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5","M14 14l1 -1c.928 -.893 2.072 -.893 3 0l3 3"],
  'plant-2': ["M2 9a10 10 0 1 0 20 0","M12 19a10 10 0 0 1 10 -10","M2 9a10 10 0 0 1 10 10","M12 4a9.7 9.7 0 0 1 2.99 7.5","M9.01 11.5a9.7 9.7 0 0 1 2.99 -7.5"],
  'plant': ["M7 15h10v4a2 2 0 0 1 -2 2h-6a2 2 0 0 1 -2 -2v-4","M12 9a6 6 0 0 0 -6 -6h-3v2a6 6 0 0 0 6 6h3","M12 11a6 6 0 0 1 6 -6h3v1a6 6 0 0 1 -6 6h-3","M12 15l0 -6"],
  'rocket': ["M4 13a8 8 0 0 1 7 7a6 6 0 0 0 3 -5a9 9 0 0 0 6 -8a3 3 0 0 0 -3 -3a9 9 0 0 0 -8 6a6 6 0 0 0 -5 3","M7 14a6 6 0 0 0 -3 6a6 6 0 0 0 6 -3","M14 9a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"],
  'scissors': ["M3 7a3 3 0 1 0 6 0a3 3 0 1 0 -6 0","M3 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0","M8.6 8.6l10.4 10.4","M8.6 15.4l10.4 -10.4"],
  'search': ["M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0","M21 21l-6 -6"],
  'seedling': ["M12 10a6 6 0 0 0 -6 -6h-3v2a6 6 0 0 0 6 6h3","M12 14a6 6 0 0 1 6 -6h3v1a6 6 0 0 1 -6 6h-3","M12 20l0 -10"],
  'settings': ["M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065","M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"],
  'shopping-cart': ["M4 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0","M15 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0","M17 17h-11v-14h-2","M6 5l14 1l-1 7h-13"],
  'speakerphone': ["M18 8a3 3 0 0 1 0 6","M10 8v11a1 1 0 0 1 -1 1h-1a1 1 0 0 1 -1 -1v-5","M12 8l4.524 -3.77a.9 .9 0 0 1 1.476 .692v12.156a.9 .9 0 0 1 -1.476 .692l-4.524 -3.77h-8a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h8"],
  'subtitles': ["M18 5a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-8a3 3 0 0 1 3 -3l12 0","M7 15h5","M15 15h2","M17 12h-3","M11 12h-1"],
  'sun': ["M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0","M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7"],
  'tool': ["M7 10h3v-3l-3.5 -3.5a6 6 0 0 1 8 8l6 6a2 2 0 0 1 -3 3l-6 -6a6 6 0 0 1 -8 -8l3.5 3.5"],
  'trash': ["M4 7l16 0","M10 11l0 6","M14 11l0 6","M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12","M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3"],
  'upload': ["M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2","M7 9l5 -5l5 5","M12 4l0 12"],
  'video': ["M15 10l4.553 -2.276a1 1 0 0 1 1.447 .894v6.764a1 1 0 0 1 -1.447 .894l-4.553 -2.276v-4","M3 8a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2l0 -8"],
  'wind': ["M5 8h8.5a2.5 2.5 0 1 0 -2.34 -3.24","M3 12h15.5a2.5 2.5 0 1 1 -2.34 3.24","M4 16h5.5a2.5 2.5 0 1 1 -2.34 3.24"]
};
