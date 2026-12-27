// Rex Video Mockup. Original procedural props, with Rex VFX keycap geometry below.
// The only permitted media input is an explicitly supplied inline JPEG.
export const style={lighting:'studio-3pt',shadows:true,radius:3.4,target:[0,1.6,0],
  shadowSpan:1.19,shadowMapSize:2048,shadowBias:-.00013,shadowNormalBias:.004,shadowRadius:5};
const devices={phone:/手机|移动端|掌机|phone/i,laptop:/笔记本电脑|笔电|电脑|笔记本|laptop|notebook/i,
  book:/精装书|书籍|书本|书封|图书|杂志|画册|封面书|书册|硬壳书|实体书|一本书|书的封面|书皮|(?:^|[^a-z])book\b/i,
  box:/包装盒|包装箱|纸盒|礼盒|盒子|礼品盒|外包装|包装展示|box/i};
const colors={
  graphite:'#414852',silver:'#bec4cd',titanium:'#b2a391',gold:'#dba25a',
  blue:'#275a9f',green:'#226a56',red:'#a72b28',orange:'#da5b25',white:'#ebe7dd',purple:'#8650a0'
};
const prefix='data:image/jpeg;base64,';
function requireValue(ok,message){if(!ok)throw Error('mockup '+message)}
function parse(prompt){
  let data=prompt;
  if(typeof prompt==='string'){
    const value=prompt.trim().replace(/^\d+\s*秒[，,：:]?\s*/,'');
    if(value.startsWith('{')){
      try{data=JSON.parse(value)}catch{throw Error('mockup 需要纯中文或含 text 和 image 的 JSON 对象')}
    }else data={text:value};
  }
  requireValue(data&&typeof data==='object'&&!Array.isArray(data)&&Object.keys(data).every(k=>['text','image'].includes(k)),'只接收 text 与 image');
  requireValue(typeof data.text==='string'&&data.text.trim()&&data.text.length<=3000,'text 需要非空的中文绘制指令');
  return data;
}
function inspectImage(s){
  requireValue(typeof s==='string'&&s.startsWith(prefix),'image 仅接受内嵌 JPEG 数据，不能引用路径或网址');
  const encoded=s.slice(prefix.length);
  requireValue(encoded.length<=54616&&encoded.length%4===0&&/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded),'检查 JPEG 的 Base64 和 40 KiB 限制');
  const raw=atob(encoded),byte=i=>raw.charCodeAt(i),short=i=>byte(i)*256+byte(i+1);
  requireValue(raw.length<=40960&&short(0)===0xffd8&&short(raw.length-2)===0xffd9,'JPEG 文件损坏或超过 40 KiB');
  for(let i=2;i<raw.length;){
    if(byte(i++)!==255)break;
    while(byte(i)===255)i++;
    const marker=byte(i++),len=short(i);
    if(!(len>=2)||i+len>raw.length||marker===0xda)break;
    if([0xc0,0xc1,0xc2].includes(marker)){
      const width=short(i+5),height=short(i+3);
      requireValue(len>=8&&width>0&&height>0&&width*height<=16777216&&Math.max(width,height)<=8192,'JPEG 尺寸异常，请先在本机缩图');
      return {bytes:raw.length,width,height};
    }
    i+=len;
  }
  throw Error('mockup 无法识别 JPEG 尺寸，请重存为普通或渐进式 JPEG');
}
function choose(text){
  const s=text.replace(/[「『“【《][^」』”】》]+[」』”】》]/g,'');
  // Discard the medium when it describes the source image rather than the product.
  const target=s.replace(/(?:手机|电脑|笔记本|书籍|书封|图书)(?:上的|的)?(?:截[屏图]|照片|壁纸|海报|图片|屏幕截图|封面图)/g,'');
  const destination=target.match(/(?:贴到|放到|装进|映在|显示在|贴在|印在|嵌入)([^，。；,]{0,16})/u)?.[1];
  if(destination)for(const name of ['box','book','laptop','phone'])if(devices[name].test(destination))return name;
  for(const input of [target,s]){
    for(const name of ['box','book','laptop','phone'])if(devices[name].test(input))return name;
  }
  throw Error('mockup 请指定手机、笔记本电脑、精装书或包装盒');
}
export function describe(prompt='',seconds=8){
  requireValue(Number.isInteger(seconds)&&seconds>=5&&seconds<=12,'时长为 5 到 12 整秒');
  const {text,image}=parse(prompt);
  const device=choose(text);
  const jpeg=image===undefined?null:inspectImage(image);
  const plain=text.replace(/(?:不要|无需|禁止|别|不|无)(?:做|加|使用|要|再|需要)?(?:微距|特写|铺满|裁剪|落台|落地|旋转|转到背面|打开|合上|开合|翻转)/g,'');
  const materialText=plain.replace(/(?:白色|黑色|深色|浅色|蓝色|银色|金色)(?:的)?(?:背景|灯光|阴影|布景|台面)/g,'');
  const finish=[[/钛黑|曜石|黑色|石墨|深灰/,'graphite'],[/银色|银白|铝合金/,'silver'],
    [/蓝色|蓝灰|蓝紫|深蓝|海蓝|冰蓝/,'blue'],[/墨绿|绿色|青绿/,'green'],[/朱红|红色|大红/,'red'],
    [/金色|金属金|香槟|黄金/,'gold'],[/橙色|暖橙/,'orange'],[/白色|米白|纯白/,'white'],
    [/紫色|淡紫/,'purple'],[/钛色|钛金属/,'titanium']].find(([re])=>re.test(materialText))?.[1]||
    ({phone:'titanium',laptop:'silver',book:'green',box:'blue'})[device];
  const light=/暗棚|暗调|黑色背景|深色背景|黑底|夜色|暗场/.test(plain)?'dark':
    /白棚|白底|明亮|日光|浅色背景|暖白/.test(plain)?'day':device==='book'||device==='box'?'day':'dark';
  const drop=/落台|落地|下降|落到|落在|落上|落下|降落|着陆|放到|放下/.test(plain);
  const flip=device==='phone'&&/背面|背板|翻转|转一圈|360|一周|镜头模组/.test(plain);
  const macro=/微距|细节|特写|近景|拉远/.test(plain);
  const close=/合上|合拢|关上|盖上|闭合/.test(plain);
  const open=/打开|开启|揭开|展开|开盖|翻开|抬起/.test(plain);
  const motion=device==='phone'?'turn':/开合/.test(plain)||open&&close?'cycle':
    /保持关闭|保持合上|不打开|不翻开|保持闭合/.test(text)?'still':close?'close':
    open||device==='laptop'?'open':'cycle';
  const fill=/铺满|满版|满屏裁切|裁切填满/.test(plain)&&!/不裁|不要裁|保留全图|完整展示|完整显示/.test(text);
  const beats=[[0,macro?'微距展示':'产品入镜']];
  if(drop)beats.push([.25,'接触台面']);
  if(flip)beats.push([.45,'背面转场']);
  if(motion==='open'||motion==='cycle')beats.push([.52,'展开']);
  if(motion==='close'||motion==='cycle')beats.push([.84,'合拢']);
  beats.push([.92,'定格']);
  const events=beats.map(([u,label],i)=>({start:+(seconds*u).toFixed(4),end:+(seconds*(beats[i+1]?.[0]??1)).toFixed(4),label}));
  return {device,finish,light,macro,drop,flip,motion,fit:fill?'cover':'contain',texture:jpeg?'local-jpeg':'demo',
    jpeg,direction:/向左|左转|从右向左|逆时针/.test(plain)?-1:1,events};
}

