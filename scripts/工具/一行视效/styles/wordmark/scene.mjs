/*
 * Rex Video wordmark. Reuse Rex Video motiontype's segmentation and the underdamped branch
 * derived from HyperFrames springEase.ts (HeyGen, Apache-2.0). See SOURCES.json.
 * The pleated parasol, lighting, glyph composition and choreography are original.
 */
export const style={lighting:false,shadows:false};
const chars=new Intl.Segmenter('zh-Hans',{granularity:'grapheme'});
const glyphs=text=>Array.from(chars.segment(text),s=>s.segment);
const quote=/「([^「」]*)」|『([^『』]*)』|“([^“”]*)”|"([^"]*)"|《([^《》]*)》|【([^【】]*)】/gu;
const clamp=x=>Math.min(1,Math.max(0,x));
const lerp=(a,b,t)=>a+(b-a)*t;
function smooth(a,b,u){const x=clamp((u-a)/(b-a));return x*x*(3-2*x)}
const pi=Math.PI;
const palettes={
  朱红:['#bd2d25','#80231f','#ffecc2','#292627','#f4ebd6'],
  青绿:['#147768','#0c4344','#ffeec8','#1a3733','#e4e8da'],
  靛蓝:['#255693','#17234f','#fff1d5','#172845','#eee8dc'],
  酸橙绿:['#b2da39','#5b7918','#273513','#1d2714','#edf0da']
};
const select=s=>/靛蓝|蓝色|深蓝|海蓝|藏青/.test(s)?'靛蓝':/酸橙绿|荧光绿/.test(s)?'酸橙绿':
  /青绿|绿色|翠绿|墨绿|青色/.test(s)?'青绿':/朱红|红色|赤红/.test(s)?'朱红':null;
