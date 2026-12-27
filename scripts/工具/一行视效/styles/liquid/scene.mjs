// Rex Video liquid. Open-source portions are identified inline. Keep LICENSE-*.txt and SOURCES.json.
// The plate, bead choreography, surface-to-type transition, lights and lake are local.
export const style = {lighting:false, shadows:false};
const QUOTE = /「([^「」]+)」|『([^『』]+)』|“([^“”]+)”|"([^"]+)"|《([^《》]+)》|【([^【】]+)】|‘([^‘’]+)’|'([^']+)'/gu;
const titles = prompt => Array.from(prompt.matchAll(QUOTE), m => m.slice(1).find(Boolean));
const hasHan = s => /\p{Script=Han}/u.test(s);
const palette = p => /琥珀|暖金|金色|amber/i.test(p) ? '琥珀' : '冰蓝';
const motion = p => /上涌|上升|升起|浮起|向上|rise/i.test(p) ? '上涌' : '旋聚';

export function describe(prompt='',seconds=8) {
  const words=titles(prompt), text=words[0]||'', plain=prompt.replace(QUOTE,'');
  if (words.length!==1 || !/^[\p{Script=Han}a-zA-Z0-9 &.+-]+$/u.test(text) ||
      !/[\p{Script=Han}a-zA-Z0-9]/u.test(text) || text!==text.trim() ||
      [...text].length > (hasHan(text)?6:10))
    throw Error('请用一对「」标出一个短名，含汉字限6字，纯英数限10字符，可含内部空格与&.+-。');
  if(!Number.isInteger(seconds)||seconds<5||seconds>12) throw Error('液态字标需 5–12 整秒');
  return {text,palette:palette(plain),motion:motion(plain)};
}

export function events(prompt='',seconds=8) {
  const {text,motion}=describe(prompt,seconds);
  const times=[.13,.32,.62,.79,1].map(x=>+(x*seconds).toFixed(4));
  return ['水滴'+motion,'水滴融合','凝成「'+text+'」','掠光'].map((label,i)=>({
    label,start:times[i],end:times[i+1]
  }));
}

export function checkSource(source,prompt) {
  const {text,palette:chosen,motion:move}=describe(prompt);
  const original=titles(source);
  if(!original.includes(text)) throw Error('玻璃字标须逐字来自原句引号中的短名');
  if(original.length===1) {
    const plain=source.replace(QUOTE,'');
    if(/冰蓝|琥珀|暖金|金色|amber/i.test(plain) && palette(plain)!==chosen)
      throw Error('玻璃字标颜色与原句不符');
    if(/旋聚|上涌|上升|升起|浮起|向上|rise/i.test(plain) && motion(plain)!==move)
      throw Error('玻璃字标水滴运动与原句不符');
  }
}

// TinySDF index.js (BSD-2-Clause), Copyright (c) 2016-2024 Mapbox, Inc.
// Keep the alpha lookup table and separable exact distance transform. Compute
// signed distances for a complete word instead of quantizing single glyphs.
const INF = 1e20;

// lookup table for gamma-corrected, signed squared alpha distance values
const alphaTable = new Float64Array(256);
for (let i = 0; i < 256; i++) {
    const d = 0.5 - Math.pow(i / 255, 1 / 2.2);
    alphaTable[i] = d * Math.abs(d);
}
alphaTable[255] = -INF;
// 2D Euclidean squared distance transform by Felzenszwalb & Huttenlocher https://cs.brown.edu/~pff/papers/dt-final.pdf
function edt(data, x0, y0, width, height, gridSize, f, v, z, skipCols = 0) {
    for (let x = x0 + skipCols; x < x0 + width - skipCols; x++) edt1d(data, y0 * gridSize + x, gridSize, height, f, v, z);
    for (let y = y0; y < y0 + height; y++) edt1d(data, y * gridSize + x0, 1, width, f, v, z);
}