const D=Math.PI/180,zero=[0,0,0];
const clamp=x=>Math.max(0,Math.min(1,x));
function ease(a,b,u){
  const t=clamp((u-a)/(b-a));
  return t*t*t*(10+t*(6*t-15));
}
const mix=(x,y,t)=>x+(y-x)*t;
export function movement(c,u){
  const shift=c.drop?.14:0;
  const open=ease(.10+shift,.58,u);
  const close=ease(c.motion==='cycle'?.625:.34,.905,u);
  const spread=({still:0,open,cycle:open*(1-close),close:1-close,turn:0})[c.motion];
  // Two floor contacts whose incoming and outgoing curves are parabolic.
  const h=clamp(u/.25), landing=u<.25?.72*(1-h*h):
    u<.316?.036*4*clamp((u-.25)/.066)*(1-clamp((u-.25)/.066)):0;
  const drop=c.drop?landing:0;
  const reveal=ease(0,.85,u);
  const angle=c.direction*(mix(-29,6,reveal)+(c.flip?360*ease(.13,.765,u):0));
  return {spread,drop,angle,reveal,macro:c.macro?1-ease(.04,.44,u):0};
}
export function placement(w,h,iw,ih,fit){
  const s=(fit==='cover'?Math.max:Math.min)(w/iw,h/ih);
  return [(w-iw*s)/2,(h-ih*s)/2,iw*s,ih*s];
}
function canvas(w,h){
  const el=document.createElement('canvas');
  el.width=w;el.height=h;
  return el.getContext('2d');
}
function texture(T,ctx){
  const tex=new T.CanvasTexture(ctx.canvas);
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;
  return tex;
}
function renderImage(T,image,c,w,h){
  const scale=1536/Math.max(w,h),W=Math.round(w*scale),H=Math.round(h*scale);
  const g=canvas(W,H),small=Math.min(W,H);
  if(image){
    const {naturalWidth:iw,naturalHeight:ih}=image;
    g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
    // Out-of-aspect images get a softly coloured matte. No reconstruction of hidden content.
    g.fillStyle=c.device==='book'||c.device==='box'?'#ede7d8':'#0e141c';
    g.fillRect(0,0,W,H);
    if(c.fit==='contain'){
      g.save();g.globalAlpha=.29;g.filter='blur('+small*.09+'px)';
      g.drawImage(image,...placement(W,H,iw,ih,'cover'));g.restore();
    }
    const rect=placement(W,H,iw,ih,c.fit);
    // A tiny inner margin keeps screenshots clear of radiused display corners.
    if(c.fit==='contain'){
      const inset=c.device==='phone'?.923:c.device==='laptop'?.974:.975;
      rect[2]*=inset;rect[3]*=inset;
      rect[0]=(W-rect[2])/2;rect[1]=(H-rect[3])/2;
    }
    g.drawImage(image,...rect);
  }else{
    const grad=g.createLinearGradient(0,0,W,H);
    grad.addColorStop(0,'#210e48');grad.addColorStop(.45,'#bd3758');grad.addColorStop(1,'#fc9b3f');
    g.fillStyle=grad;g.fillRect(0,0,W,H);
    g.save();g.translate(W*.64,H*.53);g.rotate(-.57);
    for(let i=0;i<11;i++){
      g.beginPath();
      g.ellipse(0,0,small*(.85-.056*i),small*(.47-.03*i),.13*i,0,2*Math.PI);
      const streak=g.createLinearGradient(-small*.75,0,small*.64,small*.38);
      streak.addColorStop(0,i%2?'#452649':'#ed4540');
      streak.addColorStop(.51,'#ffa75a');streak.addColorStop(1,'#fbe5ad');
      g.strokeStyle=streak;g.lineWidth=small*(i%3===0?.058:.014);g.stroke();
    }
    g.restore();
    g.fillStyle='#fff6d9';g.fillRect(W*.075,H*.085,small*.065,small*.065);
    g.fillStyle='#150b31';g.fillRect(W*.067,H*.72,small*.45,small*.144);
    g.fillStyle='#fff8dc';g.textBaseline='middle';
    g.font='650 '+small*.088+'px sans-serif';
    g.fillText('示意图',W*.106,H*.72+small*.074);
  }
  return texture(T,g);
}
function markDemo(k){
  // Persist even while the lid is closed or the phone is facing away.
  const {T}=k,g=canvas(416,86);
  g.fillStyle='#0b1320ce';
  g.beginPath();g.roundRect(0,0,416,86,43);g.fill();
  g.fillStyle='#f4f5f6';g.textBaseline='middle';g.textAlign='center';
  g.font='600 39px sans-serif';g.fillText('示意 · 未载入图片',208,44);
  const material=new T.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,
    uniforms:{map:{value:texture(T,g)},size:{value:new T.Vector2(416/k.width,86/k.height)}},
    vertexShader:`varying vec2 vUv;uniform vec2 size;void main(){
       vUv=uv; gl_Position=vec4(vec2(-.92,.92)+vec2(uv.x,uv.y-1.)*size,0.,1.);}`,
    fragmentShader:`varying vec2 vUv;uniform sampler2D map;void main(){
       gl_FragColor=texture2D(map,vUv);
       #include <colorspace_fragment>
    }`
  });
  const stamp=k.mesh(new T.PlaneGeometry(1,1),material);
  stamp.renderOrder=100;stamp.frustumCulled=false;stamp.castShadow=stamp.receiveShadow=false;
  return stamp;
}
function outline(T,w,h,r){
  const a=w/2,b=h/2;
  r=Math.min(r,a,b);
  const s=new T.Shape();
  s.moveTo(-a+r,-b);s.lineTo(a-r,-b);s.absarc(a-r,-b+r,r,-Math.PI/2,0);
  s.lineTo(a,b-r);s.absarc(a-r,b-r,r,0,Math.PI/2);
  s.lineTo(-a+r,b);s.absarc(-a+r,b-r,r,Math.PI/2,Math.PI);
  s.lineTo(-a,-b+r);s.absarc(-a+r,-b+r,r,Math.PI,Math.PI*1.5);
  return s;
}
function workshop(k,c,image){
  const {T}=k;
  const mats=new Map(),maps=new Map();
  function mat(color,metalness=.15,roughness=.36){
    const key=[color,metalness,roughness].join('|');
    if(!mats.has(key))mats.set(key,new T.MeshStandardMaterial({color,roughness,metalness}));
    return mats.get(key);
  }
  const finish=colors[c.finish];
  const metal=mat(finish,.76,.285),edge=mat('#d9dedf',.95,.18),black=mat('#0c1015',.31,.25),
        rubber=mat('#161a20',0,.7),gold=mat('#f7c87a',.89,.22),ivory=mat('#faf0d7',.01,.69);
  function slab([w,h,d],radius,material,xyz,parent,bevel=.008){
    bevel=Math.min(d*.33,radius*.44,bevel);
    const geometry=new T.ExtrudeGeometry(outline(T,w-bevel*2,h-bevel*2,radius-bevel),{
      depth:d-2*bevel,curveSegments:10,bevelEnabled:bevel>0,
      bevelSegments:4,bevelSize:bevel,bevelThickness:bevel
    });
    geometry.translate(0,0,-d/2+bevel);
    return k.mesh(geometry,material,xyz,parent);
  }
  function disc(r,d,material,xyz,parent){
    const m=k.cylinder(r,d,material,xyz,parent);m.rotation.x=Math.PI/2;return m;
  }
  function picture(w,h,r,xyz,parent,printed=false){
    const geo=new T.ShapeGeometry(outline(T,w,h,r),20);
    const {position,uv}=geo.attributes;
    for(let i=0;i<position.count;i++)uv.setXY(i,position.getX(i)/w+.5,position.getY(i)/h+.5);
    const cache=[w,h].join('/');
    if(!maps.has(cache))maps.set(cache,renderImage(T,image,c,w,h));
    // Keep the source in sRGB. A very faint soft-box sheen follows the viewing
    // direction instead of baking a highlight over the supplied artwork.
    const material=new T.ShaderMaterial({
      uniforms:{image:{value:maps.get(cache)},sheen:{value:printed?.038:.13}},
      vertexShader:`varying vec2 vUv; varying vec3 n; varying vec3 v;
        void main(){vUv=uv;n=normalMatrix*normal;
          vec4 eye=modelViewMatrix*vec4(position,1.);v=-eye.xyz;gl_Position=projectionMatrix*eye;}`,
      fragmentShader:`varying vec2 vUv;varying vec3 n;varying vec3 v;uniform sampler2D image;
        uniform float sheen;void main(){
        vec3 eye=normalize(v); vec3 r=reflect(-eye,normalize(n));
        float stripe=dot(r,normalize(vec3(.84,.34,0.)));
        float streak=exp(-25.*pow(abs(stripe-.53),2.));
        float rim=pow(1.-max(0.,dot(eye,normalize(n))),3.);
        vec3 source=texture2D(image,vUv).rgb;
        gl_FragColor=vec4(mix(source,vec3(.74,.84,1.),sheen*(streak+.3*rim)),1.);
        #include <colorspace_fragment>
      }`
    });
    const m=k.mesh(geo,material,xyz,parent);m.castShadow=m.receiveShadow=false;
    return m;
  }
  return {finish,metal,edge,black,rubber,gold,ivory,mat,slab,disc,picture};
}