function parse(prompt){
  // Identical adjacent mentions refer to one label. Never fold different titles.
  const mentions=Array.from(prompt.matchAll(quote),m=>m.slice(1).find(x=>x!==undefined));
  const tokens=mentions.filter((x,i)=>!i||x!==mentions[i-1]);
  const plain=prompt.replace(quote,' ').replace(/\s+/g,'');
  if(/[「」『』“”"《》【】]/u.test(plain))throw Error('大字归位需两组完整引号');
  if(!/(?:缩回|收回|缩成|缩进|缩到|缩小|缩为|缩入|归位|收成|退回|收拢|归入)/.test(plain)||
      /(?:不要|禁止|不许|避免|别|不|无需)(?:让|做|加)?(?:缩回|缩小|缩成|缩进|缩为|收回|归位|大字|字标|题字|标题)/.test(plain)||
      /(?:不要|禁止|不许|避免|别|不|无|无需)(?:出现|添加|加|显示|放|打上|保留|带)?(?:任何|一切)?(?:文字|字样|字(?:[，。！；、,.;!]|$))/.test(plain))
    throw Error('本镜仅支持明确要求单字缩回片名的动画');
  // Some directors restate the title before giving the two stage directions.
  // Only an identical, redundant introduction may be removed.
  if(tokens.length===3&&tokens[0]===tokens[2])tokens.shift();
  const [hero,text]=tokens;
  if(tokens.length!==2||glyphs(hero).length!==1||!/[\p{Script=Han}\p{Letter}\p{Number}]/u.test(hero))
    throw Error('用两组引号依次标出一个大字与完整片名');
  const letters=glyphs(text),anchor=letters.indexOf(hero);
  if(anchor<0)throw Error('完整片名中没有原来的大字，不能擅自改字');
  if(letters.filter(c=>c.trim()).length<2||letters.length>(/\p{Script=Han}/u.test(text)?8:16)||
      text!==text.trim()||/[\p{Control}\p{Format}]/u.test(text))
    throw Error('请输入可单行排下的片名，汉字最多 8 字，纯英数最多 16 字符');
  return {hero,text,anchor,palette:select(plain)};
}
export function checkSource(source,prompt){
  const src=parse(source),shot=parse(prompt);
  if(src.hero!==shot.hero||src.text!==shot.text)throw Error('请逐字保留原句的大字和片名，不增删字、空格或标点');
  if(src.palette&&src.palette!==shot.palette)throw Error('请保留指定纸伞颜色');
}
export function describe(prompt='',seconds=8){
  if(!Number.isInteger(seconds)||seconds<5||seconds>12)throw Error('字标需 5–12 整秒');
  const spec=parse(prompt);
  return {...spec,palette:spec.palette||'朱红',copy:[spec.hero,spec.text],
    events:['收拢','归位','落稳'].map((label,i)=>({label,start:+([.21,.57,.74][i]*seconds).toFixed(3)}))};
}

// HyperFrames Wobbly, adapted by Rex Video motiontype and scaled here for the ink settle.
function wobble(t){
  if(t<=0||t>=1)return clamp(t);
  const w=Math.sqrt(120),z=8/(2*w),d=w*Math.sqrt(1-z*z),s=t*1.25;
  return 1-Math.exp(-z*w*s)*(Math.cos(d*s)+z*w/d*Math.sin(d*s));
}

function rgb(T,hex){
  const value=parseInt(hex.slice(1),16);
  return new T.Vector3((value>>16)/255,(value>>8&255)/255,(value&255)/255);
}
function sheet(T,w,h){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const map=new T.CanvasTexture(canvas);
  map.minFilter=T.LinearMipmapLinearFilter;
  return {ctx:canvas.getContext('2d'),map};
}
const vertex=`
  varying vec2 p;
  void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
const grain=`
  float hash(vec2 q){
    vec3 r=fract(vec3(q.xyx)*vec3(.1071,.1311,.1213));
    r+=dot(r,r.yzx+33.33);
    return fract((r.x+r.y)*r.z);
  }
`;

// Paper and botanical shadows, rasterised once. No external images or glyphs.
function paper(T,w,h,random,color){
  const {ctx:c,map}=sheet(T,w,h);
  const m=Math.min(w,h);
  c.fillStyle=color;c.fillRect(0,0,w,h);
  c.save();
  c.filter='blur('+m*.021+'px)';
  c.fillStyle='#384534';c.strokeStyle='#384534';c.globalAlpha=.17;
  function twig(x,y,a,l,seed){
    c.save();c.translate(x,y);c.rotate(a);
    c.lineWidth=m*.014;c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(.54*l,-.16*l,l,.14*l);c.stroke();
    for(let j=0;j<11;j++){
      const z=.15+j*.08;
      c.save();c.translate(z*l,(-.32*z+.46*z*z)*l);
      c.rotate((j%2?1:-1)*(.64+.83*random(seed+j))+.35*z);
      const len=l*(.19+.27*random(seed+44+j));
      c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(.4*len,.19*len,len,.11*len);
      c.quadraticCurveTo(.46*len,-.13*len,0,0);c.fill();c.restore();
    }
    c.restore();
  }
  twig(-.12*m,.06*m,.29,.75*m,123);
  twig(w+.13*m,h-.13*m,3.45,.70*m,244);
  twig(w+.18*m,h-.34*m,4.22,.39*m,343);
  c.restore();
  c.lineWidth=Math.max(.48,m*.00067);c.lineCap='round';
  for(let i=0;i<1800;i++){
    const x=w*random(i+1600),y=h*random(i+4700),a=random(i+7100)*pi;
    c.strokeStyle=i%2?'rgba(124,82,37,.063)':'rgba(255,253,240,.19)';
    const l=m*(.003+.018*random(i+10800));
    c.beginPath();c.moveTo(x,y);c.lineTo(x+l*Math.cos(a),y+l*Math.sin(a));c.stroke();
  }
  return map;
}

// Each gore has a curved outer edge, raised bamboo ribs and a concave paper fold.
function canopy(T){
  const points=[],uv=[],faces=[],ribs=32,across=ribs*6,rows=12;
  for(let j=0;j<=rows;j++){
    const v=j/rows;
    for(let i=0;i<=across;i++){
      const a=i/across*2*pi, fold=Math.sin((i%6)/6*pi);
      const radius=v*(1-.028*fold);
      points.push(radius*Math.cos(a),radius*Math.sin(a),.245*(1-v*v)-fold*(.048*v+.005)*v);
      uv.push(i/6,v);
      if(i&&j){const q=j*(across+1)+i;faces.push(q-across-2,q-across-1,q,q-across-2,q,q-1)}
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(faces);
  g.computeVertexNormals();return g;
}
const parasolVertex=`
  varying vec2 st; varying vec3 n; varying vec3 localP;
  void main(){
    st=uv;n=normalMatrix*normal;localP=position;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;
const parasolFragment=grain+`
  uniform vec3 lacquer,edge;
  uniform float progress;
  varying vec2 st; varying vec3 n; varying vec3 localP;
  float line(float d,float width,float aa){return 1.-smoothstep(width,width+aa,abs(d));}
  void main(){
    float v=st.y,fold=fract(st.x),rib=min(fold,1.-fold);
    float a=max(fwidth(v)*.74,.0003);
    vec3 gold=vec3(.98,.76,.39);
    vec3 normal=normalize(n);
    float diffuse=.45+.55*dot(normal,normalize(vec3(-.52,.56,.72)));
    float gloss=pow(max(dot(normal,normalize(vec3(-.38,.31,.87))),0.),10.);
    vec3 c=mix(edge,lacquer,.57+.31*v+.075*cos(st.x*6.283185));
    c*=.81+.21*diffuse+.072*cos(st.x*3.141592);
    c+=vec3(1.,.62,.32)*gloss*.156;
    c*=1.-.17*line(rib*v,.019,a*3.);
    c=mix(c,gold,.33*line(rib*v,.004,a*3.)*smoothstep(.08,.25,v));
    c=mix(c,edge,.64*smoothstep(.96,.99,v));
    float band=line(v-.945,.004,a)+line(v-.914,.0017,a)*.7+line(v-.782,.0016,a)*.4;
    c=mix(c,gold,clamp(band,0.,1.)*.90);
    c+=line(v-.869,.003,a)*line(rib-.5,.043,.025)*gold*.65;
    float sweep=localP.x+.46*localP.y+1.5-3.*progress;
    c+=gold*.084*exp(-sweep*sweep*17.);
    c+=(hash(floor(localP.xy*786.))-.5)*.044;
    gl_FragColor=vec4(c,1.);
  }
`;

// A single mesh per original grapheme. The lead mesh stays alive for the entire shot.
function lettering(T,text,anchor){
  const {ctx}=sheet(T,32,32);
  const font=s=>'900 '+s+'px "Songti SC","STSong","Noto Serif CJK SC","Times New Roman",serif';
  const parts=glyphs(text),size=512;
  ctx.font=font(size);
  const metrics=parts.map(ch=>ctx.measureText(ch));
  const top=Math.max(...metrics.map(m=>m.actualBoundingBoxAscent))/size;
  const bottom=Math.max(...metrics.map(m=>m.actualBoundingBoxDescent))/size;
  let pen=0;
  const rows=parts.map((ch,i)=>{
    const m=metrics[i],isHero=i===anchor;
    const advance=m.width/size,boxWidth=(m.actualBoundingBoxLeft+m.actualBoundingBoxRight)/size;
    const width=Math.max(advance,boxWidth);
    const slot=isHero?1.53:width+.075;
    const center=pen+slot/2;pen+=slot;
    if(!ch.trim())return {ch,center};
    const res=isHero?1100:440,pad=.065;
    const height=(m.actualBoundingBoxAscent+m.actualBoundingBoxDescent)/size;
    const {ctx:c,map}=sheet(T,Math.ceil((boxWidth+2*pad)*res),Math.ceil((height+2*pad)*res));
    c.font=font(res);c.fillStyle='white';c.textBaseline='alphabetic';
    const ink=c.measureText(ch);
    c.fillText(ch,(c.canvas.width+ink.actualBoundingBoxLeft-ink.actualBoundingBoxRight)/2,
      (c.canvas.height+ink.actualBoundingBoxAscent-ink.actualBoundingBoxDescent)/2);
    return {ch,center,map,bw:c.canvas.width/res,bh:c.canvas.height/res,ink:Math.max(height,boxWidth),
            offset:((m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/size-top+bottom)/2};
  });
  for(const row of rows)row.center-=pen/2;
  return {rows,length:pen};
}

export default function build(k){
  const {T,scene,mesh,prompt,width:w,height:h,seconds,random,view}=k;
  const spec=describe(prompt,seconds),color=palettes[spec.palette];
  const m=Math.min(w,h),W=w/m,H=h/m;
  const plane=new T.PlaneGeometry(1,1);
  function layer(geometry,uniforms,shader,vs=vertex,alpha=false){
    const mat=new T.ShaderMaterial({uniforms,vertexShader:vs,fragmentShader:shader,
      transparent:alpha,depthWrite:!alpha,side:T.DoubleSide});
    const obj=mesh(geometry,mat);obj.castShadow=obj.receiveShadow=false;return obj;
  }
  const base=layer(plane,{paper:{value:paper(T,w,h,random,color[4])},t:{value:0}},grain+`
    uniform sampler2D paper;uniform float t;varying vec2 p;
    void main(){
      vec2 q=(p-.5)*.986+.5+.004*vec2(sin(t*.59),cos(t*.68));
      vec3 c=texture2D(paper,q).rgb;
      c*=1.-.081*dot(p-.5,p-.5);
      c+=(hash(floor(gl_FragCoord.xy))-.5)*.035;
      gl_FragColor=vec4(c,1.);
    }
  `);
  base.position.z=-.18;base.scale.set(W*1.05,H*1.05,1);
  const shade=layer(plane,{},`
    varying vec2 p;
    void main(){
      float d=length(p-.5)*2.;
      gl_FragColor=vec4(.18,.085,.025,.28*(1.-smoothstep(.56,.96,d)));
    }`,vertex,true);
  shade.position.z=-.09;shade.renderOrder=1;
  const canopyMesh=layer(canopy(T),{lacquer:{value:rgb(T,color[0])},edge:{value:rgb(T,color[1])},
      progress:{value:0}},parasolFragment,parasolVertex);
  const letters=lettering(T,spec.text,spec.anchor),slot=letters.rows[spec.anchor];
  const em=Math.min(.355,.865*W/letters.length);
  const heroMax=.82/slot.ink;
  for(const [i,q] of letters.rows.entries()){
    if(!q.map)continue;
    const isHero=i===spec.anchor;
    q.mesh=layer(plane,{art:{value:q.map},ink:{value:rgb(T,isHero?color[2]:color[3])},reveal:{value:0},
      hero:{value:isHero?1:0}},grain+`
      varying vec2 p;
      uniform sampler2D art;uniform vec3 ink;uniform float reveal,hero;
      void main(){
        float mask=texture2D(art,p).a;
        float d=1.-p.y+.12*p.x+.035*sin(p.x*14.+p.y*24.);
        float show=1.-smoothstep(reveal*1.3-.13,reveal*1.3,d);
        vec3 c=ink*(.963+.037*p.y);
        c+=(hash(floor(p*550.))-.5)*.037;
        gl_FragColor=vec4(c,mask*mix(show,1.,hero));
      }`,vertex,true);
    q.mesh.renderOrder=isHero?4:3;
    q.mesh.material.depthTest=false;
  }
  const dist=12;
  return ({u,t})=>{
    view({az:0,elev:0,dist,fov:2*Math.atan(H*.5/dist)*180/pi,target:[0,0,0]});
    base.material.uniforms.t.value=t;
    const p=smooth(.215,.598,u),settle=wobble(clamp((u-.52)/.19));
    const breath=1+.035*smooth(0,.22,u);
    const finalX=slot.center*em;
    const x=finalX*p,y=.063*Math.sin(p*pi);
    const size=lerp(heroMax*breath,em,p)*(1-.045*(settle-1)*p);
    const radius=lerp(.672*breath,.721*em,p)*(1-.045*(settle-1)*p);
    canopyMesh.position.set(x,y,0);
    canopyMesh.scale.setScalar(radius);
    canopyMesh.rotation.set(.065*Math.sin(u*2*pi)*(1-p)+.13*Math.sin(p*pi),
      -.082*Math.sin(u*pi)*(1-p)-.17*Math.sin(p*pi),.38*t*(1-p)+1.42*p+.08*u);
    canopyMesh.material.uniforms.progress.value=smooth(.02,.505,u);
    shade.position.set(x+.024*radius,y-.103*radius,-.09);
    shade.scale.setScalar(radius*2.67);
    for(const [i,q] of letters.rows.entries()){
      if(!q.mesh)continue;
      const primary=i===spec.anchor;
      const distance=Math.abs(i-spec.anchor)/Math.max(1,spec.anchor,letters.rows.length-1-spec.anchor);
      const a=.475+.124*distance,enter=smooth(a,a+.168,u),lift=wobble((u-a)/.19);
      const px=primary?x:q.center*em;
      const py=primary?y:em*(q.offset-(1-lift)*.28);
      const s=primary?size:em*(.89+.11*enter);
      const z=primary?.342:.27;
      const perspective=(dist-z)/dist;
      q.mesh.position.set(px*perspective,py*perspective,z);
      q.mesh.scale.set(q.bw*s*perspective,q.bh*s*perspective,1);
      q.mesh.visible=primary||enter>0;
      q.mesh.material.uniforms.reveal.value=enter;
    }
  };
}
