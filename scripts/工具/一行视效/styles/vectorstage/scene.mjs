// Rex Video vectorstage. No network, generated scripts or external asset loads.
// Three.js CanvasTexture and ANVE motion-pack are provided by the Rex Video studio kit.
export const style={lighting:false,shadows:false};
const looks=['pop','paper','neon'],worlds=['city','sky','studio','nature','space'];
const colors={red:'#ed4748',orange:'#f98034',yellow:'#ffce42',green:'#36c887',blue:'#3997f1',purple:'#a480ef',pink:'#ff85ae',white:'#fffbee'};
const motions=['move','jump','bounce','orbit','drift','spin'];
const TAU=2*Math.PI,rad=Math.PI/180;
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const mix=(a,b,p)=>a+(b-a)*p;
const textFont='"PingFang SC","Noto Sans CJK SC","Hiragino Sans GB",sans-serif';
const fail=s=>{throw Error('矢量舞台：'+s)};
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const validId=s=>typeof s==='string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && s.length<65;
const scalar=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const point=p=>Array.isArray(p)&&p.length===2&&p.every(n=>scalar(n,0,100));
const D=/^M[0-9. ,+\-MmZzLlHhVvCcSsQqTtAaEe]+$/;
// Adapted SVG preview assets. See LICENSE.lucide and SOURCES.json.
const demo={
  "car": "M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2M5 17A2 2 0 1 1 9 17A2 2 0 1 1 5 17ZM9 17h6M15 17A2 2 0 1 1 19 17A2 2 0 1 1 15 17Z",
  "cloud-rain": "M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242M16 14v6M8 14v6M12 16v6",
  "plane": "M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2"
};

function unpack(prompt,seconds=12){
  let spec;
  try{spec=JSON.parse(prompt)}catch{fail('prompt 应为含 actors 的 JSON 字符串')}
  if(!Array.isArray(spec?.actors)||spec.actors.length<1||spec.actors.length>9)fail('需要 1–9 个 actors');
  const {look='pop',world='studio',paths={},links=[],timeUnit='percent'}=spec;
  if(!['percent','seconds'].includes(timeUnit))fail('timeUnit 只支持 percent 或 seconds，省略为 percent');
  const limit=timeUnit==='seconds'?seconds:100;
  const percent=n=>timeUnit==='seconds'?n/seconds*100:n;
  if(!Array.isArray(links))fail('links 必须为 [起点下标,终点下标] 数组');
  if(!looks.includes(look)||!worlds.includes(world))fail('look 或 world 不在菜单里');
  if(!paths||typeof paths!=='object'||Array.isArray(paths))fail('paths 应为 id 到矢量路径的映射');
  for(const [id,d] of Object.entries(paths)){
    if(!validId(id)||typeof d!=='string'||d.length>8192||!D.test(d))fail('只接受图库路径');
  }
  const actors=spec.actors.map((a,i)=>{
    if(!validId(a?.id)||!point([a.x,a.y]))fail('每个角色需要英文 id 与 0–100 的 x,y');
    const {id,x,y,to,via,link,hit,color,label='',motion='move',size=id==='dot'?2:i===0?28:19,
      start=0,end=limit,rotate=motion==='spin'?360:0}=a;
    if(color!==undefined&&(typeof color!=='string'||!has(colors,color)))fail('请用支持的英文颜色名');
    if(has(spec,'paths')&&!has(paths,id))fail('未接入图库 id '+id);
    if(typeof label!=='string'||label!==label.trim()||[...label].length>8||/[\x00-\x1f\x7f]/.test(label))
      fail('label 仅可用空串或 1–8 个原文字');
    if(!motions.includes(motion)||!scalar(size,id==='dot'?1:8,36)||!scalar(rotate,-1440,1440))fail('请检查 motion、size 8–36（dot 为 1–36）和 rotate ±1440');
    if((to!==undefined&&!point(to))||(via!==undefined&&!point(via)))fail('to、via 必须是 0–100 范围的 [x,y]');
    if(!scalar(start,0,limit)||!scalar(end,0,limit)||start>=end)fail('请用 0 ≤ start < end ≤ '+limit+(timeUnit==='seconds'?' 秒':' 的动作百分比'));
    for(const j of [hit,link])if(j!==undefined&&(!Number.isInteger(j)||j<0||j>=spec.actors.length||i===j))fail('hit 和 link 必须为另一角色的下标，从 0 开始');
    return {id,x,y,to,via,label,color,motion,size,rotate,start:percent(start),end:percent(end),link,hit};
  });
  const pair=(a,b)=>Math.min(a,b)*actors.length+Math.max(a,b);
  const seen=new Set();
  actors.forEach((a,i)=>{if(a.link!==undefined)seen.add(pair(i,a.link))});
  for(const edge of links){
    if(!Array.isArray(edge)||edge.length!==2||!edge.every(i=>Number.isInteger(i)&&i>=0&&i<actors.length))
      fail('links 每项须为两个已有角色的整数下标，从 0 开始');
    const [a,b]=edge;
    if(a===b)fail('links 不可连接自身');
    if(seen.has(pair(a,b)))fail('links 与其他连线重复，含反向或 actor.link');
    seen.add(pair(a,b));
  }
  return {look,world,actors,paths,links,inputTimeUnit:timeUnit};
}
export function checkSource(source,prompt){
  const {actors}=unpack(prompt);
  for(const {label} of actors)if(label&&!source.includes(label))fail('标签与原句不符：'+label);
}

const contact=.62;
const flights=[0,.49,.77,.92,1];
export function describe(prompt='',seconds=8){
  const {look,world,actors,paths,links,inputTimeUnit}=unpack(prompt,seconds);
  const beats=[];
  actors.forEach(a=>{
    const cue=f=>beats.push(mix(a.start,a.end,f)*.01);
    if(a.hit!==undefined)cue(contact);
    else if(a.motion==='bounce')flights.slice(1).forEach(cue);
    else if(a.motion==='jump')cue(.88);
    else if(a.link!==undefined)cue(.50);
    else if(a.to)cue(.15);
  });
  const events=[];
  for(const u of beats.sort((a,b)=>a-b)){
    const start=Number((u*seconds).toFixed(4));
    if(start<=seconds-.10 && (!events.length||start-events.at(-1).start>.145))events.push({start});
  }
  const icons=actors.map(({id})=>has(paths,id)?'library':(id==='dot'||has(demo,id))?'preview':'pending');
  return {look,world,actors,icons,links,inputTimeUnit,timeUnit:'percent',events};
}