// 1D squared distance transform
function edt1d(grid, offset, stride, length, f, v, z) {
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    f[0] = grid[offset];

    for (let q = 1, k = 0; q < length; q++) {
        const fq = f[q] = grid[offset + q * stride];
        const q2 = q * q;
        let s;
        do {
            const r = v[k];
            s = (fq - f[r] + q2 - r * r) / (q - r) / 2;
        } while (s <= z[k] && --k > -1);

        k++;
        v[k] = q;
        z[k] = s;
        z[k + 1] = INF;
    }

    for (let q = 0, k = 0; q < length; q++) {
        while (z[k + 1] < q) k++;
        const r = v[k];
        const qr = q - r;
        grid[offset + q * stride] = f[r] + qr * qr;
    }
}

function signedDistances(data,w,h) {
  const size=Math.max(w,h), outer=new Float32Array(w*h), inner=new Float32Array(w*h);
  const f=new Float64Array(size), v=new Uint16Array(size), z=new Float64Array(size+1);
  for(let i=0;i<w*h;++i) {
    const a=data[4*i+3], t=alphaTable[a];
    outer[i]=a===0?INF:Math.max(0,t);
    inner[i]=Math.max(0,-t);
  }
  for(const field of [inner,outer]) edt(field,0,0,w,h,w,f,v,z);
  for(let i=0;i<w*h;++i) outer[i]=Math.sqrt(outer[i])-Math.sqrt(inner[i]);
  return outer;
}

// Derived from the canvas raster step in Rex Video engine/recipes/word (rex-vfx,
// dive-into-a-word, MIT). Preserve ink bounds even for a lone narrow letter.
function plate(T,text,wide) {
  const canvas=document.createElement('canvas'), c=canvas.getContext('2d',{willReadFrequently:true});
  const scale=1400, han=hasHan(text);
  function font(em) {
    c.font='900 '+em+'px "Helvetica Neue","Arial Black","PingFang SC","Noto Sans CJK SC",sans-serif';
    c.letterSpacing=(.043*em)+'px';
    return c.measureText(text);
  }
  const measure=b=>[b.actualBoundingBoxRight+b.actualBoundingBoxLeft,b.actualBoundingBoxAscent+b.actualBoundingBoxDescent];
  const [bw,bh]=measure(font(512));
  const em=Math.floor(512*scale*Math.min((wide?1.28:.79)/bw,(wide ? .39:.47)/bh));
  const [iw,ih]=measure(font(em));
  const w=canvas.width=Math.ceil(iw+scale*.29), h=canvas.height=Math.ceil(ih+scale*.29);
  const b=font(em);
  const x=w/2+(b.actualBoundingBoxLeft-b.actualBoundingBoxRight)/2;
  const y=h/2+(b.actualBoundingBoxAscent-b.actualBoundingBoxDescent)/2;
  c.fillText(text,x,y);
  if(han) { c.lineJoin='round'; c.lineWidth=.012*em; c.strokeText(text,x,y); }
  const d=signedDistances(c.getImageData(0,0,w,h).data,w,h);
  // Aim each bead at a nearby stroke, rather than an empty letter counter.
  const landings=Array.from({length:24},(_,i)=>{
    const dx=(i%8+.5)/8-.5, dy=((i*7%11)/10-.5);
    const tx=w*.5+dx*iw, ty=h*.5+dy*ih;
    let best=Infinity, bx=0, by=0;
    for(let yy=2;yy<h;yy+=3) for(let xx=2;xx<w;xx+=3) {
      const dist=d[xx+yy*w];
      if(dist>-.5) continue;
      const cost=(xx-tx)**2+(yy-ty)**2-2*dist**2;
      if(cost<best) { best=cost; bx=(xx-w/2)/scale; by=(h/2-yy)/scale; }
    }
    return [bx,by];
  });
  // A small capillary radius on the edges. Two separable box passes avoid
  // crunchy derivatives from the system font's pixel coverage.
  const edge=Math.min(.068,em/scale*(han ? .063:.13));
  const tmp=new Float32Array(d.length), blur=Math.round(edge*scale*(han ? .19:.32));
  for(let j=0;j<2;j++) {
    for(let y=0;y<h;y++) {
      const i=y*w;
      let sum=0;
      for(let x=-2*blur;x<w;x++) {
        sum+=d[i+Math.max(0,Math.min(w-1,x+blur))];
        if(x>0) sum-=d[i+Math.max(0,x-blur-1)];
        if(x>=0) tmp[i+x]=sum/(blur*2+1);
      }
    }
    for(let x=0;x<w;x++) {
      let sum=0;
      for(let y=-2*blur;y<h;y++) {
        sum+=tmp[x+w*Math.max(0,Math.min(h-1,y+blur))];
        if(y>0) sum-=tmp[x+w*Math.max(0,y-blur-1)];
        if(y>=0) d[x+w*y]=sum/(blur*2+1);
      }
    }
  }
  // Aim a single glint at a real edge after rounding, even when the user
  // chooses a narrow glyph, a descender or a name with spaces.
  const glint=new T.Vector2();
  let nearest=Infinity;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const depth=d[x+y*w];
    if(depth>0 || depth< -2) continue;
    const weight=(x-w*.5-iw*.28)**2+(y-h*.5+ih*.53)**2;
    if(weight<nearest) {
      glint.set((x-w*.5)/scale,(h*.5-y)/scale);
      nearest=weight;
    }
  }
  const buf=new Uint16Array(d.length);
  for(let i=0;i<d.length;i++) buf[i]=T.DataUtils.toHalfFloat(d[i]/scale);
  const tex=new T.DataTexture(buf,w,h,T.RedFormat,T.HalfFloatType);
  tex.magFilter=tex.minFilter=T.LinearFilter;
  tex.unpackAlignment=1;
  tex.needsUpdate=true;
  return {tex,landings,glint,span:new T.Vector2(w/scale,h/scale),inkH:ih/scale,inkW:iw/scale,edge};
}

