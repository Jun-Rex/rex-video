// Rex Video  |  星轨排字机  |  Standalone studio recipe. All times are phase-based.
// These short paths were tokenized offline with tiktoken o200k_base.
// The continuations are authored, never logits, probabilities or a model recording.
const lexicon = {
  机器人:134453, 飞:24475, 向:21308, 我们:24809, 纸:66574, 飞机:146615,
  小:5820, 川:25256, 机械:159327, 鸟:116216, 火:21280, 箭:149549,
  月:3181, 星:14021, 天:867, 亮:46456, 球:8939, 光:20244, 色:4472,
  今晚:128345, 吃:39276, 鱼:28535, 饭:109922, 锅:195150, 鸡:76074, 腿:70086,
};
const sky = ['机器人|飞|向','我们|飞|向','纸|飞机|飞|向','小|川|飞|向','机械|鸟|飞|向','火|箭|飞|向'];
const phrases = [...sky,'今晚|吃'].map(x=>x.split('|'));
const accents = {amber:'#ffac38',ice:'#53daff',coral:'#ff805d'};
const has = (obj,key) => Object.prototype.hasOwnProperty.call(obj,key);
const insist = (test,msg) => { if (!test) throw new Error('token: '+msg) };

function fromText(prompt){
  const quoted = Array.from(prompt.matchAll(/「([^」]+)」|“([^”]+)”|"([^"]+)"/gu),m=>m[1]||m[2]||m[3]);
  const known = phrases.filter(tokens=>prompt.includes(tokens.join('')));
  insist(known.length<=1,'一次只能演一条提示词');
  const input = known[0] || phrases[0], food = input[0]==='今晚';
  const outputs = food?['火锅','火鸡','火腿']:['月亮','月球','月光','月色'];
  const found = outputs.filter(s=>prompt.includes(s));
  insist(found.length<=1,'请只选一条续写路径');
  const output = found[0] || outputs[0];
  for (const value of quoted) insist([input.join(''),output,input.join('')+output].includes(value),
    '无法识别指定文本。可用 JSON 提供 input 与 steps');
  insist(known.length || !prompt || /token|分词|切词|提示词|自动回归|自回归/iu.test(prompt),'没有可演示的分词意图');
  const last = food?['鸡','腿','锅']:output.endsWith('色')?['球','亮','色']:['球','光','亮'];
  const steps = [{options:food?['饭','火','鱼']:['星','月','天'],pick:output[0]},
                 {options:last,pick:output[1]}];
  const accent = /冰蓝|蓝色|青色/.test(prompt)?'ice':/珊瑚|朱红|红色/.test(prompt)?'coral':'amber';
  return {input,steps,accent};
}

export function describe(prompt=''){
  insist(typeof prompt==='string' && prompt.length<=1600,'需要简短中文或 JSON 字符串');
  const text=prompt.trim(), external=text.startsWith('{');
  const cfg=external?JSON.parse(text):fromText(text);
  const {input,steps,accent='amber'}=cfg;
  insist(Object.keys(cfg).every(k=>['input','steps','accent'].includes(k)),'未知参数');
  insist(has(accents,accent),'accent 可选 amber、ice、coral');
  const legal=s=>typeof s==='string' && /^[\p{Script=Han}a-zA-Z0-9]{1,3}$/u.test(s);
  insist(Array.isArray(input) && input.length>=2 && input.length<=4 && input.every(legal),'input 须为 2–4 个可见短 token');
  insist(Array.isArray(steps)&&steps.length>=1&&steps.length<=3,'steps 须为 1–3 轮');
  const output=[];
  for(const step of steps){
    insist(step && Object.keys(step).every(k=>k==='options'||k==='pick'),'只允许 options 与 pick');
    const {options,pick}=step;
    insist(Array.isArray(options)&&options.length===3&&options.every(legal)&&new Set(options).size===3,'每轮需要 3 个不同的短候选');
    insist(options.includes(pick),'pick 必须在本轮候选内');
    output.push(pick);
  }
  const all=[...input,...output];
  insist([...input.join('')].length<=6 && [...all.join('')].length<=9 && all.length<=6,'整句超出镜头可读范围');
  return {input,steps,accent,output,encoding:external?'provided':'o200k_base',
    ids:external?null:all.map(s=>lexicon[s]),result:all.join(''),authored:true};
}

export function events(prompt='',seconds=9){
  insist(Number.isFinite(seconds)&&seconds>0,'时长无效');
  const {input,steps,result} = describe(prompt);
  const rows = [[0,'输入「'+input.join('')+'」'],[.93,'分成 '+input.length+' 个 token：'+input.join('｜')]];
  let context=input.join('');
  steps.forEach(({options,pick},i)=>{
    const dur=4.9/steps.length, start=2.78+dur*i;
    rows.push([start,'基于「'+context+'」展示候选 '+options.join('、')]);
    context+=pick;
    rows.push([start+dur*.63,'将「'+pick+'」接回，得到「'+context+'」']);
  });
  rows.push([7.68,'完整序列「'+result+'」']);
  const time=t=>+(t*seconds/9).toFixed(6);
  return rows.map(([at,label],i)=>({start:time(at),end:time(rows[i+1]?.[0]??9),label}));
}

export const style={lighting:'studio-3pt',intensityScale:.17,envIntensity:.28,exposure:.92,toneMapping:'Neutral',background:'#04121e',shadows:false};
const rad=Math.PI/180;
const widths=s=>[...s].length*.83+.46;