const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const blend=(a,b,p)=>[mix(a[0],b[0],p),mix(a[1],b[1],p)];
const plus=(a,b,k=1)=>[a[0]+k*b[0],a[1]+k*b[1]];
const vector=(a,b)=>[b[0]-a[0],b[1]-a[1]];
const at=(a,u)=>clamp((100*u-a.start)/(a.end-a.start));
function curve(a,b,via,t){
  const p=blend(a,b,t);
  return via?plus(p,vector(blend(a,b,.5),via),4*t*(1-t)):p;
}

// In short-edge units. All poses, rebounds and contact times depend only on u.
export function timeline(actors,W,H,E,spring,seconds){
  const unit=Math.min(W,H)/100;
  const items=actors.map((a,i)=>{
    const size=a.size*unit;
    // A Lucide dot occupies only the middle two of its 24 viewBox units.
    // Keep the requested footprint for the aura. Give its centre a visible core.
    const r=a.id==='dot'?Math.min(size*.50,unit*(.81+a.size*.068)):size*.46;
    const margin=(a.id==='dot'?r:size*.525)+unit*3;
    const safe=([x,y])=>[clamp(x,margin,W-margin),clamp(y,margin,H-margin)];
    const point=xy=>safe([W*xy[0]/100,H*xy[1]/100]);
    const from=point([a.x,a.y]),to=a.to?point(a.to):from;
    const via=a.via&&point(a.via);
    return {...a,i,r,size,from,dest:to,control:via,safe};
  });
  function base(a,u){
    const p=at(a,u),p0=.6*p+.4*E.sine(p);
    let [x,y]=curve(a.from,a.dest,a.control,p0);
    let lift=0,angle=a.rotate*rad*p0,squash=0;
    const easeLanding=Math.max(0,Math.min(24*unit,a.from[1]-a.r-22,a.dest[1]-a.r-22));
    if(a.motion==='jump'){
      const q=clamp((p-.08)/.80);
      [x,y]=curve(a.from,a.dest,a.control,q);
      lift=easeLanding*4*q*(1-q);
      squash=.17*Math.exp(-(((p-.065)*30)**2))+.21*Math.exp(-(((p-.88)*30)**2));
    }else if(a.motion==='bounce'){
      const k=Math.max(0,flights.findIndex(v=>v>=p)-1);
      const q=(p-flights[k])/(flights[k+1]-flights[k]);
      lift=easeLanding*.37**k*4*q*(1-q);
      squash=.23*.69**k*Math.exp(-(((q-.985)*13)**2));
    }else if(a.motion==='orbit'){
      const [cx,cy]=a.to?a.dest:[W/2,H/2];
      let dx=a.from[0]-cx,dy=a.from[1]-cy;
      if(!dx&&!dy)dx=18*unit;
      const angle0=Math.atan2(dy,dx),radius=Math.hypot(dx,dy);
      const rx=Math.min(radius,cx-a.r-16,W-cx-a.r-16);
      const ry=Math.min(radius,cy-a.r-16,H-cy-a.r-16);
      x=cx+rx*Math.cos(angle0+p*TAU);
      y=cy+ry*Math.sin(angle0+p*TAU);
    }else if(a.motion==='drift'){
      const v=TAU*(p*2+a.i*.16);
      lift=unit*3*Math.sin(v)*Math.sin(Math.PI*p);
      angle+=.085*Math.sin(v+.8)*Math.sin(Math.PI*p);
    }
    const pos=a.safe([x,y-lift]);
    return {x:pos[0],y:pos[1],lift,angle,squash,impact:0,p};
  }
  const strikes=[];
  for(const a of items){
    if(a.hit===undefined)continue;
    const b=items[a.hit],u=mix(a.start,a.end,contact)*.01;
    const target=base(b,u),center=[target.x,target.y];
    const [dx,dy]=vector(a.from,center),l=Math.hypot(dx,dy);
    const dir=l?[dx/l,dy/l]:[1,0];
    const edge=plus(center,dir,-b.r);
    const touch=plus(edge,dir,-a.r);
    strikes.push({a,b,dir,edge,touch,u});
  }
  function sample(u){
    const states=items.map(a=>base(a,u));
    for(const {a,b,dir,touch,u:when} of strikes){
      const s=states[a.i],q=clamp(s.p/contact),dt=(u-when)*seconds;
      const k=clamp((s.p-contact)/(1-contact));
      const recoil=(1-(1-k)**3)*Math.min(13*unit,distance(touch,a.from)*.4);
      const path=curve(a.from,touch,a.control,.45*q+.55*q*q);
      let dest=plus(path,dir,-recoil);
      s.lift=a.motion==='jump'?4*q*(1-q)*17*unit:(k>0?4*k*(1-k)*3.6*unit:0);
      dest[1]-=s.lift;
      [s.x,s.y]=a.safe(dest);
      if(dt>=0){
        const kick=spring(dt,'mascot')-spring(dt-.09,'panel');
        const v=states[b.i],other=plus([v.x,v.y],dir,kick*unit*4.2);
        [v.x,v.y]=b.safe(other);
        v.angle+=kick*.12*dir[0];
        v.impact=s.impact=Math.exp(-6*dt);
        s.squash=.18*s.impact;
      }
    }
    return states;
  }
  return {items,sample,strikes};
}