function phone(k,c,a){
  const {metal,edge,black,rubber,slab,picture,disc,mat,finish}=a;
  const root=k.group();
  slab([1.91,3.88,.196],.249,metal,[0,1.94,0],root,.023);
  slab([1.89,3.862,.027],.238,edge,[0,1.94,.091],root);
  slab([1.877,3.848,.029],.231,black,[0,1.94,.108],root);
  picture(1.784,3.745,.189,[0,1.94,.124],root);
  slab([.364,.022,.013],.01,rubber,[0,3.833,.124],root);
  for(const [x,y,h] of [[-.964,2.18,.33],[-.964,2.56,.33],[.964,2.35,.51]]){
    k.box([.031,h,.084],metal,[x,y,0],root,.013);
  }
  for(const sign of [-1,1]){
    for(const y of [.485,3.362])k.box([.009,.026,.169],rubber,[sign*.954,y,0],root,.003);
  }
  const back=k.group([0,1.94,-.099],root);back.rotation.y=Math.PI;
  slab([1.869,3.839,.026],.233,mat(finish,.46,.417),zero,back);
  slab([1.451,.834,.093],.258,metal,[0,1.194,.047],back,.032);
  slab([1.411,.788,.035],.228,black,[0,1.194,.093],back);
  for(const x of [-.385,.21]){
    const y=1.194;
    disc(.284,.059,metal,[x,y,.14],back);
    k.ring(.257,.014,edge,[x,y,.174],back);
    disc(.248,.02,black,[x,y,.177],back);
    disc(.203,.015,mat('#0c1932',.5,.13),[x,y,.191],back);
    k.ring(.174,.01,mat('#415066',.8,.194),[x,y,.201],back);
    disc(.129,.012,mat('#040713',.49,.07),[x,y,.202],back);
    disc(.046,.005,mat('#275585',.7,.14),[x-.043,y+.049,.211],back);
    disc(.019,.003,mat('#967fca',.32,.28),[x+.041,y-.052,.211],back);
  }
  disc(.067,.015,mat('#f9eadb',.09,.22),[.537,1.408,.121],back);
  disc(.033,.015,rubber,[.566,1.186,.121],back);
  return {root,foot:[2.1,.75],motion(u,v){
    root.rotation.y=v.angle*D;
    root.position.y=v.drop;
    return {center:[0,1.90+.26*v.drop,0],detail:[-.17,2.93+v.drop,0],span:[2.13,4.28],
      az:mix(16,-3,v.reveal),elev:mix(14,2,v.reveal),macro:.38};
  }};
}