function atelier(kit,info){
  const {T,mesh,group,box,ring,scene,TAU,random}=kit;
  const matte=(color,roughness=.42,metalness=.25)=>new T.MeshStandardMaterial({color,roughness,metalness});
  const basic=(color,props={})=>new T.MeshBasicMaterial({color,toneMapped:false,...props});
  const bronze=matte('#c58037',.3,.73), edge=matte('#ffd489',.24,.69),
        enamel=matte('#0e485d',.26,.69), ink=matte('#052536',.33,.73), steel=matte('#247889',.3,.63);
  const luminous=basic('#ffdfa1'), aqua=basic('#72f3e6'), amber=accents[info.accent];
  scene.fog=new T.FogExp2('#061622',.05);
  scene.add(new T.HemisphereLight('#daffff','#9c7652',1.63));
  for(const [color,strength,x,y,z] of [['#fff1cf',2.38,-4,7,5],['#82ecff',3.3,4,3,-5],['#ffc283',.9,5,-5,3]]){
    const light=new T.DirectionalLight(color,strength);
    light.position.set(x,y,z);scene.add(light);
  }
  const tex=(w,h,paint)=>{
    const c=document.createElement('canvas'); c.width=w;c.height=h;
    paint(c.getContext('2d'),w,h);
    const map=new T.CanvasTexture(c); map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
    return map;
  };
  const plane=(w,h,m,at,p)=>mesh(new T.PlaneGeometry(w,h),m,at,p);
  const bloom=tex(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.28,'rgba(255,255,255,.35)');g.addColorStop(1,'rgba(255,255,255,0)');
    c.fillStyle=g;c.fillRect(0,0,128,128);
  });
  function glow(color,w,h,at,p,opacity=.55){
    const m=basic(color,{map:bloom,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity});
    return plane(w,h,m,at,p);
  }
  function label(s,size,color,at,parent,mono=false){
    const w=size*(Array.from(s).reduce((n,c)=>n+(/[\u0000-\u007f]/.test(c)?.61:1),0)+.45);
    const h=size*1.4;
    const map=tex(Math.ceil(w/size*180),252,(c,W,H)=>{
      c.textAlign='center'; c.textBaseline='middle';
      c.font=mono?'bold 176px Menlo, monospace':'650 176px "PingFang SC", "Noto Sans CJK SC", sans-serif';
      c.fillStyle='#ffffff';c.fillText(s,W/2,H*.535,W-14);
    });
    const m=basic(color,{map,transparent:true,depthWrite:false,fog:false});
    return plane(w,h,m,at,parent);
  }
  // Machined toroidal collars built from stepped lathe profiles. Z is the optical axis.
  function collar(r,profile,m,parent,z=0){
    const geometry=new T.LatheGeometry(profile.slice().reverse().map(([dr,dz])=>new T.Vector2(r+dr,dz)),144);
    const obj=mesh(geometry,m,[0,0,z],parent);
    obj.rotation.x=Math.PI/2; return obj;
  }
  function marks(r,n,wd,h,d,z,m,p,stagger=0){
    const obj=new T.InstancedMesh(new T.BoxGeometry(1,1,1),m,n);
    const o=new T.Object3D();
    for(let i=0;i<n;i++){
      const a=i/n*TAU;
      o.position.set(Math.cos(a)*r,Math.sin(a)*r,z);
      o.rotation.z=a;
      o.scale.set(h*(stagger&&i%stagger===0?2.2:1),wd,d);
      o.updateMatrix();obj.setMatrixAt(i,o.matrix);
    }
    p.add(obj);return obj;
  }
  const tunnel=group();tunnel.name='tunnel';
  function gate(z,r,index){
    const holder=group([0,0,z],tunnel);
    const rotor=group([0,0,0],holder);
    const brass=index%2?bronze:steel;
    collar(r,[[0,-.68],[0,0],[.1,.11],[.36,.11],[.44,.03],[.8,.02],[.85,-.7]],ink,holder);
    collar(r,[[.04,-.5],[.04,-.12],[.13,.16],[.18,.16],[.22,.13]],brass,holder);
    collar(r,[[.53,.03],[.61,.11],[.8,.11],[.87,.01]],brass,holder);
    ring(r+.13,.018,edge,[0,0,.165],holder);
    ring(r+.02,.021,index%2?luminous:aqua,[0,0,-.28],holder);
    marks(r+.33,144,.026,.101,.024,.137,edge,rotor,6);
    marks(r+.68,48,.16,.24,.09,.137,enamel,rotor);
    marks(r+.68,12,.08,.18,.1,.179,index%2?aqua:luminous,rotor);
    return rotor;
  }
  const gates=[[-1.5,4.12],[-4.8,4.25],[-8.2,4.04],[-11.6,4.33],[-15,4.7],[-19.2,4.92],[-24.3,5.2],[-30,5.8]]
    .map(([z,r],i)=>gate(z,r,i));
  marks(5.03,24,.1,.31,30,-14,steel,tunnel);
  marks(5.23,48,.04,.11,30,-14,bronze,tunnel);
  marks(5.16,12,.05,.06,30,-14,aqua,tunnel);
  const dust=new T.BufferGeometry(),verts=[];
  for(let i=0;i<1250;i++){
    const a=TAU*random(i+50),r=1.85+8.4*random(i+2000);
    verts.push(Math.cos(a)*r,Math.sin(a)*r,-34+38*random(i+4000));
  }
  dust.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  const stars=new T.Points(dust,new T.PointsMaterial({size:.032,color:'#fcd8a4',transparent:true,opacity:.84,depthWrite:false,map:bloom,blending:T.AdditiveBlending}));
  scene.add(stars);
  // Bright side reflections on the receiver, then dust crossing the real camera path.
  for (const [x,y,z,w,h,tint,opacity] of [
    [-5,4,-4,19,11,'#288eb1',.48],[5,-4,-3,10,11,'#f59032',.21],
    [-4,-4,-7,10,8,'#0d9ba2',.28],[4,5,-13,15,11,'#ffaf5b',.14],
    [3,-4,-17,10,9,'#1398b5',.32],[-5,3,-17,10,10,'#2592c5',.22],
    [1,0,-24,16,11,'#15647f',.39]]){
      glow(tint,w,h,[x,y,z],scene,opacity);
  }
  const dustLight=new T.Points(dust,new T.PointsMaterial({size:.106,color:'#ffc872',transparent:true,opacity:.94,
    depthWrite:false,map:bloom,blending:T.AdditiveBlending,toneMapped:false}));
  scene.add(dustLight);
  glow('#157b84',48,48,[0,0,-32],scene,.88);
  return {matte,basic,bronze,edge,enamel,ink,steel,luminous,aqua,amber,tex,plane,glow,label,gates,stars,dustLight,tunnel};
}