const palettes={
  pop:{sky:['#36b4c2','#89e0cf','#fff5bd'],sun:'#ffe260',cloud:'#fff7d2',back:'#9cc8af',mid:'#457f89',near:'#164358',ink:'#101e38',paper:'#fff6df',accent:['#ff563b','#00bee2','#ffc829','#fa7c90','#7befb9'],dark:false},
  paper:{sky:['#669eab','#fbe0ba','#f9bf86'],sun:'#fff3bc',cloud:'#fff2db',back:'#b8bd8d',mid:'#679387',near:'#254c54',ink:'#26353e',paper:'#fff1d5',accent:['#d94830','#f9bc48','#66a498','#ef8856','#8791a9'],dark:false},
  neon:{sky:['#090923','#13244a','#255279'],sun:'#fe71b7',cloud:'#616aa4',back:'#303768',mid:'#1d2954',near:'#10162f',ink:'#060a22',paper:'#eefeff',accent:['#5efbea','#ff7098','#fcdc62','#8594ff','#57baff'],dark:true}
};
const alpha=(color,v)=>color+Math.round(clamp(v)*255).toString(16).padStart(2,'0');
function rect(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
function disc(c,x,y,r,color,ry=r){
  c.beginPath();c.ellipse(x,y,r,ry,0,0,TAU);c.fillStyle=color;c.fill();
}
function line(c,x,y,a,b,w,color){
  c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.lineWidth=w;c.strokeStyle=color;c.stroke();
}
function polygon(c,pts,fill){
  c.beginPath();pts.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));
  c.closePath();c.fillStyle=fill;c.fill();
}
function gradient(c,y0,y1,...colors){
  const g=c.createLinearGradient(0,y0,0,y1);
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));return g;
}
function glow(c,x,y,r,color,opacity){
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,alpha(color,opacity));g.addColorStop(1,alpha(color,0));
  disc(c,x,y,r,g);
}
const wrap=(x,m)=>(x%m+m)%m;
function background(k,plan,p){
  const {width:W,height:H,random:r}=k,L=Math.min(W,H),D=Math.max(W,H);
  const city=plan.world==='city',space=plan.world==='space',studio=plan.world==='studio';
  const paper=plan.look==='paper',pop=plan.look==='pop';
  const sky=plan.world==='sky';
  const bright=plan.actors.some(a=>['sun','moon','earth','sunrise','sunset'].includes(a.id));
  const road=plan.actors.find(a=>/^(car|truck|bus|van|train|person-cycling|motorbike|moped|scooter)(-|$)/.test(a.id));
  const horizon=city&&road?clamp(road.y*.01*H+road.size*L*.0033,H*.60,H*.87):H*(sky?.78:.79);
  const travel=road?.to?Math.sign(road.to[0]-road.x)||1:1;
  function atmosphere(c,t,u){
    const night=space||p.dark;
    rect(c,0,0,W,H,gradient(c,0,H*(studio?1:.85),...(space?['#090e27','#212450','#643774']:p.sky)));
    if(night||studio){
      glow(c,W*.52,H*.46,D*.49,p.accent[0],p.dark?.12:.21);
      if(space||!studio)for(let i=0;i<125;i++){
        const x=wrap(W*r(400+i)-17*u,W),y=r(700+i)*H*.87;
        const b=.59+.37*Math.cos(1.6*t+r(i+5)*24);
        disc(c,x,y,.55+2.1*r(130+i),alpha('#ffffff',b));
        if(i%17===3){
          line(c,x,y-8,x,y+8,1.7,alpha('#ffffff',b));
          line(c,x-6,y,x+6,y,1.7,alpha('#ffffff',b));
        }
      }
    }
    if(studio){
      const x=W*.5,y=H*.52,R=L*.31;
      glow(c,x,y,R*1.4,p.accent[3],.18);
      if(pop){
        polygon(c,[[0,H*.89],[W,H*.46],[W,H],[0,H]],alpha(p.near,.18));
        disc(c,W*.08,H*.95,R,p.sun);
        disc(c,W*.08,H*.95,R*.68,p.sky[0]);
      }else if(paper){
        c.save();c.translate(W*.27,H*.35);c.rotate(-.36);
        for(let j=0;j<12;j++)rect(c,-W,-150+31*j,W*2,7,alpha(p.cloud,.32));
        c.restore();
      }else{
        const Y=H*.69;
        for(let i=-17;i<=17;i++)line(c,x+i*36,Y,x+i*170,H,1.5,alpha(p.accent[0],.1));
        for(let i=0;i<13;i++){
          const q=wrap(i+.53*t,13)/13;
          const v=mix(Y,H,q*q);
          line(c,0,v,W,v,1.8,alpha(p.accent[0],.05+.09*q));
        }
        glow(c,x,Y,L*.45,p.accent[4],.17);
        rect(c,0,Y-3,W,6,gradient(c,Y-3,Y+3,alpha(p.accent[0],0),alpha(p.accent[0],.26),alpha(p.accent[0],0)));
      }
      for(let j=0;j<4;j++){
        const rr=R*(.77+j*.17);
        c.beginPath();c.arc(x,y,rr,.39*t+j*1.4,.39*t+j*1.4+Math.PI*(1.37-j*.21));
        c.strokeStyle=alpha(p.dark?p.accent[(j+1)%3]:p.ink,.15);
        c.lineWidth=j%2?2:6;c.setLineDash(j%2?[3,10]:[]);c.stroke();c.setLineDash([]);
      }
      return;
    }
    if(space){
      const x=W*.83-19*u,y=H+L*.58;
      glow(c,x,y,L*1.36,p.accent[3],.37);
      disc(c,x,y,L*.88,gradient(c,y-L*.88,y-L*.57,'#b0f2fc','#375280','#181633'));
      disc(c,x,y+8,L*.88,gradient(c,y-L*.88,y-L*.46,'#5c77b3','#261c50','#090b23'));
      for(let i=0;i<36;i++)disc(c,wrap(r(i+3000)*W+56*u,W),r(i+1700)*H,2+r(i+990)*2,alpha(p.paper,.34));
      return;
    }
    if(!bright){
      const sx=W*(city?.29:.72)+L*.021*u,sy=H*(city?.43:.33)-L*.02*u,rr=L*(city?.196:.15);
      glow(c,sx,sy,rr*2.4,p.sun,p.dark?.38:.22);
      c.save();c.beginPath();c.arc(sx,sy,rr,0,TAU);c.clip();
      rect(c,sx-rr,sy-rr,2*rr,2*rr,gradient(c,sy-rr,sy+rr,p.sun,p.dark?'#be3886':pop?'#ff9266':'#fed692'));
      if(!paper)for(let j=0;j<8;j++)rect(c,sx-rr,sy+rr*(.04+.13*j),2*rr,1+j,alpha(p.sky[1],.66));
      c.restore();
    }
    if(!p.dark)for(let i=0;i<8;i++){
      const w=105+200*r(i+2),x=wrap(W*r(i+70)+u*(40+w*.35)+w,W+2*w)-w;
      const y=H*(.10+.42*r(i+78));
      c.save();c.translate(x,y);c.globalAlpha=.38+.3*r(500+i);
      for(let j=0;j<3;j++)disc(c,w*(j-1)*.24,-9-j%2*12,w*(.17+j%2*.12),p.cloud,w*(.055+j%2*.08));
      line(c,-w*.51,2,w*.5,2,13,p.cloud);
      line(c,w*.18,19,w*.66,19,5,p.cloud);
      c.restore();
    }
  }
  function skyline(c,t,u){
    for(let layer=0;layer<3;layer++){
      const color=[p.back,p.mid,p.near][layer],bw=[77,114,157][layer],speed=[.05,.16,.36][layer]*L;
      const n=Math.ceil((W+speed)/bw)+3;
      for(let i=-1;i<n;i++){
        const j=layer*500+i*7+1810;
        const x=i*bw-travel*speed*u-(travel<0?speed:0),w=bw*(.72+.32*r(j));
        const h=H*(.115+r(j+1)*.285)*(1-layer*.23);
        const y=horizon-h;
        if(x>W||x+w<0)continue;
        rect(c,x,y,w,h+5,color);
        rect(c,x+w*.75,y,w*.25,h+5,alpha(p.ink,.16));
        if(i%3===0)rect(c,x+w*.2,y-16,w*.55,16,color);
        if(i%4===1){
          line(c,x+w*.7,y-42,x+w*.7,y,4,color);
          disc(c,x+w*.7,y-44,4,p.dark?p.accent[1]:color);
        }
        const ratio=layer===0?.16:layer===1?.29:.46;
        for(let v=0;v<Math.min(13,(h-10)/26);v++)for(let col=0;col<3;col++){
          const light=r(3400+j*20+v*3+col);
          if(light<.27)continue;
          rect(c,x+11+col*w*.22,y+13+v*25,w*.134,9,alpha(light>.75?p.sun:p.cloud,light*ratio));
        }
      }
    }
    const y=horizon;
    rect(c,0,y-37,W,38,p.mid);
    line(c,0,y-39,W,y-39,6,p.ink);
    rect(c,0,y,W,H-y,p.dark?'#0d1026':p.ink);
    rect(c,0,y,W,10,p.paper);
    for(let j=-2;j<=W/161+4;j++){
      const dx=j*161-travel*wrap(1420*u,161);
      rect(c,dx,y+L*.086,94,8,alpha(p.sun,.9));
    }
    const rail=H*.958;
    rect(c,0,rail,W,H-rail,p.near);rect(c,0,rail,W,8,p.mid);
    for(let j=-1;j<=W/248+1;j++){
      const x=248*j-travel*wrap(2180*u,248);
      rect(c,x,rail-11,15,H-rail+12,p.mid);
    }
  }
  function landscape(c,t,u){
    if(sky){
      const y=horizon;
      rect(c,0,y,W,H-y,gradient(c,y,H,p.mid,p.near));
      for(let i=0;i<115;i++){
        const x=wrap(W*r(i+1200)+u*(40+90*r(i+175)),W),q=r(i+1500);
        const dy=y+q*(H-y);
        line(c,x,dy,x+15+94*r(i+701),dy,2+4*q,alpha(i%4?p.cloud:p.sun,.14+.14*Math.sin(i+t)));
      }
      return;
    }
    for(let layer=0;layer<4;layer++){
      const color=[p.back,p.mid,p.near,p.ink][layer];
      const amp=layer?H*.05:H*.13;
      const shift=layer*3.1+u*(.3+layer*.24);
      const height=x=>H*(.60+layer*.102)+amp*(.62*Math.sin(x/204+shift)+.46*Math.sin(x/105+shift*1.2));
      c.save();c.beginPath();c.moveTo(-8,H);
      for(let x=-8;x<W+20;x+=14)c.lineTo(x,height(x));
      c.lineTo(W+24,H);c.closePath();c.fillStyle=color;
      if(paper){c.shadowOffsetY=-8;c.shadowColor=alpha(p.ink,.27);c.shadowBlur=15}
      c.fill();c.restore();
      for(let i=0;i<17;i++){
        const x=wrap(r(460+i+40*layer)*W-u*(24+36*layer),W+44)-22;
        const y=height(x)+8,h=(25+layer*21)*(1+.63*r(i+1300));
        if(layer===0||r(i+layer*40)<.36)continue;
        const sway=Math.sin(t*1.75+i)*4;
        line(c,x,y,x+sway,y-.65*h,6,color);
        if(i%3===0)disc(c,x+sway,y-h*.72,h*.24,color,h*.38);
        else for(let n=0;n<3;n++){
          const w=h*(.15+.045*n),yt=y-h*(1-.22*n);
          polygon(c,[[x+sway,yt],[x-w,yt+h*.46],[x+w,yt+h*.46]],color);
        }
      }
    }
  }
  return (c,t,u)=>{
    atmosphere(c,t,u);
    if(!studio&&!space)(city?skyline:landscape)(c,t,u);
  };
}