const fragmentShader = `
uniform sampler2D letters;
uniform vec2 frame, span, glint;
uniform vec3 key, fill, cool;
uniform vec4 beads[24]; // centre.xy, radius, fusion band
uniform float clockU, phase, edge, floorY, titleW, titleH;
const float PX=1./1080.;
float bell(float x) { return exp(-x*x); }
float hash(vec2 p) {
  vec3 a=fract(p.xyx*vec3(.1031,.11369,.13787));
  a+=dot(a,a.yzx+19.19);
  return fract((a.x+a.y)*a.z);
}

// Based on smin from @daniluk/liquid-glass packages/core/src/shaders.ts,
// MIT Copyright (c) 2026 Mateusz Daniluk. Interpolate the gradient and
// meniscus width with the same polynomial weight as the distance.
vec4 fuse(vec4 a, vec4 b, float k) {
  float h=clamp(.5+.5*(b.x-a.x)/k,0.,1.);
  vec4 m=mix(b,a,h);
  m.x-=k*h*(1.-h);
  return m;
}

float ink(vec2 p) {
  return texture2D(letters,p/span*vec2(1.,-1.)+.5).r;
}
vec4 field(vec2 p) {
  float u=clockU;
  float residual=1.-smoothstep(.36,.68,u);
  float warp=.013*residual;
  p+=warp*sin(17.*p.yx+vec2(1.3,-1.7)*phase+sin(18.*p.xy-phase))
    +.0025*residual*sin(55.*p.xy+vec2(1.2,-2.)*phase+sin(28.*p.yx+phase));
  vec4 f=vec4(2.,0.,1.,edge);
  // Circular surface gradients are analytic. No ray steps or frame cache.
  if(u<.73) for(int i=0;i<24;i++) {
    vec4 b=beads[i];
    if(b.z<.00008) continue;
    vec2 delta=p-b.xy;
    float len=length(delta);
    f=fuse(f,vec4(len-b.z,delta/max(len,.00001),b.z),b.w);
  }
  if(u<.28) return f;

  float reveal=smoothstep(.38,.642,u-p.x*.02);
  float d=ink(p);
  vec2 o=vec2(clamp(edge*.16,.0019,.0052),0.);
  // Smooth the optical normals separately. Keep the actual contours sharp.
  vec2 grad=vec2(ink(p+o.xy)-ink(p-o.xy),ink(p+o.yx)-ink(p-o.yx))/(2.*o.x);
  grad+=.5*vec2(ink(p+o.xy*2.)-ink(p-o.xy*2.),ink(p+o.yx*2.)-ink(p-o.yx*2.))/(2.*o.x);
  grad*=.5;
  // Grow the word out of the central droplet along an elliptical wavefront.
  // A local smooth intersection keeps stems connected as the wave passes.
  vec2 aspect=vec2(1.,min(2.1,titleW/(titleH+.11)));
  vec2 v=aspect*p;
  float radial=length(v);
  float advance=(u-.335)*3.92*titleW;
  float rim=radial-advance+.018*residual*sin(28.*p.y+sin(15.*p.x));
  float cap=edge+.036*(1.-reveal);
  vec4 type=vec4(d-.022*(1.-reveal),grad,cap);
  vec4 front=vec4(rim,v*aspect/max(radial,.0001),cap);
  vec4 wet=-fuse(-type,-front,.046);
  return fuse(f,wet,mix(.081,.006,reveal));
}

// An animated backlight behind black water, used also by refracted rays.
vec3 sky(vec2 p) {
  float y=p.y-floorY;
  float l=p.x+.41-.095*sin(phase*.61);
  float r=p.x-.45+.095*cos(phase*.4);
  vec3 v=vec3(.004,.005,.011)+cool*.052;
  v+=key*(.16*bell(l*2.)*bell((y-.26)*2.6)+.065*bell((l-y*.14)*6.)*bell(y*1.7));
  v+=fill*.245*bell(r*2.9)*bell((y-.11)*3.8);
  v+=cool*.12*bell(y*5.);
  v+=mix(key,fill,smoothstep(-.6,.6,p.x))*.065*bell(y*19.);
  return v;
}

// Wide stationary studio panels, a travelling strip and a narrow kicker.
// Directions are maxima on the reflection sphere, not a screen overlay.
vec3 studio(vec3 ray,vec2 p,float sweep) {
  float h=ray.y+ray.x*.19+.15*sin(ray.x*3.+phase*.4)+.5*p.y;
  float side=ray.x-.22*ray.y-.31*ray.z+.08*sin(phase*.71)+.4*p.x;
  vec3 v=cool*.13;
  v+=mix(key,vec3(1.),.71)*(.82*bell((h-.65)*4.)+.94*bell((h-.44)*34.));
  v+=key*(.59*bell((side+.64)*7.)+1.6*bell((side+.83)*44.));
  v+=fill*(1.1*bell((h+.66)*6.)+.83*bell((h+.48)*32.));
  v+=mix(fill,vec3(1.),.39)*1.32*bell((side-.72)*17.);
  v+=vec3(1.75)*bell((h-.015)*48.)*bell((side+.51)*5.);
  v+=mix(key,vec3(1.),.75)*sweep*(.34+1.2*bell((side-.22)*5.));
  return v;
}

vec3 glass(vec2 p, vec4 m, float sweep) {
  float w=max(.001,m.w);
  // Adapted from section 3, @daniluk/liquid-glass. Keep the fourth-power
  // bezel and air-to-glass (n=1.5) Snell shift, plus a spherical bulge.
  float a=1.-clamp(-m.x/w,0.,1.);
  float hgt=w*pow(max(1.-a*a*a*a,0.),.25);
  float slope=a*a*a*pow(max(1.-a*a*a*a,1e-4),-.75);
  float th1=atan(slope), th2=asin(sin(th1)/1.5);
  float shift=hgt*tan(th1-th2);
  vec2 dir=m.yz/max(.001,length(m.yz));
  float bend=mix(a,sin(th1),.32);
  vec2 nxy=dir*bend*min(1.,length(m.yz)*1.2);
  nxy+=(1.-bend)*(.039*sin(p.yx*29.+sin(phase+p.xy*20.)+phase)+.09*sin(13.*p+phase*.63));
  vec3 n=normalize(vec3(nxy,sqrt(max(.001,1.-dot(nxy,nxy)))));
  vec3 eye=normalize(vec3(.26*p,-1.));
  vec3 ray=reflect(eye,n);
  float angle=clamp(-dot(eye,n),0.,1.);
  float fres=.055+.945*pow(1.-angle,4.);
  vec2 uv=p+refract(eye,n,1./1.5).xy*(.46+1.1*w)-dir*shift;
  vec2 fringe=dir*.017*bend;
  vec3 through=vec3(sky(uv+fringe).r,sky(uv).g,sky(uv-fringe).b);
  vec3 reflected=studio(ray,p,sweep);
  vec3 base=mix(key,fill,smoothstep(-.41,.42,p.x-.36*p.y+.16*sin(phase+p.y*7.)));
  float bright=.5+.5*cos(2.6*ray.x+4.*ray.y-.6*phase+6.*p.x);
  float caustic=bell((bend-.76+.12*ray.x+.08*sin(phase*.7))*15.);
  float rim=bell(m.x/(.0014+.043*w));
  vec3 tint=.5+.5*cos(vec3(.3,2.2,4.2)+11.*ray.z+5.*ray.x+phase*.54);
  vec3 col=through*(1.16+.78*bend)+base*(.10+.19*bright);
  col=col*(1.-fres)+reflected*(.46+.48*fres)*(.7+.3*tint);
  col+=caustic*mix(base,vec3(1.),.31)*(.35+1.52*bright);
  col+=rim*mix(base,vec3(1.),.6)*(.55+.65*bright);
  col+=vec3(1.)*pow(max(0.,dot(ray,normalize(vec3(-.43,.72,.55)))),280.)*2.;
  col+=mix(key,vec3(1.),.78)*.64*sweep*bell((bend-.55+.27*ray.y)*7.);
  return col;
}

vec3 motes(vec2 p,float z) {
  p+=vec2(.04*sin(phase*.7+p.y*3.+z),-.056*phase)*z;
  p*=8.5/z;
  vec2 cell=floor(p);
  float s=hash(cell+z);
  vec2 delta=fract(p)-.2-.6*vec2(hash(cell+.71),hash(cell+2.91));
  float l=length(delta);
  float r=.009+.052*pow(s,7.);
  float v=(.65*bell(l/r)+.17*bell(l/(r*2.5)))*smoothstep(.72,.96,s);
  return mix(key,fill,hash(cell+7.))*(.21+.13*sin(2.*phase+71.*s))*v;
}

void main() {
  vec2 screen=(gl_FragCoord.xy-.5*frame)*PX;
  float u=clockU;
  float pull=smoothstep(0.,.6,u);
  float zoom=.78+.25*pull-.03*smoothstep(.61,1.,u);
  vec2 p=screen*zoom;
  p.y-=.075;
  float y=p.y-floorY;
  float dist=max(0.,-y);
  float r=sqrt(p.x*p.x+dist*dist*4.);
  float launch=bell((r-1.92*u+.1)*4.3)*sin(117.*r-12.*phase);
  float rings=sin(r*104.-phase*6.)*bell((r-1.48*u+.36)*5.)
    +.56*sin(r*75.-phase*7.)*bell((r-1.68*u+.96)*6.);
  float waves=sin(53.*dist+sin(11.*p.x-phase*.5)+phase*.5)+.47*sin(109.*dist-2.*phase+p.x*5.)+
    .33*sin(317.*dist+.9*phase+sin(26.*p.x+phase));
  rings+=launch;
  float noise=hash(gl_FragCoord.xy)-.5;
  vec2 q=vec2(p.x,floorY+abs(y));
  q.y+=dist*(.36+.054*waves+.1*rings+noise*.024);
  q.x+=dist*.032*(waves+noise);
  float sweep=bell((p.x+.29*q.y-titleW*(u-.792)*5.1)/(.087+.056*titleW))*smoothstep(.57,.67,u);
  vec3 bg=sky(q);
  vec4 m=field(q);
  float halo=exp(-abs(m.x)*24.);
  bg+=mix(key,fill,smoothstep(-.5,.5,q.x))*(.049+.09*sweep)*halo;
  bg+=motes(q,1.23)+motes(q,.56);
  float aa=max(PX*.64,.62*fwidth(m.x));
  if(m.x<aa) bg=mix(glass(q,m,sweep),bg,smoothstep(-aa,aa,m.x));
  // The travelling strip crosses one selected corner of the actual word.
  vec2 a=q-glint;
  float moment=bell(((u-.792)-(glint.x+.29*glint.y)/(5.1*titleW))/.027);
  float star=1.6*bell(length(a)*113.)+.24*bell(length(a)*23.)
    +.69*bell(a.x*14.)*bell(a.y*601.)+.45*bell(a.x*489.)*bell(a.y*31.);
  bg+=mix(key,vec3(1.),.74)*moment*star;
  if(y<0.) {
    float az=bell((p.x+.07)*2.1);
    bg*=.58*exp(-dist*4.3);
    bg+=cool*.036;
    bg+=mix(key,fill,.45)*.26*pow(max(0.,rings),4.)*bell(dist*5.);
    bg+=mix(key,fill,smoothstep(-.34,.34,p.x))*az*(.1+.057*waves+.15*max(0.,rings))*exp(-dist*6.);
  }
  bg*=1.-.44*smoothstep(.24,.91,length(screen));
  // Soft highlight rolloff. Values here are display-referred.
  vec3 excess=max(bg-.72,vec3(0.));
  bg=min(bg,vec3(.72))+.28*(1.-exp(-excess/.28));
  gl_FragColor=vec4(bg+noise*.013,1.);
}
`;