// Rex key30 is an actual bevelled keycap from the pc-to-rocket asset bank.
// Reuse one indexed geometry for the whole keyboard, including the long keys.
function keyboard(k,a,root){
  const {T}=k,geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(KEY.p,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(KEY.n,3));
  geo.setIndex(KEY.i);geo.center();
  const size=geo.boundingBox.getSize(new T.Vector3());
  geo.scale(1/size.x,1/size.y,1/size.z);
  const keys=[],legends=[];
  const width=3.53,pitch=width/15,depth=.229;
  for(let i=0;i<6;i++){
    const row=i===0?Array(15).fill(1):
      i===1?[...Array(13).fill(1),2]:
      i===2?[1.5,...Array(12).fill(1),1.5]:
      i===3?[1.78,...Array(11).fill(1),2.22]:
      i===4?[2.27,...Array(10).fill(1),2.73]:
      [1,1,1,1.25,5.5,1.25,1,1,1,1];
    let x=-width/2;
    for(const w of row){
      const center=x+w*pitch/2,z=-.995+i*depth;
      keys.push([center,.199,z,w*pitch-.023,depth-.025,i===0?.028:.038]);
      if(w<4)legends.push([center,.22,z,w<1.1?.046:.092,.002,.011]);
      x+=w*pitch;
    }
  }
  function instance(data,geometry,material,angle){
    const set=new T.InstancedMesh(geometry,material,data.length);
    const tmp=new T.Object3D();
    data.forEach(([x,y,z,w,h,d],i)=>{
      tmp.position.set(x,y,z);
      tmp.rotation.set(angle,0,0);
      tmp.scale.set(w,h,d);
      tmp.updateMatrix();set.setMatrixAt(i,tmp.matrix);
    });
    set.castShadow=false;set.receiveShadow=true;root.add(set);
  }
  instance(keys,geo,a.mat('#1c2027',.12,.43),-Math.PI/2);
  instance(legends,new T.BoxGeometry(),a.mat('#9199a3',.18,.51),0);
  const grill=new T.InstancedMesh(new T.CylinderGeometry(.009,.009,.004,8),a.rubber,2*4*36);
  let i=0;
  for(const side of [-1,1])for(let j=0;j<4;j++)for(let q=0;q<36;q++){
    grill.setMatrixAt(i++,new T.Matrix4().makeTranslation((1.87+.033*j)*side,.203,-1.006+.033*q));
  }
  root.add(grill);
}
function laptop(k,c,a){
  const {metal,edge,black,rubber,slab,picture,mat}=a;
  const root=k.group();
  for(const sx of [-1,1])for(const sz of [-1,1]){
    k.cylinder(.128,.046,rubber,[sx*1.786,.023,sz*1.117],root);
  }
  const horizontal=(dims,r,m,at,b=.014)=>{
    const o=slab(dims,r,m,at,root,b);o.rotation.x=-Math.PI/2;return o;
  };
  horizontal([4.25,2.73,.161],.192,metal,[0,.121,0],.042);
  horizontal([4.217,2.703,.022],.18,metal,[0,.191,0]);
  horizontal([3.589,1.42,.014],.072,black,[0,.2,-.425]);
  horizontal([1.50,.833,.009],.055,mat('#545d68',.66,.38),[0,.204,.808]);
  horizontal([1.47,.806,.012],.049,metal,[0,.207,.808]);
  k.box([.788,.023,.02],black,[0,.166,1.359],root,.008);
  for(const x of [-1.52,1.52]){
    const hinge=k.cylinder(.085,.678,black,[x,.267,-1.259],root);
    hinge.rotation.z=Math.PI/2;
  }
  for(const z of [-.84,-.55,.915]){
    k.box([.014,.056,.175],black,[-2.124,.119,z],root,.007);
    k.box([.008,.012,.127],edge,[-2.131,.119,z],root,.003);
  }
  keyboard(k,a,root);
  const screen=k.group([0,.306,-1.264],root);
  slab([4.226,2.591,.096],.144,metal,[0,1.3,0],screen,.019);
  slab([4.186,2.56,.019],.131,edge,[0,1.3,.044],screen);
  slab([4.16,2.535,.018],.115,black,[0,1.3,.055],screen);
  picture(4.026,2.338,.059,[0,1.323,.066],screen);
  a.disc(.017,.009,mat('#202f4b',.6,.2),[0,2.527,.071],screen);
  slab([.31,.011,.011],.005,rubber,[0,.093,.066],screen);
  return {root,foot:[4.35,2.89],motion(u,v){
    screen.rotation.x=(90-104*v.spread)*D;
    root.position.y=v.drop;
    const y=.3*v.drop+mix(.31,1.27,v.spread);
    return {center:[0,y,-.34*v.spread],detail:[-1.912,.192+v.drop,-.747],
      span:[4.86,mix(2.40,3.85,v.spread)],az:c.direction*mix(-33,10,v.reveal),
      elev:mix(33,12,v.spread)+8*(1-v.reveal),macro:.53,macroAz:-66,macroElev:13};
  }};
}
function book(k,c,a){
  const {T}=k,{slab,mat,gold,ivory,picture}=a;
  const root=k.group(),jacket=mat(a.finish,.09,.59);
  const W=2.392,H=3.39,spine=-1.143;
  slab([W,H,.075],.055,jacket,[0,H/2,-.224],root);
  slab([.137,H,.457],.051,jacket,[spine,H/2,0],root,.009);
  for(const y of [.25,.315,1.23,2.75,3.13]){
    k.box([.147,.016,.464],gold,[spine,y,0],root,.005);
  }
  slab([2.244,3.262,.369],.058,ivory,[.018,1.698,.001],root,.006);
  // Shallow separate gatherings create visible page edges without a stack of coplanar caps.
  const gathering=mat('#d2b891',.07,.64);
  for(let i=0;i<27;i++){
    const depth=-.167+.0128*i;
    k.box([.003,3.144,.0018],gathering,[1.141,1.695,depth],root);
    k.box([2.104,.002,.002],gathering,[.018,3.33,depth],root);
  }
  const pivot=k.group([spine,0,.228],root);
  slab([W,H,.075],.055,jacket,[-spine,H/2,0],pivot);
  const reverse=k.group([-spine,H/2,-.039],pivot);reverse.rotation.y=Math.PI;
  slab([2.217,3.221,.006],.031,ivory,zero,reverse);
  const ring=k.ring(.323,.005,gold,[0,0,.007],reverse);
  ring.scale.y=1.3;
  k.ring(.228,.01,gold,[0,0,.008],reverse);
  const foil=new T.MeshStandardMaterial({color:'#d1a667',metalness:.87,roughness:.31});
  slab([2.055,3.07,.012],.03,foil,[-spine+.034,H/2,.042],pivot);
  picture(2.013,3.028,.014,[-spine+.034,H/2,.051],pivot,true);
  picture(1.92,2.895,.012,[.018,1.699,.19],root,true);
  return {root,foot:[2.49,.545],motion(u,v){
    pivot.rotation.y=-143*D*v.spread;
    root.position.y=v.drop;
    const open=ease(.48,1,v.spread);
    return {center:[-.78*open,1.687+.26*v.drop,.66*v.spread],detail:[-.61,2.42+v.drop,.29],
      span:[mix(2.62,5.21,open)+.54*Math.sin(v.spread*Math.PI),3.83+.37*v.spread],
      az:c.direction*mix(29,6,v.reveal)+v.spread*12,
      elev:mix(17,7,v.reveal),macro:.415};
  }};
}
function carton(k,c,a){
  const {slab,mat,gold,ivory,picture}=a;
  const root=k.group(),card=mat(a.finish,.11,.50);
  const w=2.408,depth=1.335,H=2.682;
  // Open shell, loose insert and hinged lid. The insert rises only after the clearance angle.
  k.box([w,.13,depth],card,[0,.065,0],root,.021);
  for(const sign of [-1,1]){
    k.box([.06,H,depth-.115],card,[sign*(w/2-.03),H/2,0],root,.017);
    k.box([w,H,.065],card,[0,H/2,sign*(depth/2-.0325)],root,.017);
  }
  k.box([w+.012,.02,depth+.015],gold,[0,.119,0],root,.005);
  slab([2.113,2.237,.016],.036,gold,[0,1.365,.667],root);
  picture(2.076,2.202,.028,[0,1.365,.677],root,true);
  const insert=k.group([0,1.34,.04],root);
  slab([2.148,2.402,.079],.059,ivory,zero,insert);
  picture(1.984,2.223,.03,[0,.003,.041],insert,true);
  const lid=k.group([0,H+.007,-depth/2],root);
  k.box([w+.07,.234,depth+.07],card,[0,.122,depth/2],lid,.034);
  k.box([w+.071,.018,depth+.072],gold,[0,.029,depth/2],lid,.006);
  const underside=slab([2.09,1.125,.008],.012,ivory,[0,.003,depth/2],lid);
  underside.rotation.x=Math.PI/2;
  return {root,foot:[2.60,1.49],motion(u,v){
    lid.rotation.x=-108*D*v.spread;
    const lift=ease(.6,1,v.spread);
    insert.position.y=1.34+1.423*lift;
    root.position.y=v.drop;
    return {center:[0,1.49+.49*v.spread+.26*v.drop,0],detail:[.44,2.29+v.drop,.68],
      span:[3.06,3.42+1.44*v.spread],az:c.direction*mix(-33,9,v.reveal),
      elev:mix(18,10,v.reveal)+v.spread*6,macro:.455};
  }};
}