function surface(w,h=w){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
// Cut a stencil by flooding the outside of the *stroke* silhouette. Open path
// segments keep their round caps and the inside of e.g. a wheel gets its own ink.
function stencil(path,p,ink,paper){
  const n=384,canvas=surface(n),c=canvas.getContext('2d',{willReadFrequently:true});
  c.setTransform(12,0,0,12,48,48);
  c.lineCap=c.lineJoin='round';c.lineWidth=2.42;
  c.strokeStyle='#000';c.stroke(path);
  const data=c.getImageData(0,0,n,n),a=data.data;
  const outside=new Uint8Array(n*n),queue=new Int32Array(n*n);
  let start=0,end=0;
  const visit=i=>{if(i>=0&&i<n*n&&!outside[i]&&a[i*4+3]<36){outside[i]=1;queue[end++]=i}};
  visit(0);
  while(start!==end){
    const i=queue[start++];visit(i-1);visit(i+1);visit(i-n);visit(i+n);
  }
  for(let i=0;i<n*n;i++)a[4*i+3]=outside[i]?0:255;
  c.putImageData(data,0,0);
  c.globalCompositeOperation='source-in';
  rect(c,-4,-4,32,32,ink);
  c.globalCompositeOperation='source-atop';
  polygon(c,[[-4,18],[28,4],[28,28],[-4,28]],alpha(p.ink,paper?.09:.13));
  polygon(c,[[-5,-5],[21,-5],[-5,9]],alpha(p.paper,.42));
  return canvas;
}
function icon(a,d,p,look){
  const path=new Path2D(d),color=colors[a.color]||p.accent[a.i%p.accent.length],paper=look==='paper';
  const fill=stencil(path,p,color,paper);
  const canvas=surface(512),c=canvas.getContext('2d');
  c.setTransform(16,0,0,16,64,64);
  c.lineJoin='round';c.lineCap='round';
  const stroke=(w,col)=>{c.strokeStyle=col;c.lineWidth=w;c.stroke(path)};
  if(p.dark){
    c.drawImage(fill,-4,-4,32,32);
    c.globalAlpha=.93;c.globalCompositeOperation='source-atop';
    rect(c,-4,-4,32,32,p.ink);
    c.globalCompositeOperation='source-over';c.globalAlpha=1;
    stroke(3.5,p.ink);stroke(2.45,alpha(color,.46));stroke(1.7,color);stroke(.53,p.paper);
  }else{
    c.save();
    if(paper){c.shadowColor=alpha(p.ink,.60);c.shadowBlur=20;c.shadowOffsetY=16;c.shadowOffsetX=9}
    else c.translate(.37,.65);
    stroke(paper?3.9:4.2,paper?p.paper:p.ink);c.restore();
    stroke(paper?3.7:3.35,p.paper);c.drawImage(fill,-4,-4,32,32);
    stroke(paper?1.40:1.57,p.ink);
    if(!paper){
      c.globalCompositeOperation='source-atop';
      for(let i=0;i<44;i++)for(let j=0;j<46;j++){
        const x=1+i*.5,y=1+j*.5;
        if(x*.47+y>22)disc(c,x,y,.085,alpha(p.ink,.32));
      }
    }
  }
  return {canvas,color};
}

function overlay(k,look){
  const c=surface(240),ctx=c.getContext('2d'),r=k.random;
  if(look==='paper'){
    for(let i=0;i<6900;i++){
      const x=r(3000+i)*240,y=r(11000+i)*240;
      line(ctx,x,y,x+1.7*r(23000+i),y-.65,.74+r(8500+i),i%2?'#0918281c':'#ffffee36');
    }
  }else if(look==='pop'){
    for(let j=0;j<30;j++)for(let i=0;i<30;i++)disc(ctx,2+i*8+(j%2)*4,3+j*8,.97,'#05142613');
  }else for(let i=0;i<60;i++)rect(ctx,0,4*i,240,1,'#05062920');
  return c;
}

function stream(c,a,s,b,v,p,t,seconds){
  const dx=v.x-s.x,dy=v.y-s.y,d=Math.hypot(dx,dy);
  if(d<a.r+b.r+20)return;
  const bend=Math.min(d*.24,109)*(a.i%2?-1:1);
  const ctrl=[(s.x+v.x)*.5-bend*dy/d,(s.y+v.y)*.5+bend*dx/d];
  const q=k=>[s.x*(1-k)**2+ctrl[0]*2*k*(1-k)+v.x*k*k,s.y*(1-k)**2+ctrl[1]*2*k*(1-k)+v.y*k*k];
  const f0=a.r/d,f1=1-b.r/d;
  c.beginPath();c.moveTo(...q(f0));
  for(let j=1;j<=40;j++)c.lineTo(...q(mix(f0,f1,j/40)));
  c.strokeStyle=alpha(p.dark?a.color:p.ink,p.dark?.34:.46);c.lineWidth=p.dark?4:5;c.stroke();
  if(s.p<=0||s.p>=1)return;
  for(let i=0;i<3;i++){
    const k=wrap(s.p*(.4+seconds*.26)+i/3,1);
    const x=q(mix(f0,f1,k)),v=q(mix(f0,f1,Math.max(0,k-.05)));
    const color=p.dark?a.color:p.sun;
    if(p.dark)glow(c,...x,41,a.color,.65);
    line(c,...v,...x,11,p.dark?color:p.ink);
    line(c,...v,...x,6,color);
    disc(c,...x,4,p.paper);
  }
}
function trails(c,a,s,i,u,k,track,p){
  const count=a.id==='plane'?38:p.dark?20:19;
  const delta=1/(k.seconds*(a.id==='plane'?49:62));
  const strip=[];
  for(let j=0;j<=count;j++){
    const q=track.sample(Math.max(0,u-j*delta))[i];
    strip.push([q.x,q.y]);
  }
  const dist=distance(strip[0],strip.at(-1));
  if(dist<9)return;
  const [vx,vy]=vector(strip[0],strip.at(-1)),dx=vx/dist,dy=vy/dist;
  const opacity=clamp((dist-9)/38);
  for(let side=-1;side<=1;side++){
    const off=side*a.size*(a.id==='plane'?.059:.13);
    const color=p.dark?a.color:side===0&&a.id!=='plane'?p.ink:p.paper;
    const tail=strip.map(([x,y])=>[x-dy*off+dx*a.r*.60,y+dx*off+dy*a.r*.60]);
    for(let j=1;j<tail.length;j++){
      const q=j/count;
      line(c,...tail[j-1],...tail[j],(side?5:11)*(1-.83*q),alpha(color,opacity*(1-q)*.9));
    }
  }
}
function weather(c,a,s,k,p,t){
  const snow=a.id==='cloud-snow',rain=/^cloud-(rain|drizzle|hail)/.test(a.id);
  if(!rain&&!snow)return;
  const speed=snow?.47:1.4;
  for(let j=0;j<22;j++){
    const q=wrap(k.random(810+j)+t*(speed+.12*k.random(16+j)),1);
    const x=s.x+a.r*(k.random(890+j)*1.7-.85)-q*44+(snow?Math.sin(j+t*2.4)*19:0);
    const y=s.y+a.r*(.61+q*1.87);
    const color=alpha(p.dark?a.color:snow?p.paper:p.mid,.85*Math.sin(Math.PI*q));
    if(snow)disc(c,x,y,3+j%4,color);else line(c,x,y,x-6,y+18,3+j%3,color);
  }
}
function character(c,a,s,k,p,t){
  const {x,y,angle,squash,impact}=s,size=a.size;
  const scale=1+.035*impact+.065*(k.spring(t+.038,'headline')-1);
  const height=size*scale*(1-squash);
  if(p.dark)glow(c,x,y,size*.86,a.color,.16+.23*impact);
  c.save();c.translate(x,y+(size-height)*.36);
  const left=a.dest[0]<a.from[0];
  c.rotate(angle);
  if((a.id==='car'||a.id==='bird'||a.id==='fish')&&left)c.scale(-1,1);
  if(a.id==='plane'&&a.to&&!a.rotate){
    const dir=vector(curve(a.from,a.dest,a.control,s.p-.01),curve(a.from,a.dest,a.control,s.p+.01));
    const heading=Math.atan2(dir[1],dir[0]);
    c.rotate(heading+Math.PI/4);
  }
  c.scale(scale*(1+squash*.66),height/size);
  const w=size*4/3;
  c.drawImage(a.canvas,-w/2,-w/2,w,w);
  if(a.id==='car'&&a.path===demo.car){
    // Axes of the two wheels in the verified 24-unit Lucide car.
    c.scale(size/24,size/24);c.translate(-12,-12);
    const panel=p.dark?a.color:p.ink;
    polygon(c,[[5.3,8.7],[8.5,8.7],[8.5,10.94],[4.4,10.94]],panel);
    polygon(c,[[9.35,8.7],[11.9,8.7],[14.2,10.94],[9.35,10.94]],panel);
    line(c,10,12.1,11.2,12.1,.42,panel);
    disc(c,20.4,13.6,.62,p.paper);
    for(const cx of [7,17]){
      const turn=(Math.abs(x-a.from[0])+s.p*1420)/(size/12);
      disc(c,cx,17,1.26,p.paper);
      for(let i=0;i<3;i++){
        const j=turn+i*TAU/3;
        line(c,cx,17,cx+1.16*Math.cos(j),17+1.16*Math.sin(j),.38,p.ink);
      }
      disc(c,cx,17,.46,panel);
    }
  }
  c.restore();
}
function shock(c,k,track,u,p){
  for(const {a,b,u:time,edge} of track.strikes){
    const dt=(u-time)*k.seconds;
    if(dt<0||dt>.5)continue;
    const q=dt/.5,r=Math.min(a.size,b.size)*(1-(1-q)**3)*.98;
    c.save();c.translate(...edge);
    const color=p.dark?a.color:p.sun;
    c.globalAlpha=1-q;
    c.beginPath();c.arc(0,0,r+.5,0,TAU);c.strokeStyle=color;c.lineWidth=6*(1-q);c.stroke();
    glow(c,0,0,a.size*.61,color,.75*(1-q));
    for(let i=0;i<15;i++){
      const angle=TAU*(i+k.random(270+i)*.58)/15;
      const x=Math.cos(angle),y=Math.sin(angle),r0=r*(.7+.6*k.random(100+i));
      line(c,x*r0,y*r0,x*(r0+32),y*(r0+32),3+i%5,i%2?color:p.paper);
    }
    c.restore();
  }
}
// Choose a *single* label anchor across the entire shot. Label placement may
// follow the actor but cannot jump between sides on consecutive video frames.
function captionLayer(c,track,k,p){
  const {width:W,height:H}=k,{items}=track;
  const chosen=[];
  if(!items.some(a=>a.label))return ()=>{};
  const samples=Array.from({length:41},(_,j)=>track.sample(j/40));
  const occupied=samples.map(states=>states.map((s,i)=>[s.x,s.y,items[i].r,items[i].r]));
  const overlap=([x,y,w,h],[x2,y2,w2,h2])=>Math.max(0,w+w2-Math.abs(x-x2))*Math.max(0,h+h2-Math.abs(y-y2));
  for(const a of items){
    if(!a.label)continue;
    let fs=clamp(a.size*.222,37,54);
    const set=()=>{c.font='800 '+fs+'px '+textFont;return c.measureText(a.label).width};
    fs*=Math.min(1,Math.min(W*.36,360)/set());
    const w=set()*.5+10,h=fs*.67;
    const candidates=[[0,1],[0,-1],[1,0],[-1,0]].map(([dx,dy],order)=>{
      const position=state=>{
        const {x,y}=state[a.i];
        return [clamp(x+dx*(a.r+w+15),w+30,W-w-30),clamp(y+dy*(a.r+h+13),h+32,H-h-32),w,h];
      };
      const penalties=samples.map((state,i)=>occupied[i].reduce((n,box)=>n+overlap(position(state),box),0));
      const score=penalties.reduce((a,b)=>a+b)+Math.max(...penalties)*4+order*240;
      return {position,score};
    });
    const {position}=candidates.sort((a,b)=>a.score-b.score)[0];
    samples.forEach((state,j)=>occupied[j].push(position(state)));
    chosen.push({a,fs,position});
  }
  return states=>{
    c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';
    for(const {a,fs,position} of chosen){
      const [x,y]=position(states);
      c.font='800 '+fs+'px '+textFont;
      c.lineWidth=fs*.20;c.strokeStyle=p.ink;c.strokeText(a.label,x,y);
      c.fillStyle=p.paper;c.fillText(a.label,x,y);
    }
  };
}

export default function build(k){
  const {scene,T,width:W,height:H,prompt,seconds,E,spring}=k;
  const plan=unpack(prompt,seconds),p=palettes[plan.look];
  const track=timeline(plan.actors,W,H,E,spring,seconds),items=track.items;
  for(const a of items){
    const d=plan.paths[a.id]||demo[a.id];
    if(!d&&a.id!=='dot')fail('请在 spec.paths 注入 '+a.id+' 的真实图库路径');
    a.path=d;
    if(a.id==='dot'){
      a.glyph=d?new Path2D(d):new Path2D();
      if(!d)a.glyph.arc(12,12,1,0,TAU);
      a.color=colors[a.color]||(p.dark?'#74dcff':p.accent[a.i%p.accent.length]);
    }else Object.assign(a,icon(a,d,p,plan.look));
  }
  const canvas=surface(W,H),c=canvas.getContext('2d',{alpha:false});
  const tex=new T.CanvasTexture(canvas);
  tex.colorSpace=T.SRGBColorSpace;tex.generateMipmaps=false;tex.minFilter=T.LinearFilter;
  scene.background=tex;
  const constellation=items.some(a=>a.id==='dot')&&plan.links.length>0;
  const cityNet=constellation&&plan.world==='city'&&p.dark;
  const art=cityNet?cityLights(k):background(k,plan,p),captions=captionLayer(c,track,k,p);
  const pat=c.createPattern(overlay(k,plan.look),'repeat');
  c.lineCap=c.lineJoin='round';
  return ({t,u})=>{
    const states=track.sample(u);
    art(c,t,u);
    const edges=networkCurves(plan.links,items,states,u,seconds,Math.min(W,H)/100);
    for(const edge of edges)signal(c,edge,items,p,t);
    const ring=new Map();
    for(const edge of edges){
      const hit=Math.max(0,t-edge.arrival);
      const flash=t<edge.arrival?0:Math.exp(-hit*4);
      ring.set(edge.j,Math.max(ring.get(edge.j)||0,flash));
    }
    for(const a of items){
      const s=states[a.i];
      if(a.link!==undefined)stream(c,a,s,items[a.link],states[a.link],p,t,seconds);
      if(a.id==='dot')continue;
      weather(c,a,s,k,p,t);
      if(a.motion==='bounce'||a.motion==='jump'||plan.world==='city'&&a.y>62){
        disc(c,s.x,s.y+a.size*.35+s.lift,a.size*.44,alpha(p.ink,.44/(1+Math.abs(s.lift)*.005)),a.size*.044);
      }
      trails(c,a,s,a.i,u,k,track,p);
    }
    for(const a of items){
      if(a.id==='dot'){
        const s=states[a.i];
        // Multiple co-located points initially read as one emitter.
        if(items.some(b=>b.id==='dot'&&b.i<a.i&&Math.hypot(states[b.i].x-s.x,states[b.i].y-s.y)<.75*a.r))continue;
        beacon(c,a,s,p,t,ring.get(a.i)||0,Math.min(W,H)/100);
      }else character(c,a,states[a.i],k,p,t);
    }
    shock(c,k,track,u,p);
    if(!cityNet)rect(c,0,0,W,H,pat);
    captions(states);
    tex.needsUpdate=true;
  };
}

// Network actors carry the positions. Links neither create new nodes nor
// lengthen the motion interval. After arrival only energy travels on the path.
export function networkCurves(links,items,states,u,seconds,unit){
  const edges=[];
  for(const [n,[i,j]] of links.entries()){
    const a=items[i],b=items[j],from=states[i],to=states[j];
    const dx=to.x-from.x,dy=to.y-from.y,d=Math.hypot(dx,dy);
    if(d<=a.r+b.r+.1*unit)continue;
    const begin=Math.min(a.start,b.start)*seconds*.01;
    const span=(Math.max(a.end,b.end)-Math.min(a.start,b.start))*seconds*.01;
    const grow=Math.min(1.26,span*.82),lag=grow*.22*n/Math.max(1,links.length-1);
    const step=clamp((u*seconds-begin-lag)/(grow*.78));
    if(step<=0)continue;
    const progress=step*step*(3-2*step);
    const bend=Math.min(4.2*unit,.104*d)*(i<j?1:-1);
    const cx=(from.x+to.x)*.5-bend*dy/d,cy=(from.y+to.y)*.5+bend*dx/d;
    const project=r=>{
      const v=mix(a.r/d,1-b.r/d,r),q=1-v;
      return [q*q*from.x+2*v*q*cx+v*v*to.x,q*q*from.y+2*v*q*cy+v*v*to.y];
    };
    const [x,y]=project(0),[X,Y]=project(progress);
    // Exact sub-curve through the moving endpoints (quadratic de Casteljau).
    const [mx,my]=project(.5*progress);
    edges.push({i,j,n,unit,progress,project,x,y,X,Y,cx:2*mx-(x+X)*.5,cy:2*my-(y+Y)*.5,
      arrival:begin+lag+grow*.78});
  }
  return edges;
}

function signal(c,e,items,p,t){
  const {x,y,cx,cy,X,Y,unit,progress,project}=e;
  const a=items[e.i],b=items[e.j];
  const thin=Math.max(.82,unit*.214);
  c.save();
  c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(cx,cy,X,Y);
  const ink=c.createLinearGradient(x,y,X,Y);
  ink.addColorStop(0,alpha(a.color,p.dark?.70:.88));
  ink.addColorStop(1,alpha(b.color,p.dark?.93:.97));
  c.lineWidth=thin*(p.dark?3.1:2.7);c.strokeStyle=alpha(p.dark?a.color:p.paper,p.dark?.13:.91);c.stroke();
  c.lineWidth=thin;c.strokeStyle=p.dark?ink:alpha(p.ink,.82);c.stroke();
  const moving=progress<1;
  const phase=moving?progress:wrap((t-e.arrival)/2.75-e.n*.128,1);
  const strength=moving?1:Math.sin(Math.PI*phase)**2;
  const at=project(phase);
  if(strength>.018){
    const tail=project(Math.max(0,phase-.18));
    const streak=c.createLinearGradient(...tail,...at);
    const color=p.dark?'#d8ffff':b.color;
    streak.addColorStop(0,alpha(color,0));streak.addColorStop(1,alpha(color,strength));
    c.beginPath();c.moveTo(...tail);
    for(let n=1;n<=10;n++)c.lineTo(...project(mix(Math.max(0,phase-.18),phase,n*.1)));
    c.lineWidth=thin*1.55;c.strokeStyle=streak;c.stroke();
    if(p.dark)glow(c,...at,unit*1.95,a.color,.68*strength);
    disc(c,...at,thin*1.49,alpha(color,strength));
  }
  c.restore();
}

function beacon(c,a,s,p,t,flash,unit){
  const {x,y}=s,r=a.r,base=a.color;
  const pulse=.5+.5*Math.sin(2.94*t+a.i*.63);
  const aperture=Math.max(a.size*.5,2*r);
  if(p.dark){
    glow(c,x,y,aperture*2.55,base,.12+pulse*.042+flash*.075);
    glow(c,x,y,r*2.55,base,.64+.17*pulse);
  }else disc(c,x,y,r*1.47,p.paper);
  c.beginPath();c.arc(x,y,aperture*(1+.035*pulse),0,TAU);
  c.lineWidth=Math.max(.6,unit*.1);c.strokeStyle=alpha(p.dark?base:p.ink,.24+.16*flash);c.stroke();
  if(flash>.02){
    c.beginPath();c.arc(x,y,r*(1.5+4*(1-flash)),0,TAU);
    c.lineWidth=unit*.19;c.strokeStyle=alpha(p.dark?p.paper:base,flash*.74);c.stroke();
  }
  c.save();c.translate(x,y);c.scale(r,r);c.translate(-12,-12);
  c.fillStyle=base;c.fill(a.glyph);
  c.lineWidth=.15;c.strokeStyle=p.dark?'#cfffff':p.ink;c.stroke(a.glyph);c.restore();
  if(p.dark){
    disc(c,x,y,r*(.57+.14*pulse),'#fafefe');
    line(c,x-r*2.55,y,x+r*2.55,y,Math.max(.54,.078*unit),alpha('#b4f5ff',.53+.26*flash));
  }else disc(c,x-.21*r,y-.23*r,.25*r,p.paper);
}

// The city stays below the graph. Window bands respond to the expanding
// network without adding false edges, extra text or numbered data.
function cityLights(k){
  const {width:w,height:h,random}=k;
  const unit=Math.min(w,h)/100;
  const tiles=[];
  for(let layer=0;layer<3;layer++){
    let x=-9*unit;
    for(let i=0;x<w+12*unit;i++){
      const n=30000+layer*13000+i*211;
      const width=(1.1+2.45*random(n))*(1+layer*.49)*unit;
      const height=h*(.061+Math.pow(random(n+1),1.78)*.14)*(1-.184*layer);
      const windows=[];
      const pitchX=unit*(.38+layer*.14),pitchY=unit*(.73+layer*.135);
      for(let j=0;j<height/pitchY-1;j++)for(let l=0;l<width/pitchX-1;l++){
        const z=random(n+7+j*13+l);
        if(z>.56)windows.push([(l+.44)*pitchX,(j+.8)*pitchY,.58*pitchX,.29*pitchY,z]);
      }
      tiles.push({x,width,height,windows,layer,n});
      x+=width+unit*(.11+random(n+2)*.41);
    }
  }
  return (c,t,u)=>{
    const base=h*.895;
    rect(c,0,0,w,h,gradient(c,0,h,'#020913','#04172c','#092943','#1a5772','#020a14'));
    glow(c,.5*w,.52*h,Math.min(w,h)*.63,'#236294',.24);
    for(let i=0;i<90;i++){
      const a=i*7+10;
      const xi=random(a)*w,yi=random(a+1)*h*.82;
      const br=.25+.2*Math.cos(t*.84+random(a+2)*TAU);
      disc(c,xi,yi,unit*(.04+.084*random(a+3)),alpha('#bfdcff',br));
    }
    for(const tile of tiles){
      const {width,height,layer,windows,n}=tile;
      const x=tile.x-unit*u*(layer+.6)*2.15;
      if(x>w||x+width<0)continue;
      const y=base-height;
      const wall=['#13405a','#092338','#051324'][layer];
      rect(c,x,y,width,height,wall);
      rect(c,x+width*.73,y,.27*width,height,alpha('#021122',.39));
      if(random(n+4)>.72)rect(c,x+width*.26,y-.5*unit,width*.48,.51*unit,wall);
      if(random(n+6)>.86){
        line(c,x+width*.51,y,x+width*.51,y-unit*2,.106*unit,wall);
        disc(c,x+width*.51,y-unit*2,unit*.105,alpha('#ffb892',.7));
      }
      const local=clamp((t-.52-Math.abs(x/w-.5)*6)/1.9);
      const gain=.16+.84*local*local*(3-2*local);
      for(const [dx,dy,ww,hh,z] of windows){
        const shine=(.6+.27*Math.cos(t*.81+n+z*7))*gain*z;
        rect(c,x+dx,y+dy,ww,hh,alpha(z>.92?'#fad79c':'#86dfff',shine));
      }
      const length=height*(.23+.45*random(n+3));
      for(let i=0;i<8;i++){
        const v=random(n+21+i)*length;
        const dx=x+width*(.5+.11*Math.cos(v+t*1.5));
        rect(c,dx,base+v,.33*width,.09*unit,alpha('#82e3ff',.21*gain*(1-v/length)));
      }
    }
    line(c,0,base,w,base,unit*.11,'#658da688');
    const vignette=c.createRadialGradient(.5*w,.51*h,unit*24,.5*w,.51*h,.65*Math.max(w,h));
    vignette.addColorStop(0,'#01071300');vignette.addColorStop(1,'#01050fad');
    rect(c,0,0,w,h,vignette);
  };
}
