// CC0 vehicle-truck-red geometry by Kenney. See LICENSE.kenney, LICENSE.CC0 and SOURCES.json.
// The road, coupe, environment, shader lighting and action are generated here.
export const style = {lighting:false, shadows:false};

const paint = {红:'#ff2444',黄:'#ffb61c',青:'#00eddf',蓝:'#1873ff',白:'#fff4e4'};
export function describe(prompt='', seconds=8) {
  const truck = /皮卡|跑车/.exec(prompt)?.[0]==='皮卡';
  const car = truck ? '皮卡' : '跑车';
  const color = prompt.match(new RegExp('([红黄青蓝白])色?(?:的|复古|未来|越野|敞篷|运动|小|改装)*(?:'+car+'|赛车|车)'))?.[1]
    || prompt.match(/([红黄青蓝白])色/)?.[1] || (truck?'黄':'红');
  const solo = /独自|单车|独行|单辆|没有对手|独驾|独跑|单人|单独/.test(prompt);
  return {
    car, color, rival:solo?null:truck?'跑车':'皮卡',
    location:/海岸|海边|沿海|海上|海湾|跨海|滨海/.test(prompt)?'海岸':'峡谷',
    lens:/俯|航拍|升高|高空|鸟瞰/.test(prompt)?'航拍':'低机位',
    passAt:solo?null:+(seconds*.59).toFixed(2)
  };
}

const vs = `
varying vec3 wp;
void main(){
  wp=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`;
const noise = `
float hash(vec2 q) {
  vec3 p=fract(vec3(q.xyx)*.1031);
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float n2(vec2 p){
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
}`;
const skyShader = `
varying vec3 wp;
uniform float sea;
uniform float sunSize;
${noise}
void main(){
  vec3 d=normalize(wp-cameraPosition);
  vec2 uv=vec2(atan(d.x,-d.z),asin(d.y));
  float h=uv.y;
  vec2 sun=vec2(.045,.135);
  vec2 q=(uv-sun)/sunSize;
  float r=length(q);
  vec3 deep=mix(vec3(.085,.04,.27),vec3(.018,.08,.26),sea);
  vec3 sky=mix(deep, mix(vec3(.82,.18,.48),vec3(.07,.57,.76),sea),exp(-max(h,0.)*5.3));
  sky=mix(sky,mix(vec3(1.,.50,.25),vec3(1.,.59,.39),sea),exp(-max(h,0.)*12.));
  vec2 stars=floor(uv*380.);
  sky+=step(.996,hash(stars))*smoothstep(.18,.6,h)*(.9-length(fract(uv*380.)-.5));
  vec2 c=uv*vec2(4.,72.);
  float cloud=n2(c)*.58+n2(c*2.3)*.29+n2(c*6.)*.13;
  sky+=smoothstep(.58,.83,cloud)*vec3(.61,.28,.24)*(1.-smoothstep(.19,.47,h));
  sky+=vec3(.55,.19,.04)*exp(-r*1.55);
  float line=fract((q.y+1.)*7.2);
  float gap=smoothstep(.04,.76,-q.y)*.6;
  float disc=(1.-smoothstep(.99,1.,r))*mix(1.,smoothstep(gap-.021,gap+.021,line),smoothstep(.001,.021,gap));
  vec3 solar=mix(vec3(1.,.15,.22),vec3(1.,.98,.66),smoothstep(-.97,.63,q.y));
  sky=mix(sky,solar,disc);
  for(int j=0;j<3;j++){
    float i=float(j);
    float ridge=(.038+n2(vec2(uv.x*9.,i*1.5))*.071+n2(vec2(uv.x*35.,i+7.))*.024+n2(vec2(uv.x*140.,i+4.))*.006);
    ridge*=mix(1.,.46,sea)*(1.-i*.29)*(.67+smoothstep(.1,.55,abs(uv.x)));
    vec3 land=mix(vec3(.69,.24,.34),vec3(.3,.28,.55),sea)-i*vec3(.1,.065,.04);
    sky=mix(sky,land+vec3(.35,.13,.03)*exp(-r*r),1.-smoothstep(ridge-.001,ridge,h));
  }
  sky=mix(sky,vec3(.824,.574,.57),sea*(1.-smoothstep(-.011,.028,h)));
  gl_FragColor=vec4(sky+(hash(gl_FragCoord.xy)-.5)*.012,1.);
}`;