export default function build({T,scene,width,height,random,prompt,seconds,smooth,lerp}) {
  const spec=describe(prompt,seconds), wide=width>height;
  const {tex,landings,glint,span,inkW,inkH,edge}=plate(T,spec.text,wide);
  const floorY=-Math.max(wide ? .233:.318,inkH/2+(wide ? .073:.105));
  const lift=spec.motion==='上涌';
  const [key,fill,cool]=(spec.palette==='琥珀'
    ? [[1,.64,.23],[1,.22,.16],[.48,.16,.07]]
    : [[.18,.81,1],[.54,.31,1],[.12,.32,.79]]).map(c=>new T.Vector3(...c));
  const beads=landings.map(()=>new T.Vector4());
  const props={frame:new T.Vector2(width,height),span,glint,letters:tex,edge,phase:0,clockU:0,
    beads,key,fill,cool,floorY,titleW:Math.max(.5,inkW),titleH:inkH};
  const uniforms=Object.fromEntries(Object.entries(props).map(([name,value])=>[name,{value}]));
  const mat=new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',fragmentShader});
  const surface=new T.Mesh(new T.PlaneGeometry(2,2),mat);
  surface.frustumCulled=false;
  scene.add(surface);
  return ({u})=>{
    uniforms.clockU.value=u;
    uniforms.phase.value=u*7.5;
    const pull=smooth(.03,.38,u), spread=smooth(.302,.565,u);
    const workingWidth=Math.max(inkW,wide ? .86:.56);
    beads.forEach((b,i)=>{
      const main=i<8, hero=i===3;
      const [tx,ty]=landings[i];
      const angle=2.39996*i+5.2*pull+.7*u;
      const scale=main?(hero ? .17:.045+random(i)*.044):.004+.027*random(i);
      const orbit=hero ? .032:main ? .19+random(i+100)*.23:.24+random(i+100)*.4;
      const satellite=!main && i%3!==1;
      const travel=smooth(.025+random(37+i)*.1+(satellite ? .125:0),.295+random(73+i)*.08+(satellite ? .177:0),u);
      const radius=scale*(1.-smooth(.396+Math.abs(tx)*.08,.602+Math.abs(tx)*.07+random(i+42)*.029,u));
      const arc=orbit*(1.-travel);
      const launchX=hero?-.066:(main?((i+.5)/8-.5)*workingWidth:(random(100+i)-.5)*workingWidth);
      const x=lift ? launchX*(1.-travel)+.03*Math.sin(angle) :
        Math.cos(angle)*arc*(wide?1.5:1.);
      const y=lift ? (floorY+scale*(hero ? .78:.44))*(1.-travel)+Math.sin(travel*Math.PI)*(.12+.15*random(i+151)) :
        Math.sin(angle)*arc*(wide ? .55:.92)+(hero ? .035:.08);
      const settle=.073*Math.sin((i+.4)*3.78+13.*u)*(1.-spread);
      const drift=satellite?smooth(.387,.563,u):spread;
      const ox=lerp(x,tx,drift);
      const oy=lerp(lerp(Math.max(floorY+(lift ? .72:1.2)*scale,y),settle,travel),ty,drift);
      b.set(ox,oy,radius,Math.max(.002,Math.min(radius*.9,.066)));
    });
  };
}