export default function build(kit){
  const {T,width,height,view,group,mesh,box,lerp,smooth,seg,TAU,prompt,random}=kit;
  const info=describe(prompt), {input,steps,output}=info;
  const {matte,basic,bronze,edge,enamel,ink,luminous,aqua,amber,glow,label,gates,stars,dustLight,tunnel}=atelier(kit,info);
  const wide=width>height, aspect=width/height;
  const row=[...input,...output], begin=input.length;
  const stage=group(), N=steps.length;
  const fov=wide?35:53;
  const initialText=input.join(''), trusted=info.ids!==null;
  const white=new T.Color('#fff1d7'), honey=new T.Color(amber);
  const rimCache=new Map();
  function slab(w,h,d,r,m,z,parent){
    const key=[w,h,d,r].join('/');
    if(!rimCache.has(key)){
      const s=new T.Shape(),a=w/2,b=h/2;
      s.moveTo(-a+r,-b);s.lineTo(a-r,-b);s.quadraticCurveTo(a,-b,a,-b+r);
      s.lineTo(a,b-r);s.quadraticCurveTo(a,b,a-r,b);
      s.lineTo(-a+r,b);s.quadraticCurveTo(-a,b,-a,b-r);
      s.lineTo(-a,-b+r);s.quadraticCurveTo(-a,-b,-a+r,-b);
      rimCache.set(key,new T.ExtrudeGeometry(s,{depth:d,bevelThickness:.021,bevelSize:.02,bevelSegments:2,curveSegments:4}));
    }
    return mesh(rimCache.get(key),m,[0,0,z-d],parent);
  }
  const cap=new T.BufferGeometry();
  cap.setAttribute('position',new T.Float32BufferAttribute(KEY30.p,3));
  cap.setAttribute('normal',new T.Float32BufferAttribute(KEY30.n,3));
  cap.setIndex(KEY30.i);
  // An unbroken run of type, then the same glyphs on individual movable slugs.
  function slug(word,whole=false){
    const w=whole?[...word].length*.83+.46:widths(word);
    const obj=group([0,0,0],stage),plate=matte('#fff4db',.31,.06);
    slab(w+.01,1.54,.15,.15,ink,-.254,obj);
    slab(w,1.52,.08,.14,bronze,-.197,obj);
    plate.fog=false;
    plate.toneMapped=false;
    const key=mesh(cap,plate,[0,0,-.236],obj);
    obj.name=whole?'sentence':'token:'+word;
    key.scale.set((w-.019)/1.45,1.5/1.45,.92);
    const letters=group([0,0,.058],obj), chars=[...word];
    chars.forEach((c,i)=>label(c,.8,'#082231',[(i-(chars.length-1)/2)*.83,0,0],letters));
    const id=!whole&&trusted?label(String(lexicon[word]),.294,'#163f49',[0,-.399,.057],obj,true):null;
    const under=box([w*.65,.064,.05],basic(amber),[0,-.733,-.24],obj);
    const halo=glow(amber,w+2.6,3.95,[0,0,-.43],obj,0);
    function paint(gold=0,split=1,pulse=0){
      plate.color.copy(white).lerp(honey,gold).multiplyScalar(.58+.14*gold);
      plate.emissive.copy(plate.color).multiplyScalar(.15+gold*.06+pulse*.38);
      letters.position.y=(id?.19:0)*split;
      if(id){id.material.opacity=split;id.material.color.set(gold>.45?'#2c1911':'#163f49')}
      under.visible=pulse>0 || gold>.1;halo.material.opacity=.66*gold+.65*pulse;
    }
    return {obj,paint,w,letters};
  }
  const whole=slug(initialText,true), tiles=input.map(s=>slug(s));
  const picks=steps.map(({options,pick})=>options.map(s=>({...slug(s),word:s,chosen:s===pick})));
  const cutters=input.slice(1).map(()=>{
    const c=group([0,0,.21],stage);
    box([.038,1.8,.025],luminous,[0,0,0],c);
    glow('#ff822c',.66,3.55,[0,0,.02],c,.94);
    for(const side of [-1,1]){
      const head=box([.18,.18,.12],edge,[0,.95*side,-.02],c);
      head.rotation.z=Math.PI/4;
    }
    return c;
  });
  const status=(s,max,size=.59)=>{
    const g=group([0,0,0],stage);
    const caption=label(s,size,'#fff6dc',[0,0,0],g);
    g.name='explain:'+s;
    const veil=glow('#00070e',Math.min(max+3,caption.geometry.parameters.width+4),2.67,[0,0,-.05],g);
    veil.material.blending=T.NormalBlending; veil.renderOrder=-3;
    const ratio=Math.min(1,max/caption.geometry.parameters.width);
    g.scale.setScalar(ratio);
    return (y,a)=>{
      g.visible=a>.001;g.position.y=y;
      caption.material.opacity=a;veil.material.opacity=a*.79;
    };
  };
  const intro=status([...initialText].length+' 个字',6,.7);
  const count=status(begin+' 个 token',6,.68);
  const summary=status([...info.result].length+' 个字，'+row.length+' 个 token',7.4,.62);
  const encoding=trusted?label('o200k_base',.34,'#7fe5e5',[0,0,0],stage,true):null;
  const questions=steps.map((_,i)=>status(i?'带上「'+output[i-1]+'」再选':'下一个 token？',6.5,.55));
  const socket=group([0,0,0],stage);socket.name='socket';
  const led=basic(amber);
  slab(1.22,1.45,.13,.13,enamel,-.1,socket);
  const mark=label('?',.79,amber,[0,0,-.055],socket);
  for(const sx of [-1,1])for(const sy of [-1,1]){
    box([.29,.045,.04],led,[sx*.45,sy*.7,-.053],socket);
    box([.045,.29,.04],led,[sx*.595,sy*.57,-.053],socket);
  }
  // One low-cost draw for the chips released at the cuts and at each key press.
  const particles=new T.InstancedMesh(new T.BoxGeometry(1,1,1),basic('#ffe4a1'),54);
  particles.frustumCulled=false;
  stage.add(particles);
  const transform=new T.Object3D();
  function glitter(t0,origins,power){
    particles.visible=t0>0&&t0<1;
    if(!particles.visible)return;
    for(let n=0;n<particles.count;n++){
      const [x,y]=origins[n%origins.length];
      const q=seg(t0,random(330+n)*.25,.68+random(420+n)*.32);
      const angle=random(200+n)*TAU;
      const flight=power*(.34+random(n+150)*1.1)*q*(2-q);
      const size=Math.sin(Math.PI*q)*(.012+.021*random(340+n));
      transform.position.set(x+Math.cos(angle)*flight,y+Math.sin(angle)*flight-.47*q*q,.13+.72*q);
      transform.scale.set(size*3.9,size,size);
      transform.rotation.set(q,0,angle+q*1.45);
      transform.updateMatrix();particles.setMatrixAt(n,transform.matrix);
    }
    particles.instanceMatrix.needsUpdate=true;
  }
  const tracer=glow(amber,1.9,.67,[0,0,.2],stage);
  const read=box([1,.047,.052],aqua,[0,0,.1],stage);
  const stride=4.9/N;
  const firstY=wide?.16:.28, upper=wide?1.36:2.22, lower=wide?-1.51:-2.03;
  const header=wide?1.92:2.57;
  // All positions come from absolute time. Reserve a slot before the selected tile lands.
  function layout(words,limit,max=1,gap=.19,cut=1){
    const pad=.23*(1-cut);
    const sizes=words.map((value,i)=>widths(value)-pad*((i>0)+(i<words.length-1)));
    const span=sizes.reduce((a,b)=>a+b,0)+gap*(words.length-1);
    const scale=Math.min(max,limit/span);
    let x=-span*.5;
    return {scale,sizes,centers:sizes.map(d=>{const center=(x+d*.5)*scale;x+=d+gap;return center}),span:span*scale};
  }
  const available=wide?9.62:7.18;
  const rows=Array.from({length:N+1},(_,i)=>layout(row.slice(0,begin+i),available,i===0?1.23:1.04));
  const finish=layout(row,available,1.23,.125);
  const candidates=steps.map(({options})=>layout(options,wide?9:6.96,wide?1.26:1.29,.52));
  const startSize=Math.min(1.37,available/whole.w);
  return ({u})=>{
    const t=u*9, split=smooth(1.04,1.84,t), cut=smooth(.77,1.045,t)*(1-smooth(1.05,1.54,t));
    const raise=smooth(2.37,3.55,t), end=smooth(7.66,8.59,t);
    const i=Math.min(N-1,Math.max(0,Math.floor((t-2.78)/stride)));
    const v=seg(t,2.78+stride*i,2.78+stride*(i+1));
    const opening=smooth(.01,.31,v);
    const tracking=smooth(2.24,3.92,t), closeDolly=smooth(7.41,9.65,t);
    const z=-.62*u-9.92*tracking-1.35*smooth(4.65,6.1,t)-2.35*closeDolly;
    const frameWidth=wide?12.9:8.73;
    const distance=frameWidth/aspect/(2*Math.tan(rad*fov/2));
    stage.position.z=z;
    // Open the aperture before the words fly through. All foreground collars share it.
    const widen=smooth(2.14,3.23,t);
    tunnel.scale.set(lerp(1,wide?1.59:1.245,widen),lerp(1,wide?1.29:1.24,widen),1);
    view({fov,dist:distance*(1.116-.117*smooth(0,2.14,t)+.07*raise-.09*end),
      az:11-.65*(1-smooth(0,.82,t))-15*smooth(0,2.45,t)+7*tracking-5*end,
      elev:8-.5*(1-smooth(0,.82,t))-8*smooth(.1,2.48,t)+3*raise-5*end,
      roll:-3+3*smooth(0,2.2,t)+2*Math.sin(tracking*Math.PI),
      screen:[540,540/aspect],target:[0,0,z]});
    gates.forEach((g,j)=>{g.rotation.z=(j%2?1:-1)*(u*.49+tracking*.26)+j*.3});
    stars.rotation.z=dustLight.rotation.z=u*.125;
    const settle=Math.max(0,v-.922)/.078;
    const press=Math.sin(Math.PI*settle)**2;
    const y=lerp(lerp(firstY,upper,raise),firstY,end)-.056*press;
    const early=layout(input,available,lerp(startSize,1.23,split),.19*split,split);
    const a=rows[i], b=rows[i+1];
    const liveSize=lerp(lerp(a.scale,b.scale,opening),finish.scale,end);
    const scale=lerp(early.scale,liveSize,raise);
    const X=j=>lerp(lerp(a.centers[j]??b.centers[j],b.centers[j],opening),finish.centers[j],end);
    const wave=smooth(.035,.37,v);
    const pulse=j=>Math.exp(-((j-(begin+i)*wave)**2)*3)*smooth(0,.08,v)*(1-smooth(.29,.43,v));
    whole.obj.visible=t<1.04;
    whole.obj.position.set(0,y,0);whole.obj.scale.setScalar(startSize);
    whole.paint(0,0);
    tiles.forEach(({obj,paint,letters},j)=>{
      obj.visible=t>=1.04;
      const x=lerp(early.centers[j],X(j),raise);
      const kick=Math.sin(Math.PI*split);
      const shrink=early.sizes[j]/widths(input[j]);
      obj.position.set(x,y+.04*kick*Math.sin(2*j),-.036*kick*j);
      obj.rotation.y=(j-(begin-1)*.5)*kick*.066;
      obj.scale.set(scale*shrink,scale,scale);
      letters.scale.x=1/shrink;
      letters.position.x=(Number(j===0)-Number(j===begin-1))*.115*(1-split)/shrink;
      paint(0,smooth(.14,.88,split),pulse(j));
    });
    cutters.forEach((c,j)=>{
      c.visible=cut>.001;
      c.position.x=early.centers[j]+(early.sizes[j]+.19*split)*early.scale/2;
      c.position.y=y; c.scale.set(startSize,cut*startSize,startSize);
    });
    intro(header,1-smooth(.89,1.18,t));
    const countOpacity=smooth(1.15,1.61,t)*(1-smooth(2.48,2.85,t));
    count(header,countOpacity);
    summary(header,smooth(7.94,8.38,t));
    if(encoding){
      encoding.position.y=wide?-1.28:-1.84;
      encoding.material.opacity=countOpacity+smooth(7.94,8.38,t);
    }
    questions.forEach((show,j)=>show(wide?-.03:.1,j===i?smooth(.13,.31,v)*(1-smooth(.565,.66,v)):0));
    const slotX=b.centers[begin+i];
    const slotSize=opening*(1-smooth(.755,.89,v));
    socket.visible=slotSize>.005;
    socket.position.set(slotX,y,-.06);socket.scale.setScalar(b.scale*slotSize);
    mark.material.opacity=.76+.24*Math.sin(10*v);
    if(t<2.6)glitter((t-.97)/.69,cutters.flatMap(c=>[[c.position.x,y+.93],[c.position.x,y-.93]]),.92);
    else {
      const impact=Math.min(N-1,Math.floor((t-2.78)/stride+.103));
      if(impact<0)particles.visible=false;
      else {
        const local=t-2.78-stride*(impact+.897);
        const anchor=rows[impact+1].centers[begin+impact];
        glitter(local/.49,[[anchor-.46,y-.52],[anchor+.46,y-.52]],.75);
      }
    }
    const rowHead=lerp(-a.span*.5,-b.span*.5,opening);
    const progress=lerp(rowHead,slotX,wave);
    read.visible=tracer.visible=v>.02&&v<.4;
    read.position.set((rowHead+progress)*.5,y-.93*scale,.04);
    read.scale.x=Math.max(.001,progress-rowHead)*(1-smooth(.33,.4,v));
    tracer.position.set(progress,read.position.y,.14);tracer.material.opacity=1-smooth(.33,.4,v);
    picks.forEach((pool,j)=>{
      const active=j===i, prior=j<i, l=candidates[j];
      pool.forEach(({obj,paint,chosen},k)=>{
        const enter=smooth(.14+k*.025,.315+k*.025,v);
        const lift=smooth(.648,.931,v);
        const leaving=smooth(.502,.635,v);
        const highlight=smooth(.424,.536,v);
        const landed=prior || (active&&v>=.931);
        obj.visible=landed?chosen:active&&enter>0&&(chosen||leaving<1);
        if(!obj.visible)return;
        if(landed){
          obj.position.set(X(begin+j),y,j===i?-.13*press:0);obj.rotation.set(0,0,0);obj.scale.setScalar(scale);
          paint(1,1,prior?pulse(begin+j):press*.52);return;
        }
        const x=l.centers[k],away=chosen?0:leaving;
        const move=chosen?lift:0,arc=Math.sin(Math.PI*move),travel=chosen?smooth(.63,.82,v):0;
        obj.position.set(lerp(x*(.46+.54*enter),slotX,travel)+.023*arc,
          lerp(lower*(.39+.61*enter)-away*.48,y,move),-4.3*(1-enter)-3*away+(wide?.58:1.04)*arc);
        obj.rotation.set(-.6*(1-enter)-.22*arc-.56*away,
          -(k-1)*(.12+.52*(1-enter))*(1-move)+.24*arc,.13*arc);
        obj.scale.setScalar(lerp(l.scale*enter*(1-away),b.scale,move));
        paint(chosen?highlight:0,1,chosen?.58*Math.sin(highlight*Math.PI):0);
      });
    });
  };
}