const roadShader = `
varying vec3 wp;
uniform float sea;
uniform vec2 hero;
uniform vec2 other;
uniform vec3 tint;
uniform vec3 haze;

${noise}
float dash(float s,float scale,float fraction){
  float t=s/scale, w=fwidth(t)+.012;
  return mix(1.-smoothstep(fraction*.5-w,fraction*.5+w,abs(fract(t)-.5)),fraction,smoothstep(.24,.55,w));
}
float band(float x,float width){
  return 1.-smoothstep(width-.005,width+fwidth(x)+.005,abs(x));
}
void carShadow(inout vec3 col,vec2 p,vec3 neon){
  vec2 a=abs(p);
  float contact=length(max(a-vec2(.88,1.36),0.));
  col*=mix(.095,1.,smoothstep(.03,.68,contact));
  col+=.20*neon*exp(-abs(contact-.26)*4.)*(1.-smoothstep(1.52,2.35,a.y))*smoothstep(.64,1.1,a.x);
  vec2 tail=vec2(a.x-.68,p.y-2.25)/vec2(.44,1.44);
  col+=vec3(.33,.024,.043)*exp(-dot(tail,tail))*smoothstep(1.8,2.2,p.y);
}
void main(){
  float s=-wp.z;
  float x=wp.x-(sin(s*.031-1.25)*4.8+sin(s*.059+.3)*1.3);
  float a=abs(x), dist=distance(wp,cameraPosition);
  float wear=n2(vec2(x*9.,s*.6));
  float grit=(n2(vec2(x*54.,s*1.7))-.5)*.06+(n2(vec2(x*2.,s*.32))-.5)*.028;
  vec3 asphalt=mix(vec3(.118,.072,.20),vec3(.06,.112,.228),sea)+grit+wear*.02;
  vec3 glare=vec3(1.,.38,.14);
  float axis=(wp.x-cameraPosition.x)/(dist+.01)-.045;
  asphalt+=glare*(.09+.3*wear)*exp(-axis*axis*26.)*smoothstep(3.,17.,dist);
  asphalt+=vec3(.11,.057,.071)*smoothstep(.3,2.1,abs(a-2.05));
  asphalt=mix(asphalt,vec3(1.,.82,.55),band(x,.053)*dash(s,6.5,.48)*.91);
  asphalt=mix(asphalt,vec3(.99,.82,.72),band(a-4.27,.059)*.82);
  asphalt=mix(asphalt,mix(vec3(.84,.19,.38),vec3(.98,.75,.57),dash(s,3.2,.5)),band(a-4.74,.235));
  asphalt+=vec3(.52,.16,.06)*exp(-abs(a-5.25)*3.);
  carShadow(asphalt,vec2(x-hero.x,wp.z-hero.y),tint);
  carShadow(asphalt,vec2(x-other.x,wp.z-other.y),vec3(.21,.8,.98));
  gl_FragColor=vec4(mix(asphalt,haze,smoothstep(10.,163.,dist)*.97),1.);
}`;

// Both material and sky shaders work in display values. Standard lighting is reserved for props.
const lacquerVS=`
varying vec3 wp,wn;
void main(){
  wp=(modelMatrix*vec4(position,1.)).xyz;
  wn=normalize((vec4(normalMatrix*normal,0.)*viewMatrix).xyz);
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`;
const lacquerFS=`
varying vec3 wp,wn;
uniform vec3 tint;
uniform float glass;
uniform float sea;
void main(){
  vec3 N=normalize(wn)*(gl_FrontFacing?1.:-1.);
  vec3 V=normalize(cameraPosition-wp);
  vec3 R=reflect(-V,N);
  vec3 L=normalize(vec3(-.6,.48,-.8));
  float lit=max(0.,dot(N,L));
  float fresnel=pow(1.-max(dot(N,V),0.),3.);
  float key=pow(max(dot(R,L),0.),7.);
  float edge=exp(-abs(R.y-.1)*9.);
  vec3 env=mix(vec3(.06,.085,.18),mix(vec3(.41,.09,.33),vec3(.03,.39,.68),sea),1.-smoothstep(.095,.75,R.y));
  env+=vec3(.86,.38,.21)*edge+vec3(.85,.66,.36)*key;
  float flash=pow(max(cos(wp.z*.36+R.x*3.2),0.),20.);
  vec3 shade=tint*(.57+.32*N.y+.28*lit)+lit*vec3(.18,.09,.04);
  shade+=env*(.47*fresnel+.21)+vec3(.14,.26,.53)*flash*(.09+fresnel);
  shade+=vec3(.55,.195,.04)*pow(max(dot(N,normalize(vec3(.04,.24,-1.))),0.),4.);
  shade=mix(shade,env*.83+vec3(.01,.025,.07),glass);
  gl_FragColor=vec4(shade,1.);
}`;

