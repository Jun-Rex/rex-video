// Dive into a character. Parts ported from Jun-Rex/rex-vfx at b9b2e0f
// skills/dive-into-a-word/source/src, MIT (c) 2026 Rex. See README.md.
const cues={pixel:.26,dive:.36,copper:.48,gate:.62,locks:[.67,.724,.778],hold:.83};
export function describe(prompt=''){
  const q=prompt.trim();
  const quote=[...q.matchAll(/[「『“‘"'《【]([^「」『』“”‘’"'《》【】]+)[」』”’"'》】]/gu)];
  const bare=q.replace(/(?:钻进|钻入|穿过|穿入|输入|聚焦)(?:一个|这个)?(?:汉字|字符|字)(?=$|[的，。！？、\s])/gu,' ');
  const char=quote.length===1 ? quote[0][1] :
    q.length===1?q:
    bare.match(/(?:汉字|字符)([\p{Script=Han}])(?:这个字|字|的|，|。|、|！|\s|$)/u)?.[1] ??
    bare.match(/(?:汉字|字符|中文|换成|换为|钻进|钻入|穿过|穿入|聚焦|输入)(?:一个|这个)?([\p{Script=Han}])(?:这个字|字|的|，|。|、|！|\s|$)/u)?.[1] ??
    bare.match(/^([\p{Script=Han}])(?:字|的UTF-?8)/iu)?.[1];
  const bytes=char&&Array.from(new TextEncoder().encode(char));
  if(quote.length>1||!/^\p{Script=Han}$/u.test(char||'')||bytes.length!==3)
    throw new RangeError('请用引号标出一个 UTF-8 编码占三字节的汉字，例如 钻进「你」字。');
  const groups=bytes.map(b=>b.toString(2).padStart(8,'0'));
  return {char,codePoint:'U+'+char.codePointAt(0).toString(16).toUpperCase(),bytes,
    hex:bytes.map(b=>b.toString(16).toUpperCase().padStart(2,'0')),
    bits:groups.join(''),groups,cues};
}
export const style={lighting:'studio-3pt',envIntensity:.45,intensityScale:.57,target:[0,0,-9],radius:25,shadows:false};
const {sin,cos,PI,exp,sqrt,max,min,hypot,atan2,floor,pow}=Math;
const TAU=2*PI,sat=x=>min(1,max(0,x)),mix=(a,b,x)=>a+(b-a)*x;
function smooth(a,b,t){const u=sat((t-a)/(b-a));return u*u*(3-2*u)}
function ease(a,b,t){const u=sat((t-a)/(b-a));return u*u*u*(10+u*(-15+u*6))}
function canvas(w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  return c.getContext('2d',{willReadFrequently:true});
}
// mkui.py: 320x180 at 8x, 72-pixel em. Drop input controls for a clean macro.
function raster(ch){
  const g=canvas(2560,1440);
  g.font='700 576px "PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif';
  const b=g.measureText(ch);
  g.fillStyle='white';
  g.fillText(ch,1280+(b.actualBoundingBoxLeft-b.actualBoundingBoxRight)/2,720+(b.actualBoundingBoxAscent-b.actualBoundingBoxDescent)/2);
  const data=g.getImageData(0,0,2560,1440).data,out=new Uint8Array(320*180);
  for(let y=36;y<144;++y)for(let x=106;x<214;++x){
    let v=0;
    for(let j=0;j<8;j++)for(let i=0;i<8;i++)v+=data[4*((y*8+j)*2560+x*8+i)+3];
    out[y*320+x]=Math.round(v/64);
  }
  return out;
}
// mkui.py::shift. Compare the left stroke of 你 with all integer translations.
export function shift(A,B){
  let err=Infinity,dx=0,dy=0,total=0;
  const table=[];
  for(let y=64;y<92;y++)for(let x=119;x<146;x++){
    const w=exp(-((x-128)**2+(y-82)**2)/98);
    table.push([y*320+x,w]);total+=w;
  }
  for(let j=-34;j<=34;j++)for(let i=-14;i<70;i++){
    let score=0;
    for(const [n,w] of table)score+=w*(A[n]-B[n+j*320+i])**2;
    score=score/(65025*total)+(i*i+j*j)*1e-6;
    if(score<err){err=score;dx=i;dy=j}
  }
  return {x:128+dx,y:82+dy,dx,dy:-dy,err};
}
// mkmesh.py::lamp. Stadium ends and cubic superellipsoid profile.
export function lampGeometry(T,m=12,steps=7){
  const hx=.090,hy=.335,hz=.115,cy=hy-hx,pos=[],norm=[],idx=[];
  const count=2*(m+1);
  for(let j=-1;j<=steps;j++){
    const d=cos(max(0,j)*PI/(2*steps)),z=j<0?-hz:hz*Math.cbrt(max(0,1-d**3));
    for(let k=0;k<count;k++){
      const high=k<=m,angle=high?k/m*PI:PI+(k-m-1)/m*PI,ax=cos(angle),ay=sin(angle);
      pos.push(ax*d*hx,(high?cy:-cy)+ay*d*hx,z);
      const a=ax*d*d/hx,b=ay*d*d/hx,c=j<=0?0:(z/hz)**2/hz,l=hypot(a,b,c);
      norm.push(a/l,b/l,c/l);
      if(j>=0){const i=j*count+k,n=j*count+(k+1)%count;idx.push(i,n,n+count,i,n+count,i+count)}
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
  geo.setIndex(idx);return geo;
}
// scenes.h::buildChip. Ten alternating metal layers with a scalloped central aperture.
export function layers(){
  let p=3.7,z=0;
  return Array.from({length:10},(_,k)=>{
    const q=p*.76;
    const layer={p,w:p*.50,t:p*.36,z,k};
    z-=(p+q)*.18+p*.40*1.8;p=q;
    return layer;
  });
}
export function inHole(x,y,k){
  return hypot(x*.8,y)*(1+.16*sin(atan2(y,x)*3+1+k*.5))<10*(1-.055*k);
}
export default function build({T,scene,renderer,camera,mesh,box,group,rig,width,height,random,prompt}){
  const info=describe(prompt),wide=width>height,aspect=width/height;
  const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),col=x=>new T.Color(x);
  const world=new T.Scene();
  world.background=col(0x071625);world.environment=scene.environment;world.environmentIntensity=.53;
  for(const c of [...scene.children])world.add(c);
  const root=group([0,0,0],world);
  const standard=(color,metalness=.75,roughness=.26)=>new T.MeshStandardMaterial({color,metalness,roughness});
  const basic=color=>new T.MeshBasicMaterial({color});
  const black=standard(0x101d2c,.7,.28),edge=standard(0x3c5366,.69,.31),silver=standard(0xcccfd1),gold=standard(0xffbc57),copper=standard(0xbb562b,.84,.24);
  const aqua=basic(col(0x3fe7ff).multiplyScalar(2.9)),amber=basic(col(0xffad40).multiplyScalar(2.15));

  const q=new T.Quaternion(),s=v(),m4=new T.Matrix4(),id=new T.Quaternion();
  const mark=new T.BoxGeometry();
  function pack(parent,geom,mat,items){
    if(!items.length)return;
    const set=new T.InstancedMesh(geom,mat,items.length);
    items.forEach(([x,y,z,w=1,h=1,d=1,rot=id,color],i)=>{
      set.setMatrixAt(i,m4.compose(v(x,y,z),rot,s.set(w,h,d)));
      if(color)set.setColorAt(i,color);
    });
    parent.add(set);return set;
  }
  function wire(parent,points,r,mat){
    return mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),points.length*2,r,8,false),mat,[0,0,0],parent);
  }
  function text(parent,str,size,x,y,z,color=0xe4f7ff,mono=true){
    const font='700 156px '+(mono?'"Menlo",monospace':'"PingFang SC","Noto Sans CJK SC",sans-serif');
    const g=canvas(16,16);g.font=font;
    const a=g.measureText(str),w=Math.ceil(a.actualBoundingBoxLeft+a.actualBoundingBoxRight)+32;
    g.canvas.width=w;g.canvas.height=204;g.font=font;
    g.fillStyle='white';g.fillText(str,16+a.actualBoundingBoxLeft,102+(a.actualBoundingBoxAscent-a.actualBoundingBoxDescent)/2);
    const map=new T.CanvasTexture(g.canvas);map.anisotropy=4;
    return mesh(new T.PlaneGeometry(w/156*size,204/156*size),new T.MeshBasicMaterial({map,color,transparent:true,depthWrite:false}),[x,y,z],parent);
  }
  function light(pos,c,intensity,decay=2){
    const l=new T.PointLight(c,intensity,0,decay);l.position.copy(pos);world.add(l);return l;
  }
  light(v(-5,5,-4),0x57c6ff,32);
  light(v(5,-2,-26),0xffb065,136);
  light(v(-14,3,-52),0xff8f51,160);
  light(v(8,15,-48),0x37ccff,330);
  const front=light(v(0,0,1),0xa8e9ff,2);
  light(v(1,-8,-56),0xffab71,75);
  const ref=raster('你'),mask=info.char==='你'?ref:raster(info.char),aperture=shift(ref,mask);
  const ox=aperture.x,oy=aperture.y;
  console.log('word-anchor',JSON.stringify(aperture));
  // A single field drives both low-frequency white strokes and the HDR RGB emitters.
  const tex=new T.DataTexture(mask,320,180,T.RedFormat,T.UnsignedByteType);
  tex.needsUpdate=true;tex.minFilter=T.NearestFilter;tex.magFilter=T.NearestFilter;
  const screen=group([0,0,0],root);
  const colorMask=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{mask:{value:tex},anchor:{value:new T.Vector2(ox,oy)},zoom:{value:0},time:{value:0}},
    vertexShader:'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`
    varying vec2 p;uniform sampler2D mask;uniform float zoom,time;uniform vec2 anchor;
    void main(){
      vec2 g=anchor+vec2(p.x,-p.y),b=floor(g+.5),f=g-b;
      float v=texture2D(mask,(b+.5)/vec2(320.,180.)).r;
      float rim=1.-smoothstep(.28,.48,max(abs(f.x),abs(f.y)));
      float cut=1.-smoothstep(5.,7.,max(abs(round(p.x)),abs(round(p.y))));
      float glow=pow(v,2.)*(1.15+.19*sin(.12*g.y+time*3.));
      float center=length((g-vec2(160.,90.))/vec2(58.,68.));
      vec3 lamp=mix(vec3(.66,.91,1.),vec3(.95,.99,1.),rim);
      vec3 substrate=vec3(.003,.013,.03)+vec3(.005,.034,.068)*exp(-center*center);
      vec3 c=substrate*(.6+.4*rim)+lamp*glow*(.55+.45*rim);
      vec3 phosphor=vec3(1.,.022,.012)*exp(-pow(abs((f.x+.285)/.109),4.))
                   +vec3(.03,1.,.07)*exp(-pow(abs(f.x/.109),4.))
                   +vec3(.02,.085,1.)*exp(-pow(abs((f.x-.285)/.109),4.));
      vec3 recess=substrate*(.68+.33*rim)+phosphor*(.012+2.62*v*v)*(1.-smoothstep(.248,.34,abs(f.y)));
      c=mix(c,recess,smoothstep(.08,.76,zoom));
      float scan=.047*exp(-pow(abs((g.x+.29*g.y-105.-41.*time)/18.),2.));
      c+=vec3(.33,.61,.90)*scan*(1.-zoom);
      gl_FragColor=vec4(c,1.-cut*smoothstep(.51,1.,zoom));
    }`});
  mesh(new T.PlaneGeometry(480,480),colorMask,[0,0,.153],screen).renderOrder=-1;
  const gate=group([0,0,0],screen),outside=group([0,0,0],screen);
  const emitter=new T.MeshStandardMaterial({metalness:.22,roughness:.23,color:0x192e42});
  emitter.onBeforeCompile=program=>{
    program.fragmentShader=program.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb;');
  };
  const domes=lampGeometry(T);
  const quadrants=Array.from({length:4},()=>group([0,0,0],gate));
  const rgb=[col(0xff2823),col(0x23ff56),col(0x225eff)];
  const pitch=[-.285,0,.285];
  for(let n=-1;n<4;n++){
    const g=n===-1?outside:quadrants[n],bulbs=[],walls=[],pads=[],pins=[];
    for(let j=-7;j<=7;j++)for(let i=-7;i<=7;i++){
      const slot=max(Math.abs(i),Math.abs(j))>3?-1:(i>=0?1:0)+2*(j>=0?1:0);
      if(n!==slot)continue;
      const l=(mask[(oy-j)*320+ox+i]/255)**2;
      walls.push([i,j,-.29,.996,.996,.28],[i,j+.471,-.059,1,.056,.18],[i+.474,j,-.059,.048,.89,.18]);
      for(let k=0;k<3;k++){
        const x=i+pitch[k];
        bulbs.push([x,j,0,1,1,1,id,rgb[k].clone().multiplyScalar(.014+3.4*l)]);
        for(const side of [-1,1])pads.push([x,j+side*.259,-.12,.19,.052,.037]);
        pins.push([x-.132,j,-.115,.026,.88,.022],[x+.003,j+.367,-.088,.13,.042,.03]);
      }
    }
    pack(g,mark,black,walls);pack(g,mark,silver,pads);pack(g,mark,gold,pins);pack(g,domes,emitter,bulbs);
  }
  const start=v(160-ox,oy-90,0);
  const ornament=group(start.toArray(),screen);
  const corner=[];
  for(const sx of [-1,1])for(const sy of [-1,1]){
    corner.push([sx*39,sy*43,.21,7.3,.33,.09],[sx*42.5,sy*39.5,.21,.33,7.3,.09]);
  }
  pack(ornament,mark,aqua,corner);
  const unicode=text(ornament,info.codePoint,wide?6.9:6.2,wide?64:0,wide?34:-53,.22,0x62d9ff);
  // Copper descent: DP axis and wire from deep.h, remapped to the new origin.
  function dp(u,r,theta){
    const z=36-29*u;
    const o=v(7.5*u,-9.5*u,-1+(z-36)*.74);
    const a=v(-9.5,-7.5,0).normalize();
    const b=v(7.5,-9.5,-21.46).normalize().cross(a);
    const angle=2.5+1.5*u+.22*sin(u*7)+theta;
    return o.addScaledVector(a,cos(angle)*(r+.16*sin(9*u+1))).addScaledVector(b,sin(angle)*(r+.16*sin(9*u+1)));
  }
  const channel=group([0,0,0],root);
  for(let i=0;i<17;i++){
    const r=i===0?1.87:2.52+random(i+124)*2.3;
    const path=Array.from({length:65},(_,k)=>dp(k/64,r,TAU*i/17));
    wire(channel,path,i===0?.24:.08+.16*random(i*2),i%5?copper:gold);
    if(i%2===0)wire(channel,Array.from({length:65},(_,k)=>dp(k/64,r-.24,TAU*i/17+.05)),.029,i%4?aqua:amber);
  }
  const collar=[],vias=[];
  for(let i=0;i<18;i++){
    const u=i/18+.01,c=dp(u,-.16*sin(9*u+1),0);
    const rot=new T.Quaternion().setFromUnitVectors(v(0,0,1),v(7.5,-9.5,-21.46).normalize());
    for(let j=0;j<32;j++){
      const a=TAU*j/32,p=v(4.9*cos(a),4.9*sin(a),0).applyQuaternion(rot).add(c);
      const qt=rot.clone().multiply(new T.Quaternion().setFromAxisAngle(v(0,0,1),a));
      collar.push([...p.toArray(),.52+random(i*41+j),.74,.91,qt]);
      if((j+i)%3===0)vias.push([...p.toArray(),.59,.13,.94,qt]);
    }
  }
  pack(channel,mark,edge,collar);pack(channel,mark,gold,vias);
  const bridge=group([7.5,-9.5,-23.4],root);
  const metals=[[],[],[],[]],studs=[];
  const ly=layers(),zScale=1.64;
  let seq=601;
  const rnd=()=>random(seq++);
  for(const {p,w,t,z,k} of ly){
    const horiz=k%2===0;
    const maxN=floor(22/p);
    for(let row=-maxN;row<=maxN;row++){
      const line=(row+.5)*p;
      let head=null;
      for(let i=-22;i<=22+p*.27;i+=.25*p){
        const x=horiz?i:line,y=horiz?line:i;
        const voided=inHole(x,y,k)||i>=22;
        if(!voided&&head===null)head=i;
        if(!voided||head===null)continue;
        const mid=(head+i)/2,len=i-head;head=null;
        if(len<w*1.8||rnd()<.05)continue;
        const loc=horiz?[mid,line,z*zScale]:[line,mid,z*zScale];
        const mat=rnd()<.09?3:rnd()<.23?2:rnd()<.16?1:0;
        metals[mat].push([...loc,horiz?len:w,horiz?w:len,t]);
        if(k<9){
          const next=ly[k+1];
          const h=(z-next.z)*zScale;
          for(let s=mid-len*.5+w;s<mid+len*.5-w;s+=next.p){
            if(rnd()>.35)continue;
            const x=horiz?s:line,y=horiz?line:s;
            if(inHole(x,y,k+1))continue;
            const d=w*.33;
            studs.push([x,y,z*zScale-h/2,d,h,d,q.clone().setFromAxisAngle(v(1,0,0),PI/2)]);
          }
        }
      }
    }
  }
  metals.forEach((items,i)=>pack(bridge,mark,[copper,gold,silver,aqua][i],items));
  pack(bridge,new T.CylinderGeometry(1,1,1,10),gold,studs);
  // Board and package. Horizontal displays get three side-by-side byte banks.
  const chip=group([7.5,-9.5,-72],root),pw=wide?27:14.18,ph=wide?10.8:18.6;
  const maskGreen=standard(0x092b31,.3,.42);
  const pkg=group([0,0,0],chip);
  box([124,124,1.3],maskGreen,[0,0,-1.93],chip);
  box([pw+.28,ph+.28,1.05],black,[0,0,-.68],pkg,.3);
  box([pw,ph,.22],gold,[0,0,-.077],pkg,.1);
  box([pw-.23,ph-.23,.182],edge,[0,0,.048],pkg,.078);
  box([pw-.43,ph-.43,.144],black,[0,0,.119],pkg,.063);
  const traces=[],luminous=[],joints=[],pads=[],blocks=[],capacitors=[],pins2=[];
  // board.h::bdPin gull-wing pin profile. Shape each contact along its axis.
  const addSeg=(set,start,end,w,h)=>{
    const d=end.clone().sub(start),len=d.length();
    set.push([...start.clone().lerp(end,.5).toArray(),len+.016,w,h,new T.Quaternion().setFromUnitVectors(v(1,0,0),d.normalize())]);
  };
  for(let side=0;side<4;side++){
    const ax=side%2===0?pw:ph,ay=side%2===0?ph:pw,sign=side<2?1:-1;
    const dir=side%2===0?v(0,sign,0):v(sign,0,0);
    const axis=side%2===0?v(1,0,0):v(0,1,0);
    const n=floor((ax-1.1)/.44);
    for(let i=0;i<n;i++){
      const a=(i-(n-1)/2)*.44;
      const at=(b,d,y=a)=>axis.clone().multiplyScalar(y).addScaledVector(dir,ay/2+b).add(v(0,0,d));
      const p=at(.055,-.51),q1=at(.53,-.51),q2=at(.92,-1.09),q3=at(1.8,-1.09);
      addSeg(pins2,p,q1,.22,.105);addSeg(pins2,q1,q2,.22,.105);addSeg(pins2,q2,q3,.22,.105);
      addSeg(pads,at(.83,-1.19),at(1.93,-1.19),.34,.096);
      const lane=at(2.2+rnd()*1.3,-1.25),turn=at(4.5,-1.25,a*1.34);
      const edge=at(7.6+9*rnd(),-1.25,a*1.34);
      const into=info.bits[i%24]==='1'&&i%3?luminous:traces;
      addSeg(into,q3,lane,.083,.033);addSeg(into,lane,turn,.083,.033);addSeg(into,turn,edge,.083,.033);
      joints.push([...edge.toArray(),.22,.22,.217]);
    }
  }
  for(let i=0;i<1250;i++){
    const x=(rnd()-.5)*62,y=(rnd()-.5)*62;
    if(Math.abs(x)<pw/2+3&&Math.abs(y)<ph/2+3)continue;
    const r=.17+.24*rnd(),h=.13+.26*rnd();
    blocks.push([x,y,-1.2+h*.5,r*2.4,r,h]);
    for(const t of [-1,1])capacitors.push([x+t*r*.98,y,-1.2+h*.5,r*.35,r+.016,h+.05]);
  }
  pack(chip,mark,copper,traces);pack(chip,mark,basic(0x4ba9c6),luminous);
  pack(chip,mark,silver,pins2);pack(chip,mark,gold,pads);pack(chip,mark,edge,blocks);pack(chip,mark,silver,capacitors);
  pack(chip,new T.TorusGeometry(.36,.126,6,9),gold,joints);
  const panel=group([0,0,.24],pkg);
  const title=group([0,wide?2.82:5.73,0],panel);
  text(title,info.char,wide?3.56:3.88,wide?-3.46:-2.7,0,.03,0xebfcff,false);
  box([.035,2.23,.041],gold,[wide?-.73:-.13,0,.025],title);
  text(title,'UTF-8',wide?1.75:1.52,wide?2.94:2.64,.02,.03,0x98edff);
  const cells=[],banks=[];
  const offMat=standard(0x203143,.46,.36),onMat=standard(0x105362,.37,.29);
  onMat.emissive.setHex(0x04363e);
  const zero=0xafc4d6,one=0xf3ffff;
  for(let row=0;row<3;row++){
    const t0=cues.locks[row],t1=cues.locks[row+1]||cues.hold;
    const bank=group([wide?(row-1)*8.33:0,wide?-1.38:1.19-row*3.41,0],panel);
    const hx=text(bank,info.hex[row],wide?1.84:1.71,wide?0:-4.8,wide?.99:0,.1,0xffbd66);
    const lights=[];
    banks.push({bank,t0,t1,hx,lights});
    for(let j=0;j<8;j++){
      const i=row*8+j,bit=Number(info.bits[i]),pitch=wide?.93:1.105;
      const x=wide?(j-3.5)*pitch:(j-3.5)*pitch+1.44,y=wide?-1.24:0;
      const slot=group([x,y,0],bank),key=group([0,0,0],slot);
      const fired=t0+(t1-t0)*(.104+.09*j);
      box([pitch*.944,1.81,.21],standard(0x070d14,.49,.34),[0,0,.061],slot,.086);
      box([pitch*.845,1.61,.27],bit?onMat:offMat,[0,0,.24],key,.105);
      const digit=text(key,String(bit),wide?1.13:1.26,0,.074,.389,bit?one:zero);
      const line=box([pitch*.48,.051,.033],bit?aqua:edge,[0,-.59,.39],key,.01);
      cells.push({key,digit,line,fired,bit,i});
      const pinX=wide?x*1.017:x+.02;
      lights.push(box([.05,.12,.06],bit?aqua:black,[pinX,y+.999,.05],bank));
    }
  }
  // Render through a small HDR bloom pass; keep encoded digits hard-edged.
  const rt=new T.WebGLRenderTarget(width,height,{type:T.HalfFloatType,samples:2});
  const pass=new T.ShaderMaterial({
    uniforms:{picture:{value:rt.texture},px:{value:new T.Vector2(1/width,1/height)},glow:{value:.21},exposure:{value:1},clock:{value:0}},
    depthTest:false,depthWrite:false,
    vertexShader:'varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      varying vec2 p; uniform sampler2D picture;uniform vec2 px;uniform float glow,clock,exposure;
      vec3 light(vec2 offset){return max(texture2D(picture,p+offset*px).rgb-.78,0.);}
      void main(){
        vec3 c=texture2D(picture,p).rgb,blur=vec3(0.);
        for(int i=0;i<22;i++){
          float q=float(i),a=q*2.39996; vec2 d=vec2(cos(a),sin(a))*(.42+q*q*.066);
          blur+=light(d);
        }
        c+=glow*blur/22.;
        c*=exposure;
        c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
        c*=1.-.24*smoothstep(.20,.77,length(p-.5));
        c+=.00067*(fract(sin(dot(gl_FragCoord.xy+clock,vec2(11.43,89.37)))*1831.71)-.5);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`});
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),pass);quad.frustumCulled=false;scene.add(quad);
  // Traverse in world space. Lens normal always looks towards decreasing Z.
  const fov=wide?47:2*Math.atan(Math.tan(47*PI/360)/aspect)*180/PI;
  function pose(u){
    const d0=145;
    const approach=smooth(.056,.255,u),door=smooth(.28,.36,u);
    const depth=(d0-9*u)*pow(3.63/(d0-9*u),pow(approach,1.64));
    const macro=1-smooth(.116,.221,u);
    const tx=(start.x+(wide?9:0))*macro,ty=(start.y-(wide?6:1))*macro;
    let xyz=v(tx+4.8*macro-.78*(1-macro),ty-5.3*macro-1.12*(1-macro),depth*(1-door)),look=v(tx,ty,.0);
    let roll=mix(.014,-.225,1-macro)*(1-door);
    if(u>.28){
      const s=smooth(.28,.36,u);
      xyz.x*=1-s;xyz.y*=1-s;
      look=v(0,0,-.2-s*.8);
    }
    if(u>=.36){
      const f=sat((u-.36)/.135),p=f*f*(1.66-.66*f);
      const twist=sin(f*PI);
      xyz=v(7.5*p,-9.5*p,-22.46*p);
      const tilt=smooth(.36,.39,u);
      look=v(7.5*min(1,p+.128*tilt),-9.5*min(1,p+.128*tilt),xyz.z-3.6);
      roll=.74*twist;
      if(u>.495){
        const l=sat((u-.495)/.138);
        const fall=l+l*l-l*l*l;
        xyz=v(7.5+1.64*sin(PI*l),-9.5-.61*sin(PI*l),-22.46-27.85*fall);
        look=v(7.5,-9.5,xyz.z-15);
        roll=-.38*sin(PI*l);
      }
      if(u>.633){
        const d=smooth(.633,.91,u);
        xyz=v(7.5,-9.5,-50.31-d*.84);
        look=v(7.5,-9.5-(wide?.56:.87)*d,-72);
      }
    }
    return {xyz,look,roll};
  }
  return ({t,u})=>{
    const {xyz,look,roll}=pose(u);
    camera.clearViewOffset();camera.fov=fov;camera.zoom=1;camera.near=.023;camera.far=400;
    camera.aspect=aspect;camera.position.copy(xyz);camera.up.set(0,1,0);camera.lookAt(look);camera.rotateZ(roll);camera.updateProjectionMatrix();camera.updateMatrixWorld();
    front.position.copy(xyz);front.position.z-=.21;front.intensity=.45+4.4*smooth(.37,.46,u)+12.1*smooth(.6,.7,u);
    if(u>.645)front.position.x+=3*smooth(.645,.8,u);
    screen.visible=u<.367;unicode.material.opacity=1-smooth(.075,.11,u);
    colorMask.uniforms.zoom.value=smooth(.113,.235,u);colorMask.uniforms.time.value=t;
    const retract=ease(.296,.358,u);
    quadrants.forEach((g,i)=>g.position.set((i%2?1:-1)*retract*6.16,(i>1?1:-1)*retract*6.16,-retract*.4));
    channel.visible=u>.28&&u<.52;bridge.visible=u>.283&&u<.641;chip.visible=u>.32;
    for(const {bank,t0,t1,hx,lights} of banks){
      const r=ease(t0-.04,t0,u);
      bank.position.z=mix(-1.52,0,r);
      hx.material.opacity=smooth(t0+.009,t1,u);
      lights.forEach((p,i)=>p.visible=u>t0+(t1-t0)*(.104+.09*i));
    }
    for(const {key,digit,line,fired} of cells){
      const b=smooth(fired-.017,fired,u),age=max(0,u-fired);
      key.position.z=-.33*(1-b)+.07*exp(-age*95)*sin(230*age);
      digit.material.opacity=b;line.visible=b>.85;
    }
    pass.uniforms.exposure.value=1-.53*smooth(.29,.383,u)+.36*smooth(.59,.67,u);
    pass.uniforms.clock.value=t;pass.uniforms.glow.value=.22+.16*sin(.5*PI*smooth(.28,.41,u))*(1-smooth(.51,.67,u));
    renderer.setRenderTarget(rt);renderer.render(world,camera);renderer.setRenderTarget(null);
  };
}