// Rex VFX pc-to-rocket b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115. Baked key30 only.
/*
MIT License

Copyright (c) 2026 Rex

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
const KEY30={"p":[0.705,0.557,0,0.697756,0.602735,0,0.717169,0.614443,0.03,0.725,0.565,0.03,0.676735,0.643992,0,0.694443,0.659046,0.03,0.643992,0.676735,0,0.659046,0.694443,0.03,0.602735,0.697756,0,0.614443,0.717169,0.03,0.557,0.705,0,0.565,0.725,0.03,-0.557,0.705,0,-0.565,0.725,0.03,-0.602735,0.697756,0,-0.614443,0.717169,0.03,-0.643992,0.676735,0,-0.659046,0.694443,0.03,-0.676735,0.643992,0,-0.694443,0.659046,0.03,-0.697756,0.602735,0,-0.717169,0.614443,0.03,-0.705,0.557,0,-0.725,0.565,0.03,-0.705,-0.557,0,-0.725,-0.565,0.03,-0.697756,-0.602735,0,-0.717169,-0.614443,0.03,-0.676735,-0.643992,0,-0.694443,-0.659046,0.03,-0.643992,-0.676735,0,-0.659046,-0.694443,0.03,-0.602735,-0.697756,0,-0.614443,-0.717169,0.03,-0.557,-0.705,0,-0.565,-0.725,0.03,0.557,-0.705,0,0.565,-0.725,0.03,0.602735,-0.697756,0,0.614443,-0.717169,0.03,0.643992,-0.676735,0,0.659046,-0.694443,0.03,0.676735,-0.643992,0,0.694443,-0.659046,0.03,0.697756,-0.602735,0,0.717169,-0.614443,0.03,0.705,-0.557,0,0.725,-0.565,0.03,0.697756,0.602735,0.23,0.705,0.557,0.23,0.676735,0.643992,0.23,0.643992,0.676735,0.23,0.602735,0.697756,0.23,0.557,0.705,0.23,-0.557,0.705,0.23,-0.602735,0.697756,0.23,-0.643992,0.676735,0.23,-0.676735,0.643992,0.23,-0.697756,0.602735,0.23,-0.705,0.557,0.23,-0.705,-0.557,0.23,-0.697756,-0.602735,0.23,-0.676735,-0.643992,0.23,-0.643992,-0.676735,0.23,-0.602735,-0.697756,0.23,-0.557,-0.705,0.23,0.557,-0.705,0.23,0.602735,-0.697756,0.23,0.643992,-0.676735,0.23,0.676735,-0.643992,0.23,0.697756,-0.602735,0.23,0.705,-0.557,0.23,0.673491,0.588099,0.275,0.68,0.547,0.275,0.654599,0.625175,0.275,0.625175,0.654599,0.275,0.588099,0.673491,0.275,0.547,0.68,0.275,-0.547,0.68,0.275,-0.588099,0.673491,0.275,-0.625175,0.654599,0.275,-0.654599,0.625175,0.275,-0.673491,0.588099,0.275,-0.68,0.547,0.275,-0.68,-0.547,0.275,-0.673491,-0.588099,0.275,-0.654599,-0.625175,0.275,-0.625175,-0.654599,0.275,-0.588099,-0.673491,0.275,-0.547,-0.68,0.275,0.547,-0.68,0.275,0.588099,-0.673491,0.275,0.625175,-0.654599,0.275,0.654599,-0.625175,0.275,0.673491,-0.588099,0.275,0.68,-0.547,0.275,0.634665,0.564683,0.297,0.64,0.531,0.297,0.619183,0.595069,0.297,0.595069,0.619183,0.297,0.564683,0.634665,0.297,0.531,0.64,0.297,-0.531,0.64,0.297,-0.564683,0.634665,0.297,-0.595069,0.619183,0.297,-0.619183,0.595069,0.297,-0.634665,0.564683,0.297,-0.64,0.531,0.297,-0.64,-0.531,0.297,-0.634665,-0.564683,0.297,-0.619183,-0.595069,0.297,-0.595069,-0.619183,0.297,-0.564683,-0.634665,0.297,-0.531,-0.64,0.297,0.531,-0.64,0.297,0.564683,-0.634665,0.297,0.595069,-0.619183,0.297,0.619183,-0.595069,0.297,0.634665,-0.564683,0.297,0.64,-0.531,0.297,0.590987,0.538339,0.3,0.595,0.513,0.3,0.579339,0.561198,0.3,0.561198,0.579339,0.3,0.538339,0.590987,0.3,0.513,0.595,0.3,-0.513,0.595,0.3,-0.538339,0.590987,0.3,-0.561198,0.579339,0.3,-0.579339,0.561198,0.3,-0.590987,0.538339,0.3,-0.595,0.513,0.3,-0.595,-0.513,0.3,-0.590987,-0.538339,0.3,-0.579339,-0.561198,0.3,-0.561198,-0.579339,0.3,-0.538339,-0.590987,0.3,-0.513,-0.595,0.3,0.513,-0.595,0.3,0.538339,-0.590987,0.3,0.561198,-0.579339,0.3,0.579339,-0.561198,0.3,0.590987,-0.538339,0.3,0.595,-0.513,0.3,0.305683,0.278451,0.288,0.307759,0.265345,0.288,0.299658,0.290275,0.288,0.290275,0.299658,0.288,0.278451,0.305683,0.288,0.265345,0.307759,0.288,-0.265345,0.307759,0.288,-0.278451,0.305683,0.288,-0.290275,0.299658,0.288,-0.299658,0.290275,0.288,-0.305683,0.278451,0.288,-0.307759,0.265345,0.288,-0.307759,-0.265345,0.288,-0.305683,-0.278451,0.288,-0.299658,-0.290275,0.288,-0.290275,-0.299658,0.288,-0.278451,-0.305683,0.288,-0.265345,-0.307759,0.288,0.265345,-0.307759,0.288,0.278451,-0.305683,0.288,0.290275,-0.299658,0.288,0.299658,-0.290275,0.288,0.305683,-0.278451,0.288,0.307759,-0.265345,0.288,0.705,0.557,0,0.705,-0.557,0,0.697756,-0.602735,0,0.676735,-0.643992,0,0.643992,-0.676735,0,0.602735,-0.697756,0,0.557,-0.705,0,-0.557,-0.705,0,-0.602735,-0.697756,0,-0.643992,-0.676735,0,-0.676735,-0.643992,0,-0.697756,-0.602735,0,-0.705,-0.557,0,-0.705,0.557,0,-0.697756,0.602735,0,-0.676735,0.643992,0,-0.643992,0.676735,0,-0.602735,0.697756,0,-0.557,0.705,0,0.557,0.705,0,0.602735,0.697756,0,0.643992,0.676735,0,0.676735,0.643992,0,0.697756,0.602735,0],"n":[0.82356,0.0573,-0.56432,0.77056,0.2377,-0.59139,0.91847,0.30544,-0.25122,0.96663,0.08056,-0.24319,0.6427,0.46196,-0.61117,0.78014,0.56959,-0.25873,0.46196,0.6427,-0.61117,0.56959,0.78014,-0.25873,0.2377,0.77056,-0.59139,0.30544,0.91847,-0.25123,0.05729,0.82356,-0.56432,0.08056,0.96663,-0.24319,-0.05729,0.82356,-0.56432,-0.08056,0.96663,-0.24319,-0.2377,0.77056,-0.59139,-0.30544,0.91847,-0.25123,-0.46196,0.6427,-0.61117,-0.56959,0.78014,-0.25873,-0.6427,0.46196,-0.61117,-0.78014,0.56959,-0.25873,-0.77056,0.2377,-0.59139,-0.91847,0.30544,-0.25122,-0.82356,0.0573,-0.56432,-0.96663,0.08056,-0.24319,-0.82356,-0.0573,-0.56432,-0.96663,-0.08056,-0.24319,-0.77056,-0.2377,-0.59139,-0.91847,-0.30544,-0.25122,-0.6427,-0.46196,-0.61117,-0.78014,-0.56959,-0.25873,-0.46196,-0.6427,-0.61117,-0.56959,-0.78014,-0.25873,-0.2377,-0.77056,-0.59139,-0.30544,-0.91847,-0.25123,-0.05729,-0.82356,-0.56432,-0.08056,-0.96663,-0.24319,0.05729,-0.82356,-0.56432,0.08056,-0.96663,-0.24319,0.2377,-0.77056,-0.59139,0.30544,-0.91847,-0.25123,0.46196,-0.6427,-0.61117,0.56959,-0.78014,-0.25873,0.6427,-0.46196,-0.61117,0.78014,-0.56959,-0.25873,0.77056,-0.2377,-0.59139,0.91847,-0.30544,-0.25122,0.82356,-0.0573,-0.56432,0.96663,-0.08056,-0.24319,0.9006,0.29618,0.31811,0.94978,0.07716,0.30324,0.76302,0.55576,0.33005,0.55576,0.76302,0.33005,0.29618,0.9006,0.31811,0.07716,0.94978,0.30324,-0.07716,0.94978,0.30324,-0.29618,0.9006,0.31811,-0.55576,0.76302,0.33005,-0.76302,0.55576,0.33005,-0.9006,0.29618,0.31811,-0.94978,0.07716,0.30324,-0.94978,-0.07716,0.30324,-0.9006,-0.29618,0.31811,-0.76302,-0.55576,0.33005,-0.55576,-0.76302,0.33005,-0.29618,-0.9006,0.31811,-0.07716,-0.94978,0.30324,0.07716,-0.94978,0.30324,0.29618,-0.9006,0.31811,0.55576,-0.76302,0.33005,0.76302,-0.55576,0.33005,0.9006,-0.29618,0.31811,0.94978,-0.07716,0.30324,0.65666,0.21095,0.72408,0.70188,0.0545,0.71021,0.54661,0.39611,0.73778,0.39611,0.54661,0.73778,0.21095,0.65666,0.72408,0.0545,0.70188,0.71021,-0.0545,0.70188,0.71021,-0.21095,0.65666,0.72408,-0.39611,0.54661,0.73778,-0.54661,0.39611,0.73778,-0.65666,0.21095,0.72408,-0.70188,0.0545,0.71021,-0.70188,-0.0545,0.71021,-0.65666,-0.21095,0.72408,-0.54661,-0.39611,0.73778,-0.39611,-0.54661,0.73778,-0.21095,-0.65666,0.72408,-0.0545,-0.70188,0.71021,0.0545,-0.70188,0.71021,0.21095,-0.65666,0.72408,0.39611,-0.54661,0.73778,0.54661,-0.39611,0.73778,0.65666,-0.21095,0.72408,0.70188,-0.0545,0.71021,0.26579,0.08076,0.96064,0.28428,0.01918,0.95855,0.21591,0.15475,0.96407,0.15475,0.21591,0.96407,0.08076,0.26579,0.96064,0.01918,0.28428,0.95855,-0.01918,0.28428,0.95855,-0.08076,0.26579,0.96064,-0.15475,0.21591,0.96407,-0.21591,0.15475,0.96407,-0.26579,0.08076,0.96064,-0.28428,0.01918,0.95855,-0.28428,-0.01918,0.95855,-0.26579,-0.08076,0.96064,-0.21591,-0.15475,0.96407,-0.15475,-0.21591,0.96407,-0.08076,-0.26579,0.96064,-0.01918,-0.28428,0.95855,0.01918,-0.28428,0.95855,0.08076,-0.26579,0.96064,0.15475,-0.21591,0.96407,0.21591,-0.15475,0.96407,0.26579,-0.08076,0.96064,0.28428,-0.01918,0.95855,0.01783,0.00427,0.99983,0.01596,0.00016,0.99987,0.01454,0.01001,0.99984,0.01001,0.01454,0.99984,0.00427,0.01783,0.99983,0.00016,0.01596,0.99987,-0.00016,0.01596,0.99987,-0.00427,0.01783,0.99983,-0.01001,0.01454,0.99984,-0.01454,0.01001,0.99984,-0.01783,0.00427,0.99983,-0.01596,0.00016,0.99987,-0.01596,-0.00016,0.99987,-0.01783,-0.00427,0.99983,-0.01454,-0.01001,0.99984,-0.01001,-0.01454,0.99984,-0.00427,-0.01783,0.99983,-0.00016,-0.01596,0.99987,0.00016,-0.01596,0.99987,0.00427,-0.01783,0.99983,0.01001,-0.01454,0.99984,0.01454,-0.01001,0.99984,0.01783,-0.00427,0.99983,0.01596,-0.00016,0.99987,-0.01854,-0.00503,0.99982,-0.02111,-0.00094,0.99978,-0.01404,-0.00985,0.99985,-0.00985,-0.01404,0.99985,-0.00503,-0.01854,0.99982,-0.00094,-0.02111,0.99978,0.00094,-0.02111,0.99978,0.00503,-0.01854,0.99982,0.00985,-0.01404,0.99985,0.01404,-0.00985,0.99985,0.01854,-0.00503,0.99982,0.02111,-0.00094,0.99978,0.02111,0.00094,0.99978,0.01854,0.00503,0.99982,0.01404,0.00985,0.99985,0.00985,0.01404,0.99985,0.00503,0.01854,0.99982,0.00094,0.02111,0.99978,-0.00094,0.02111,0.99978,-0.00503,0.01854,0.99982,-0.00985,0.01404,0.99985,-0.01404,0.00985,0.99985,-0.01854,0.00503,0.99982,-0.02111,0.00094,0.99978,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1,0,0,-1],"i":[0,1,2,0,2,3,1,4,5,1,5,2,4,6,7,4,7,5,6,8,9,6,9,7,8,10,11,8,11,9,10,12,13,10,13,11,12,14,15,12,15,13,14,16,17,14,17,15,16,18,19,16,19,17,18,20,21,18,21,19,20,22,23,20,23,21,22,24,25,22,25,23,24,26,27,24,27,25,26,28,29,26,29,27,28,30,31,28,31,29,30,32,33,30,33,31,32,34,35,32,35,33,34,36,37,34,37,35,36,38,39,36,39,37,38,40,41,38,41,39,40,42,43,40,43,41,42,44,45,42,45,43,44,46,47,44,47,45,46,0,3,46,3,47,3,2,48,3,48,49,2,5,50,2,50,48,5,7,51,5,51,50,7,9,52,7,52,51,9,11,53,9,53,52,11,13,54,11,54,53,13,15,55,13,55,54,15,17,56,15,56,55,17,19,57,17,57,56,19,21,58,19,58,57,21,23,59,21,59,58,23,25,60,23,60,59,25,27,61,25,61,60,27,29,62,27,62,61,29,31,63,29,63,62,31,33,64,31,64,63,33,35,65,33,65,64,35,37,66,35,66,65,37,39,67,37,67,66,39,41,68,39,68,67,41,43,69,41,69,68,43,45,70,43,70,69,45,47,71,45,71,70,47,3,49,47,49,71,49,48,72,49,72,73,48,50,74,48,74,72,50,51,75,50,75,74,51,52,76,51,76,75,52,53,77,52,77,76,53,54,78,53,78,77,54,55,79,54,79,78,55,56,80,55,80,79,56,57,81,56,81,80,57,58,82,57,82,81,58,59,83,58,83,82,59,60,84,59,84,83,60,61,85,60,85,84,61,62,86,61,86,85,62,63,87,62,87,86,63,64,88,63,88,87,64,65,89,64,89,88,65,66,90,65,90,89,66,67,91,66,91,90,67,68,92,67,92,91,68,69,93,68,93,92,69,70,94,69,94,93,70,71,95,70,95,94,71,49,73,71,73,95,73,72,96,73,96,97,72,74,98,72,98,96,74,75,99,74,99,98,75,76,100,75,100,99,76,77,101,76,101,100,77,78,102,77,102,101,78,79,103,78,103,102,79,80,104,79,104,103,80,81,105,80,105,104,81,82,106,81,106,105,82,83,107,82,107,106,83,84,108,83,108,107,84,85,109,84,109,108,85,86,110,85,110,109,86,87,111,86,111,110,87,88,112,87,112,111,88,89,113,88,113,112,89,90,114,89,114,113,90,91,115,90,115,114,91,92,116,91,116,115,92,93,117,92,117,116,93,94,118,93,118,117,94,95,119,94,119,118,95,73,97,95,97,119,97,96,120,97,120,121,96,98,122,96,122,120,98,99,123,98,123,122,99,100,124,99,124,123,100,101,125,100,125,124,101,102,126,101,126,125,102,103,127,102,127,126,103,104,128,103,128,127,104,105,129,104,129,128,105,106,130,105,130,129,106,107,131,106,131,130,107,108,132,107,132,131,108,109,133,108,133,132,109,110,134,109,134,133,110,111,135,110,135,134,111,112,136,111,136,135,112,113,137,112,137,136,113,114,138,113,138,137,114,115,139,114,139,138,115,116,140,115,140,139,116,117,141,116,141,140,117,118,142,117,142,141,118,119,143,118,143,142,119,97,121,119,121,143,121,120,144,121,144,145,120,122,146,120,146,144,122,123,147,122,147,146,123,124,148,123,148,147,124,125,149,124,149,148,125,126,150,125,150,149,126,127,151,126,151,150,127,128,152,127,152,151,128,129,153,128,153,152,129,130,154,129,154,153,130,131,155,130,155,154,131,132,156,131,156,155,132,133,157,132,157,156,133,134,158,133,158,157,134,135,159,134,159,158,135,136,160,135,160,159,136,137,161,136,161,160,137,138,162,137,162,161,138,139,163,138,163,162,139,140,164,139,164,163,140,141,165,140,165,164,141,142,166,141,166,165,142,143,167,142,167,166,143,121,145,143,145,167,168,169,170,170,171,172,172,173,174,174,175,176,176,177,178,178,179,180,180,181,182,182,183,184,184,185,186,186,187,188,188,189,190,190,191,168,168,170,172,172,174,176,176,178,180,180,182,184,184,186,188,188,190,168,168,172,176,176,180,184,184,188,168,176,184,168,167,145,144,144,146,147,147,148,149,149,150,151,151,152,153,153,154,155,155,156,157,157,158,159,159,160,161,161,162,163,163,164,165,165,166,167,167,144,147,147,149,151,151,153,155,155,157,159,159,161,163,163,165,167,167,147,151,151,155,159,159,163,167,151,159,167]};