const center = s=>Math.sin(s*.031-1.25)*4.8+Math.sin(s*.059+.3)*1.3;
const slope = s=>Math.cos(s*.031-1.25)*.1488+Math.cos(s*.059+.3)*.0767;
export default function build(k) {
  const {T,scene,camera,mesh,box,group,random,smooth,width,height,seconds} = k;
  const cfg=describe(k.prompt,seconds);
  const sea=+(cfg.location==='海岸'), tall=width<height, aerial=cfg.lens==='航拍';
  const vec=(...a)=>new T.Vector3(...a);
  const rgb=color=>new T.Color(color).convertLinearToSRGB();
  const unit=(value)=>({value});
  const haze=sea?'#d39391':'#e07066';
  scene.fog=new T.Fog(haze,12,148);
  const shared={sea:unit(sea), haze:unit(rgb(haze))};
  function shader(fragmentShader,extra={},vertexShader=vs) {
    return new T.ShaderMaterial({uniforms:{...shared,...extra},vertexShader,fragmentShader,side:T.DoubleSide});
  }
  const basic=color=>new T.MeshBasicMaterial({color});
  const metal=(color,glass=0)=>shader(lacquerFS,{tint:unit(rgb(color)),glass:unit(glass)},lacquerVS);
  function triangles(points,indices) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points,3));
    if(indices)g.setIndex(indices);
    const geo=indices?g.toNonIndexed():g;
    geo.computeVertexNormals();
    return geo;
  }
  const sky=mesh(new T.BoxGeometry(550,550,550),shader(skyShader,{sunSize:unit(tall?.122:.149)}));
  const road=shader(roadShader,{hero:unit(new T.Vector2()),other:unit(new T.Vector2(100,100)),tint:unit(rgb(paint[cfg.color]))});
  const maxS=seconds*33+200, roadVertices=[],roadFaces=[];
  for(let s=-26;s<maxS;s++){
    const i=roadVertices.length/3;
    roadVertices.push(center(s)-5.5,0,-s,center(s)+5.5,0,-s);
    if(i)roadFaces.push(i-2,i-1,i, i,i-1,i+1);
  }
  mesh(triangles(roadVertices,roadFaces),road);

  // One merged position/colour buffer for cliff strata, guard rails and roadside stakes.
  const pos=[],colors=[];
  function face(points,color){
    const c=new T.Color(color);
    for(let j=2;j<points.length;j++)for(const pt of [points[0],points[j-1],points[j]]){
      pos.push(...pt);colors.push(c.r,c.g,c.b);
    }
  }
  function prism(a,b,c,dx,dy,dz,color,top=color){
    const A=[a-dx,b,c-dz],B=[a+dx,b,c-dz],C=[a+dx,b,c+dz],D=[a-dx,b,c+dz];
    const [E,F,G,H]=[A,B,C,D].map(([x,y,z])=>[x,y+dy,z]);
    face([A,E,F,B],color);face([B,F,G,C],color);face([C,G,H,D],color);face([D,H,E,A],color);face([E,F,G,H],top);
  }
  const ground=shader(`
    varying vec3 wp; uniform vec3 haze; uniform float sea;
    ${noise}
    void main(){
      vec3 d=wp-cameraPosition;
      vec3 sand=mix(vec3(.37,.126,.22),vec3(.98,.414,.21),n2(wp.xz*.15));
      sand=mix(sand,vec3(.079,.235,.434),sea);
      float glare=exp(-pow(abs(d.x/(length(d)+.01)-.045)*5.,2.));
      sand+=vec3(.66,.4,.21)*glare*sea*(.36+smoothstep(.30,.7,n2(wp.xz*vec2(.9,10.))));
      gl_FragColor=vec4(mix(sand,haze,smoothstep(12.,155.,length(d))),1.);
    }`);
  mesh(new T.PlaneGeometry(600,maxS+120),ground,[0,sea?-3.1:-.7,-maxS/2]).rotation.x=-Math.PI/2;
  for(const side of [-1,1]) {
    for(let s=-20;s<=maxS;s+=2){
      const x=center(s)+5.27*side, nx=center(s+2)+5.27*side;
      const rail=(y,h,color)=>face([[x,y,-s],[nx,y,-s-2],[nx,y+h,-s-2],[x,y+h,-s]],color);
      rail(-3.5,3.54,'#28162d');
      rail(.19,.19,sea?'#254b71':'#4e2040');
      rail(.38,.041,sea?'#7bfbff':'#ff9264');
      if(s%4===0)prism(x,0,-s,.048,.51,.065,'#372240','#ffc56d');
      if(s%16===0){
        prism(x,.4,-s,.088,1.15,.086,'#231835');
        prism(x,1.24,-s,.093,.24,.095,sea?'#7affff':'#fff5a7');
      }
    }
  }
  const turbines=[];
  if(!sea) {
    // Eroded sandstone stacks with angular silhouettes, strata and split cap rocks.
    const rings=[[0,1.4],[.18,1.01],[.25,.88],[.28,.83],[.55,.72],[.6,.69],[.9,.66],[.94,.74],[1,.70]];
    for(let i=0;i<maxS/11;i++) {
      const side=i%2?1:-1, s=11*i-7;
      for(let layer=0;layer<2;layer++){
        const n=790*i+100*layer, r=3+random(n)*5.2+layer*6;
        const ax=side*(8+layer*17+random(n+7)*9+1.32*r);
        const h=(3.5+random(n+2)**2*21)*(1+.9*layer);
        const pts=rings.map(([y,w])=>Array.from({length:9},(_,j)=>{
          const a=j*Math.PI*2/9, radius=r*w*(.78+.29*random(n+13*j));
          return [ax+radius*Math.sin(a),-1+y*h*(.98+.05*random(n+31*j)),-s+radius*Math.cos(a)];
        }));
        for(let j=0;j<9;j++)for(let q=0;q<rings.length-1;q++){
          const a=pts[q],b=pts[q+1],l=(j+1)%9;
          const light=Math.max(0,-Math.sin(j*.698+.35)*side*.58-Math.cos(j*.698+.35)*.83);
          const c=new T.Color('#32183e').lerp(new T.Color('#ff7034'),light**2*.69+.01*random(n+9*j));
          c.multiplyScalar([.84,.51,1.35,.67,1.26,.9,.49,.91][q]);
          face([a[j],a[l],b[l],b[j]],c);
        }
        face(pts.at(-1),'#ef714a');
      }
    }
    for(let i=0;i<maxS/1.9;i++){
      const s=i*1.9+random(30+i),side=i%2?1:-1;
      const x=center(s)+side*(7+random(601+i)*5),r=.12+random(444+i)*.71;
      const a=[x-r,-.71,-s], b=[x+r,-.71,-s-r], c=[x+r*.3,-.71,-s+r], d=[x,-.6+r*1.2,-s];
      face([a,b,d],'#d4503c');face([b,c,d],'#883347');face([a,c,d],'#58213d');
    }
  } else {
    const ivory=basic('#ffdbc1'), accent=basic('#ef5347');
    for(let i=0;i<maxS/28;i++){
      const s=i*29+20, x=(i%2?1:-1)*(15+random(i)*19), h=10+random(319+i)*8;
      const hub=group([x,h,-s]);turbines.push(hub);
      mesh(new T.CylinderGeometry(.19,.51,h+4,9),ivory,[x,(h-4)/2,-s-.7]);
      mesh(new T.CylinderGeometry(.72,1.36,1.4,9),basic('#3a4a70'),[x,-2.92,-s-.7]);
      mesh(new T.CylinderGeometry(.57,.68,.72,9),accent,[x,-2.01,-s-.7]);
      mesh(new T.SphereGeometry(.55,12,8),ivory,[0,0,-.19],hub);
      for(let j=0;j<3;j++) {
        const blade=group([0,0,0],hub);
        blade.rotation.z=j*2*Math.PI/3;
        const wing=mesh(new T.CylinderGeometry(.063,.41,h*.5,4),ivory,[0,h*.25,0],blade);
        wing.scale.z=.4;
        box([.13,.58,.09],accent,[0,h*.5,0],blade);
      }
    }
  }
  const land=triangles(pos);
  land.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  mesh(land,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));

  const rubber=metal('#141223'),rim=metal('#abb2cd'),carbon=metal('#29253e'),glass=metal('#121c38',1);
  const stop=basic('#ff123c'),filament=basic('#ffe2ac'),aqua=basic('#a4ffff');
  const glowCanvas=document.createElement('canvas');glowCanvas.width=glowCanvas.height=128;
  const ctx=glowCanvas.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64);
  for(const [r,v] of [[0,1],[.12,.74],[.33,.21],[.65,.041],[1,0]])g.addColorStop(r,'rgba(255,255,255,'+v+')');
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  const glowTexture=new T.CanvasTexture(glowCanvas);
  function glow(parent,at,w,h,col,opacity){
    const sprite=new T.Sprite(new T.SpriteMaterial({map:glowTexture,color:col,opacity,depthWrite:false,blending:T.AdditiveBlending}));
    sprite.scale.set(w,h,1);sprite.position.set(...at);parent.add(sprite);return sprite;
  }
  function vehicle(truck,hex){
    const root=group(),body=group([0,0,0],root),wheels=[],coat=metal(hex);
    const size=truck?1.5:1, radius=truck?.45:.39;
    function kenney(name,map,at,parent){
      const [coords,materials]=pickup[name];
      for(const [id,indices] of Object.entries(materials)){
        mesh(triangles(coords.map(v=>v*.001),indices),map[id],at,parent);
      }
    }
    if(truck){
      const chassis=group([0,0,0],body);chassis.scale.setScalar(size);chassis.rotation.y=Math.PI;
      kenney('body',{'9:3':carbon,'11:3':glass,'11:2':coat,'3:3':rubber,'13:3':carbon},[0,.4,0],chassis);
      box([1.54,.43,.093],glass,[0,1.571,.395],body);
      box([1.75,.096,.15],carbon,[0,1.955,.25],body);
      for(let i=-2;i<=2;i++)box([.16,.094,.063],aqua,[i*.26,1.963,.321],body);
      // Bumper and wheel carrier sit beyond the source model's rearmost surface.
      box([1.66,.075,.12],carbon,[0,1.12,1.953],body);
      box([1.82,.32,.12],coat,[0,.968,2.071],body);
      box([1.82,.19,.11],rubber,[0,.953,2.124],body);
      box([1.85,.18,.18],carbon,[0,.611,2.056],body);
      box([1.47,.36,2.96],rubber,[0,.51,.03],body);
      box([1.56,.19,.27],rubber,[0,.424,.996],body);
      for(let i=-1;i<=1;i++)box([.38,.049,1.19],carbon,[i*.463,1.227,1.068],body);
      mesh(new T.TorusGeometry(.406,.14,8,28),rubber,[0,1.368,1.11],body).rotation.x=Math.PI*.5;
      mesh(new T.CylinderGeometry(.268,.158,.28,12),rim,[0,1.355,1.11],body);
      box([1.52,.098,.058],stop,[0,.952,2.189],body);
      box([1.52,.032,.06],filament,[0,.963,2.192],body);
    } else {
      // Long nose, flared sills, glazed canopy, louvered deck and split rear diffuser.
      function loft(sections,material) {
        const points=[],indices=[];
        for(const [z,bottom,top,half,roof] of sections){
          const i=points.length/3;
          points.push(-half,bottom,z,half,bottom,z,roof,top,z,-roof,top,z);
          if(i)for(let j=0;j<4;j++){
            const a=i+j,b=i+(j+1)%4;
            indices.push(a-4,b-4,b,a-4,b,a);
          }
        }
        const e=points.length/3-4;
        indices.push(0,2,1,0,3,2,e,e+1,e+2,e,e+2,e+3);
        mesh(triangles(points,indices),material,[0,0,0],body);
      }
      loft([[-2.25,.19,.5,.93,.94],[-1.72,.19,.72,1.04,.94],[-.78,.19,.78,1.06,.91],[.44,.19,.78,1.04,.94],[1.43,.19,.86,1.11,.98],[2.1,.23,.82,1,.96]],coat);
      loft([[-1.16,.68,.72,.95,.93],[-.32,.73,1.16,.94,.73],[.41,.72,1.18,.94,.75],[1.58,.76,.86,.99,.96]],glass);
      box([1.51,.046,.78],coat,[0,1.179,.05],body,.02);
      for(const side of [-1,1]) {
        const rail=box([.122,.09,1.31],coat,[side*.85,1.033,.99],body);
        rail.rotation.order='YXZ'; rail.rotation.x=.273;rail.rotation.y=.172*side;
        box([.13,.082,2.75],carbon,[1.04*side,.175,.11],body);
        box([.074,.032,2.46],aqua,[1.11*side,.225,.1],body);
        box([.23,.14,.19],coat,[1.014*side,.86,-.54],body,.04);
        box([.069,.19,.24],rubber,[.72*side,.919,1.80],body);
        box([.11,.18,.41],carbon,[1.114*side,1.03,1.8],body);
        const pipe=mesh(new T.CylinderGeometry(.096,.096,.19,12),rim,[.79*side,.251,2.12],body);
        pipe.rotation.x=Math.PI*.5;
        mesh(new T.CircleGeometry(.079,12),rubber,[.79*side,.251,2.219],body);
      }
      for(let i=0;i<7;i++){
        const strut=box([1.51+i*.043,.039,.122],carbon,[0,1.187-i*.044,.493+i*.158],body);
        strut.rotation.x=.13;
      }
      box([2.24,.078,.28],coat,[0,1.032,1.82],body);
      box([1.954,.237,.024],rubber,[0,.607,2.11],body);
      box([1.96,.11,.08],carbon,[0,.293,2.11],body);
      for(let i=-3;i<=3;i++)box([.034,.135,.185],rubber,[i*.161,.216,2.109],body);
      for(let i=-6;i<=6;i++){
        box([.128,.142,.024],stop,[i*.144,.625,2.13],body);
        box([.128,.035,.025],filament,[i*.144,.651,2.131],body);
      }
    }
    for(const side of [-1,1]){
      const x=side*.764, y=truck?.957:.61,z=truck?2.19:2.16;
      if(truck){
        box([.26,.23,.18],stop,[x,y,z-.024],body);
        box([.204,.055,.055],filament,[x,y,z+.047],body);
      }
      glow(body,[x,y,z+.083],1.94,.62,'#ff1327',.85);
      glow(body,[x,y,z+.093],3.8,.096,'#ff714d',.8);
      for(const front of [true,false]){
        const az=truck?(front?-.857:.657)*size:front?-1.45:1.39;
        const hub=group([side*(truck?.825:1.01),radius,az],root);
        wheels.push(hub);
        if(truck){
          const tire=group([0,0,0],hub);
          tire.scale.setScalar(size);
          tire.rotation.y=side===1?0:Math.PI;
          kenney('wheel-back-left',{'3:3':rubber,'5:3':carbon,'9:3':rim},[0,0,0],tire);
        } else {
          mesh(new T.CylinderGeometry(radius,radius,.287,28),rubber,[0,0,0],hub).rotation.z=Math.PI*.5;
          const ring=mesh(new T.TorusGeometry(.28,.026,6,32),rim,[side*.15,0,0],hub);
          ring.rotation.y=Math.PI*.5;
          for(let j=0;j<3;j++){
            const spoke=box([.058,.53,.053],carbon,[side*.14,0,0],hub);
            spoke.rotation.x=j*Math.PI/3;
          }
          mesh(new T.CylinderGeometry(.065,.065,.062,12),coat,[side*.152,0,0],hub).rotation.z=Math.PI*.5;
        }
      }
    }
    return {root,body,wheels,radius,truck};
  }
  const hero=vehicle(cfg.car==='皮卡',paint[cfg.color]);
  const other=cfg.rival?vehicle(cfg.rival==='皮卡',/[青蓝]/.test(cfg.color)?'#ff6122':'#18cdff'):null;

  const base=u=>seconds*(21.5*u+5.6*u*u);
  const lead=u=>10.4-3.1*smooth(.02,.38,u)-7.3*smooth(.33,.88,u)/smooth(.33,.88,.59);
  const lane=u=>other?(-1.12-.56*smooth(.05,.41,u)+2.24*smooth(.73,.98,u)):.96*Math.cos(u*Math.PI*2.8);
  const rivalLane=u=>1.68+.17*Math.sin(u*7);
  function move(car,u,rival){
    const longitudinal=v=>base(v)+(rival?lead(v):0), lateral=rival?rivalLane:lane;
    const s=longitudinal(u),x=lateral(u), dx=(lateral(u+.001)-lateral(u-.001))/(longitudinal(u+.001)-longitudinal(u-.001));
    const yaw=-Math.atan(slope(s)+dx);
    const curvature=(slope(s+1)-slope(s-1))*.5;
    car.root.position.set(center(s)+x,0,-s);
    car.root.rotation.y=yaw;
    car.body.position.y=.008*Math.sin(s*1.7)+.006*Math.cos(s*.88);
    car.body.rotation.z=.013*Math.sin(s*.46)+curvature*1.56;
    car.body.rotation.x=.008*Math.cos(s*.77)-.014*smooth(.24,.5,u)*(1-smooth(.61,.85,u));
    for(const tire of car.wheels) {
      tire.rotation.order='YXZ';
      tire.rotation.x=-s/car.radius;
      tire.rotation.y=tire.position.z<0?-curvature*2.6:0;
    }
    road.uniforms[rival?'other':'hero'].value.set(x,-s);
  }
  function projected(car){
    const bounds=new T.Box2();
    for(const xx of [-1.16,1.16])for(const yy of [0,car.truck?2.06:1.23])for(const zz of [-2.27,2.28]){
      const pt=vec(xx,yy,zz).applyQuaternion(car.root.quaternion).add(car.root.position).project(camera);
      bounds.expandByPoint(new T.Vector2(pt.x,pt.y));
    }
    return bounds;
  }
  return ({u,t})=>{
    move(hero,u,false);
    if(other)move(other,u,true);
    for(const [i,hub] of turbines.entries())hub.rotation.z=-t*.72+i*.86;
    const s=base(u);
    const burst=Math.sin(Math.PI*smooth(.14,.89,u));
    const passing=other?smooth(.22,.56,u)*(1-smooth(.6,.82,u)):0;
    const shift=.41-1.26*Math.sin(u*7.62)-1.87*smooth(.52,.73,u)*(1-smooth(.86,1,u));
    const pickupHeight=cfg.car==='皮卡'?.56:0;
    const z=(tall?7.15:6.87)+burst*(tall?4.5:2.2)+.68*Math.cos(u*4.2)+(aerial?3.8:0);
    const y=(aerial?7.8+Math.sin(u*6.1)*3.95:2.46+burst*1.66-1.52*u+pickupHeight)+.008*Math.sin(s*.75);
    const x=hero.root.position.x;
    const offset=shift*(tall?.92:1.75);
    camera.position.set(x-slope(s)*z+offset,y,-s+z);
    camera.lookAt(x,1+pickupHeight,-s);
    camera.rotateZ(.027*Math.sin(u*7.4)-.036*burst);
    camera.fov=tall?(aerial?55:61+7*passing):(aerial?44:40+3*passing);
    camera.far=580;camera.clearViewOffset();camera.updateProjectionMatrix();
    // Place the car by its projected bounds. In portrait, leave room beside it for the pass.
    camera.updateMatrixWorld(true);
    const bounds=projected(hero);
    const mid=bounds.getCenter(new T.Vector2()), span=bounds.getSize(new T.Vector2());
    const centerX=k.clamp(.5-(other?.095*(1-smooth(.55,.84,u)):0)-passing*(tall?.15:.07),.052+span.x*.25,.948-span.x*.25);
    const centerY=Math.min(.645+.035*burst-.065*passing,.92-span.y*.25);
    const panX=.5+mid.x*.5-centerX,panY=.5-mid.y*.5-centerY;
    camera.setViewOffset(width,height,width*panX,height*panY,width,height);
    sky.position.copy(camera.position);
  };
}

