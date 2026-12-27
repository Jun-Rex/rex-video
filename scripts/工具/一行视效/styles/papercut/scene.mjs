/*
 * A fast javascript implementation of simplex noise by Jonas Wagner

Based on a speed-improved simplex noise algorithm for 2D, 3D and 4D in Java.
Which is based on example code by Stefan Gustavson (stegu@itn.liu.se).
With Optimisations by Peter Eastman (peastman@drizzle.stanford.edu).
Better rank ordering method by Stefan Gustavson in 2012.

 Copyright (c) 2024 Jonas Wagner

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


// simplex-noise.js 4.0.3, MIT. Only 2D retained, types stripped, seeded by the host.
const SQRT3 = Math.sqrt(3.0);
const SQRT5 = Math.sqrt(5.0);
const F2 = 0.5 * (SQRT3 - 1.0);
const G2 = (3.0 - SQRT3) / 6.0;
const fastFloor = (x) => Math.floor(x) | 0;

const grad2 = new Float64Array([1, 1,
  -1, 1,
  1, -1,

  -1, -1,
  1, 0,
  -1, 0,

  1, 0,
  -1, 0,
  0, 1,

  0, -1,
  0, 1,
  0, -1]);

function createNoise2D(random) {
  const perm = buildPermutationTable(random);
  // precalculating this yields a little ~3% performance improvement.
  const permGrad2x = new Float64Array(perm).map(v => grad2[(v % 12) * 2]);
  const permGrad2y = new Float64Array(perm).map(v => grad2[(v % 12) * 2 + 1]);
  return function noise2D(x, y) {
    // if(!isFinite(x) || !isFinite(y)) return 0;
    let n0 = 0; // Noise contributions from the three corners
    let n1 = 0;
    let n2 = 0;
    // Skew the input space to determine which simplex cell we're in
    const s = (x + y) * F2; // Hairy factor for 2D
    const i = fastFloor(x + s);
    const j = fastFloor(y + s);
    const t = (i + j) * G2;
    const X0 = i - t; // Unskew the cell origin back to (x,y) space
    const Y0 = j - t;
    const x0 = x - X0; // The x,y distances from the cell origin
    const y0 = y - Y0;
    // For the 2D case, the simplex shape is an equilateral triangle.
    // Determine which simplex we are in.
    let i1, j1; // Offsets for second (middle) corner of simplex in (i,j) coords
    if (x0 > y0) {
      i1 = 1;
      j1 = 0;
    } // lower triangle, XY order: (0,0)->(1,0)->(1,1)
    else {
      i1 = 0;
      j1 = 1;
    } // upper triangle, YX order: (0,0)->(0,1)->(1,1)
    // A step of (1,0) in (i,j) means a step of (1-c,-c) in (x,y), and
    // a step of (0,1) in (i,j) means a step of (-c,1-c) in (x,y), where
    // c = (3-sqrt(3))/6
    const x1 = x0 - i1 + G2; // Offsets for middle corner in (x,y) unskewed coords
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1.0 + 2.0 * G2; // Offsets for last corner in (x,y) unskewed coords
    const y2 = y0 - 1.0 + 2.0 * G2;
    // Work out the hashed gradient indices of the three simplex corners
    const ii = i & 255;
    const jj = j & 255;
    // Calculate the contribution from the three corners
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 >= 0) {
      const gi0 = ii + perm[jj];
      const g0x = permGrad2x[gi0];
      const g0y = permGrad2y[gi0];
      t0 *= t0;
      // n0 = t0 * t0 * (grad2[gi0] * x0 + grad2[gi0 + 1] * y0); // (x,y) of grad3 used for 2D gradient
      n0 = t0 * t0 * (g0x * x0 + g0y * y0);
    }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 >= 0) {
      const gi1 = ii + i1 + perm[jj + j1];
      const g1x = permGrad2x[gi1];
      const g1y = permGrad2y[gi1];
      t1 *= t1;
      // n1 = t1 * t1 * (grad2[gi1] * x1 + grad2[gi1 + 1] * y1);
      n1 = t1 * t1 * (g1x * x1 + g1y * y1);
    }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 >= 0) {
      const gi2 = ii + 1 + perm[jj + 1];
      const g2x = permGrad2x[gi2];
      const g2y = permGrad2y[gi2];
      t2 *= t2;
      // n2 = t2 * t2 * (grad2[gi2] * x2 + grad2[gi2 + 1] * y2);
      n2 = t2 * t2 * (g2x * x2 + g2y * y2);
    }
    // Add contributions from each corner to get the final noise value.
    // The result is scaled to return values in the interval [-1,1].
    return 70.0 * (n0 + n1 + n2);
  };
}

function buildPermutationTable(random) {
  const tableSize = 512;
  const p = new Uint8Array(tableSize);
  for (let i = 0; i < tableSize / 2; i++) {
    p[i] = i;
  }
  for (let i = 0; i < tableSize / 2 - 1; i++) {
    const r = i + ~~(random() * (256 - i));
    const aux = p[i];
    p[i] = p[r];
    p[r] = aux;
  }
  for (let i = 256; i < tableSize; i++) {
    p[i] = p[i - 256];
  }
  return p;
}

// Rex Video papercut. Geometry, ornaments, rig and choreography authored here.
export const style={lighting:false,shadows:true};
const {sin,cos,PI}=Math, tau=2*PI;
const palette={
  red:   ['#380a1c','#701022','#a51222','#dc302c','#fc6741','#ffada0','#ffe2a3'],
  jade:  ['#062734','#024741','#08665a','#0e9381','#5bd9b2','#d1f6ce','#ffdf9c'],
  blue:  ['#0c1128','#202450','#243a72','#2462a1','#67a7d6','#bde1ff','#ffe5a9'],
  pink:  ['#3d112a','#762947','#a73b57','#e2687b','#f69994','#ffe0b9','#ffdf9f']
};
const quote=/[「『“‘【《"]([^」』”’】》"]*)[」』”’】》"]/gu;
function parse(prompt){
  const quoted=Array.from(prompt.matchAll(quote),m=>{
    const pair='」』”’】》"'['「『“‘【《"'.indexOf(m[0][0])];
    if(m[0].at(-1)!==pair)throw Error('贺卡短句的左右引号须配对');
    return m[1];
  });
  const s=prompt.replace(quote,'');
  if(quoted.length>1||/[「『“‘【《"」』”’】》]/u.test(s)) throw Error('剪纸贺卡请只用一对「」标明完整短句');
  const noText=/不写字|无字|不要文字|不加文字|没有文字|无文字/.test(s);
  const text=quoted[0]??'';
  if(quoted.length && (noText||!text.trim()||[...text].length>8||!/^[\p{Script=Han}A-Za-z0-9 ，。！？、·]+$/u.test(text))) throw Error('贺卡短句限1至8个中文、英文或数字，可带中文标点，不能同时指定无字');
  if(!text&&!noText&&/(?:写上|题字|落款|祝福语|贺词|印上)\s*[:：]?\s*[\p{L}\d]/u.test(s))throw Error('请用「」标明剪纸贺卡要显示的短句');
  const season=/夏|莲|荷/.test(s)?'summer':/秋|枫/.test(s)?'autumn':/冬|雪|腊梅/.test(s)?'winter':'spring';
  const specified=/红金|朱红|红色|大红|绛红|中国红/.test(s)?'red':/靛|蓝/.test(s)?'blue':/粉/.test(s)?'pink':/青绿|翡翠|碧绿|青色|绿色|竹青|翠绿/.test(s)?'jade':null;
  const color=specified??({summer:'jade',winter:'blue',autumn:'red',spring:'red'}[season]);
  const koi=/鱼|锦鲤|鲤/.test(s), butterfly=/蝶/.test(s);
  if(koi&&butterfly)throw Error('一张贺卡的主角从锦鲤和蝴蝶中选一个');
  const subject=koi?'koi':butterfly?'butterfly':/新年|春节|新春|年节|元旦/.test(s)?'koi':'butterfly';
  return {subject,season,color,text};
}
export function describe(prompt='',seconds=8) {
  if(!Number.isInteger(seconds)||seconds<5||seconds>12) throw Error('剪纸贺卡时长为5至12整秒');
  return {...parse(prompt),seconds};
}
export function checkSource(source,prompt){
  const expected=parse(source),got=parse(prompt);
  if(expected.text!==got.text)throw Error('剪纸贺卡祝福须与原句逐字一致，未指定时不写字');
  const s=source.replace(quote,'');
  for(const [field,pattern] of [['subject',/鱼|鲤|蝶/],['season',/春|夏|秋|冬|雪|枫|莲|荷/],['color',/红金|朱红|红色|大红|绛红|中国红|靛|蓝|粉|青绿|翡翠|碧绿|青色|绿色|竹青|翠绿/]]){
    if(pattern.test(s)&&expected[field]!==got[field])throw Error('贺卡的主角、季节或纸色与原句不符');
  }
}

// Seeded pulp at two scales and short fibres, drawn once. World-space extrusion UV.
function pulpTexture(T,random){
  let seed=0;
  const noise=createNoise2D(()=>random(3000+seed++));
  const c=document.createElement('canvas');c.width=c.height=512;
  const ctx=c.getContext('2d'), p=ctx.createImageData(512,512);
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
    const i=4*(512*y+x);
    const v=232+8*noise(x*.019,y*.022)+15*noise(x*.21,y*.36)+27*(random(51121+i)-.5);
    p.data.set([v,v,v,255],i);
  }
  ctx.putImageData(p,0,0);
  for(let i=0;i<2400;i++){
    const x=512*random(i*5),y=512*random(i*5+1),a=tau*random(i*5+2),d=2+random(i*5+3)*10;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+d*cos(a),y+.6*d*sin(a));
    ctx.strokeStyle=random(i*5+4)<.5?'#ffffff82':'#4d210d26';ctx.stroke();
  }
  const tex=new T.CanvasTexture(c);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
  tex.repeat.set(.53,.53);return tex;
}

// Adapted from Rex VFX dive-into-a-word / mkui.py via Rex Video recipes/word raster().
// MIT © 2026 Rex. Integrate 8x8 alpha samples per pixel and optically centre
// each glyph horizontally. A shared baseline keeps punctuation at text height.
function greetingMask(T,text){
  const n=144,ss=8,letters=[...text],w=n*letters.length;
  const mask=document.createElement('canvas');mask.width=w;mask.height=n;
  const c=mask.getContext('2d'),dest=c.createImageData(w,n);
  const tile=document.createElement('canvas');tile.width=tile.height=n*ss;
  const ctx=tile.getContext('2d',{willReadFrequently:true});
  ctx.font='700 944px "Songti SC","STSong","Noto Serif CJK SC",serif';
  const bounds=ctx.measureText(text);
  const baseline=tile.height/2+(bounds.actualBoundingBoxAscent-bounds.actualBoundingBoxDescent)/2;
  letters.forEach((letter,j)=>{
    const b=ctx.measureText(letter);
    ctx.clearRect(0,0,tile.width,tile.height);
    ctx.fillText(letter,tile.width/2+(b.actualBoundingBoxLeft-b.actualBoundingBoxRight)/2,baseline);
    const data=ctx.getImageData(0,0,tile.width,tile.height).data;
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      let a=0;
      for(let yy=0;yy<ss;yy++)for(let xx=0;xx<ss;xx++)a+=data[4*((y*ss+yy)*tile.width+x*ss+xx)+3];
      const idx=4*(w*y+n*j+x);
      dest.data[idx]=255;dest.data[idx+1]=244;dest.data[idx+2]=198;dest.data[idx+3]=Math.round(a/(ss*ss));
    }
  });
  c.putImageData(dest,0,0);
  const tex=new T.CanvasTexture(mask);tex.colorSpace=T.SRGBColorSpace;
  return tex;
}

export default function build(k) {
  const {T,scene,renderer,random,view,mesh,box,group,smooth,seg,E}=k;
  const {season,color,text,subject}=describe(k.prompt,k.seconds);
  const wide=k.width>k.height;
  const W=wide?3.86:2.22,H=wide?2.34:3.28,cy=wide?.32:.36;
  const paper=pulpTexture(T,random), colors=palette[color];
  const glint={value:0};
  function mat(color,foil=false) {
    const m=new T.MeshPhongMaterial({color,map:paper,bumpMap:paper,bumpScale:.008,
      specular:foil?'#ba8848':'#21130d',shininess:foil?34:8});
    // Foil catches a travelling softbox. Nonmetal sheets get warm bounce
    // from the die-cut opening, fading toward the edges of the card.
    m.customProgramCacheKey=()=>foil?'foil-v1':'pulp-v1';
    m.onBeforeCompile=shader=>{
      shader.uniforms.sweep=glint;
      shader.vertexShader='varying vec3 printPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n printPos=(modelMatrix*vec4(position,1.0)).xyz;');
      shader.fragmentShader='uniform float sweep; varying vec3 printPos;\n'+shader.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\n'+(foil?
        'float u=printPos.x+printPos.y*.356-sweep; float light=exp(-u*u*2.7); diffuseColor.rgb*=mix(vec3(.91,.78,.52),vec3(1.59,1.79,2.35),light);':
        'float d=length(printPos.xy-vec2(0.,.33)); diffuseColor.rgb*=mix(vec3(1.29,1.05,.97),vec3(.52,.38,.49),smoothstep(1.25,3.8,d));'));
    };
    return m;
  }
  const [dark,deep,shade,base,light,pale]=colors.map(c=>mat(c)),gold=mat(colors[6],true);
  const white=mat('#fff3dc'),coral=mat('#fa4931'),black=mat('#370d1b'),honey=mat('#ffae40',true);
  const flowerColor={spring:[light,pale,white],summer:[mat('#f38c92'),mat('#ffcdc0'),white],
    autumn:[coral,mat('#ed7829'),honey],winter:[white,pale,white]}[season];
  const animations=[];
  const path=()=>new T.Shape();
  function poly(vertices){
    const s=path();vertices.forEach(([x,y],i)=>i?s.lineTo(x,y):s.moveTo(x,y));s.closePath();return s;
  }
  const rect=(x,y,w,h)=>poly([[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);
  const oval=(x,y,rx,ry=rx,a=0)=>path().absellipse(x,y,rx,ry,0,tau,false,a);
  const slit=(x,y,w,h,a=0)=>poly([[0,h],[w,0],[0,-h],[-w,0]].map(([u,v])=>[x+u*cos(a)-v*sin(a),y+u*sin(a)+v*cos(a)]));
  function contour(r,amp=0,n=12){
    return poly(Array.from({length:192},(_,i)=>{
      const a=i*tau/192,d=r+amp*cos(n*a);return [d*cos(a),d*sin(a)];
    }));
  }
  const pierce=(s,...holes)=>{s.holes.push(...holes);return s;};
  function press(s,depth=.018,edge=.0025){
    return new T.ExtrudeGeometry(s,{depth,bevelEnabled:!!edge,bevelSegments:1,bevelSize:edge,bevelThickness:edge,curveSegments:10});
  }
  const sheet=(s,m,p,x=0,y=0,z=0,depth=.018,edge=.0025)=>mesh(press(s,depth,edge),m,[x,y,z],p);
  const foil=(s,p,x=0,y=0,z=0)=>sheet(s,gold,p,x,y,z,.006,.001);
  const line=(p,x,y,z,w,h,m=gold)=>box([w,h,.009],m,[x,y,z],p);
  const hinge=(p,x,y,z,a)=>{const g=group([x,y,z],p);g.rotation.z=a;return g;};
  const sides=[-1,1];
  // Real cast shadows in the cutouts, warm satin glints at grazing angles.
  scene.background=new T.Color(colors[0]);
  scene.add(new T.HemisphereLight('#fff0df','#ffdbca',1.02));
  const key=new T.DirectionalLight('#ffebd2',2.32);
  key.position.set(-4.7,4.9,8.5);key.castShadow=true;
  Object.assign(key.shadow.camera,{left:-5,right:5,top:5,bottom:-5,near:1,far:25});
  key.shadow.mapSize.set(2048,2048);key.shadow.bias=-.00014;key.shadow.normalBias=.005;
  key.shadow.radius=3;renderer.shadowMap.type=T.PCFShadowMap;
  scene.add(key);
  const fill=new T.DirectionalLight('#ffe7ce',.62);fill.position.set(2,-1,4);scene.add(fill);
  box([24,24,.06],dark,[0,0,-.72]);
  const back=group();
  box([2*W+.08,2*H+.08,.12],deep,[0,0,-.28],back,.03);
  // Paper lightbox. Only this rear face glows.
  const glow=document.createElement('canvas');glow.width=glow.height=768;
  const ctx=glow.getContext('2d'),g=ctx.createRadialGradient(368,410,0,384,384,384);
  g.addColorStop(0,'#fff7da');g.addColorStop(.62,'#ffdf93');g.addColorStop(1,'#f78d36');
  ctx.fillStyle=g;ctx.fillRect(0,0,768,768);ctx.globalCompositeOperation='multiply';ctx.drawImage(paper.image,0,0,768,768);
  const backlight=new T.CanvasTexture(glow);backlight.colorSpace=T.SRGBColorSpace;
  const lamp=new T.MeshLambertMaterial({map:backlight,emissiveMap:backlight,emissive:'#ffffff',emissiveIntensity:.29});
  mesh(new T.PlaneGeometry(3.6,3.6),lamp,[0,cy,-.205],back);
  // Four nested pierced layers extend along Z, from compressed to an open bellows.
  const layers=[];
  for(const [i,[r,amp,m]] of [[1.22,.025,honey],[1.36,.073,light],[1.535,.088,base],[1.765,.087,shade]].entries()){
    const layer=group([0,cy,0],back);layers.push(layer);
    const border=rect(-W,-H-cy,2*W,2*H);
    pierce(border,contour(r,amp));
    if(i===3)for(let j=0;j<48;j++){
      const a=j*tau/48,d=r+.121+amp*.8*cos(12*a);
      pierce(border,slit(d*cos(a),d*sin(a),.028,.056,a));
    }
    sheet(border,m,layer,0,0,0,.023);
    if(i!==1)foil(pierce(contour(r+.037,amp),contour(r+.022,amp)),layer,0,0,.027);
    animations.push(u=>{
      const open=smooth(.155+i*.025,.435+i*.026,u);
      layer.position.z=-.154+.048*i+open*(.096+.125*i);
    });
  }
  const face=layers[3];
  function border(p,x0,y0,x1,y1,z,w){
    for(const x of [x0,x1])line(p,x,(y0+y1)/2,z,w,y1-y0);
    for(const y of [y0,y1])line(p,(x0+x1)/2,y,z,x1-x0,w);
  }
  border(face,-W+.086,-H-cy+.086,W-.086,H-cy-.086,.035,.018);
  // Foil blossoms, suspended tassels and a matching pair of cover leaves.
  function rosette(p,x,y,z,r,n=8){
    const outer=contour(r*.86,r*.14,n);pierce(outer,oval(0,0,.18*r));
    for(let i=0;i<n;i++){
      const a=i*tau/n;
      pierce(outer,oval(.59*r*cos(a),.59*r*sin(a),.23*r,.082*r,a));
    }
    return foil(outer,p,x,y,z);
  }
  for(const side of sides){
    const door=group([side*W,0,.54]);door.scale.x=-side;
    const leaf=rect(0,-H,W-.011,2*H);
    for(const sign of sides){
      const holes=wide?7:4;
      for(let i=0;i<holes;i++){
        const x=(i+.5)*(W-.5)/holes+.25;
        for(let j=0;j<(wide?2:5);j++){
          const y=sign*(H-.43-j*.347);
          if(j===0||j===1||Math.abs(x-W*.5)>.25)
            pierce(leaf,slit(x,y,.17,.144));
        }
      }
    }
    sheet(leaf,base,door,0,0,0,.045);
    border(door,.09,-H+.09,W-.09,H-.09,.058,.015);
    border(door,.15,-H+.15,W-.15,H-.15,.058,.008);
    // A pierced rosette lock on each door.
    const cx=W*.5,r=wide?1.07:.85;
    const seal=group([cx,0,.056],door);
    sheet(contour(r,.062,8),shade,seal,0,0,0,.025);
    foil(pierce(contour(r-.02,.062,8),contour(r-.044,.062,8)),seal,0,0,.035);
    rosette(seal,0,0,.056,r*.75,12);
    sheet(oval(0,0,r*.35),deep,seal,0,0,.079);
    rosette(seal,0,0,.107,r*.28,6);
    for(const i of sides){
      line(door,cx,i*(H+r+.05)*.5,.068,.021,H-r-.05);
      foil(slit(cx,i*(r+.23),.09,.156),door,0,0,.078);
    }
    const fittings=group([W-.235,0,.08],door);
    sheet(oval(0,0,.085),gold,fittings);
    const ring=foil(pierce(oval(0,-.13,.13),oval(0,-.13,.106)),fittings,0,0,.045);
    animations.push(u=>{
      const a=E.soft(seg(u,.026,.36));
      door.rotation.y=side*(2.22*a+.035*sin(a*PI));
      ring.rotation.x=-.27-.39*sin(a*4*PI)*sin(a*PI);
    });
  }
  // Corner fretwork on the inner leaf. A paired fan fills the tall lintel.
  const fret=press(poly([[0,0],[.44,0],[.44,.027],[.168,.027],[.168,.168],[.072,.168],[.072,.074],
    [.122,.074],[.122,.096],[.096,.096],[.096,.141],[.141,.141],[.141,.027],[.027,.027],
    [.027,.44],[0,.44]]),.005,.001);
  for(const sx of sides)for(const sy of sides){
    const ornament=mesh(fret,gold,[sx*(W-.15),sy*(H-.15)-cy,.031],face);
    ornament.scale.set(-sx,-sy,1);
  }
  const fan=press(pierce(path().moveTo(0,0).quadraticCurveTo(-.16,.32,0,.54)
    .quadraticCurveTo(.16,.32,0,0),slit(0,.29,.042,.148)),.008,.0014);
  if(!wide){
    for(let i=-5;i<=5;i++){
      const plume=mesh(fan,gold,[0,2.038,.058+i*.001],face);
      plume.rotation.z=i*.262;plume.scale.y=1.24-.047*Math.abs(i);
    }
    for(const side of sides){
      foil(slit(.842*side,2.183,.16,.044),face,0,0,.043);
      foil(slit(1.128*side,2.183,.056,.033),face,0,0,.043);
    }
    rosette(face,0,2.031,.089,.131,8);
  }else{
    for(const side of sides){
      const corner=group([side*2.89,-1.42,.061],face);
      for(let i=-3;i<=3;i++){
        const plume=mesh(fan,gold,[0,0,i*.001],corner);
        plume.rotation.z=i*.43;plume.scale.y=1.12-.077*Math.abs(i);
      }
      rosette(corner,0,0,.02,.104,8);
    }
  }
  // Botanical clusters on folded stems. Springs and winters have round petals,
  // the lotus has pointed tips, autumn swaps in a five-lobed leaf.
  function petal(pointed) {
    const a=path().moveTo(0,0);
    if(pointed)a.bezierCurveTo(-.36,.37,-.26,.73,0,1).bezierCurveTo(.26,.73,.36,.37,0,0);
    else a.bezierCurveTo(-.67,.47,-.46,1.1,0,.94).bezierCurveTo(.46,1.1,.67,.47,0,0);
    return pierce(a,slit(0,.44,.057,.236));
  }
  const round=press(petal(false),.024),pointed=press(petal(true),.024);
  const maple=press(pierce(poly([[0,0],[-.45,.11],[-.34,.21],[-.69,.57],[-.32,.53],
    [-.36,.76],[-.13,.65],[0,1],[.13,.65],[.36,.76],[.32,.53],[.69,.57],
    [.34,.21],[.45,.11]]),slit(0,.44,.042,.34),slit(-.23,.32,.034,.176,.91),slit(.23,.32,.034,.176,-.91)),.025);
  function blossom(p,x,y,z,r,delay,phase) {
    const head=hinge(p,x,y,z,phase);head.scale.setScalar(r);
    if(season==='autumn'){
      mesh(maple,flowerColor[0],[0,0,0],head);mesh(maple,flowerColor[1],[0,0,.09],head).rotation.z=.72;
      mesh(maple,flowerColor[2],[0,0,.16],head).rotation.z=-.67;
    }else{
      const lotus=season==='summer',n=lotus?9:5;
      for(let row=0;row<(season==='spring'||lotus?2:1);row++){
        for(let j=0;j<n;j++){
          const base=hinge(head,0,0,.07+row*.12+j*.003,tau*(j+.5*row)/n);
          const leaf=mesh(lotus?pointed:round,flowerColor[row],[0,0,0],base);
          leaf.scale.setScalar(1-.36*row);
          animations.push(u=>{
            const v=smooth(delay+.034*row+.003*j,delay+.201+.034*row+.003*j,u);
            leaf.rotation.x=(1-v)*1.45+v*(.145+.29*row+.07*sin(phase+j));
          });
        }
      }
      rosette(head,0,0,.35,.29,8);sheet(oval(0,0,.12),honey,head,0,0,.389);
    }
    animations.push(u=>{
      const v=smooth(delay-.064,delay+.19,u);
      head.rotation.z=phase-.54*(1-v);
      head.rotation.x=-.85*(1-v);head.scale.setScalar(r*(.35+.65*v));
    });
  }
  for(const side of sides){
    const branch=group([side*(wide?1.71:1.55),-1.24,.055],face);
    branch.scale.x=side*(wide?1:.92);
    sheet(path().moveTo(-.92,-.42).bezierCurveTo(-.28,-.29,.19,.11,.22,1.39)
      .bezierCurveTo(.13,.83,.02,.14,-.92,-.42),gold,branch,0,0,.012);
    for(let j=0;j<8;j++){
      const angle=-1.8+j*.271, x=.02+.69*sin(angle),y=.85-.99*cos(angle);
      const leaf=mesh(pointed,j%3===1?gold:base,[x,y,.047+.005*j],branch);
      leaf.scale.setScalar(.377+.099*cos(1.7*j));leaf.rotation.z=-1.32+angle*.93;
    }
    blossom(branch,-.22,.07,.128,.56,.345+.026*side,.36+side*.2);
    blossom(branch,-.74,-.18,.166,.29,.411-.015*side,-.63);
    blossom(branch,.086,.59,.154,.32,.467+.03*side,.3);
    // Long hanging ornaments fill the outer edges of a landscape card.
    const x=side*(wide?2.89:1.84),y=H-cy;
    const charm=group([x,y-.1,.071],face);
    const length=wide?1.63:.7;
    line(charm,0,-length*.5,0,.015,length);
    const knot=hinge(charm,0,-length,.01,PI/4);knot.scale.setScalar(wide?1.2:.74);
    sheet(rect(-.27,-.27,.54,.54),base,knot);
    border(knot,-.244,-.244,.244,.244,.03,.016);
    rosette(knot,0,0,.036,.22);
    const top=length+(wide?.43:.276);
    for(let j=-3;j<=3;j++)line(charm,.022*j,-top-.24,.02,.016,.56-.009*Math.abs(j),j%3?light:gold);
    animations.push(u=>{charm.rotation.z=.127*Math.exp(-4*Math.max(0,u-.22))*sin(25*u+.42*side);});
  }
  // The hero rises through the aperture on a folded-paper support.
  const support=group([0,cy-1.02,-.126]);
  const hero=group([0,1.02,0],support);
  // Rise through the opening, bank across its rim, then return before the greeting hold.
  const flight=u=>smooth(.265,.489,u)-smooth(.604,.824,u);
  function butterfly(){
    const beat=(u,t)=>tau*(1.72*t+.51*smooth(.244,.517,u)+.039*sin(6.4*t));
    animations.push((u,t)=>{
      const rise=smooth(.223,.396,u),air=flight(u),bank=sin(14.3*(u-.316));
      const beatPhase=beat(u,t),hover=sin(beatPhase-.78);
      const sway=air*bank;
      support.position.set(
        wide?2.017*air+.085*rise*sin(11*u):.376*sway+.081*rise*sin(11*u),
        cy-.114*sin(PI*rise)+rise*(.053*hover+.046*sin(t*2.9))+(wide?.192*sway:1.57*air),
        .089+1.01*rise+(wide?1.045:1.57)*air+.054*hover*rise);
      hero.position.set(0,0,0);
      hero.scale.setScalar(.805+.16*rise+.05*air);
      hero.rotation.set(-.12*rise-.082*air+.058*hover*rise,
        -.092*rise*sin(16*u)+.115*sway,wide?-.615*air+.23*sway+.123*sin(14*u)*rise:
        -.214*air*cos(14.3*(u-.316))+.125*rise*sin(18*u));
    });
    for(const side of sides){
      const wing=group([side*.018,0,.02],hero);wing.scale.x=side;
      const upper=path().moveTo(.01,.01).bezierCurveTo(.13,.57,.68,.84,1.19,.85)
        .bezierCurveTo(1.27,.64,1.12,.41,1.04,.34).bezierCurveTo(1.07,.19,.91,.08,.78,.065)
        .bezierCurveTo(.58,-.075,.25,-.15,.01,.01);
      const bottom=path().moveTo(.02,.02).bezierCurveTo(.52,.05,.85,.15,.85,-.27)
        .bezierCurveTo(.86,-.44,.69,-.41,.7,-.56).bezierCurveTo(.69,-.73,.73,-.77,.64,-.89)
        .bezierCurveTo(.54,-.78,.55,-.62,.46,-.6).bezierCurveTo(.18,-.68,.06,-.31,.02,.02);
      pierce(upper,oval(.566,.52,.196,.065,.57),oval(.49,.274,.28,.064,.4),
        oval(.435,.072,.224,.04,.13),oval(.878,.538,.17,.076,.83),oval(.83,.264,.116,.056,.43));
      pierce(bottom,oval(.39,-.222,.233,.066,-.41),oval(.29,-.371,.132,.057,-.96),oval(.58,-.41,.091));
      for(const s of [upper,bottom]){
        const z=s===upper?.044:0;
        sheet(s,gold,wing,0,0,z);
        const front=sheet(s,s===upper?light:base,wing,0,0,z+.022);front.scale.set(.949,.929,1);
      }
      for(let i=0;i<5;i++)foil(oval(1.086-.043*i,.715-.079*i,.021),wing,0,0,.093);
      foil(oval(.56,-.39,.052),wing,0,0,.048);
      const head=group([0,.18,.06],hero);head.scale.x=side;
      foil(path().moveTo(0,0).quadraticCurveTo(.044,.227,.212,.29).quadraticCurveTo(.067,.193,.018,0),head);
      foil(oval(.217,.293,.026),head);
      animations.push((u,t)=>{
        const lift=smooth(.26,.382,u),air=flight(u),pulse=sin(beat(u,t));
        const stroke=.38+.328*pulse+air*(.205+.127*pulse);
        wing.rotation.y=-side*(1.167*(1-lift)*smooth(.162,.273,u)+lift*stroke);
      });
    }
    sheet(oval(0,-.084,.064,.354),black,hero,0,0,.115);
    foil(oval(0,.007,.032,.15),hero,0,0,.142);sheet(oval(0,.205,.084),black,hero,0,0,.136);
  }
  function koi(){
    // A curved forked tail hinged at the narrow caudal peduncle.
    const tail=group([.54,.014,-.019],hero);
    const fin=path().moveTo(-.072,-.048).bezierCurveTo(.21,.31,.14,.58,.56,.73)
      .bezierCurveTo(.455,.4,.66,.18,.024,-.037);
    pierce(fin,oval(.292,.33,.189,.064,1.055));
    for(const side of sides){
      const fan=group([0,0,.016*side],tail);fan.scale.y=side;fan.rotation.z=side===1?0:.237;
      sheet(fin,gold,fan,0,0,0,.02);
      const red=sheet(fin,coral,fan,0,0,.027);
      red.scale.set(.94,.928,1);
    }
    const body=path().moveTo(-1.06,-.052).bezierCurveTo(-.89,.44,-.42,.55,-.01,.36)
      .bezierCurveTo(.26,.248,.48,.06,.73,.072).lineTo(.69,-.112)
      .bezierCurveTo(.26,-.046,.2,-.262,-.28,-.368)
      .bezierCurveTo(-.61,-.454,-.901,-.288,-1.06,-.052);
    const dorsal=path().moveTo(-.57,.24).quadraticCurveTo(-.23,.67,.23,.56)
      .bezierCurveTo(.176,.416,.33,.37,.442,.132).lineTo(.13,.004).lineTo(-.57,.24);
    for(let i=0;i<4;i++)pierce(dorsal,oval(-.18+i*.095,.409+i*.006,.021,.091,-.426));
    sheet(dorsal,gold,hero);
    const scales=[];
    for(let i=0;i<6;i++){
      const x=-.377+i*.139;
      for(let j=0;j<[4,5,4,3,2,1][i];j++){
        const y=(j-([4,5,4,3,2,1][i]-1)*.5)*.13+.03;
        scales.push(path().moveTo(x-.036,y+.055).quadraticCurveTo(x+.076,y,x-.036,y-.055)
          .quadraticCurveTo(x+.137,y,x-.036,y+.055));
      }
    }
    pierce(body,...scales,oval(-.826,.054,.086),
      path().moveTo(-.602,.288).quadraticCurveTo(-.342,.071,-.594,-.232)
        .quadraticCurveTo(-.244,.063,-.602,.288));
    sheet(body,gold,hero,0,0,.047,.024);
    const skin=sheet(body,coral,hero,0,0,.088,.021);skin.scale.set(.979,.95,1);
    sheet(oval(-.81,.052,.058),black,hero,0,0,.118);
    sheet(oval(-.825,.07,.019),white,hero,0,0,.141);
    const barb=path().moveTo(-1.021,-.083).bezierCurveTo(-1.287,-.13,-1.192,-.436,-.949,-.348)
      .bezierCurveTo(-1.167,-.38,-1.26,-.151,-1.018,-.114);
    foil(barb,hero,0,0,.096);
    const flipper=group([-.38,-.193,.12],hero);
    const fluke=path().moveTo(0,0).quadraticCurveTo(.385,.048,.541,-.408)
      .quadraticCurveTo(.156,-.479,0,0);
    pierce(fluke,oval(.26,-.214,.171,.026,-.66));
    sheet(fluke,gold,flipper);
    animations.push((u,t)=>{
      tail.rotation.y=.38*sin(t*5.3);tail.rotation.z=.24*sin(t*4.1);
      flipper.rotation.z=.16*cos(t*5.3);flipper.rotation.x=-.29+.2*sin(t*4);
    });
  }
  if(subject==='butterfly')butterfly();
  else {
    koi();
    animations.push((u,t)=>{
      const show=smooth(.232,.59,u),bounce=sin(PI*seg(u,.408,.72)),drift=smooth(.45,1,u);
      support.position.z=.064-.19*show;
      support.rotation.x=.024+.92*show+.054*bounce;
      hero.rotation.x=-support.rotation.x-.11*sin(show*PI);
      hero.position.y=1.02+.64*show+.19*bounce+.069*sin(3*t)*show;
      hero.position.x=.48*sin(PI*show)-.084*sin(6.4*drift);
      hero.rotation.z=-.52+.35*show-.18*bounce+.081*sin(t*2.24);
      hero.rotation.y=.125*sin(u*9.33);
    });
  }
  // Greeting is a die-cut plaque. Ink is a system-font alpha mask, without a font file.
  if(text){
    const y=wide?-1.782:-2.075,r=wide?.328:.399;
    const plaque=group([0,y,.43]);
    const plaqueWidth=Math.max(1.22,Math.min(wide?2.316:1.89,[...text].length*.286+.45));
    const shape=(w,h)=>poly([[-w+.116,-h],[w-.116,-h],[w,-h+.135],[w,h-.135],[w-.116,h],[-w+.116,h],[-w,h-.135],[-w,-h+.135]]);
    sheet(shape(plaqueWidth,r),deep,plaque);
    foil(pierce(shape(plaqueWidth-.023,r-.022),shape(plaqueWidth-.046,r-.045)),plaque,0,0,.026);
    const count=[...text].length,em=Math.min((plaqueWidth*2-.312)/count,r*1.51);
    const lettersMesh=mesh(new T.PlaneGeometry(em*count,em),
      new T.MeshBasicMaterial({map:greetingMask(T,text),transparent:true}),[0,0,.039],plaque);
    lettersMesh.castShadow=false;
    animations.push(u=>{
      const v=smooth(.495,.605,u);
      plaque.visible=v>0;plaque.scale.y=.026+.974*v;
      plaque.rotation.x=.38*sin(v*PI);
      plaque.position.z=.425+.17*smooth(.26,.448,u)+.105*v;plaque.position.y=y-.028*(1-v);
      lettersMesh.material.opacity=smooth(.574,.687,u);
    });
  }else{
    const trim=group([0,wide?-1.766:-2.135,.045],face);
    trim.position.y-=cy;
    rosette(trim,0,0,.02,wide?.223:.312);
    for(const side of sides){
      const sprig=group([side*.32,0,0],trim);sprig.scale.x=side;
      foil(path().moveTo(0,0).quadraticCurveTo(.4,.12,.997,0).quadraticCurveTo(.497,.055,0,0),sprig);
      for(let i=0;i<4;i++){
        const tip=mesh(fan,gold,[.082+.19*i,.021,.014],sprig);
        tip.rotation.z=i%2===0?-2.24:-.854;tip.scale.setScalar(.55-.04*i);
      }
    }
  }
  // Die-cut scraps tumble in a short cone from behind the subject.
  const scrap=press(slit(0,0,.016,.048),.007,0);
  for(let i=0;i<44;i++){
    const a=tau*random(690+i),speed=1.01+.92*random(240+i),p=mesh(scrap,i%4===0?pale:gold);
    p.castShadow=false;
    animations.push(u=>{
      const phase=seg(u,.338+.133*random(363+i),1);
      const radius=speed*(.645+1.24*phase-.65*phase*phase);
      p.position.set(radius*cos(a),cy+radius*sin(a)+1.31*phase-1.73*phase*phase,.37+phase*(1.04+random(815+i)*.55));
      p.rotation.set(i+phase*10,phase*8,a+phase*3);
      const alpha=smooth(0,.27,phase)*(1-smooth(.58,1,phase));
      p.scale.setScalar((.49+random(880+i)*.85)*alpha);p.visible=alpha>.001;
    });
  }
  return ({u,t})=>{
    animations.forEach(m=>m(u,t));
    lamp.color.setScalar(.24+.63*smooth(.08,.31,u));
    glint.value=-4+8*smooth(0,.31,u)-8*smooth(.32,.58,u)+8*smooth(.61,.984,u);
    const sweep=smooth(.02,.72,u),settle=smooth(.61,1,u);
    const closeup=sin(PI*smooth(.244,.594,u));
    const fov=(wide?30.1:41.37)+(wide?3.12:3.82)*(1-smooth(.04,.523,u))-(wide?5.5:3.5)*closeup;
    const track=subject==='butterfly'?flight(u):0;
    view({target:[wide?.693*track:0,.31*closeup+(wide?.068:.486)*track,.334],az:-11.4+18.2*sweep-7.68*settle,elev:6.2-9.2*sweep+4.27*settle,
      roll:-2.5+2.5*sweep,dist:wide?9.77:11.32,fov:fov+track*(wide?1.46:1.54)});
  };
}
