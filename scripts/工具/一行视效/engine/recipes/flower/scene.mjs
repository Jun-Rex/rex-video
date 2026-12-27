// Night greenhouse • local prompt-controlled variant of the X04 scene.
// All emission and albedo colours below are display values in sRGB.
const palette={
 白:'#f3fbff',象牙白:'#fff2dc',银白:'#deeeff',奶白:'#fff4e1',纯白:'#ffffff',
 粉:'#ff82b2',桃粉:'#ff7790',浅粉:'#ffb5ca',淡粉:'#ffb5ca',樱粉:'#ff9bbf',
 红:'#eb2b39',玫红:'#f44182',玫瑰红:'#ef325e',深红:'#c5183c',橙红:'#ff5629',
 黄:'#ffd94b',金:'#ffad27',金黄:'#ffc52a',暖黄:'#ffbd37',琥珀:'#ff922b',橙:'#ff812d',
 紫:'#a57af3',淡紫:'#c8a8ff',浅紫:'#c8a8ff',紫罗兰:'#8c5dfe',蓝紫:'#9070ff',紫红:'#c13f9f',
 绿:'#62f38d',黄绿:'#c2f64c',翠绿:'#29ef84',荧绿:'#88ff46',荧光绿:'#88ff46',
 青:'#42e6e5',青绿:'#33ecae',蓝绿:'#3adbd0',薄荷绿:'#87ffcb',青蓝:'#36d6fc',
 蓝:'#368cff',深蓝:'#2961f0',天蓝:'#68d8ff',浅蓝:'#81d3ff',淡蓝:'#81d3ff',冰蓝:'#4dbfff',冷蓝:'#45baff'
}
const colorWords=Object.keys(palette).sort((a,b)=>b.length-a.length).join('|')
const petalNoun='(?:花朵|花瓣|花苞|花蕾|花色|花(?!粉)|百合|玫瑰|莲花|睡莲|兰花|铃兰)'
const tint='('+colorWords+')',optional='色?的?'
const firefly='(?:萤火虫|萤虫|虫尾|虫光|尾灯|尾光|光色)'
const petalBefore=new RegExp(tint+optional+'(?:下垂的?|垂下的?|含苞的?)?'+petalNoun)
const petalAfter=new RegExp(petalNoun+'(?:颜色|是|为|呈现|呈|变成|染成|改为|改成|换成|[:：])*'+tint)
const lightBefore=new RegExp(tint+optional+'(?:荧|柔|微|冷|暖|闪|幽)?光')
const bugBefore=new RegExp(tint+optional+'(?:发光的?)?'+firefly)
const lightAfter=new RegExp(firefly+'(?:尾部|的|颜色|亮起|闪着|发着|发出|带着|散发|发|泛着|是|为|呈|改成|改为|[:：])*'+tint+'(?!(?:色?的?)'+petalNoun+')')
const flowering='(?:绽放|开花|绽开|打开|展开|盛开|开放|舒展|怒放|张开|开出|开了|开成|绽出)'
const tempo='(缓缓|徐徐|慢慢|缓慢|舒缓|渐渐|慢速|慢|正常|匀速|中速|常速|快速|迅速|飞快|很快|骤然|刹那|瞬间|突然|加速|快)'
const beforeTempo=new RegExp(tempo+'(?:地|的|向外|逐层|层层|完全|开始|一下子|逐渐)*'+flowering)
const afterTempo=new RegExp(flowering+'(?:节奏|速度|得|为|很|更|较|[:：])*'+tempo)
const numeral='([0-9]+|[零一二两三四五六七八九十]+)'
const countBefore=new RegExp(numeral+'(?:粒|颗|个|枚)?(?:微小|发光|明亮|闪亮|细小)?的?(?:'+colorWords+')?色?的?花粉')
const countAfter=new RegExp('花粉(?:颗粒|粒子|数量|改成|改为|变成|变为|增加到|减少到|有|共|是|为|[:：])*'+numeral)
const paceNumbers={slow:1,normal:1.29,fast:1.87}
export function describe(prompt=''){
 const text=String(prompt).normalize('NFKC').replace(/\s+/g,'')
 const pick=(...patterns)=>patterns.map(re=>re.exec(text)?.[1]).find(Boolean)
 const flowerColor=pick(petalBefore,petalAfter)??'白'
 const lightColor=pick(lightBefore,bugBefore,lightAfter)??'金'
 const count=pick(countBefore,countAfter)??'三'
 const pollenCount=count==='两'?2:/^\d+$/.test(count)?Number(count):'零一二三四五六'.indexOf(count)
 if(pollenCount<1||pollenCount>6||(!/^\d+$/.test(count)&&count.length!==1))
    throw RangeError('花粉数量须为一至六粒')
 const speed=pick(beforeTempo,afterTempo)??'缓缓'
 const pace=/快|迅速|骤然|刹那|瞬间|突然|加速/.test(speed)?'fast':/中速|匀速|正常|常速/.test(speed)?'normal':'slow'
 const openStart=3.3, rate=paceNumbers[pace]
 const openEnd=+(openStart+(7.42-openStart)/rate).toFixed(3)
 const pollenStart=+(openStart+(6.22-openStart)/rate+.21*(rate-1)).toFixed(3)
 const releaseTimes=Array.from({length:pollenCount},(_,i)=>+(pollenStart+i*Math.min(.258,.76/Math.max(1,pollenCount-1))).toFixed(3))
 return {flowerColor,lightColor,flowerHex:palette[flowerColor],lightHex:palette[lightColor],
  pollenCount,pace,openStart,openEnd,pollenStart,releaseTimes}
}