function lighting(k,c){
  const {T,rig,scene,renderer}=k;
  const dark=c.light==='dark';
  const {key,fill,rim,ambient}=rig.lights;
  renderer.toneMappingExposure=dark?.967:1.014;
  scene.environmentIntensity=dark?.72:.84;
  key.color.set(dark?'#f8ecdd':'#fff2dc');key.intensity=dark?3.07:2.69;
  key.position.set(-10,13,9);
  key.shadow.radius=6;key.shadow.camera.updateProjectionMatrix();
  fill.color.set(dark?'#bed9ff':'#d1e5ff');fill.intensity=1.14;fill.position.set(7,5,6);
  rim.color.set(dark?'#92caff':'#ffffff');rim.intensity=dark?3.4:2;
  rim.position.set(4,8,-8);
  ambient.intensity=.41;
  scene.background=new T.Color(dark?'#142135':'#e7ded3');
}

// Adapt the Rex Video sculpt reflected-ground pass for a travelling camera and a product-sized footprint.
function studio(k,c,model){
  const {T,scene,renderer,camera,width,height}=k,dark=c.light==='dark';
  const set=k.group(),mirror=new T.PerspectiveCamera(),plane=new T.PlaneGeometry(160,160);
  const rt=new T.WebGLRenderTarget(Math.floor(width/3),Math.floor(height/3),{
    generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,type:T.HalfFloatType});
  const backdrop=new T.ShaderMaterial({
    depthWrite:false,depthTest:false,
    uniforms:{base:{value:scene.background},accent:{value:new T.Color(dark?'#5684a7':'#d2a988')},
      aspect:{value:width/height},seed:{value:k.random(9)*10}},
    vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`varying vec2 st;uniform vec3 base,accent;uniform float aspect,seed;
      void main(){
        vec2 q=(st-.5)*vec2(min(aspect,1.35),1.);
        float matte=exp(-4.*dot(q,q));
        float stripe=.17*exp(-8.*dot(q-vec2(-.27,.05),q-vec2(-.27,.05)));
        float beam=.52*max(0.,st.y-.42);
        vec3 tex=base*(.115+.99*matte+beam)+accent*stripe;
        tex*=.61+.39*smoothstep(-.46,-.02,q.y);
        gl_FragColor=vec4(tex,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(fract(52.982*fract(dot(gl_FragCoord.xy+seed,vec2(.06711056,.00583715))))-.5)*.009;
      }`
  });
  const bg=k.mesh(new T.PlaneGeometry(2,2),backdrop,zero,set);
  bg.frustumCulled=false;bg.renderOrder=-101;bg.castShadow=bg.receiveShadow=false;
  function ground(material,order){
    const m=k.mesh(plane,material,[0,-.001,0],set);
    m.rotation.x=-Math.PI/2;m.renderOrder=order;m.castShadow=false;
    return m;
  }
  const reflect=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{mirror:{value:rt.texture},res:{value:new T.Vector2(width,height)},strength:{value:dark?.31:.124}},
    vertexShader:`varying vec3 wp;void main(){
       wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader:`varying vec3 wp;uniform sampler2D mirror;uniform vec2 res;uniform float strength;
       void main(){
         vec2 uv=gl_FragCoord.xy/res; uv.y=1.-uv.y;
         float rad=length(wp.xz);
         vec4 col=textureLod(mirror,uv,1.32+min(3.,rad*1.08));
         float alpha=col.a*strength*(1.-smoothstep(1.55,4.6,rad));
         gl_FragColor=vec4(col.rgb/max(.001,col.a),alpha);
         #include <tonemapping_fragment>
         #include <colorspace_fragment>
       }`
  });
  ground(reflect,-5);
  ground(new T.ShadowMaterial({color:dark?0x010511:0x352721,opacity:dark?.57:.27,depthWrite:false}),-4);
  const profile=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{strength:{value:.48}},
    vertexShader:`varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;uniform float strength;void main(){
       gl_FragColor=vec4(.013,.015,.018,strength*exp(-6.*dot(p,p)));}`
  });
  const patch=k.mesh(new T.PlaneGeometry(1,1),profile,zero,set);
  patch.rotation.order='YXZ';patch.rotation.x=-Math.PI/2;patch.renderOrder=-3;patch.castShadow=patch.receiveShadow=false;
  const stamp=c.jpeg?null:markDemo(k),front=new T.Vector3();
  return (pose)=>{
    patch.scale.set(2.09*model.foot[0]+pose.drop,2.19*model.foot[1]+pose.drop,1);
    patch.rotation.y=model.root.rotation.y;
    profile.uniforms.strength.value=.64*Math.exp(-pose.drop*5);
    mirror.copy(camera);
    camera.getWorldDirection(front);front.y=-front.y;
    mirror.position.y=-camera.position.y;
    mirror.lookAt(front.add(mirror.position));
    set.visible=false;if(stamp)stamp.visible=false;
    const old=renderer.getRenderTarget(),oldColor=scene.background,alpha=renderer.getClearAlpha();
    scene.background=null;renderer.setClearAlpha(0);renderer.setRenderTarget(rt);
    renderer.render(scene,mirror);
    renderer.setRenderTarget(old);renderer.setClearAlpha(alpha);scene.background=oldColor;
    set.visible=true;if(stamp)stamp.visible=true;
  };
}

// Enclose each mesh with its own oriented box, including the keyboard instances.
// A temporal envelope anticipates changes in the open silhouette without abrupt zoom.
function framing(k,c,model,last){
  const {T}=k,ratio=k.width/k.height,fov=ratio<1?35:25;
  const slope=Math.tan(fov*D/2);
  const corners=[];
  model.root.traverse(m=>{
    if(!m.isMesh)return;
    const source=m.isInstancedMesh?m:m.geometry;
    if(!source.boundingBox)source.computeBoundingBox();
    const {min,max}=source.boundingBox;
    const local=[];
    for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]){
      local.push(new T.Vector3(x,y,z));
    }
    corners.push({m,local});
  });
  const required=[],params=[];
  const v=new T.Vector3(),center=new T.Vector3(),forward=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3();
  for(let f=0;f<=last;f++){
    const u=f/last,pose=movement(c,u),p=model.motion(u,pose);
    model.root.updateMatrixWorld(true);
    const a=p.az*D,e=p.elev*D;
    center.fromArray(p.center);
    forward.set(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e));
    right.set(Math.cos(a),0,-Math.sin(a));
    up.crossVectors(forward,right);
    let d=0;
    const fill=mix(.811,.87,pose.reveal);
    for(const {m,local} of corners)for(const point of local){
      v.copy(point).applyMatrix4(m.matrixWorld).sub(center);
      d=Math.max(d,v.dot(forward)+Math.max(Math.abs(v.dot(right))/ratio,Math.abs(v.dot(up)))/(slope*fill));
    }
    // Keep the travel visible, without expanding for a narrower side profile.
    const base=Math.max(p.span[1],p.span[0]/ratio)/(2*slope)*mix(1.12,1,pose.reveal);
    required.push(Math.max(d,base));
    params.push({pose,p,base});
  }
  const radius=Math.ceil(k.fps*.21);
  const hold=required.map((_,i)=>Math.max(...required.slice(Math.max(0,i-radius),i+radius+1)));
  return params.map(({pose,p,base},f)=>{
    const window=hold.slice(Math.max(0,f-radius),f+radius+1);
    const wide=window.reduce((a,b)=>a+b,0)/window.length;
    const target=p.center.map((x,i)=>mix(x,p.detail[i],pose.macro));
    const az=mix(p.az,p.macroAz??p.az,pose.macro);
    const elev=mix(p.elev,p.macroElev??p.elev,pose.macro);
    return {az,elev,target,fov,dist:mix(wide,base*p.macro,pose.macro)};
  });
}

export default async function build(k){
  const c=describe(k.prompt,k.seconds);
  let image;
  if(c.jpeg){
    image=new Image();
    image.src=parse(k.prompt).image;
    try{await image.decode()}catch{throw Error('mockup 本机 JPEG 解码失败，请检查原图')}
  }
  const a=workshop(k,c,image);
  const model=({phone,laptop,book,box:carton})[c.device](k,c,a);
  lighting(k,c);
  const update=studio(k,c,model),last=k.seconds*k.fps-1;
  const cameras=framing(k,c,model,last);
  return ({f})=>{
    const u=f/last,v=movement(c,u);
    model.motion(u,v);
    k.view(cameras[f]);
    update(v);
  };
}

// Copyright (c) 2026 Rex. MIT license in LICENSE-rex.
const KEY={"p":[0.705,0.557,0.0,0.697756,0.602735,0.0,0.717169,0.614443,0.03,0.725,0.565,0.03,0.676735,0.643992,0.0,0.694443,0.659046,0.03,0.643992,0.676735,0.0,0.659046,0.694443,0.03,0.602735,0.697756,0.0,0.614443,0.717169,0.03,0.557,0.705,0.0,0.565,0.725,0.03,-0.557,0.705,0.0,-0.565,0.725,0.03,-0.602735,0.697756,0.0,-0.614443,0.717169,0.03,-0.643992,0.676735,0.0,-0.659046,0.694443,0.03,-0.676735,0.643992,0.0,-0.694443,0.659046,0.03,-0.697756,0.602735,0.0,-0.717169,0.614443,0.03,-0.705,0.557,0.0,-0.725,0.565,0.03,-0.705,-0.557,0.0,-0.725,-0.565,0.03,-0.697756,-0.602735,0.0,-0.717169,-0.614443,0.03,-0.676735,-0.643992,0.0,-0.694443,-0.659046,0.03,-0.643992,-0.676735,0.0,-0.659046,-0.694443,0.03,-0.602735,-0.697756,0.0,-0.614443,-0.717169,0.03,-0.557,-0.705,0.0,-0.565,-0.725,0.03,0.557,-0.705,0.0,0.565,-0.725,0.03,0.602735,-0.697756,0.0,0.614443,-0.717169,0.03,0.643992,-0.676735,0.0,0.659046,-0.694443,0.03,0.676735,-0.643992,0.0,0.694443,-0.659046,0.03,0.697756,-0.602735,0.0,0.717169,-0.614443,0.03,0.705,-0.557,0.0,0.725,-0.565,0.03,0.697756,0.602735,0.23,0.705,0.557,0.23,0.676735,0.643992,0.23,0.643992,0.676735,0.23,0.602735,0.697756,0.23,0.557,0.705,0.23,-0.557,0.705,0.23,-0.602735,0.697756,0.23,-0.643992,0.676735,0.23,-0.676735,0.643992,0.23,-0.697756,0.602735,0.23,-0.705,0.557,0.23,-0.705,-0.557,0.23,-0.697756,-0.602735,0.23,-0.676735,-0.643992,0.23,-0.643992,-0.676735,0.23,-0.602735,-0.697756,0.23,-0.557,-0.705,0.23,0.557,-0.705,0.23,0.602735,-0.697756,0.23,0.643992,-0.676735,0.23,0.676735,-0.643992,0.23,0.697756,-0.602735,0.23,0.705,-0.557,0.23,0.673491,0.588099,0.275,0.68,0.547,0.275,0.654599,0.625175,0.275,0.625175,0.654599,0.275,0.588099,0.673491,0.275,0.547,0.68,0.275,-0.547,0.68,0.275,-0.588099,0.673491,0.275,-0.625175,0.654599,0.275,-0.654599,0.625175,0.275,-0.673491,0.588099,0.275,-0.68,0.547,0.275,-0.68,-0.547,0.275,-0.673491,-0.588099,0.275,-0.654599,-0.625175,0.275,-0.625175,-0.654599,0.275,-0.588099,-0.673491,0.275,-0.547,-0.68,0.275,0.547,-0.68,0.275,0.588099,-0.673491,0.275,0.625175,-0.654599,0.275,0.654599,-0.625175,0.275,0.673491,-0.588099,0.275,0.68,-0.547,0.275,0.634665,0.564683,0.297,0.64,0.531,0.297,0.619183,0.595069,0.297,0.595069,0.619183,0.297,0.564683,0.634665,0.297,0.531,0.64,0.297,-0.531,0.64,0.297,-0.564683,0.634665,0.297,-0.595069,0.619183,0.297,-0.619183,0.595069,0.297,-0.634665,0.564683,0.297,-0.64,0.531,0.297,-0.64,-0.531,0.297,-0.634665,-0.564683,0.297,-0.619183,-0.595069,0.297,-0.595069,-0.619183,0.297,-0.564683,-0.634665,0.297,-0.531,-0.64,0.297,0.531,-0.64,0.297,0.564683,-0.634665,0.297,0.595069,-0.619183,0.297,0.619183,-0.595069,0.297,0.634665,-0.564683,0.297,0.64,-0.531,0.297,0.590987,0.538339,0.3,0.595,0.513,0.3,0.579339,0.561198,0.3,0.561198,0.579339,0.3,0.538339,0.590987,0.3,0.513,0.595,0.3,-0.513,0.595,0.3,-0.538339,0.590987,0.3,-0.561198,0.579339,0.3,-0.579339,0.561198,0.3,-0.590987,0.538339,0.3,-0.595,0.513,0.3,-0.595,-0.513,0.3,-0.590987,-0.538339,0.3,-0.579339,-0.561198,0.3,-0.561198,-0.579339,0.3,-0.538339,-0.590987,0.3,-0.513,-0.595,0.3,0.513,-0.595,0.3,0.538339,-0.590987,0.3,0.561198,-0.579339,0.3,0.579339,-0.561198,0.3,0.590987,-0.538339,0.3,0.595,-0.513,0.3,0.305683,0.278451,0.288,0.307759,0.265345,0.288,0.299658,0.290275,0.288,0.290275,0.299658,0.288,0.278451,0.305683,0.288,0.265345,0.307759,0.288,-0.265345,0.307759,0.288,-0.278451,0.305683,0.288,-0.290275,0.299658,0.288,-0.299658,0.290275,0.288,-0.305683,0.278451,0.288,-0.307759,0.265345,0.288,-0.307759,-0.265345,0.288,-0.305683,-0.278451,0.288,-0.299658,-0.290275,0.288,-0.290275,-0.299658,0.288,-0.278451,-0.305683,0.288,-0.265345,-0.307759,0.288,0.265345,-0.307759,0.288,0.278451,-0.305683,0.288,0.290275,-0.299658,0.288,0.299658,-0.290275,0.288,0.305683,-0.278451,0.288,0.307759,-0.265345,0.288,0.705,0.557,0.0,0.705,-0.557,0.0,0.697756,-0.602735,0.0,0.676735,-0.643992,0.0,0.643992,-0.676735,0.0,0.602735,-0.697756,0.0,0.557,-0.705,0.0,-0.557,-0.705,0.0,-0.602735,-0.697756,0.0,-0.643992,-0.676735,0.0,-0.676735,-0.643992,0.0,-0.697756,-0.602735,0.0,-0.705,-0.557,0.0,-0.705,0.557,0.0,-0.697756,0.602735,0.0,-0.676735,0.643992,0.0,-0.643992,0.676735,0.0,-0.602735,0.697756,0.0,-0.557,0.705,0.0,0.557,0.705,0.0,0.602735,0.697756,0.0,0.643992,0.676735,0.0,0.676735,0.643992,0.0,0.697756,0.602735,0.0],"n":[0.82356,0.0573,-0.56432,0.77056,0.2377,-0.59139,0.91847,0.30544,-0.25122,0.96663,0.08056,-0.24319,0.6427,0.46196,-0.61117,0.78014,0.56959,-0.25873,0.46196,0.6427,-0.61117,0.56959,0.78014,-0.25873,0.2377,0.77056,-0.59139,0.30544,0.91847,-0.25123,0.05729,0.82356,-0.56432,0.08056,0.96663,-0.24319,-0.05729,0.82356,-0.56432,-0.08056,0.96663,-0.24319,-0.2377,0.77056,-0.59139,-0.30544,0.91847,-0.25123,-0.46196,0.6427,-0.61117,-0.56959,0.78014,-0.25873,-0.6427,0.46196,-0.61117,-0.78014,0.56959,-0.25873,-0.77056,0.2377,-0.59139,-0.91847,0.30544,-0.25122,-0.82356,0.0573,-0.56432,-0.96663,0.08056,-0.24319,-0.82356,-0.0573,-0.56432,-0.96663,-0.08056,-0.24319,-0.77056,-0.2377,-0.59139,-0.91847,-0.30544,-0.25122,-0.6427,-0.46196,-0.61117,-0.78014,-0.56959,-0.25873,-0.46196,-0.6427,-0.61117,-0.56959,-0.78014,-0.25873,-0.2377,-0.77056,-0.59139,-0.30544,-0.91847,-0.25123,-0.05729,-0.82356,-0.56432,-0.08056,-0.96663,-0.24319,0.05729,-0.82356,-0.56432,0.08056,-0.96663,-0.24319,0.2377,-0.77056,-0.59139,0.30544,-0.91847,-0.25123,0.46196,-0.6427,-0.61117,0.56959,-0.78014,-0.25873,0.6427,-0.46196,-0.61117,0.78014,-0.56959,-0.25873,0.77056,-0.2377,-0.59139,0.91847,-0.30544,-0.25122,0.82356,-0.0573,-0.56432,0.96663,-0.08056,-0.24319,0.9006,0.29618,0.31811,0.94978,0.07716,0.30324,0.76302,0.55576,0.33005,0.55576,0.76302,0.33005,0.29618,0.9006,0.31811,0.07716,0.94978,0.30324,-0.07716,0.94978,0.30324,-0.29618,0.9006,0.31811,-0.55576,0.76302,0.33005,-0.76302,0.55576,0.33005,-0.9006,0.29618,0.31811,-0.94978,0.07716,0.30324,-0.94978,-0.07716,0.30324,-0.9006,-0.29618,0.31811,-0.76302,-0.55576,0.33005,-0.55576,-0.76302,0.33005,-0.29618,-0.9006,0.31811,-0.07716,-0.94978,0.30324,0.07716,-0.94978,0.30324,0.29618,-0.9006,0.31811,0.55576,-0.76302,0.33005,0.76302,-0.55576,0.33005,0.9006,-0.29618,0.31811,0.94978,-0.07716,0.30324,0.65666,0.21095,0.72408,0.70188,0.0545,0.71021,0.54661,0.39611,0.73778,0.39611,0.54661,0.73778,0.21095,0.65666,0.72408,0.0545,0.70188,0.71021,-0.0545,0.70188,0.71021,-0.21095,0.65666,0.72408,-0.39611,0.54661,0.73778,-0.54661,0.39611,0.73778,-0.65666,0.21095,0.72408,-0.70188,0.0545,0.71021,-0.70188,-0.0545,0.71021,-0.65666,-0.21095,0.72408,-0.54661,-0.39611,0.73778,-0.39611,-0.54661,0.73778,-0.21095,-0.65666,0.72408,-0.0545,-0.70188,0.71021,0.0545,-0.70188,0.71021,0.21095,-0.65666,0.72408,0.39611,-0.54661,0.73778,0.54661,-0.39611,0.73778,0.65666,-0.21095,0.72408,0.70188,-0.0545,0.71021,0.26579,0.08076,0.96064,0.28428,0.01918,0.95855,0.21591,0.15475,0.96407,0.15475,0.21591,0.96407,0.08076,0.26579,0.96064,0.01918,0.28428,0.95855,-0.01918,0.28428,0.95855,-0.08076,0.26579,0.96064,-0.15475,0.21591,0.96407,-0.21591,0.15475,0.96407,-0.26579,0.08076,0.96064,-0.28428,0.01918,0.95855,-0.28428,-0.01918,0.95855,-0.26579,-0.08076,0.96064,-0.21591,-0.15475,0.96407,-0.15475,-0.21591,0.96407,-0.08076,-0.26579,0.96064,-0.01918,-0.28428,0.95855,0.01918,-0.28428,0.95855,0.08076,-0.26579,0.96064,0.15475,-0.21591,0.96407,0.21591,-0.15475,0.96407,0.26579,-0.08076,0.96064,0.28428,-0.01918,0.95855,0.01783,0.00427,0.99983,0.01596,0.00016,0.99987,0.01454,0.01001,0.99984,0.01001,0.01454,0.99984,0.00427,0.01783,0.99983,0.00016,0.01596,0.99987,-0.00016,0.01596,0.99987,-0.00427,0.01783,0.99983,-0.01001,0.01454,0.99984,-0.01454,0.01001,0.99984,-0.01783,0.00427,0.99983,-0.01596,0.00016,0.99987,-0.01596,-0.00016,0.99987,-0.01783,-0.00427,0.99983,-0.01454,-0.01001,0.99984,-0.01001,-0.01454,0.99984,-0.00427,-0.01783,0.99983,-0.00016,-0.01596,0.99987,0.00016,-0.01596,0.99987,0.00427,-0.01783,0.99983,0.01001,-0.01454,0.99984,0.01454,-0.01001,0.99984,0.01783,-0.00427,0.99983,0.01596,-0.00016,0.99987,-0.01854,-0.00503,0.99982,-0.02111,-0.00094,0.99978,-0.01404,-0.00985,0.99985,-0.00985,-0.01404,0.99985,-0.00503,-0.01854,0.99982,-0.00094,-0.02111,0.99978,0.00094,-0.02111,0.99978,0.00503,-0.01854,0.99982,0.00985,-0.01404,0.99985,0.01404,-0.00985,0.99985,0.01854,-0.00503,0.99982,0.02111,-0.00094,0.99978,0.02111,0.00094,0.99978,0.01854,0.00503,0.99982,0.01404,0.00985,0.99985,0.00985,0.01404,0.99985,0.00503,0.01854,0.99982,0.00094,0.02111,0.99978,-0.00094,0.02111,0.99978,-0.00503,0.01854,0.99982,-0.00985,0.01404,0.99985,-0.01404,0.00985,0.99985,-0.01854,0.00503,0.99982,-0.02111,0.00094,0.99978,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0,0.0,0.0,-1.0],"i":[0,1,2,0,2,3,1,4,5,1,5,2,4,6,7,4,7,5,6,8,9,6,9,7,8,10,11,8,11,9,10,12,13,10,13,11,12,14,15,12,15,13,14,16,17,14,17,15,16,18,19,16,19,17,18,20,21,18,21,19,20,22,23,20,23,21,22,24,25,22,25,23,24,26,27,24,27,25,26,28,29,26,29,27,28,30,31,28,31,29,30,32,33,30,33,31,32,34,35,32,35,33,34,36,37,34,37,35,36,38,39,36,39,37,38,40,41,38,41,39,40,42,43,40,43,41,42,44,45,42,45,43,44,46,47,44,47,45,46,0,3,46,3,47,3,2,48,3,48,49,2,5,50,2,50,48,5,7,51,5,51,50,7,9,52,7,52,51,9,11,53,9,53,52,11,13,54,11,54,53,13,15,55,13,55,54,15,17,56,15,56,55,17,19,57,17,57,56,19,21,58,19,58,57,21,23,59,21,59,58,23,25,60,23,60,59,25,27,61,25,61,60,27,29,62,27,62,61,29,31,63,29,63,62,31,33,64,31,64,63,33,35,65,33,65,64,35,37,66,35,66,65,37,39,67,37,67,66,39,41,68,39,68,67,41,43,69,41,69,68,43,45,70,43,70,69,45,47,71,45,71,70,47,3,49,47,49,71,49,48,72,49,72,73,48,50,74,48,74,72,50,51,75,50,75,74,51,52,76,51,76,75,52,53,77,52,77,76,53,54,78,53,78,77,54,55,79,54,79,78,55,56,80,55,80,79,56,57,81,56,81,80,57,58,82,57,82,81,58,59,83,58,83,82,59,60,84,59,84,83,60,61,85,60,85,84,61,62,86,61,86,85,62,63,87,62,87,86,63,64,88,63,88,87,64,65,89,64,89,88,65,66,90,65,90,89,66,67,91,66,91,90,67,68,92,67,92,91,68,69,93,68,93,92,69,70,94,69,94,93,70,71,95,70,95,94,71,49,73,71,73,95,73,72,96,73,96,97,72,74,98,72,98,96,74,75,99,74,99,98,75,76,100,75,100,99,76,77,101,76,101,100,77,78,102,77,102,101,78,79,103,78,103,102,79,80,104,79,104,103,80,81,105,80,105,104,81,82,106,81,106,105,82,83,107,82,107,106,83,84,108,83,108,107,84,85,109,84,109,108,85,86,110,85,110,109,86,87,111,86,111,110,87,88,112,87,112,111,88,89,113,88,113,112,89,90,114,89,114,113,90,91,115,90,115,114,91,92,116,91,116,115,92,93,117,92,117,116,93,94,118,93,118,117,94,95,119,94,119,118,95,73,97,95,97,119,97,96,120,97,120,121,96,98,122,96,122,120,98,99,123,98,123,122,99,100,124,99,124,123,100,101,125,100,125,124,101,102,126,101,126,125,102,103,127,102,127,126,103,104,128,103,128,127,104,105,129,104,129,128,105,106,130,105,130,129,106,107,131,106,131,130,107,108,132,107,132,131,108,109,133,108,133,132,109,110,134,109,134,133,110,111,135,110,135,134,111,112,136,111,136,135,112,113,137,112,137,136,113,114,138,113,138,137,114,115,139,114,139,138,115,116,140,115,140,139,116,117,141,116,141,140,117,118,142,117,142,141,118,119,143,118,143,142,119,97,121,119,121,143,121,120,144,121,144,145,120,122,146,120,146,144,122,123,147,122,147,146,123,124,148,123,148,147,124,125,149,124,149,148,125,126,150,125,150,149,126,127,151,126,151,150,127,128,152,127,152,151,128,129,153,128,153,152,129,130,154,129,154,153,130,131,155,130,155,154,131,132,156,131,156,155,132,133,157,132,157,156,133,134,158,133,158,157,134,135,159,134,159,158,135,136,160,135,160,159,136,137,161,136,161,160,137,138,162,137,162,161,138,139,163,138,163,162,139,140,164,139,164,163,140,141,165,140,165,164,141,142,166,141,166,165,142,143,167,142,167,166,143,121,145,143,145,167,168,169,170,170,171,172,172,173,174,174,175,176,176,177,178,178,179,180,180,181,182,182,183,184,184,185,186,186,187,188,188,189,190,190,191,168,168,170,172,172,174,176,176,178,180,180,182,184,184,186,188,188,190,168,168,172,176,176,180,184,184,188,168,176,184,168,167,145,144,144,146,147,147,148,149,149,150,151,151,152,153,153,154,155,155,156,157,157,158,159,159,160,161,161,162,163,163,164,165,165,166,167,167,144,147,147,149,151,151,153,155,155,157,159,159,161,163,163,165,167,167,147,151,151,155,159,159,163,167,151,159,167]};