// Quantised millimetres. Indexed flat triangles by colormap atlas cell, without UVs or texture.
const pickup={"wheel-back-left":[[100,0,-144,150,-76,-76,100,-102,-102,150,0,-108,150,-76,76,100,0,144,100,-102,102,150,0,108,150,76,-76,150,108,0,150,-108,0,150,76,76,100,-144,0,100,102,102,100,102,-102,100,144,0,150,-192,0,150,-136,-136,150,136,-136,150,0,-192,150,192,0,150,0,192,150,136,136,150,-136,136,100,212,212,150,246,0,100,300,0,150,174,174,-150,-212,-212,100,0,-300,100,-212,-212,-150,0,-300,-150,212,-212,100,212,-212,150,0,-246,150,174,-174,100,-212,212,-150,-300,0,100,-300,0,-150,-212,212,100,0,300,-150,0,300,-150,212,212,-150,300,0,150,-246,0,150,-174,174,150,-174,-174,150,0,246],{"9:3":[0,1,2,1,0,3,4,5,6,5,4,7,8,1,3,1,8,9,1,9,10,10,9,11,10,11,4,4,11,7,10,2,1,2,10,12,4,12,10,12,4,6,7,13,5,13,7,11,14,9,8,9,14,15,14,3,0,3,14,8,15,11,9,11,15,13],"5:3":[2,16,17,16,2,12,18,0,19,0,18,14,19,2,17,2,19,0,20,14,18,14,20,15,13,21,5,21,13,22,12,23,16,23,12,6,22,15,20,15,22,13,6,21,23,21,6,5],"3:3":[24,25,26,25,24,27,28,29,30,29,28,31,32,29,31,29,32,33,33,34,29,34,33,35,36,37,38,37,36,39,40,39,36,39,40,41,38,28,30,28,38,37,26,35,33,35,26,25,24,41,40,41,24,42,43,24,26,24,43,42,44,36,38,36,44,45,32,26,33,26,32,43,34,30,29,30,34,46,46,38,30,38,46,44,28,32,31,32,28,37,32,37,43,43,37,39,43,39,42,42,39,41,47,36,45,36,47,40,24,47,27,47,24,40,44,17,16,44,16,23,46,17,44,44,23,45,46,19,17,19,46,34,35,19,34,19,35,18,18,35,25,18,25,20,45,23,21,45,21,47,20,25,27,21,27,47,20,27,22,22,27,21]}],"body":[[-600,100,1300,600,-100,1300,-600,-100,1300,600,100,1300,600,100,1400,-600,-100,1400,600,-100,1400,-600,100,1400,-700,100,1200,-600,100,1200,-671,100,1371,-700,100,1300,600,100,1200,671,100,1371,700,100,1300,700,100,1200,-700,-100,1200,-671,-100,1371,-700,-100,1300,-600,-100,1200,600,-100,1200,671,-100,1371,700,-100,1200,700,-100,1300,-600,600,500,-600,400,400,-600,600,400,-600,400,500,-750,400,500,-750,600,400,-750,400,400,-750,600,500,750,600,500,750,400,400,750,600,400,750,400,500,600,400,500,600,600,400,600,400,400,600,600,500,600,300,-1300,-600,100,-1300,600,100,-1300,-600,300,-1300,-600,300,-1400,600,100,-1400,-600,100,-1400,600,300,-1400,700,300,-1200,600,300,-1200,671,300,-1371,700,300,-1300,-600,300,-1200,-671,300,-1371,-700,300,-1300,-700,300,-1200,700,100,-1200,671,100,-1371,700,100,-1300,600,100,-1200,-600,100,-1200,-671,100,-1371,-700,100,-1200,-700,100,-1300,671,0,471,700,0,-229,700,0,400,671,0,-299,600,0,500,600,0,-329,671,100,471,600,100,500,700,100,400,600,100,-329,671,100,-299,700,100,-229,-600,100,500,-600,0,-329,-600,100,-329,-600,0,500,-700,0,-229,-671,100,-299,-671,0,-299,-700,100,-229,-671,100,471,-700,100,400,-671,0,471,-700,0,400,-250,300,1300,-150,300,1350,-150,300,1300,-250,300,1350,-250,100,1400,-250,100,1300,-150,100,1300,-150,100,1400,150,300,1300,250,300,1350,250,300,1300,150,300,1350,150,100,1400,150,100,1300,250,100,1300,250,100,1400,-300,400,1300,-600,200,1300,-300,200,1300,-600,400,1300,600,400,1300,300,200,1300,600,200,1300,300,400,1300,524,803,-121,600,500,397,600,500,-197,524,803,321,-600,500,397,-524,803,-121,-600,500,-197,-524,803,321,441,827,418,-523,500,500,523,500,500,-441,827,418,-600,500,-300,-600,0,-300,-600,500,500,600,500,500,600,0,-300,600,500,-300,-571,400,-1271,-500,89,-1300,-571,89,-1271,-500,400,-1300,600,400,-1200,571,89,-1271,571,400,-1271,600,89,-1200,500,400,-1300,500,89,-1300,-600,89,-1200,-600,400,-1200,-600,89,-990,-600,178,-966,-600,309,-835,-600,357,-657,-600,400,-300,-600,309,-478,-600,178,-348,600,178,-966,600,89,-990,600,309,-835,600,357,-657,600,400,-300,600,309,-478,600,178,-348,400,89,-990,-400,89,-990,-650,357,-657,-650,309,-836,-721,327,-657,-721,283,-820,-750,253,-657,-750,220,-784,-650,309,-479,-721,283,-494,-650,178,-348,-721,163,-374,-750,127,-437,-750,220,-530,-721,4,-331,-650,0,-300,-750,14,-407,-650,178,-966,-650,89,-990,-721,163,-940,-721,85,-961,-750,127,-877,-750,76,-890,-600,309,-479,-600,309,-836,600,0,1214,700,0,1214,600,0,1318,600,0,396,700,0,500,700,178,548,600,178,548,600,178,1166,700,178,1166,600,309,1036,700,309,1036,700,357,857,600,357,857,700,309,678,600,309,678,600,230,458,600,399,627,600,461,857,600,399,1087,600,230,1256,650,178,-348,650,0,-300,650,89,-990,650,178,-966,600,309,-836,650,309,-836,650,357,-657,650,309,-479,600,309,-479,750,127,-877,750,14,-407,750,76,-890,750,220,-784,750,253,-657,750,220,-530,750,127,-437,721,283,-494,721,327,-657,721,283,-820,721,163,-940,721,85,-961,721,163,-374,721,4,-331,-600,0,1318,-600,230,1256,-700,0,1214,-700,178,1166,-600,399,1087,-700,309,1036,-600,461,857,-700,357,857,-700,309,678,-600,399,627,-700,178,548,-600,230,458,-700,0,500,-600,0,396,-600,309,678,-600,178,548,-600,357,857,-600,309,1036,-600,178,1166,-600,0,1214,600,500,1200,-600,500,1200,600,471,1271,600,0,1300,-600,471,1271,-600,0,1300,-500,900,-200,500,900,400,500,900,-200,-500,900,400,-400,0,-300,-400,178,-966,-400,309,-835,-400,357,-657,-400,309,-478,-400,178,-348,400,178,-966,400,0,-300,400,309,-835,400,357,-657,400,309,-478,400,178,-348,400,0,1214,-400,0,1214,400,0,500,-400,0,500,-400,178,548,-400,309,678,-400,357,857,-400,309,1036,-400,178,1166,400,178,548,400,309,678,400,357,857,400,309,1036,400,178,1166,600,681,-1204,650,719,-305,650,681,-1204,600,719,-305,600,519,-296,600,481,-1195,650,481,-1195,650,519,-296,-600,800,-1200,-500,800,-1100,-500,800,-1200,-600,800,-1100,-600,400,-1100,-500,400,-1200,-500,400,-1100,500,800,-1200,600,800,-1100,600,800,-1200,500,800,-1100,500,400,-1100,500,400,-1200,600,400,-1100,-600,800,-400,-500,800,-300,-500,800,-400,-600,800,-300,-600,400,-400,-500,400,-400,-500,400,-300,-650,720,-1195,-600,679,-296,-600,720,-1195,-650,679,-296,-650,480,-305,-650,521,-1204,-600,521,-1204,-600,480,-305,500,800,-400,600,800,-300,600,800,-400,500,800,-300,500,400,-300,500,400,-400,600,400,-400],{"9:3":[0,1,2,1,0,3,4,5,6,5,4,7,8,0,9,0,8,7,7,8,10,10,8,11,4,0,7,4,3,0,4,12,3,13,12,4,14,12,13,12,14,15,16,17,18,19,17,16,2,17,19,2,5,17,1,5,2,5,1,6,20,6,1,20,21,6,22,21,20,21,22,23,8,19,16,19,8,9,0,19,9,19,0,2,18,8,16,8,18,11,12,22,20,22,12,15,1,12,20,12,1,3,14,22,15,22,14,23,7,17,5,17,7,10,17,11,18,11,17,10,13,6,21,6,13,4,13,23,14,23,13,21,24,25,26,25,24,27,28,29,30,29,28,31,24,28,27,28,24,31,28,25,27,25,28,30,29,24,26,24,29,31,32,33,34,33,32,35,36,37,38,37,36,39,32,36,35,36,32,39,37,32,34,32,37,39,36,33,35,33,36,38,40,41,42,41,40,43,44,45,46,45,44,47,48,40,49,40,48,47,47,48,50,50,48,51,44,40,47,44,43,40,44,52,43,53,52,44,54,52,53,52,54,55,56,57,58,59,57,56,42,57,59,42,45,57,41,45,42,45,41,46,60,46,41,60,61,46,62,61,60,61,62,63,48,59,56,59,48,49,40,59,49,59,40,42,58,48,56,48,58,51,52,62,60,62,52,55,41,52,60,52,41,43,54,62,55,62,54,63,47,57,45,57,47,50,57,51,58,51,57,50,53,46,61,46,53,44,53,63,54,63,53,61,64,65,66,65,64,67,67,64,68,67,68,69,70,68,64,68,70,71,70,66,72,66,70,64,73,67,69,67,73,74,74,72,75,72,74,70,70,74,73,70,73,71,72,65,75,65,72,66,68,73,69,73,68,71,75,67,74,67,75,65,76,77,78,77,76,79,80,81,82,81,80,83,81,76,78,76,81,84,84,81,83,84,83,85,76,86,79,86,76,84,81,77,82,77,81,78,86,85,87,85,86,84,87,83,80,83,87,85,79,82,77,82,79,86,82,86,80,80,86,87,88,89,90,89,88,91,92,88,93,88,92,91,89,94,90,94,89,95,89,92,95,92,89,91,96,97,98,97,96,99,100,96,101,96,100,99,97,102,98,102,97,103,97,100,103,100,97,99],"11:3":[29,25,30,25,29,26,37,33,38,33,37,34,104,105,106,105,104,107,108,109,110,109,108,111,112,113,114,113,112,115,116,117,118,117,116,119,120,121,122,121,120,123],"11:2":[79,124,125,124,79,126,127,128,129,128,127,68,124,128,125,128,124,129,130,131,132,131,130,133,134,135,136,135,134,137,138,135,139,135,138,136,133,139,131,139,133,138,140,130,132,130,140,141,142,141,140,141,142,143,141,143,144,141,144,145,141,145,146,146,145,147,146,147,148,146,148,125,137,149,150,137,151,149,134,151,137,151,134,152,152,134,153,152,153,154,154,153,155,155,153,128,156,137,150,137,156,135,135,156,139,139,156,131,131,156,157,131,157,142,131,142,132,132,142,140,158,159,160,161,160,159,162,160,163,161,163,160,164,165,166,167,166,165,167,165,168,169,168,165,167,170,166,171,166,170,170,167,172,168,172,167,173,174,175,176,175,174,177,175,178,176,178,175,159,173,161,175,161,173,163,161,177,175,177,161,169,165,162,160,162,165,164,158,165,160,165,158,168,169,172,169,162,172,162,163,172,163,177,172,178,172,177,179,164,148,166,148,164,179,145,164,158,164,145,145,180,158,159,158,180,159,180,173,143,173,180,173,143,174,142,174,143,148,166,125,171,125,166,181,182,183,184,185,68,186,68,185,68,186,187,188,182,181,182,188,189,190,189,188,189,190,191,190,192,191,192,190,193,193,194,192,194,193,195,194,187,186,187,194,195,196,185,184,185,196,186,197,186,196,186,197,194,198,194,197,194,198,192,198,191,192,191,198,199,199,189,191,189,199,200,200,182,189,182,200,183,201,128,202,128,201,155,149,203,150,203,149,204,205,204,149,204,205,206,205,207,206,207,205,152,152,208,207,208,152,209,208,155,201,155,208,209,210,211,212,211,210,213,211,213,214,211,214,215,211,215,216,207,217,218,217,207,208,217,214,218,214,217,215,219,210,220,210,219,213,204,219,220,219,204,206,220,212,221,212,220,210,203,220,221,220,203,204,222,211,216,211,222,223,223,201,202,201,223,222,217,216,215,216,217,222,217,201,222,201,217,208,218,213,219,213,218,214,206,218,219,218,206,207,224,225,226,227,226,225,225,228,227,229,227,228,228,230,229,231,229,230,231,230,232,233,232,230,232,233,234,235,234,233,234,235,236,237,236,235,238,232,239,234,239,232,238,240,232,231,232,240,240,241,231,229,231,241,229,241,227,242,227,241,227,242,226,243,226,242,239,234,79,236,79,234,79,236,237,224,226,243,126,244,127,244,126,245,127,187,68,187,127,195,195,127,244,195,244,193,193,244,190,190,244,188,188,244,181,181,244,246,181,246,247,247,246,108,247,108,110,245,246,244,246,245,248,239,126,79,126,239,238,126,238,245,245,238,240,245,240,241,245,241,242,245,242,243,245,243,248,248,243,249,248,249,107,107,249,105,246,111,108,111,246,104,104,246,107,107,246,248,106,111,104,111,106,109,105,109,106,105,110,109,249,110,105,110,249,247,250,251,252,251,250,253,250,129,124,129,250,252,252,114,129,114,252,112,112,252,251,112,251,115,115,251,113,113,251,127,118,250,124,250,118,117,250,117,253,253,117,119,253,119,116,253,116,126,251,122,127,122,251,120,120,251,123,253,123,251,253,121,123,121,253,126],"3:3":[79,128,68,128,79,125,254,255,157,255,254,256,256,254,257,257,254,258,258,254,259,148,254,125,254,148,259,147,259,148,259,147,258,147,257,258,257,147,145,145,256,257,256,145,144,256,143,255,143,256,144,157,143,142,143,157,255,260,261,156,261,260,262,261,262,263,261,263,264,261,264,265,151,260,149,260,151,262,263,151,152,151,263,262,264,152,154,152,264,263,264,155,265,155,264,154,265,128,261,128,265,155,149,156,150,156,149,260,254,156,261,156,254,157,249,181,247,181,249,266,266,249,267,267,249,243,266,267,268,269,268,267,267,270,269,270,267,271,271,267,272,272,267,273,273,267,274,242,267,243,267,242,274,241,274,242,274,241,273,241,272,273,272,241,240,240,271,272,271,240,238,271,239,270,239,271,238,270,79,269,79,270,239,275,266,268,266,275,276,266,276,277,266,277,278,266,278,279,187,268,68,268,187,275,195,275,187,275,195,276,277,195,193,195,277,276,278,193,190,193,278,277,278,188,279,188,278,190,279,181,266,181,279,188],"13:3":[136,153,134,153,136,146,146,136,138,146,138,133,146,133,130,146,130,141,280,281,282,281,280,283,284,280,285,280,284,283,280,286,285,286,280,282,281,286,282,286,281,287,281,284,287,284,281,283,284,286,287,286,284,285,288,289,290,289,288,291,292,288,141,288,292,291,288,293,141,293,288,290,289,293,290,293,289,294,289,292,294,292,289,291,295,296,297,296,295,298,299,295,300,295,299,298,295,134,300,134,295,297,296,134,297,134,296,301,296,299,301,299,296,298,302,303,304,303,302,305,146,302,306,302,146,305,302,307,306,307,302,304,303,307,304,307,303,308,303,146,308,146,303,305,309,310,311,310,309,312,313,309,314,309,313,312,309,315,314,315,309,311,310,315,311,315,310,316,310,313,316,313,310,312,313,315,316,315,313,314,317,318,319,318,317,320,321,317,322,317,321,320,317,323,322,323,317,319,318,323,319,323,318,153,318,321,153,321,318,320]}]};