// Parametric surface choreography and scripted flight, no fluid or insect dynamics simulation.
export const style={lighting:false,shadows:false,background:0x031518}
export default function flower({T,scene,camera,mesh,ball,group,tube,TAU,random,prompt,renderer,width,height}){
 const config=describe(prompt)
 const {lightHex,flowerHex,pollenCount,releaseTimes}=config
 const paletteRGB=hex=>new T.Color(hex).convertLinearToSRGB()
 const tint=paletteRGB(lightHex),petal=paletteRGB(flowerHex)
 const centerHot=new T.Color(lightHex).lerp(new T.Color(0xfff9eb),.55)
 const hotGlow=new T.Color(lightHex).lerp(new T.Color(0xffffff),.21)
 const {cos,sin,pow,abs,PI,min,max,sqrt}=Math,V=(...v)=>new T.Vector3(...v)
 const sat=x=>max(0,min(x,1)),mix=(a,b,t)=>a+(b-a)*t,S=(a,b,t)=>{let u=sat((t-a)/(b-a));return u*u*(3-2*u)}
 let index=20
 const rnd=()=>random(index++),unif=value=>({value}), basic=color=>new T.MeshBasicMaterial({color})
 const fix=(o,s)=>(o.scale.set(...s),o)
 const time=unif(0),light=unif(0),bloom=unif(0),bugworld=unif(V())
 function grid(n,m){
   const g=new T.PlaneGeometry(1,1,n,m)
   const p=g.getAttribute('position')
   return [g,fn=>{
    for(let j=0;j<=m;j++)for(let i=0;i<=n;i++)p.setXYZ(i+(n+1)*j,...fn(j/m,i/n*2-1))
    p.needsUpdate=true;g.computeVertexNormals()
   }]
 }
 const vertex=`
 varying vec3 W,N; varying vec2 st;
 void main(){vec4 w=modelMatrix*vec4(position,1.); W=w.xyz;
 N=normalize((vec4(normalMatrix*normal,0.)*viewMatrix).xyz); st=vec2(1.-uv.y,2.*uv.x-1.);
 gl_Position=projectionMatrix*viewMatrix*w;}`
 const mat=(fs,uniforms={},extra={})=>new T.ShaderMaterial({uniforms:{clock:time,energy:light,opened:bloom,fly:bugworld,emit:unif(tint),pigment:unif(petal),...uniforms},vertexShader:vertex,
   fragmentShader:`varying vec3 W,N; varying vec2 st; uniform float clock,energy,opened;uniform vec3 fly,emit,pigment;
   float sat(float x){return clamp(x,0.,1.);}
   float noise(vec2 x){return fract(52.982*fract(dot(x,vec2(.06711056,.00583715))));}
   `+fs,side:T.DoubleSide,...extra})
 function radial(stops){
  let c=document.createElement('canvas'); c.width=c.height=256;const ctx=c.getContext('2d'),g=ctx.createRadialGradient(128,128,0,128,128,128);
  for(let [x,a] of stops)g.addColorStop(x,'rgba(255,255,255,'+a+')')
  ctx.fillStyle=g;ctx.fillRect(0,0,256,256);return new T.CanvasTexture(c)
 }
 const soft=radial([[0,1],[.09,.82],[.24,.39],[.47,.13],[.68,.039],[1,0]])
 const lens=radial([[0,.29],[.65,.4],[.75,.55],[.8,.57],[.88,.24],[1,0]])
 function mist(p,r,color,a,parent=scene,map=soft,front=false){
  const b=new T.Sprite(new T.SpriteMaterial({map, color,transparent:true,opacity:a,depthTest:!front,depthWrite:false,blending:T.AdditiveBlending}))
  b.position.set(...p);b.scale.setScalar(2*r);parent.add(b);return b
 }
 // Cool moonlight, arched mullions and recessed glazing. Haze is calculated from eye distance.
 // Re-render the distant layer every frame to preserve true parallax. A soft aperture
 // on the background keeps mullions legible behind filaments and translucent petals.
 const back=new T.Scene(),backPlate=new T.WebGLRenderTarget(width/2,height/2)
 const roof=mat(`
 void main(){vec3 D=normalize(W-cameraPosition);float h=smoothstep(-.24,.92,D.y);
 float l=exp(-4.*length(D-vec3(-.28,.43,-.86)));
 float ray=pow(abs(sin((D.x+.41*D.y)*6.+.92)),9.)*.22+pow(abs(cos((D.x+.41*D.y)*17.)),11.)*.045;
 vec3 c=mix(vec3(.007,.042,.067),vec3(.045,.26,.32),h)+vec3(.29,.59,.63)*l*(1.+ray*4.);
 gl_FragColor=vec4(c+noise(gl_FragCoord.xy)*.005,1.);}`)
 mesh(new T.SphereGeometry(110,32,16),roof,[0,0,0],back)
 const iron=mat(`void main(){
 float edge=pow(1.-abs(dot(normalize(N),normalize(W-cameraPosition))),3.);
 gl_FragColor=vec4(vec3(.009,.06,.083)+vec3(.10,.24,.27)*(edge*.28+smoothstep(10.,52.,length(W-cameraPosition))*.56),1.);}`)
 const pt=(a,z)=>[8.8*sin(a),1.15+9.3*cos(a),z]
 for(let z=-31;z<=9;z+=5){
  tube(Array.from({length:23},(_,i)=>pt((i-11)*.141,z)),.13,iron,[0,0,0],back)
  for(let k=-6;k<=6;k+=2)tube([pt(k*.23,z),pt(k*.23+.115,z+2.5),pt((k+1)*.23,z+5)],.029,iron,[0,0,0],back)
 }
 for(let k=-7;k<=7;k++)tube([pt(k*.23,-31),pt(k*.23,-10),pt(k*.23,11)],.064,iron,[0,0,0],back)
 for(let i=0;i<8;i++)tube([[i*2-7,-7,-12],[i*2-7,0,-12],[i*2-7,8,-12]],.065,iron,[0,0,0],back)
 for(let y=-4;y<10;y+=3)tube([[-9,y,-12],[0,y,-12],[9,y,-12]],.076,iron,[0,0,0],back)
 const moon=new T.DirectionalLight(0x98e1ff,3.5);moon.position.set(-3,5,-3);scene.add(moon)
 const fill=new T.HemisphereLight(0x97dede,0x22404c,1.5);scene.add(fill)
 const warm=new T.PointLight(lightHex,0,4,1.65);scene.add(warm)
 const stem=new T.MeshStandardMaterial({color:0x326947,roughness:.45})
 const foliage=mat(`
 uniform float strength;
 void main(){float u=st.x,v=st.y;
 vec3 n=normalize(N);float e=1.-abs(dot(n,normalize(cameraPosition-W)));
 float light=.15+.74*abs(dot(n,normalize(vec3(-1.,1.1,-.38))));
 float spine=exp(-abs(v)*64.);
 float lobe=pow(abs(cos(u*37.-sqrt(abs(v))*.0-abs(v)*4.4)),25.);
 vec3 c=vec3(.035,.255,.193)*(light+.06*sin(v*58.)+.14*lobe)+vec3(.14,.26,.14)*(spine*.63+pow(e,4.)*.6);
 c*=strength;
 c+=emit*(.073*energy*exp(-length(W-vec3(0.,.52,0.)))+.32*exp(-3.1*length(W-fly)));
 c=mix(c,vec3(.024,.113,.121),smoothstep(13.,31.,length(W-cameraPosition))*.82);
 gl_FragColor=vec4(c,1.);}`,{strength:unif(1)})
 const shaded=foliage.clone();shaded.uniforms.strength.value=.37
 // Water beads sit on the moving surfaces. Glints approximate reflections of the roof,
 // a bottom caustic and the firefly. No refraction or liquid simulation is used.
 const beadGeometry=new T.SphereGeometry(1,20,14)
 const beadShader=mat(`
 void main(){
   vec3 n=normalize(N),V=normalize(cameraPosition-W),R=reflect(-V,n);
   float facing=clamp(dot(n,V),0.,1.);
   vec3 key=normalize(vec3(-.63,.76,.39));
   float spec=pow(max(0.,dot(R,key)),44.);
   float window=pow(abs(cos(11.*R.x+3.*R.y)),22.)*smoothstep(.38,.85,R.y);
   float stripe=smoothstep(.58,.89,R.y);
   float caustic=pow(max(0.,dot(n,normalize(V+vec3(.34,-.72,.03)))),20.);
   float rim=pow(1.-facing,2.);
   vec3 c=vec3(.005,.062,.09)+vec3(.33,.68,.73)*rim+vec3(.48,.80,.98)*stripe*(1.-window);
   c+=vec3(1.)*(spec*1.5+.43*window)+mix(vec3(.62,.84,.93),emit,energy)*caustic*1.25;
   c+=emit*.43*pow(max(0.,dot(R,normalize(fly-W))),8.)*energy;
   gl_FragColor=vec4(c,sat(.21+.6*rim+spec+.42*stripe+caustic*.78));
 }`,{},{transparent:true,depthWrite:false,side:T.FrontSide})
 function dew(parent,coords,r,face=1){
   const bead=mesh(beadGeometry,beadShader,[0,0,0],parent)
   const [u,v]=coords
   bead.scale.set(r,r*1.07,.82*r)
   return point=>{
     const p=V(...point(u,v))
     const du=V(...point(u+.0004,v)).sub(p)
     const dv=V(...point(u,v+.0004)).sub(p)
     const normal=dv.cross(du).normalize().multiplyScalar(face)
     bead.position.copy(p).addScaledVector(normal,.31*r)
     bead.quaternion.setFromUnitVectors(V(0,0,1),normal)
   }
 }
 function leaf(pos,len,w,a,b,c,parent=scene,hero=false){
   let [g,set]=grid(hero?22:6,hero?36:13)
   const surface=(u,v)=>[w*pow(sin(PI*u),.86)*v*(1+.023*sin(78*u)),len*u,len*(.22*sin(PI*u)-.09*u*u)-w*(abs(v)*.36+.15*sin(8*u+v)*v*v)*sin(PI*u)]
   set(surface)
   let obj=mesh(g,hero?foliage:shaded,pos,hero?parent:back);obj.rotation.set(a,b,c)
   if(hero&&len>1){
     const id=Math.round(len*1000)
     for(let j=0;j<10;j++)dew(obj,[.21+.067*j+.042*random(5340+id+j),1.48*(random(2040+id+j)-.5)],.01+.038*random(6600+id+j)**2)(surface)
     dew(obj,[.988,0],.061)(surface)
   }
   return obj
 }
 for(let i=0;i<33;i++){
   const side=i%2?1:-1,x=side*(2.1+rnd()*5),z=-2-rnd()*8,base=-7+rnd()*4,top=base+3+rnd()*8
   tube([[x,base,z],[x+.45*side,mix(base,top,.5),z],[x-side*.3,top,z]],.028,iron,[0,0,0],back)
   for(let j=0;j<7;j++)leaf([x+.21*side,mix(base,top,j/7),z],1+rnd()*2.9,.21+rnd()*.62,rnd()*1.7-.9,rnd()*2-1,(j%2?1:-1)*(.27+rnd()*1.1))
 }
 for(let i=0;i<88;i++){
  let x=(rnd()-.5)*14,y=rnd()*12-5,z=-3.4-rnd()*6
  mist([x,y,z],.076+rnd()**3*.49,i%7===0?0xf7d679:0x76cfce,.056+rnd()*.28,back,lens)
 }
 const plate=new T.ShaderMaterial({
  depthWrite:false,depthTest:false,uniforms:{backgroundMap:unif(backPlate.texture),opened:bloom,energy:light,emit:unif(tint)},
  vertexShader:`varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`varying vec2 tex;uniform sampler2D backgroundMap;uniform float opened,energy;uniform vec3 emit;
  void main(){
   vec2 px=1./vec2(textureSize(backgroundMap,0));
   vec3 blur=vec3(0.);
   float radius=4.72+1.3*opened+.8*abs(tex.y-.5);
   for(int i=0;i<28;i++){
    float n=float(i)+.5, a=n*2.3999632;
    blur+=texture2D(backgroundMap,tex+vec2(cos(a),sin(a))*px*radius*sqrt(n/28.)).rgb;
   }
   blur/=28.;
   vec2 dist=(tex-vec2(.5,.56))*vec2(.84,1.08);
   float vig=1.-.62*smoothstep(.30,.74,length(dist));
   float rays=pow(abs(sin(8.*(tex.x-.74*tex.y)+.8)),14.)+.43*pow(abs(cos(26.*(tex.x-.74*tex.y))),8.);
   vec3 haze=vec3(.024,.122,.135)*smoothstep(.08,1.,tex.y)*(.39+.21*rays);
   vec3 bounce=emit*energy*exp(-6.*length(dist))*.16;
   float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
   gl_FragColor=vec4(vig*(blur*vec3(.69,.76,.81)+haze+bounce)+.009*grain,1.);
  }`
 })
 const rear=mesh(new T.PlaneGeometry(2,2),plate)
 rear.frustumCulled=false;rear.renderOrder=-999
 const dust=[]
 for(let i=0;i<95;i++){
  let p=[rnd()*7-3.5,rnd()*8-4,rnd()*7-5],s=.008+rnd()**5*.04
  dust.push([mist(p,s,0xacf7ff,.12+rnd()*.26),p])
 }
 // Hanging stem, lanceolate leaves and bracts
 const flower=group([.01,1.22,0])
 tube([[-3.7,4.6,-1.3],[-2.19,3.42,-.72],[-1.57,2.93,-.36],[-.67,2.67,-.24],[-.16,2.2,-.05],[.01,1.2,.02]],.061,stem)
 tube([[-1.61,2.95,-.34],[-.86,2.35,.15],[-.65,2.27,.54]],.028,stem)
 leaf([-.65,2.27,.54],1.66,.41,.3,.22,2.59,scene,true)
 leaf([-.85,2.76,-.26],1.53,.48,-.25,.56,-1.34,scene,true)
 leaf([-.42,2.5,-.18],1.87,.38,-.19,.36,-2.23,scene,true)
 leaf([-.97,2.8,-.15],2,.42,.23,-.25,.96,scene,true)
 fix(ball(.19,stem,[0,.055,0],flower),[1,1.4,1])
 const sepals=[]
 for(let i=0;i<7;i++){
  let axis=group([0,0,0],flower);axis.rotation.y=i*TAU/7
  const l=leaf([0,.16,.099],.76+.16*rnd(),.172,2.00+rnd()*.145,0,.12,axis,true)
  sepals.push([l,l.rotation.x])
 }
 // Bud shells: sculpted in polar coordinates, opening tip first. Light in the corolla
 // travels toward the base while the thinner ridges and rims transmit more of it.
 const petalShader=`
 uniform float depth,offset;
 void main(){
  vec3 n=normalize(N),eye=normalize(cameraPosition-W);
  float u=st.x,v=st.y,b=abs(v),grazing=pow(1.-abs(dot(n,eye)),2.);
  float seam=pow(b,4.);
  float rib=v*(1.04+.16*sin(3.2*u))+.045*sin(4.5*u+offset);
  float veins=pow(.5+.5*cos(31.*rib),15.)+.42*pow(.5+.5*cos(113.*rib),8.);
  float silk=.5+.5*sin(351.*rib+sin(19.*u));
  float glint=pow(abs(dot(n,normalize(vec3(-.7,1.,1.)))),9.);
  float wrap=abs(dot(n,normalize(vec3(-.82,.97,-.45))));
  float ambient=.49+.36*wrap+.09*grazing+.11*glint-.084*depth-.125*seam+.013*silk;
  float ridge=exp(-abs(v)*55.);
  float taper=smoothstep(.0,.32,u);
  vec3 cold=mix(.13*pigment+vec3(.064,.15,.14),pigment*vec3(.95,1.025,1.09),taper);
  vec3 c=cold*ambient+vec3(.058,.064,.070)*(ridge+veins*.48)+vec3(.088,.075,.08)*smoothstep(.94,1.,b);
  float center=mix(.92,.22,smoothstep(2.83,4.23,clock));
  float d=length(W-fly);
  float fibre=.87+.12*veins+.13*ridge-.18*seam+.07*silk;
  float path=exp(-pow(abs(u-center)*(3.1-opened*.82),2.));
  float pearl=energy*(.75*path+.32*depth+.18)*fibre;
  float bleed=exp(-3.25*d)*(1.-opened);
  vec3 radiance=mix(emit*vec3(.9,.93,1.),.47*emit+vec3(.62,.59,.58),.55*path+.17*depth);
  c=mix(c,c*.38+radiance*(.50+.23*ambient+.22*pearl),min(.89,pearl));
  c+=emit*(.49*bleed+.104*energy*ridge+.048*energy*veins);
  c+=mix(vec3(.12,.155,.18),emit*.19,energy)*(grazing+pow(b,38.));
  c+=vec3(.015)*(noise(st*vec2(1050.,540.))-.5);
  gl_FragColor=vec4(c,1.);
 }`
 const petals=[]
 for(let layer=0;layer<3;layer++)for(let i=0,m=[6,6,5][layer];i<m;i++){
  const [g,set]=grid(36,44),phase=i*TAU/m+layer*.55+(.5-rnd())*.105
  const material=mat(petalShader,{depth:unif(layer*.5),offset:unif(phase)})
  const obj=mesh(g,material,[0,0,0],flower);obj.frustumCulled=false
  const shift=rnd()*.2,sz=.957+.08*rnd(),twist=rnd()*.3-.04
  const droplets=[]
  for(let j=0;j<(layer===0?8:4);j++){
   const seed=40000+layer*810+i*41+3*j
   const size=.011+.037*random(seed)**3
   droplets.push(dew(flower,[.174+(.70*(j+random(seed+1)*.54)/(layer===0?8:4)),1.24*(random(seed+2)-.5)],size,layer===0?1:-1))
  }
  if(layer===0&&i===1)droplets.push(dew(flower,[.943,.13],.067))
  petals.push(t=>{
   const surface=(u,v)=>{
   const d=layer/2,arc=sin(PI*u),bell=pow(max(0,arc),.74)
   const q=S(3.3+layer*.29+shift+.23*(1-u),6.62+layer*.27+shift+.29*(1-u),t)
   const op=q+.023*sin(q*PI*2)*sin(q*PI)
   const frill=sin(21*v+phase+3*u)+.57*sin(41*v+u)
   const r0=(.112+.597*bell-.086*u)*(1-.294*d)
   const r1=.105+(2.12-.35*d)*u-.12*pow(u,9)
   const r=mix(r0,r1,op)+(.019*cos(v*10+phase*.3)+.009*cos(v*19+u)+.046*v-.028*v*v)*bell
   const y0=-(2.05-.27*d)*u*(1+pow(u,7.)*(1/sz-1)*.73)
   const y1=-.58*sin(PI*u*.83)-(.16+.82*d)*u+.55*u**3-.16*u**13+(.18*v*v+.14*v*twist)*bell+.054*frill*u**5*arc**.45
   const width=mix(.685*pow(max(0,arc),.22),(.929-.22*d)*bell/max(.05,r1),op)
   const theta=phase+width*v+(.34-.2*op)*u+twist*u*u
   const y=mix(y0,y1,op)*sz+.043*op*sin(phase+u*3+time.value*2)*u+.011*frill*u**3
   return [r*cos(theta)*sz,y,r*sin(theta)*sz]
   }
   set(surface)
   for(const update of droplets)update(surface)
  })
 }
 // Stamen arcs with individual amber anthers
 const filament=new T.MeshStandardMaterial({color:0xffc963,roughness:.46,emissive:0x804017})
 const anther=new T.MeshStandardMaterial({color:0xffb222,roughness:.52,emissive:0xb64f05})
 const corolla=group([0,0,0],flower)
 const stems=[]
 for(let j=0;j<17;j++){
  let axis=group([0,-.039,0],corolla),theta=j*2.4
  const len=.85+.48*rnd(),rho=.13+rnd()*.57
  axis.rotation.y=theta
  tube([[0,0,0],[rho*.09,-.53*len,0],[rho*.48,-.92*len,.08],[rho,-len,0]],.013,filament,[0,0,0],axis)
  let pod=fix(ball(.056,anther,[rho,-len,0],axis),[1.73,.78,.97]);pod.rotation.z=.24-rnd()*.7
  stems.push([axis,pod])
 }
 const heart=ball(.27,basic(centerHot),[0,-.39,0],flower)
 const aureole=mist([0,-.54,.03],1.76,lightHex,.63,flower,soft,true)
 const lantern=mist([0,-1.4,.03],1.06,lightHex,.7,flower,soft,true)
 const coreGlow=mist([0,-.55,0],.71,hotGlow,1,flower)
 // Firefly. Body +Y is forward. Wings pivot about their hinge on alternate strokes.
 const bug=group([0,0,0]),body=group([0,0,0],bug)
 const shell=new T.MeshStandardMaterial({color:0x241b20,metalness:.19,roughness:.34})
 const amber=new T.MeshStandardMaterial({color:0xdd5215,roughness:.34,emissive:0x612103})
 const ivory=basic(centerHot),tail=basic(lightHex)
 fix(ball(.062,shell,[0,0,0],body),[.93,1.72,.84])
 fix(ball(.05,amber,[0,.052,.017],body),[1.05,.88,.84])
 fix(ball(.045,shell,[0,.104,.007],body),[1.03,.89,.8])
 fix(ball(.06,tail,[0,-.089,.006],body),[.97,1.41,.86])
 fix(ball(.055,ivory,[0,-.111,.028],body),[.85,1.08,.73])
 const wings=[]
 const wingMaterial=mat(`
 void main(){
 float v=st.y,u=st.x;
 float veins=pow(.5+.5*cos(v*11.+u*7.),29.);
 float f=pow(abs(v),9.)+pow(u,6.)*.34;
 vec3 color=mix(vec3(.93,.98,1.),emit,1.-u);
 gl_FragColor=vec4(color,.22+.38*f+.31*veins);
 }`,{},{transparent:true,depthWrite:false})
 for(let side of [-1,1]){
  ball(.019,shell,[.031*side,.113,.025],body)
  ball(.006,ivory,[.031*side,.12,.043],body)
  tube([[.013*side,.13,.004],[.022*side,.166,.008],[.055*side,.20,.008]],.004,shell,[0,0,0],body)
  for(let k=0;k<3;k++)tube([[0,.05-k*.03,-.019],[side*(.07+k*.016),.058-k*.038,-.015],[side*(.089+k*.018),.078-k*.078,-.045]],.0038,shell,[0,0,0],body)
  let hinge=group([side*.031,.041,.022],body)
  let [wing,set]=grid(12,22)
  set((u,v)=>[side*.264*u,-.13*u+.062*pow(sin(PI*u),.54)*v,.032*sin(PI*u)*(1-.52*v*v)])
  mesh(wing,wingMaterial,[0,0,0],hinge);wings.push([hinge,side])
  let cover=fix(ball(.033,shell,[side*.065,-.011,.018],body),[.9,2.7,.74]);cover.rotation.z=side*1.02
 }
 const bulb=mist([0,-.11,.037],.61,lightHex,.8,body,soft,true)
 mist([0,-.11,.037],.21,hotGlow,.85,body,soft,true)
 const flight=new T.CatmullRomCurve3([
  V(-1.014,-1.89,1.25),V(-.43,-2.08,1.44),V(.44,-1.91,1.18),V(1.026,-1.27,.54),
  V(1.15,-.67,.45),V(.96,-.27,.71),V(.74,-.49,.75),V(.48,-1.11,.37),V(.05,-1.186,.18),V(0,-.72,.06),V(0,-.21,.05)
 ])
 const at=t=>{
   let q=sat(t/3.17)
   const p=flight.getPoint(mix(q,S(0,1,q),.36))
   p.y+=.041*sin(t*13)*(1-q);p.x+=.038*sin(t*8)*(1-q)
   return p
 }
 const sparkles=[]
 for(let i=0;i<51;i++){
  sparkles.push([mist([0,0,0],.012+.042*rnd()**3,hotGlow,.7),rnd(),rnd()-.5,rnd()-.5])
 }
 // Each flight ends in its own part of the frame, including the six-grain variant.
 const targets=[
  [],[[.12,-.59]],[[-.43,-.39],[.45,-.58]],
  [[-.59,-.33],[.59,-.42],[-.045,-.67]],
  [[-.64,-.35],[.64,-.4],[-.29,-.68],[.35,-.66]],
  [[-.67,-.32],[.66,-.34],[-.01,-.49],[-.43,-.70],[.48,-.69]],
  [[-.66,-.29],[.61,-.35],[.00,-.41],[-.53,-.62],[.58,-.66],[.015,-.76]]
 ][pollenCount]
 const grains=[]
 const pollen=mat(`
 void main(){
   vec3 n=normalize(N),v=normalize(cameraPosition-W);
   float r=abs(dot(n,v)),l=.5+.5*dot(n,normalize(vec3(-.55,.89,.26)));
   vec2 uv=vec2(st.x*14.,st.y*13.);
   uv.y+=mod(floor(uv.x),2.)*.5;
   float fleck=length(fract(uv)-.5);
   float pore=1.-smoothstep(.14,.32,fleck);
   float edge=exp(-38.*pow(abs(fleck-.34),2.));
   float grain=noise(floor(uv));
   vec3 c=mix(vec3(.57,.20,.016),vec3(1.12,.86,.29),l*.86+.14*grain);
   c+=vec3(.43,.43,.13)*pow(1.-r,2.11)+vec3(.122,.109,.069)*(edge-1.08*pore);
   c+=emit*.14*pow(max(0.,dot(n,normalize(vec3(-.31,.5,.75)))),5.);
   gl_FragColor=vec4(c,1.);
 }`)
 const skin=new T.SphereGeometry(.055,84,60)
 const vertices=skin.attributes.position
 for(let k=0;k<vertices.count;k++){
  const p=V().fromBufferAttribute(vertices,k).normalize()
  const rib=.015*sin(6*p.x+3*p.y)*sin(8*p.z)-.031*cos(8*p.y)*cos(6*p.x)
  const dimples=.016*cos(61*p.x)*cos(49*p.y)*cos(71*p.z)
  p.multiplyScalar(.055*(1+rib+dimples))
  vertices.setXYZ(k,p.x,p.y,p.z)
 }
 skin.computeVertexNormals()
 for(let i=0;i<pollenCount;i++){
  let pivot=group([0,0,0]),g=group([0,0,0],pivot)
  fix(mesh(skin,pollen,[0,0,0],g),[.97,1.14,.96])
  mist([0,0,0],.27,0xffcb69,.224,pivot,soft,true)
  grains.push([pivot,g])
 }
 // Time is absolute. Poses are identical when revisiting a sampled frame.
 return ({t})=>{
  time.value=t
  const stage=t+Math.max(0,t-config.openStart)*(paceNumbers[config.pace]-1)
  const arrival=S(2.79,3.33,t),opening=S(3.55,7.13,stage),tilt=S(3.6,7.86,stage)
  const lightness=arrival*(.92+.08*sin(4.2*t+.9))*(1-.29*opening)
  light.value=lightness;bloom.value=opening
  const pitch=.034+.446*tilt,az=-.137+.31*S(.1,8.94,t)
  const dist=8.98-.69*S(0,3.16,t)+4.32*S(3.47,6.97,stage)-.4*S(6.98,9,t)
  const target=V(.06*sin(t*.72),-.30+.47*S(.8,3.8,t)+.36*opening-.25*S(6.9,9,t),.02)
  camera.fov=37;camera.updateProjectionMatrix()
  camera.position.copy(target).addScaledVector(V(sin(az)*cos(pitch),-sin(pitch),cos(az)*cos(pitch)),dist)
  camera.up.set(0,1,0);camera.lookAt(target);camera.updateMatrixWorld(true)
  flower.rotation.set(-.047-.355*tilt+.013*sin(t*1.87),.21+.16*opening,.022*sin(t*2.47)-.029*expKick(t))
  function expKick(s){let x=max(0,s-2.79);return sin(7*x)*Math.exp(-2.4*x)}
  for(const [s,x] of sepals)s.rotation.x=x-.74*S(3.19,5.38,stage)
  for(const update of petals)update(stage)
  heart.visible=arrival>.25
  heart.position.y=-.39+.084*opening
  heart.scale.setScalar(1+.136*opening)
  aureole.material.opacity=.135*lightness
  lantern.material.opacity=.31*lightness*(1-opening)
  lantern.position.y=mix(-1.8,-.58,S(2.8,4.26,t))
  coreGlow.material.opacity=.54*lightness
  corolla.scale.setScalar(.032+.968*S(4.27,6.48,stage))
  for(let i=0;i<stems.length;i++)stems[i][0].rotation.z=.048*sin(i*2.42+3*t)
  const fly=at(t)
  bug.position.copy(fly);bugworld.value.copy(fly)
  const tangent=at(t+.009).sub(at(t-.009)).normalize()
  bug.rotation.z=Math.atan2(-tangent.x,tangent.y)
  body.rotation.set(.27*sin(9*t),.21*sin(6*t),.035*sin(20*t))
  body.scale.setScalar((1.03-.18*S(0,1.5,t))*(1-S(2.83,3.09,t)))
  bug.visible=t<3.09
  for(let [h,sign] of wings)h.rotation.set(0,sign*.97*sin(51*t),sign*(.11+.31*cos(51*t)))
  bulb.material.opacity=(.63+.24*sin(9.4*t))*(1-arrival)
  warm.position.copy(fly);warm.intensity=.36+.17*sin(t*9.4)+lightness*1.06
  for(let [s,d,x,y] of sparkles){
    let age=(t*1.37+d)%1,then=t-age*.59
    s.position.copy(at(then)).add(V(x*age*.24,-.115*age+age*y*.18,.025))
    s.material.opacity=.84*(1-age)**1.63*S(0,.19,then)*(1-S(2.65,3.16,then))
  }
  for(let i=0;i<dust.length;i++){
    let [s,p]=dust[i];s.position.set(p[0]+.09*sin(i+t*.81),p[1]+t*.044,p[2]+.14*cos(i+t))
  }
  const previous=renderer.getRenderTarget()
  renderer.setRenderTarget(backPlate)
  renderer.render(back,camera)
  renderer.setRenderTarget(previous)
  flower.updateMatrixWorld(true)
  let side=V(1,0,0).applyQuaternion(camera.quaternion),up=V(0,1,0).applyQuaternion(camera.quaternion)
  grains.forEach(([p,g],i)=>{
    const release=releaseTimes[i],age=max(0,t-release),a=sat(age/(9.29-release))
    p.visible=t>=release
    const start=stems[[4,8,2,11,13,14][i]][1].getWorldPosition(V())
    const fraction=a*(1.24-.32*a),drift=S(0,.64,a)
    // Account for perspective magnification when drifting across the lens.
    const ndc=start.clone().project(camera)
    const h=-start.clone().applyMatrix4(camera.matrixWorldInverse).z*(1-fraction)*Math.tan(camera.fov*PI/360)
    p.position.copy(start).lerp(camera.position,fraction)
      .addScaledVector(side,h*camera.aspect*drift*(targets[i][0]-ndc.x+.089*sin(i*2.56+age*3.15)))
      .addScaledVector(up,h*drift*(targets[i][1]-ndc.y+.042*cos(2.41*age+i)))
    g.rotation.set(t*2,i+age*3,.42*t);p.scale.setScalar((.35+.65*S(0,.27,age))*(pollenCount>3?.81:1))
  })
 }
}
