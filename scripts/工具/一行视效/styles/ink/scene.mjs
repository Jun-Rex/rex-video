/*
Adapted stroke, blob, mountain and boat01 from https://github.com/LingDong-/shan-shui-inf
index.html @ 9f754d2b2e73495db7883d4d4055a7b0903b0454
MIT License

Copyright (c) 2018 Lingdong Huang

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

// Vertices and projections are in world space. The opaque render targets hold
// straight pigment RGB. The final pass adds edge bleed and fibrous paper.
export const style = {lighting:false, shadows:false, background:'#f5f0e3'};
export function describe(prompt='') {
  const m=prompt.match(/(\d+|[一二两三四五六七八九十])\s*(?:只|羽|行)\s*(?:飞鸟|鸟|大雁|鸿雁|雁|归雁)/);
  const count=m ? Number(m[1]) || '零一二三四五六七八九十'.indexOf(m[1].replace('两','二')) : 5;
  return {
    sky:/冷月|月夜|月亮|明月|皓月|月色|圆月|夜幕/.test(prompt)?'moon':/金|黄昏|夕阳|落日|暮色/.test(prompt)?'gold':'red',
    setting:/落日|夕阳|日落|下沉/.test(prompt), pull:/拉远|后退|后移|拉开/.test(prompt),
    birds:/无鸟|没有飞鸟/.test(prompt)?0:Math.min(9,Math.max(1,count)),
    direction:/向左|往左|右往左|右向左|右到左/.test(prompt)?-1:1,
    plum:/梅|花瓣/.test(prompt), snow:/雪/.test(prompt)
  };
}
const {sin,cos,PI,pow,exp}=Math, tau=2*PI;
const clip=x=>Math.min(1,Math.max(0,x));
const mix=(a,b,t)=>a+(b-a)*t;
function paper(w,h) {
  const surface=document.createElement('canvas');surface.width=w;surface.height=h;
  return surface.getContext('2d');
}

// A local stream feeds the brush only while authoring geometry and textures.
function brush(seed) {
  let i=0;
  const rand=()=>seed(++i);
  const values=Float32Array.from({length:8192},rand);
  function noise(x,y=0) {
    const a=Math.floor(x),b=Math.floor(y);
    const u=(1-cos((x-a)*PI))*.5,v=(1-cos((y-b)*PI))*.5;
    const j=a+b*241;
    return mix(mix(values[j&8191],values[(j+1)&8191],u),
               mix(values[(j+241)&8191],values[(j+242)&8191],u),v);
  }
  // Lingdong's varying-width two-sided stroke, ported to Canvas2D with
  // angle wrapping fixed for left-pointing paths.
  function stroke(c,points,wid,ink) {
    const l=[points[0]],r=[points[points.length-1]],n0=rand()*100;
    for(let j=1;j<points.length-1;j++){
      const [x,y]=points[j],a=points[j-1],b=points[j+1];
      const w=wid*sin(j*PI/points.length)*(.5+.5*noise(j*.5,n0));
      const t=Math.atan2(b[1]-a[1],b[0]-a[0])+PI/2;
      l.push([x+w*cos(t),y+w*sin(t)]);
      r.push([x-w*cos(t),y-w*sin(t)]);
    }
    c.beginPath(); c.fillStyle=ink;
    for(const [x,y] of l.concat([r[0]],r.slice(1).reverse()))c.lineTo(x,y);
    c.closePath(); c.fill();
  }
  // The shan-shui blob follows the original two half-sines, jittered radially.
  function blob(c,x,y,w,h,a,color) {
    const sa=sin(a),ca=cos(a),r=rand()*60;
    c.beginPath(); c.fillStyle=color;
    for(let i=0;i<=20;i++){
      const p=i/10;
      const u=(.5-Math.abs(p-1))*w, v=(p>1?-1:1)*Math.sqrt(Math.abs(sin(p*PI)))*h*.5;
      const d=.52+.48*noise(i*.27,r);
      c.lineTo(x+d*(u*ca-v*sa),y+d*(u*sa+v*ca));
    }
    c.fill();
  }
  return {rand,noise,stroke,blob};
}
function washTexture(T,brush) {
  const {noise,rand,stroke,blob}=brush, c=paper(1024,1024);
  c.fillStyle='white'; c.fillRect(0,0,1024,1024);
  // Layer angular vertical striations, broken strokes and tiny dry-brush marks.
  for(let i=0;i<1450;i++){
    const x=rand()*1080-22,y=rand()*1060-80, n=rand(), h=20+400*n*n;
    const points=[];
    for(let j=0;j<=16;j++){
      const t=j/16;
      points.push([x+90*(noise(y/124+t*h/140,x/112)-.5)+rand()*6,y+h*t]);
    }
    stroke(c,points,.6+26*pow(rand(),4),'rgba(0,0,0,'+(.08+.37*rand())+')');
  }
  for(let i=0;i<5200;i++){
    const x=rand()*1024, y=rand()*1024;
    blob(c,x,y,2+rand()*20,1+rand()*6,noise(y*.01,x*.01)*.95,'rgba(0,0,0,.45)');
  }
  const tex=new T.CanvasTexture(c.canvas);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  return tex;
}
function pineAtlas(T,b,plum=false) {
  const {rand,stroke,blob}=b;
  const c=paper(640,640);
  function branch(x,y,l,angle,width,depth) {
    let a=angle;
    const pts=[[x,y]];
    for(let j=1;j<10;j++){
      a=mix(a,angle,.4)+(rand()-.5)*.58;
      x+=cos(a)*l*.11; y+=sin(a)*l*.11;
      pts.push([x,y]);
    }
    stroke(c,pts,width*1.35,'#0a0c0d');
    c.lineWidth=Math.max(.6,width*.35); c.strokeStyle='#000';
    c.beginPath();for(const [xx,yy] of pts)c.lineTo(xx,yy);c.stroke();
    if(depth>0) {
      for(let j=0;j<4;j++){
        const [xx,yy]=pts[Math.min(9,j*2+3)];
        const sign=(j%2?1:-1);
        branch(xx,yy,l*(.69-j*.079),angle+sign*(.42+.6*rand()),width*.48,depth-1);
      }
    }
    if(depth<2) {
      if(plum) {
        for(let m=0;m<5;m++){
          const f=pts[2+Math.floor(rand()*8)];
          const cx=f[0]+rand()*24-12,cy=f[1]+rand()*24-12;
          for(let j=0;j<5;j++){
            const theta=tau*(j+.2)/5;
            blob(c,cx+cos(theta)*7,cy+sin(theta)*7,12+rand()*11,13,theta,rand()<.5?'#d25431':'#a7311f');
          }
          blob(c,cx,cy,6,7,0,'#ebc082');
        }
      } else {
        for(let m=0;m<34;m++){
          const offset=rand()*95-47;
          const cy=y+Math.abs(offset)*.25+rand()*17-8;
          blob(c,x+offset,cy,22+rand()*50,6+rand()*12,(rand()-.5)*.35,'rgba(0,0,0,.65)');
          if(m%3===0)for(let j=0;j<6;j++){
            const ang=(j-2.5)*.42;
            stroke(c,[[x+offset,cy],[x+offset+6*sin(ang),cy-8*cos(ang)],[x+offset+15*sin(ang),cy-19*cos(ang)]],1.5,'#101417');
          }
        }
      }
    }
  }
  branch(323,651,276,-PI/2-.06,17,3);
  const tex=new T.CanvasTexture(c.canvas); return tex;
}
const vertex=`
  varying vec2 uv0;
  varying vec3 wp;
  void main() {
    uv0=uv;
    wp=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }`;
const quad=`
  varying vec2 uv0;
  void main() { uv0=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const shaderHeader=`
  varying vec2 uv0;
  uniform sampler2D grain;
  uniform vec3 ink, paperTone, accent;
  uniform float aspect, secondsNow, horizon;
  uniform vec2 disc;
  float n(vec2 p){return texture2D(grain, p/256.).r;}
  float fb(vec2 p){
    return .53*n(p)+.265*n(p*2.02+63.7)+.13*n(p*4.13)+.075*n(p*8.26);
  }
  float cloud(vec2 q){
    vec2 p=q*vec2(4.2,31.)+vec2(secondsNow*.21,0.);
    return fb(p+fb(p*1.6)*.8);
  }`;
export default function build(k) {
  const {T,scene,camera,renderer,width,height,random,prompt}=k;
  const b=brush(random),{rand,noise}=b;
  const controls=describe(prompt);
  const aspect=width/height, portrait=aspect<1, night=controls.sky==='moon';
  const paint=washTexture(T,b), trees=[pineAtlas(T,b),pineAtlas(T,b),pineAtlas(T,b)];
  const raw=Uint8Array.from({length:256*256},()=>Math.floor(rand()*256));
  const grain=new T.DataTexture(raw,256,256,T.RedFormat);
  grain.magFilter=T.LinearFilter;grain.minFilter=T.LinearFilter;
  grain.wrapS=grain.wrapT=T.RepeatWrapping;grain.needsUpdate=true;
  const world=new T.Scene();
  const rgb=a=>new T.Vector3(...a);
  const horizon=portrait?.415:.392;
  const ink=night?[.028,.08,.127]:[.042,.072,.071];
  const tone=night?[.576,.698,.744]:[.972,.954,.878];
  const accent=night?[1.,.987,.832]:controls.sky==='gold'?[.99,.618,.186]:[.876,.199,.104];
  const uniform={
    grain:{value:grain},ink:{value:rgb(ink)},paperTone:{value:rgb(tone)},
    accent:{value:rgb(accent)},aspect:{value:aspect},secondsNow:{value:0},
    horizon:{value:horizon},disc:{value:new T.Vector2()}
  };
  const shader=(code,extras={},flat=false)=>new T.ShaderMaterial({uniforms:{...uniform,...extras},
    vertexShader:flat?quad:vertex,fragmentShader:shaderHeader+code,side:T.DoubleSide});
  const add=(geometry,material,parent=world)=>{
    const o=new T.Mesh(geometry,material); parent.add(o); return o;
  };
  const screen=(target,material,order)=>{
    const o=add(new T.PlaneGeometry(2,2),material,target);
    material.depthWrite=false;material.depthTest=false;
    o.frustumCulled=false;o.renderOrder=order;return o;
  };
  const sky=shader(`
    void main(){
      vec2 p=(uv0-disc)*vec2(aspect,1.);
      float d=length(p),radius=min(aspect,1.)*.126;
      float v=cloud(uv0);
      vec3 sky=mix(paperTone,ink,${night?'.55':'.048'}*smoothstep(.63,1.,uv0.y)*v*1.64);
      sky=mix(sky,accent,exp(-d*5.)*${night?'.62':'.18'});
      float pigment=fb(p*45.);
      float edge=smoothstep(radius-.0012,radius+.0012,d+(pigment-.5)*.002);
      vec3 sun=mix(accent,paperTone,(pigment-.25)*.13);
      sky=mix(sun,sky,edge);
      float veil=smoothstep(.59,.85,v)*smoothstep(-.4,.01,-p.y);
      gl_FragColor=vec4(mix(sky,paperTone,veil*.88),1.);
    }`,{},true);
  screen(world,sky,-100);

  // The river is the horizontal Y=0 plane. The second camera sees the same
  // displaced ridges and moving boat from the opposite side of that plane.
  const mirror=new T.WebGLRenderTarget(width/2,height/2);
  const wet=shader(`
    varying vec3 wp;
    uniform sampler2D reflection;
    uniform vec2 size,skiff;
    uniform float heading;
    void main(){
      vec2 p=gl_FragCoord.xy/size;
      float depth=clamp((horizon-p.y)/horizon,0.,1.);
      vec2 water=wp.xz;
      vec2 wake=(water-skiff)*vec2(heading,1.);
      float wakeLine=abs(wake.y)-(.2-.38*wake.x);
      float lip=exp(-(wakeLine*wakeLine*64.))*smoothstep(-4.,-.65,wake.x)*(1.-smoothstep(.3,.9,wake.x));
      float wash=fb(water*vec2(2.3,18.)+secondsNow*vec2(.35,-1.27));
      float flow=fb(water*vec2(.84,8.)+secondsNow*vec2(-.39,.72));
      float wave=(wash-.5)*.8+(flow-.5)*.7;
      vec2 reflected=vec2(p.x,2.*horizon-p.y);
      reflected+=vec2(wave*.013,wave*(.008+.075*depth)+lip*.007);
      vec3 col=texture2D(reflection,reflected).rgb;
      float sunX=abs(p.x-disc.x+wave*.05);
      float strip=1.-smoothstep(.02,.14,sunX);
      col=mix(col,paperTone,.17+.39*depth);
      col=mix(col,ink,(.04+depth*.19)*(1.-strip));
      col=mix(col,accent,strip*(.14+.61*smoothstep(.5,.84,wash)));
      col+=vec3(.09,.084,.073)*wave;
      col=mix(col,paperTone,.66*(smoothstep(.67,.91,wash)+.7*lip));
      gl_FragColor=vec4(col,1.);
    }`,{reflection:{value:mirror.texture},size:{value:new T.Vector2(width,height)},
      skiff:{value:new T.Vector2()},heading:{value:controls.direction}});
  const river=add(new T.PlaneGeometry(240,176),wet);river.rotation.x=-PI/2;river.position.z=-70;

  // Angular folds and brush deposits are anchored to mesh coordinates.
  const stoneShader=`
    varying vec3 wp;
    uniform sampler2D brush;
    uniform float density,level,shift;
    void main(){
      vec2 st=uv0*vec2(3.,1.)+shift;
      float shade=texture2D(brush,st).r;
      float silk=fb(st*vec2(18.,3.));
      float flutter=fb(st*vec2(42.,9.));
      float grain0=texture2D(brush,st*vec2(2.8,1.2)+vec2(.1,0.)).r;
      float ridge=pow(1.-uv0.y,3.);
      float key=clamp(.5+sin(st.x*2.094-2.5)*.44+.63*(silk-.5),0.,1.);
      float value=.29+.41*key+.39*(1.-shade)+.24*(1.-grain0)+.5*(flutter-.5);
      value-=.21*smoothstep(.6,.89,silk);
      value+=.22*ridge+.12*step(.91,key);
      float mist=cloud(wp.xy*vec2(.045,.023)+vec2(shift,0.));
      float relative=wp.y/level;
      float veil=.29*smoothstep(.46,.68,mist)*(1.-smoothstep(.08,.84,relative));
      float a=density*clamp(value,0.,1.)*smoothstep(-.26,.63,relative+mist*.27);
      float band=sin(relative*15.+shift+mist*3.8);
      veil+=.4*smoothstep(.08,.95,band)*(1.-smoothstep(.28,.72,relative));
      a*=1.-veil;
      vec3 c=mix(paperTone,ink,clamp(a,0.,1.));
      gl_FragColor=vec4(c,1.);
    }`;
  const tan=Math.tan(42*PI/360),span=2*tan;
  const treeMaterial=(tex,tint,plum=false)=>shader(`
      uniform sampler2D pineInk;
      uniform vec3 pigment;
      uniform bool blossom;
      void main(){
        vec4 pen=texture2D(pineInk,uv0);
        if(pen.a<.42)discard;
        vec3 c=blossom?max(ink,pen.rgb):pigment;
        gl_FragColor=vec4(mix(c,paperTone,.22*(1.-pen.a)),1.);
      }`,{pineInk:{value:tex},pigment:{value:rgb(tint)},blossom:{value:plum}});
  const treePlane=new T.PlaneGeometry(1,1);
  // Extension of Mount.mountain's cosine × noise ridge and shrinking slices.
  // Each contour is now a depth slice rather than an SVG path.
  function ridge(cx,z,wide,h,density,seed,foliage) {
    const w0=(10-z)*span;
    const mx=(cx-.5)*w0*aspect, mw=wide*w0, mh=h*w0+1.2;
    const nx=128,ny=38;
    const geo=new T.PlaneGeometry(1,1,nx,ny);
    const pos=geo.attributes.position, uv=geo.attributes.uv;
    const treeColor=tone.map((a,j)=>mix(a,ink[j],clip(density*1.11)));
    const canopy=trees.map(t=>treeMaterial(t,treeColor));
    let lastTree=-1;
    for(let j=0;j<=ny;j++){
      const v=j/ny, p=1-v;
      for(let i=0;i<=nx;i++){
        const x=(i/nx-.5)*PI;
        const profile=pow(Math.max(0,cos(x)),1.55);
        const n=noise(x*1.86+10,seed+j*.015)*.38+noise(x*5+11,seed*3+j*.028)*.23+
          noise(x*14,seed*5+j*.11)*.107+noise(x*30,seed*9+j*.14)*.061;
        const y=mh*profile*(.632+n)*p;
        const offset=(noise(v*2.1,seed)-.5)*mw*.22*v;
        const X=mx+x/PI*mw*(1-v*.48)+offset;
        const Z=z+w0*(.115* Math.sin(v*PI*.62)+.024*noise(x*4.5,seed)*profile);
        const idx=j*(nx+1)+i;
        pos.setXYZ(idx,X,y,Z);uv.setXY(idx,i/nx,v);
        if(j===0&&foliage&&profile>.16&&i-lastTree>1&&rand()<.46&&noise(i*.046,seed)>.45) {
          const tall=w0*(.011+.034*rand()*rand())*foliage;
          const tree=add(treePlane,canopy[i%3]);
          tree.position.set(X,y+tall*.38,Z+.08);tree.scale.set(tall*.78,tall,1);
          tree.rotation.z=(rand()-.5)*.58;lastTree=i;
        }
      }
    }
    add(geo,shader(stoneShader,{brush:{value:paint},density:{value:density},level:{value:mh},shift:{value:seed}}));
  }
  for(let i=0;i<10;i++)ridge(-.22+i*.17,-32+rand()*7,.28+rand()*.38,.12+rand()*.13,.18+rand()*.16,i+3,0);
  ridge(.25,-19,portrait?.47:.75,.392,.47,22,.49);
  ridge(.89,-18,portrait?.39:.78,.261,.45,17,.35);
  ridge(.46,-15,portrait?.23:.37,.198,.41,33,.48);
  ridge(.14,-12,portrait?.36:.57,.312,.76,41,.74);
  ridge(.88,-9,portrait?.35:.64,.266,.7,51,.63);
  ridge(1.05,-6,portrait?.46:.73,.356,.79,14,.67);
  ridge(-.056,-4,portrait?.31:.71,.22,.99,78,.91);
  ridge(1.13,-2.5,portrait?.35:.69,.181,.88,92,.94);

  const surface=(color)=>new T.MeshBasicMaterial({color:new T.Color(...color),side:T.DoubleSide});
  const black=surface(ink),mahogany=surface([.19,.132,.104]),ivory=surface([.93,.816,.61]),scarlet=surface([.83,.148,.064]);
  function loaf(parent,mat,x,y,z,w,h,d) {
    const obj=add(new T.SphereGeometry(1,18,10),mat,parent);
    obj.scale.set(w,h,d);obj.position.set(x,y,z);return obj;
  }
  function beam(parent,mat,a,b,r,top=r) {
    const x=new T.Vector3(...a),y=new T.Vector3(...b),v=y.clone().sub(x);
    const o=add(new T.CylinderGeometry(top,r,v.length(),7),mat,parent);
    o.position.lerpVectors(x,y,.5);
    o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());
    return o;
  }
  function arch(parent,mat,x,y,z,w,h,depth){
    const curve=new T.CatmullRomCurve3(Array.from({length:11},(_,i)=>new T.Vector3(x,y+sin(i*PI/10)*h,z+w*cos(i*PI/10))));
    return add(new T.TubeGeometry(curve,14,depth,5,false),mat,parent);
  }
  // Profile from Arch.boat01, swept around a rounded keel.
  const skiff=new T.Group();world.add(skiff);
  const boatScale=portrait?.86:1.35;
  skiff.scale.setScalar(boatScale);
  const hull=new T.PlaneGeometry(1,1,48,18);
  for(let j=0;j<=18;j++)for(let i=0;i<=48;i++){
    const u=i/48, v=j*PI/18-.5*PI;
    const q=Math.sqrt(sin(u*PI));
    hull.attributes.position.setXYZ(j*49+i,1.96*(u-.5),.272-q*(.162+.152*cos(v)),.147*q*sin(v));
  }
  add(hull,black,skiff);
  loaf(skiff,mahogany,0,.102,0,.85,.016,.15);
  for(const side of [-1,1]) {
    const rim=Array.from({length:41},(_,i)=>{
      const q=Math.sqrt(sin(i*PI/40));
      return new T.Vector3(1.96*(i/40-.5),.272-q*.162,.147*q*side);
    });
    add(new T.TubeGeometry(new T.CatmullRomCurve3(rim),48,.009,5,false),mahogany,skiff);
  }
  const canopy=new T.PlaneGeometry(1,1,30,24);
  for(let j=0;j<=24;j++)for(let i=0;i<=30;i++){
    const u=i/30,v=j*PI/24;
    canopy.attributes.position.setXYZ(j*31+i,-.265+.685*u,.12+.335*sin(v)*(1-.052*sin(u*6*PI)**2),.188*cos(v));
  }
  add(canopy,shader(`
  void main() {
    float q=fb(uv0*vec2(18.,112.));
    float gold=.065+.22*pow(sin(uv0.y*3.141593),8.);
    vec3 c=mix(ink,vec3(.92,.71,.45),gold+.14*(q-.45));
    if (uv0.x<.018||uv0.x>.982)c=ink;
    gl_FragColor=vec4(c,1.);
  }`),skiff);
  for(let i=0;i<7;i++)arch(skiff,i%3===0?mahogany:black,-.265+i*.685/6,.12,0,.188,.335,i%3===0?.013:.006);
  for(const x of [-.265,.42])loaf(skiff,black,x,.141,0,.012,.31,.178);
  beam(skiff,black,[.635,.116,0],[.622,.59,0],.012,.007);
  beam(skiff,black,[.57,.535,0],[.8,.56,0],.009,.005);
  const lamp=new T.Group();lamp.position.set(.754,.555,0);skiff.add(lamp);
  beam(lamp,black,[0,0,0],[0,-.105,0],.004);
  loaf(lamp,scarlet,0,-.16,0,.056,.071,.056);
  loaf(lamp,ivory,0,-.158,.052,.012,.035,.007);
  for(const y of [-.095,-.225])beam(lamp,black,[0,y-.007,0],[0,y+.008,0],.031);
  beam(lamp,scarlet,[0,-.231,0],[0,-.282,0],.006,.003);
  // A fisherman steers with a pole pivoting at the hand.
  for(const x of [-.64,-.535])beam(skiff,black,[x,.12,0],[-.57,.303,0],.022,.036);
  beam(skiff,black,[-.58,.216,0],[-.61,.401,0],.093,.05);
  loaf(skiff,black,-.617,.452,0,.046,.057,.048);
  beam(skiff,ivory,[-.619,.482,0],[-.619,.54,0],.109,.009);
  beam(skiff,black,[-.62,.477,0],[-.62,.486,0],.117,.106);
  beam(skiff,mahogany,[-.617,.427,0],[-.602,.413,0],.044);
  beam(skiff,black,[-.602,.39,0],[-.727,.315,.035],.026,.037);
  const pole=new T.Group();skiff.add(pole);pole.position.set(-.724,.319,.053);
  beam(pole,black,[0,-.64,0],[0,.305,0],.007,.004);

  // Jointed articulated wings travel in a staggered V.
  const birds=[];
  const rimColor=surface([.105,.13,.143]);
  function wing(parent,side){
    const root=new T.Group();parent.add(root);root.scale.z=side;
    const verts=[
        [.056,0,0],[-.045,0,0],[.025,.012,.137],[-.062,.006,.126],
        [.025,.012,.137],[-.062,.006,.126],[-.08,.016,.3]];
    const make=(pts,index)=>{
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(pts.flat(),3));g.setIndex(index);return g;
    };
    add(make(verts.slice(0,4),[0,1,2,1,2,3]),rimColor,root);
    const tip=new T.Group();tip.position.set(0,.01,.13);root.add(tip);
    add(make(verts.slice(4).map(([x,y,z])=>[x,y-.01,z-.13]),[0,1,2]),black,tip);
    return {root,tip};
  }
  for(let i=0;i<controls.birds;i++){
    const body=new T.Group();world.add(body);
    body.scale.setScalar((.82+rand()*.38)*(portrait?.82:1.19));
    loaf(body,black,0,0,0,.093,.024,.023);
    loaf(body,black,.097,.015,0,.022,.019,.017);
    beam(body,black,[.1,.015,0],[.145,.013,0],.009,.001);
    beam(body,black,[-.056,0,0],[-.137,.014,0],.01,.022);
    birds.push({body,wings:[wing(body,-1),wing(body,1)],i,offset:rand()*3});
  }

  const foliage=new T.Group(); world.add(foliage);
  function pine(x,y,z,h,angle,index=0,plum=false){
    const tex=plum?pineAtlas(T,b,true):trees[index];
    const tree=add(treePlane,treeMaterial(tex,ink,plum),foliage);
    tree.scale.set(h,h,1);tree.rotation.z=angle;
    tree.position.set(x-.48*h*sin(angle),y+.48*h*cos(angle),z);
  }
  if(controls.plum)pine(portrait?-3.29:-9.72,portrait?5.16:5.75,-.8,portrait?2.44:5.98,-1.96,1,true);
  // Near-bank broken rocks, wind-bent pines and thin reed clusters.
  for(const dir of [-1,1]){
    const z=dir>0?3.5:4.55, h=dir>0?.42:.64;
    const x=dir*(12-z)*span*aspect*(portrait?.593:.543);
    for(let j=0;j<27;j++){
      const d=rand();
      const crag=add(new T.DodecahedronGeometry(1,0),surface(ink.map(c=>c+.05*rand())),foliage);
      crag.scale.set(.32*aspect+.06,h*(.24+.62*d),.27);
      crag.position.set(x-dir*(1-d)*(.15+.36*aspect),-.06,z+rand()*.59);
      crag.rotation.set(rand(),rand(),rand());
    }
    pine(x,.235,z,dir>0?.91:1.27,dir*.5,dir>0?1:0);
    pine(x-dir*.18,.123,z+.1,.7,dir*.7,2);
    for(let i=0;i<35;i++){
      const x0=x-dir*rand()*(.41+aspect*.18),y=rand()*.14,z0=z+rand()*.92;
      beam(foliage,black,[x0,y,z0],[x0-dir*rand()*.14,y+.12+rand()*.36,z0],.01,.0001);
    }
  }
  const drifting=[];
  if(controls.snow||controls.plum){
    const petal=new T.SphereGeometry(1,6,4);
    for(let i=0;i<(controls.snow?640:52);i++){
      const p=add(petal,controls.snow?surface([1.,.99,.93]):scarlet);
      const r=controls.snow?.005+.013*rand():.009+.018*rand();
      p.scale.set(r,r*.72,r*(controls.snow?.86:.15));
      drifting.push({p,r,z:-6+rand()*13,rx:rand(),ry:rand(),rate:.5+rand()*.6});
    }
  }
  const target=new T.WebGLRenderTarget(width,height,{samples:2});
  const finish=shader(`
    uniform sampler2D pigment;
    uniform vec2 size;
    void main(){
      vec2 uv=uv0;
      vec2 q=uv*size;
      float paper=fb(q*.27);
      float fiber=n(q*vec2(.33,.038)+24.);
      float grain1=n(q*.93);
      vec2 pixel=1./size;
      vec2 p=uv+pixel*1.36*(vec2(paper,fb(q*.31+41.))-.5);
      vec3 c=texture2D(pigment,p).rgb;
      vec3 b=texture2D(pigment,p+pixel*1.55).rgb;
      vec3 d=texture2D(pigment,p-pixel*1.55).rgb;
      float edge=length(b-d);
      c-=.047*edge;
      c=mix(c,(b+d)*.5,.105);
      c+=vec3((grain1-.5)*.038+(paper-.5)*.072+(fiber-.5)*.035);
      c*=1.-.15*pow(length(uv-.5),2.);
      gl_FragColor=vec4(c,1.);
    }`,{pigment:{value:target.texture},size:{value:new T.Vector2(width,height)}},true);
  screen(scene,finish,1);
  const cam=new T.PerspectiveCamera(42,aspect,.05,180);
  return ({t,u})=>{
    const ease=u*u*(3-2*u),progress=controls.pull?1-ease:ease;
    const dist=12.08-3.76*progress;
    const cy=dist*(.106+progress*.006);
    const pan=mix(-.34,.24,progress)*aspect;
    cam.position.set(pan,cy,dist);
    cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[9]=1-2*horizon;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    uniform.secondsNow.value=t;
    uniform.disc.value.set(.639-pan*.013,controls.setting?.816-.121*ease:.695+.114*ease);
    const sign=controls.direction;
    skiff.position.set(sign*mix(portrait?-.166:-.228,portrait?.16:.2,u)*10*span*aspect,.009*sin(t*3.1),.13*cos(u*3.2));
    skiff.rotation.set(.029*sin(2*t),sign>0?.2+.067*cos(u*4):PI-.2-.067*cos(u*4),.008*sin(3*t));
    wet.uniforms.skiff.value.set(skiff.position.x,skiff.position.z);
    lamp.rotation.z=.096*sin(t*3.1-.6);
    pole.rotation.z=-.65+.37*cos(t*2.42);
    for(const {body,wings,i,offset} of birds){
      const rank=Math.ceil(i*.5),side=i%2?1:-1;
      const f=u-.093*rank;
      const z=-3.4+3*u+side*rank*.28+sin(f*3)*.55;
      const d=(10-z)*span;
      const x=sign*(f*.575-.249+.011*side*rank);
      const h=.204+.088*u+.071*sin(u*PI+.06*rank)+.037*side*rank;
      body.position.set(x*aspect*d,1.2+h*d+.044*sin(t*6+offset),z);
      body.rotation.set(.14+.22*sin(f*4),sign>0?-.57:PI+.57,.1*cos(u*4));
      const a=t*6.5+offset;
      for(const {root,tip} of wings){
        root.rotation.x=-.69*sin(a);tip.rotation.x=-.57*sin(a-.93)+.15;
      }
    }
    for(const {p,r,z,rx,ry,rate} of drifting) {
      const d=(10-z)*span, q=(ry+u*rate)%1;
      const scale=r*clip(Math.min(q,1-q)*18);
      p.scale.set(scale,scale*.72,scale*(controls.snow?.86:.15));
      p.position.set(((rx-.5)*1.36+sin(q*4+t*.71+rx*8)*.079)*d*aspect,(1-q)*.63*d,z);
      p.rotation.set(rx+t*3.4,ry+t*1.55,rx*12+t*2);
    }
    river.visible=false;cam.position.y=-cy;
    renderer.setRenderTarget(mirror);renderer.render(world,cam);
    river.visible=true;cam.position.y=cy;
    renderer.setRenderTarget(target);renderer.render(world,cam);
    renderer.setRenderTarget(null);
  };
}
