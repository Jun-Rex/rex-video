// Rex Video / Coast. Water.js and Sky.js excerpts adapted from three.js r186,
// Copyright © 2010-2026 three.js authors (MIT). See LICENSE-THREE and SOURCES.json.
export const style = {lighting:false, shadows:true};

export function describe(prompt='',seconds=8){
  const p=prompt.toLowerCase();
  const has=(re)=>re.test(p);
  const sky=has(/夜|月光|月色|满月|星空|night|moon/) ? 'moon'
    : has(/晨|朝霞|黎明|朝阳|破晓|日出|曙光|拂晓|早上|清早|dawn|sunrise/) ? 'dawn'
    : has(/夕阳|落日|日落|黄昏|傍晚|晚霞|暮色|晚照|余晖|sunset|dusk/) ? 'sunset'
    : has(/白天|午后|正午|中午|日间|上午|下午|晴空|晴天|碧空|蓝天|daylight|noon/) ? 'day' : 'sunset';
  const wet=has(/暴雨|风暴|狂风|雨夜|雨天|雷雨|下雨|大雨|风雨|雨幕|闪电|雷电|storm|rain/);
  const weather=wet?'storm':has(/雾|fog|mist/)?'fog':has(/阴天|阴沉|乌云|阴云|阴霾|overcast/)?'overcast':'clear';
  const swell=has(/风平浪静|平静|微波|微澜|涟漪|静水|calm/)?'calm':
    wet||has(/巨浪|大浪|汹涌|狂浪|浪涛|惊涛|滔天|高浪|拍岸|澎湃|翻涌|rough/)?'rough':'swell';
  const camera=has(/固定|锁定|静止镜头|定镜|机位不动|locked|static/)?'locked':
    has(/环绕|环拍|绕行|绕着|绕过|环岛|orbit/)?'orbit':
    has(/推进|推近|靠近|贴海|push/)?'push':
    has(/拉远|远离|后退|航拍|升空|升高|拉开|拉升|后拉|pull/)?'pull':'push';
  const birds=!has(/(?:不要|没有|去掉|不出现|无|不加|移除|别放|别有|不带|禁止|不需要|别加)(?:任何|出现|了|飞过的|一只)?(?:海鸥|飞鸟|鸟|鸥)|no (birds|gulls)/) &&
    (has(/海鸥|飞鸟|鸥群|海鸟|gulls|birds/) || (!wet && sky!=='moon'));
  return {sky,weather,swell,camera,birds,events:swell==='calm'?[]:[
    {start:+(.29*seconds).toFixed(3),kind:'surf'},
    {start:+(.72*seconds).toFixed(3),kind:'surf'}
  ]};
}

// Artistic palettes in display sRGB, converted to linear light in the shaders.
const hours={
  sunset:['#21305e','#c86476','#ffad5e','#fffbd5','#ff932e','#0e3b4c','#422849','#ffc598'],
  dawn:  ['#225292','#9bc2dc','#ffbc97','#fffbee','#ffa578','#105869','#66527a','#ffe4c5'],
  day:   ['#065896','#42a2d3','#cbeaff','#fffefe','#fff6c7','#076a7a','#657993','#fffbef'],
  moon:  ['#050825','#0e285b','#607ba2','#f9fcff','#a1cbff','#021e38','#071327','#5379a6'],
  storm: ['#0c1526','#344656','#b0c4cd','#edf9ff','#bddff5','#053343','#1b2430','#778e9f'],
  overcast:['#354958','#6f8999','#d7e1dc','#fffdeb','#d0e5ec','#153c48','#30394c','#c0ced2']
};

function environment(k,c){
  const {T,random}=k;
  const gray=['overcast','storm'].includes(c.weather);
  let palette=hours[gray?c.weather:c.sky];
  const out={time:{value:0},sunDirection:{value:new T.Vector3()},gust:{value:0},flash:{value:0},
    night:{value:+(c.sky==='moon')},storm:{value:+(c.weather==='storm')},mist:{value:+(c.weather==='fog')},
    cover:{value:gray?.83:c.weather==='fog'?.51:.34},
    wind:{value:({calm:.28,swell:.76,rough:1.44})[c.swell]},seedShift:{value:random(97)*20}};
  ['zenith','mid','haze','disc','glow','deep','cloudLow','cloudHigh'].forEach((key,i)=>{
    const color=new T.Color(palette[i]);
    if(gray&&c.sky==='moon') color.lerp(new T.Color(hours.moon[i]),.83);
    if(c.weather==='fog') color.lerp(new T.Color(palette[2]),key==='deep'?.10:.36);
    out[key]={value:color.convertLinearToSRGB()};
  });
  return out;
}

const weatherVars=`
uniform float time,wind,night,storm,mist,cover,seedShift,gust,flash;
uniform vec3 sunDirection,zenith,mid,haze,disc,glow,deep,cloudLow,cloudHigh;
vec3 linearRGB(vec3 c){return pow(max(c,vec3(0.)),vec3(2.2));}
float hash(vec2 xy){
    vec3 q=fract(vec3(xy.xyx)*vec3(.11369,.13787,.09987));
    q+=dot(q,q.yzx+19.19);
    return fract((q.x+q.y)*q.z);
}`;

// Sky.js / Sky.SkyShader gradient, noise and fbm. The horizon, clouds,
// celestial bodies, atmospheric palette and storm lighting are Rex Video-specific.
const skyFragment=weatherVars+`
varying vec3 pos;
// gradient at a lattice corner; sinless hash so every GPU produces the same clouds
vec2 gradient( vec2 i ) {
	vec3 p = fract( i.xyx * vec3( 0.1031, 0.1030, 0.0973 ) );
	p += dot( p, p.yzx + 33.33 );
	return fract( ( p.xx + p.yz ) * p.zy ) * 2.0 - 1.0;
}

// 2D gradient noise: isotropic lobes like Perlin at value-noise cost
float noise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	vec2 u = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 ); // quintic fade
	float a = dot( gradient( i ), f );
	float b = dot( gradient( i + vec2( 1.0, 0.0 ) ), f - vec2( 1.0, 0.0 ) );
	float c = dot( gradient( i + vec2( 0.0, 1.0 ) ), f - vec2( 0.0, 1.0 ) );
	float d = dot( gradient( i + vec2( 1.0, 1.0 ) ), f - vec2( 1.0, 1.0 ) );
	return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y ) * 1.6; // ~[-1,1]
}

// fbm; per-octave drift makes clouds billow instead of scrolling as a rigid stamp
float fbm( vec2 p, float drift ) {
	float result = 0.0;
	float amplitude = 1.0;
	for ( int i = 0; i < 4; i ++ ) {
		result += amplitude * noise( p );
		amplitude *= 0.5;
		p = p * 2.0 + drift;
	}
	return result;
}

void main(){
  vec3 d=normalize(pos-cameraPosition);
  float h=max(d.y,0.),radius=length(d-sunDirection);
  float az=atan(d.x,-d.z);
  float hot=1.-smoothstep(.47,.88,cover);
  float body=mix(.024,.028,night);
  vec3 col=mix(haze,mid,smoothstep(-.035,.20,h));
  col=mix(col,zenith,1.-exp(-3.3*max(0.,h-.055)));
  float halo=exp(-radius*6.);
  col=mix(col,glow,hot*halo*.65);
  col+=hot*(.29-.12*night)*disc*exp(-radius*12.);
  float face=1.-smoothstep(body-.0006,body+.0006,radius);
  col+=hot*glow*.38*exp(-abs(radius-body)*82.);
  vec2 starUV=vec2(az,asin(clamp(d.y,-1.,1.)))*174.;
  float stars=step(.947,hash(floor(starUV)))*smoothstep(.03,.19,h)*
              (1.-smoothstep(.017,.19,length(fract(starUV)-.5)));
  col+=night*stars*(.39+.5*hash(floor(starUV)+3.7));
  vec3 lunar=disc*(1.-.10*smoothstep(-.1,.56,fbm(d.xy*59.,0.)));
  col=mix(col,mix(disc*1.32,lunar,night),face*hot);

  // Perspective cloud sheets at different altitudes, each with wind shear.
  vec2 p=d.xz/(h+.058);
  float drift=time*(.004+.012*wind+.009*storm);
  vec2 q=p*vec2(1.8,.77)+vec2(seedShift-drift*1.6,drift*.9);
  float n=fbm(q,drift*.8)+.27*fbm(q*3.34+3.81,drift*1.2);
  float fluff=fbm(q*.43+vec2(5.72,16.3)-drift*.6,drift);
  float mass=.47*n+.27*fluff+cover;
  float cloud=smoothstep(.34,.59,mass)*smoothstep(.0,.08,h);
  float edge=1.-smoothstep(.30,.87,mass);
  vec3 clouds=mix(cloudLow,cloudHigh,clamp(.13+.42*fluff+.55*edge+.29*exp(-h*7.),0.,1.));
  clouds+=disc*halo*edge*hot*.51;
  col=mix(col,clouds,cloud*(.62+.28*storm)*(1.-.66*halo*hot));
  col+=hot*(.14+.09*edge)*halo*(1.-night*.53)*glow;
  col=mix(col,haze,mist*exp(-h*6.)*.64);

  // Layered distant headlands. Leave a strip of open water under the sun.
  for(int i=0;i<3;i++){
    float m=float(i);
    float crest=.02+.016*m+.027*fbm(vec2(az*6.7,33.+m*3.),0.);
    crest*=smoothstep(.11,.48,abs(az+.22))+.14;
    float mask=1.-smoothstep(crest-.001,crest+.0002,h);
    col=mix(col,mix(haze,cloudLow,.51+.16*m),mask*(.18+.15*m)*(1.-.56*mist));
  }
  col+=flash*(.34+.7*cloud)*vec3(.54,.69,.83);
  gl_FragColor=vec4(linearRGB(col),1.);
  #include <colorspace_fragment>
}`;

function addSky(k,env){
  const {T,mesh}=k;
  const sky=mesh(new T.BoxGeometry(2,2,2),new T.ShaderMaterial({
    uniforms:env,side:T.BackSide,depthWrite:false,vertexShader:`
      varying vec3 pos;
      void main(){
        pos=position*1600.+cameraPosition;
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
        gl_Position.z=gl_Position.w;
      }`,fragmentShader:skyFragment
  }));
  sky.frustumCulled=sky.castShadow=sky.receiveShadow=false;
  sky.renderOrder=5;
  return sky;
}

// Periodic Fourier normal map generated in memory. No external waternormals image.
function capillaryMap({T,random,TAU}){
  const n=256, data=new Uint8Array(n*n*4),waves=[];
  for(let i=1;i<=40;i++){
    const angle=TAU*random(300+i),freq=3+random(400+i)**2*31;
    waves.push([Math.round(Math.sin(angle)*freq)*TAU/n,Math.round(Math.cos(angle)*freq)*TAU/n,
      random(200+i)*TAU,Math.sin(angle),Math.cos(angle)]);
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let u=0,v=0,h=0;
    for(const w of waves){
      const angle=x*w[0]+y*w[1]+w[2],s=Math.cos(angle);
      u+=w[3]*s;v+=w[4]*s;h+=Math.sin(angle);
    }
    const off=(x+y*n)*4;
    data[off]=Math.max(0,Math.min(255,128+15*u));
    data[off+1]=Math.max(0,Math.min(255,128+15*v));
    data[off+2]=Math.max(0,Math.min(255,128+11*h));
    data[off+3]=random(2000+off)*255;
  }
  const map=new T.DataTexture(data,n,n,T.RGBAFormat);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
  map.generateMipmaps=map.needsUpdate=true;
  return map;
}

const waveVertex=weatherVars+`
uniform mat4 textureMatrix;
varying vec4 mirrorCoord;
varying vec3 worldPos;
varying vec2 slope;
void wave(inout vec3 p,vec2 xz,vec2 dir,float len,float height,float phase){
   float k=6.2831853/len;
   float a=k*dot(dir,xz)-sqrt(9.81*k)*time+phase;
   float s=sin(a),c=cos(a);
   p.y+=height*(s+.1*s*s);
   p.xz+=height*.57*c*dir;
   slope+=height*k*dir*c*(1.+.20*s)/(1.-.57*height*k*s);
}
void main(){
  vec3 p=position;
  vec2 xz=p.xz;
  slope=vec2(0.);
  float w=wind*(1.-smoothstep(26.,36.,length(xz)));
  wave(p,xz,vec2(.342,-.94), 9.8,.19*w,.19);
  wave(p,xz,vec2(-.629,-.777),6.4,.101*w,2.17);
  wave(p,xz,vec2(.125,-.992),3.81,.075*w,1.11);
  wave(p,xz,vec2(.942,-.338),2.04,.039*w,1.87);
  wave(p,xz,vec2(-.42,-.907),1.41,.021*w,2.16);
  wave(p,xz,vec2(-.36,.932),.81,.011*w,3.71);
  worldPos=p;
  mirrorCoord=textureMatrix*vec4(p.x,0.,p.z,1.);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;

const waveFragment=weatherVars+`
uniform sampler2D normalSampler,mirrorSampler;
varying vec4 mirrorCoord;
varying vec3 worldPos;
varying vec2 slope;
// Four scrolling normal layers from Water.js, scaled for this island.
vec4 getNoise(vec2 uv){
  vec2 uv0=(uv/103.)+vec2(time/17.,time/29.);
  vec2 uv1=uv/107.-vec2(time/-19.,time/31.);
  vec2 uv2=uv/vec2(547.,641.)+vec2(time/33.,time/29.);
  vec2 uv3=uv/vec2(1091.,1027.)-vec2(time/47.,time/-53.);
  vec4 noise=texture2D(normalSampler,uv0)+texture2D(normalSampler,uv1)+
             texture2D(normalSampler,uv2)+texture2D(normalSampler,uv3);
  return noise*.5-1.;
}
void main(){
  vec3 toEye=cameraPosition-worldPos;
  vec3 eyeDirection=normalize(toEye);
  float dist=length(toEye);
  vec2 uv=worldPos.xz;
  vec4 jitter=getNoise(uv*vec2(49.,73.));
  // Fade geometric waves before the horizon grid coarsens. A second,
  // mip-filtered normal field keeps distant swells free of radial streaks.
  float farSea=smoothstep(24.,42.,length(uv));
  vec4 swell=getNoise(uv*vec2(5.4,11.8));
  vec2 offshore=uv*vec2(.115,.014);
  vec2 windChop=texture2D(normalSampler,offshore-vec2(.021,-.032)*time).rg
    +texture2D(normalSampler,offshore*1.39+vec2(.042,.019)*time).rg-1.;
  vec2 tilt=-slope+jitter.xy*(.18+.25*wind)+swell.xy*.14*wind+windChop*(.47*wind*farSea);
  vec3 surfaceNormal=normalize(vec3(tilt.x,1.,tilt.y));
  float theta=max(dot(eyeDirection,surfaceNormal),0.);
  float rf0=.02;
  float reflectance=rf0+(1.-rf0)*pow(1.-theta,5.);
  vec3 ray=reflect(-eyeDirection,surfaceNormal);
  vec3 reflection=normalize(reflect(-sunDirection,surfaceNormal));
  float direction=clamp(dot(eyeDirection,reflection),0.,1.);
  float hot=1.-smoothstep(.47,.88,cover);
  vec2 distortion=surfaceNormal.xz*(.026+1.42/max(6.,dist));
  vec4 mirrored=texture2D(mirrorSampler,mirrorCoord.xy/mirrorCoord.w+distortion*vec2(1.,1.83));
  float r=length(ray-sunDirection);
  vec3 sky=mix(haze,mid,smoothstep(-.08,.31,ray.y));
  sky=mix(sky,zenith,smoothstep(.15,.75,ray.y));
  sky+=glow*exp(-r*6.)*.74*hot;
  sky+=flash*vec3(.48,.61,.78);
  vec3 skyLight=mix(linearRGB(sky),mirrored.rgb,mirrored.a);
  float crest=smoothstep(-.23,.52,worldPos.y);
  vec3 body=linearRGB(deep*(.77+.52*crest)+mid*.059);
  vec3 col=mix(body,skyLight,.115+.70*reflectance);
  col*=1.-.59*exp(-.044*dot(uv,uv));
  vec3 spec=linearRGB(glow)*pow(direction,67.)*.56+linearRGB(disc)*pow(direction,893.)*3.8;
  col+=spec*(.21+.79*reflectance)*hot*(1.-.80*mirrored.a);

  // Turbulent foam at the actual reef perimeter and on breaking crests.
  float rad=length(uv*vec2(.85,1.1));
  float coast=rad+.42*sin(atan(uv.x,uv.y)*7.)+.87*jitter.b+.65*swell.b;
  float surge=sin(rad*3.3+time*2.8+2.1*jitter.b);
  float edge=1.-smoothstep(5.72,7.95+.49*surge+gust*.79,coast);
  float side=min(length((uv-vec2(-8.,4.))*vec2(.63,1.)),length((uv-vec2(-4.4,8.8))*vec2(.7,1.)));
  edge=max(edge,.78*(1.-smoothstep(.4,1.5,side+.4*jitter.b)));
  float white=smoothstep(.13,.68,jitter.b*.79+edge*.75+surge*.14+swell.b*.34);
  white=mix(white*.41,white,smoothstep(.15,1.,wind));
  float cap=smoothstep(.34,.71,worldPos.y+.29*jitter.r+.14*jitter.b+farSea*.6*wind*swell.r);
  float foam=max(cap,edge*white);
  vec3 foamColor=mix(mid,cloudHigh,.66)+vec3(.014,.15,.22);
  foam*=clamp(.59+.80*jitter.r+.76*jitter.b+.22*surge,.04,1.);
  col=mix(col,linearRGB(foamColor),clamp(foam*.79,0.,1.));
  col=mix(col,linearRGB(haze),1.-exp(-dist*(.00167+mist*.011+storm*.002)));
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`;

// Adapted from three.js Water.onBeforeRender for a horizontal ocean.
// Omit the sky and waves from the reflection pass to avoid double sun glints.
function addSea(k,env,sky){
  const {T,camera,scene,renderer,width,height,mesh}=k;
  const renderTarget=new T.WebGLRenderTarget(Math.ceil(width/3),Math.ceil(height/3));
  const textureMatrix=new T.Matrix4(),mirrorCamera=new T.PerspectiveCamera();
  const q=new T.Vector4(),clipPlane=new T.Vector4(),mirrorPlane=new T.Plane();
  const normal=new T.Vector3(0,1,0),target=new T.Vector3();
  const geometry=new T.PlaneGeometry(2,2,388,388);
  geometry.rotateX(-Math.PI/2);
  // Preserve a fine near grid but place the last vertices beyond the horizon.
  const p=geometry.attributes.position;
  const spread=v=>v*36+Math.sign(v)*(Math.max(0,Math.abs(v)-.79)/.21)**4*2370;
  for(let i=0;i<p.count;i++) p.setXYZ(i,spread(p.getX(i)),0,spread(p.getZ(i)));
  const sea=mesh(geometry,new T.ShaderMaterial({
    uniforms:{...env,textureMatrix:{value:textureMatrix},mirrorSampler:{value:renderTarget.texture}},
    vertexShader:waveVertex,fragmentShader:waveFragment,side:T.DoubleSide
  }));
  sea.frustumCulled=sea.castShadow=sea.receiveShadow=false;
  renderer.setClearColor(0,0);
  return ()=>{
    camera.updateMatrixWorld();
    mirrorCamera.position.copy(camera.position).reflect(normal);
    mirrorCamera.up.copy(camera.up).reflect(normal);
    camera.getWorldDirection(target).reflect(normal).add(mirrorCamera.position);
    mirrorCamera.lookAt(target);
    mirrorCamera.updateMatrixWorld();
    mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
    textureMatrix.set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1);
    textureMatrix.multiply(mirrorCamera.projectionMatrix).multiply(mirrorCamera.matrixWorldInverse);

    // Lengyel's oblique near clipping plane as used by Water.js.
    mirrorPlane.set(normal,0).applyMatrix4(mirrorCamera.matrixWorldInverse);
    clipPlane.set(mirrorPlane.normal.x,mirrorPlane.normal.y,mirrorPlane.normal.z,mirrorPlane.constant);
    const e=mirrorCamera.projectionMatrix.elements;
    q.set((Math.sign(clipPlane.x)+e[8])/e[0],(Math.sign(clipPlane.y)+e[9])/e[5],-1,(1+e[10])/e[14]);
    clipPlane.multiplyScalar(2/clipPlane.dot(q));
    e[2]=clipPlane.x;e[6]=clipPlane.y;e[10]=clipPlane.z+1;e[14]=clipPlane.w;
    sky.visible=sea.visible=false;
    renderer.shadowMap.autoUpdate=true;
    renderer.setRenderTarget(renderTarget);
    renderer.render(scene,mirrorCamera);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate=false;
    sky.visible=sea.visible=true;
  };
}

// Basalt outcrop. An irregular crown and broken sloped sides for every stone,
// batched into one geometry. Per-face value and lichen drift from base to crown.
function reef({T,random,mesh,TAU},normals){
  const verts=[],colors=[];
  let i=11950;
  const rnd=()=>random(i++);
  function face(a,b,c,pigment){
    verts.push(...a,...b,...c);
    const tone=.84+.31*rnd();
    for(const v of [a,b,c]){
      const ao=.43+.57*Math.min(1,Math.max(0,(v[1]+.03)/1.1));
      colors.push(pigment.r*tone*ao,pigment.g*tone*ao,pigment.b*tone*ao);
    }
  }
  function rock(x,y,z,rx,rz,baseY){
    const rings=[],steps=6+Math.floor(rnd()*3);
    const a0=rnd()*TAU,dx=(rnd()-.5)*.64,dz=(rnd()-.5)*.72;
    const slate=new T.Color(['#4a4341','#3c4142','#5d544b','#504945','#3c3937'][Math.floor(rnd()*5)]);
    const crown=slate.clone().multiplyScalar(1.09);
    if(y>1.48&&rnd()<.59) crown.lerp(new T.Color('#97924b'),.73);
    const top=[x+dx*rx,y+.085*rx,z+dz*rz];
    for(let j=0;j<steps;j++){
      const a=a0+(j+rnd()*.28)*TAU/steps;
      const u=Math.cos(a),v=-Math.sin(a),r=.82+.36*rnd();
      const h=y-baseY;
      rings.push([
        [x+rx*u*r*1.22,baseY,z+rz*v*r*1.22],
        [x+rx*(u*r+dx*.62),y-h*(.23+.29*rnd()),z+rz*(v*r+dz*.62)],
        [x+rx*(u*r*(.48+.33*rnd())+dx),y-(.07+.16*rnd())*rx,z+rz*(v*r*(.46+.36*rnd())+dz)]
      ]);
    }
    for(let j=0;j<steps;j++){
      const a=rings[j],b=rings[(j+1)%steps];
      for(let r=0;r<2;r++){
        face(a[r],b[r],a[r+1],slate);
        face(a[r+1],b[r],b[r+1],slate);
      }
      face(a[2],b[2],top,crown);
    }
  }
  rock(0,2.58,0,3.05,2.66,-1.2);
  for(let j=0;j<157;j++){
    const angle=j*2.39996,dist=.45+Math.sqrt(j/156)*5.96;
    const x=Math.sin(angle)*dist*1.12,z=Math.cos(angle)*dist*.91;
    const y=Math.max(.035,2.62-.57*Math.max(0,dist-1.36)+(rnd()-.46)*.88);
    const scale=(.79+rnd()*.95)*(dist<4?.84:.33);
    rock(x,y,z,scale,scale*(rnd()*.53+.62),-.72);
  }
  for(const [x,z,s] of [[-8,4,.65],[6.8,6,.44],[-4.4,8.8,.47],[8.5,-11,1.1],[12.5,-11,.73],[-18,-5,.65]]){
    for(let j=0;j<10;j++) rock(x+(rnd()-.5)*s*5,rnd()*s,z+(rnd()-.5)*s*3,s*rnd()+.1,s*rnd()+.24,-.62);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  const basalt=new T.MeshStandardMaterial({vertexColors:true,roughness:.86});
  basalt.onBeforeCompile=shader=>{
    shader.uniforms.grain={value:normals};
    shader.vertexShader='varying vec3 stone;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstone=position;');
    shader.fragmentShader='uniform sampler2D grain;varying vec3 stone;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 u=stone.xy+vec2(.49,.21)*stone.z;
      float patches=texture2D(grain,u*vec2(.36,1.2)).b;
      float flecks=texture2D(grain,u*vec2(1.05,2.2)).a;
      diffuseColor.rgb*=.41+.69*patches+.46*flecks;
      diffuseColor.rgb+=smoothstep(.63,.86,patches)*.033;
    `);
  };
  mesh(geo,basalt);
}

function addBeacon(k,c,env){
  const {T,box,mesh,group,scene,ball,cylinder,ring,TAU}=k;
  const dark=c.sky==='moon'||c.weather==='storm';
  const paint=(color,roughness=.72,metalness=.01)=>new T.MeshStandardMaterial({color,roughness,metalness});
  const darkIron=paint('#2a3035',.45,.51),brass=paint('#c48843',.38,.34);
  const red=paint('#bd3320'),chalk=paint('#fff4dc'),cream=paint('#d1c6a9');
  const pigment=env.normalSampler.value;
  for(const mat of [chalk,red,cream]){
    mat.onBeforeCompile=shader=>{
      shader.uniforms.pigment={value:pigment};
      shader.vertexShader='varying vec3 paintPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npaintPosition=(modelMatrix*vec4(position,1.)).xyz;');
      shader.fragmentShader='uniform sampler2D pigment;varying vec3 paintPosition;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 tex=paintPosition.xy+paintPosition.z*vec2(.65,.148);
        float streak=texture2D(pigment,tex*vec2(.54,.09)).r;
        float fines=texture2D(pigment,tex*vec2(2.17,1.1)).g;
        diffuseColor.rgb*=.84+.16*streak+.15*fines;
        diffuseColor.rgb*=mix(.72,1.,smoothstep(2.85,3.57,paintPosition.y));
      `);
    };
  }
  const roof=paint('#8c2b20',.56,.19),plinth=paint('#736c60'),pane=paint('#183742',.23,.32);
  const lamp=new T.MeshBasicMaterial({color:dark?'#ffcf78':'#ffc467'});
  const full=new T.MeshBasicMaterial({color:'#fffde1'});
  const baseY=2.81;
  function slab(r,y,h,m,top=r){return cylinder(r,h,m,[0,y,0],scene,top)}
  slab(1.73,2.49,.65,plinth,1.62);
  slab(1.63,baseY,.13,cream);
  slab(1.41,2.99,.28,darkIron,1.38);
  const radius=y=>1.32-.089*(y-3);
  for(const [a,b,mat] of [[3,4.31,chalk],[4.31,5.44,red],[5.44,6.62,chalk],[6.62,7.79,red],[7.79,8.48,chalk]]){
    slab(radius(a),(a+b)/2,b-a,mat,radius(b));
  }
  for(const y of [3.19,8.37]) slab(radius(y)+.046,y,.074,cream);
  slab(.86,8.50,.18,cream,1.05);
  slab(1.07,8.66,.20,red,1.20);
  slab(1.29,8.797,.12,darkIron);
  slab(.80,8.97,.25,red);
  slab(.83,9.11,.085,darkIron);

  // Recessed sash windows, timber storm door, masonry moldings.
  for(const [angle,y,isDoor] of [[.23,3.62,true],[-.47,5.95,false],[.81,7.04,false],[1.56,4.73,false],[-1.45,7.98,false],[-2.15,4.82,false]]){
    const frame=group([0,y,0]);frame.rotation.y=angle;
    const w=isDoor?.53:.27,h=isDoor?1.15:.53,r=radius(y);
    box([w+.14,h+.14,.15],isDoor?cream:chalk,[0,0,r],frame,.028);
    box([w+.035,h+.035,.11],darkIron,[0,0,r+.046],frame);
    box([w-.04,h-.039,.08],isDoor?roof:dark?lamp:pane,[0,0,r+.079],frame);
    box([w+.19,.068,.21],cream,[0,-h*.5-.079,r+.037],frame,.013);
    if(!isDoor){
      box([.018,h,.027],darkIron,[0,0,r+.126],frame);
      box([w,.023,.027],darkIron,[0,.035,r+.126],frame);
    }else{
      box([.33,.24,.025],dark?lamp:pane,[0,.25,r+.13],frame);
      ball(.035,brass,[.18,-.09,r+.135],frame);
    }
    frame.rotateX(-.089);
  }

  const steps=group();steps.rotation.y=.23;
  for(let j=0;j<4;j++) box([.78,.16,.31],cream,[0,2.944-j*.132,1.56+j*.246],steps,.014);

  // Lantern, Fresnel lens ribs and ventilator.
  slab(.51,9.22,.105,brass);
  slab(.27,9.60,.74,full);
  for(let j=0;j<9;j++)slab(.34-.007*Math.abs(j-4),9.346+.075*j,.025,lamp);
  for(let j=0;j<12;j++){
    const a=TAU*(j+.5)/12;
    cylinder(.031,1.09,darkIron,[.731*Math.sin(a),9.64,.731*Math.cos(a)]);
  }
  for(let j=0;j<24;j++){
    const a=TAU*j/24;
    cylinder(.019,.55,darkIron,[1.212*Math.sin(a),9.103,1.212*Math.cos(a)]);
    if(j%2===0){
      const support=group();support.rotation.y=a;
      const brace=box([.044,.56,.059],darkIron,[0,8.522,1.033],support);
      brace.rotation.x=.86;
    }
  }
  for(const [r,y,t] of [[1.212,9.36,.029],[1.212,9.09,.015],[.736,9.46,.015],[.736,9.81,.015]]){
    const rail=ring(r,t,darkIron,[0,y,0]);rail.rotation.x=Math.PI/2;
  }
  slab(.84,10.145,.15,darkIron);
  slab(.98,10.24,.08,roof);
  slab(.96,10.49,.47,red,.24);
  for(let j=0;j<16;j++){
    const seam=group();seam.rotation.y=j*TAU/16;
    box([.026,.029,.858],roof,[0,10.499,.608],seam).rotation.x=.579;
  }
  slab(.172,10.79,.20,darkIron,.143);
  ball(.099,brass,[0,10.97,0]);
  slab(.016,11.27,.54,darkIron);
  // Small keeper's cottage with a real gable and slate ridgeline.
  const cottage=group([2.32,2.09,-.29]);cottage.rotation.y=-.29;
  box([1.95,1.61,1.35],cream,[0,.25,0],cottage);
  const triangle=new T.Shape();
  triangle.moveTo(-.675,0);triangle.lineTo(.675,0);triangle.lineTo(0,.51);triangle.closePath();
  const gables=mesh(new T.ExtrudeGeometry(triangle,{depth:1.95,bevelEnabled:false}),cream,[-.975,1.055,0],cottage);
  gables.rotation.y=Math.PI/2;
  for(const dir of [-1,1]){
    const half=box([2.21,.107,1.03],roof,[0,1.29,.395*dir],cottage);
    half.rotation.x=dir*.623;
    for(let i=0;i<3;i++){
      const pos=.22*i+.22;
      const tile=box([2.22,.046,.055],red,[0,1.649-.72*pos,dir*pos],cottage);
      tile.rotation.x=dir*.623;
    }
  }
  box([.27,.88,.28],plinth,[.49,1.47,.19],cottage);
  box([.35,.088,.35],cream,[.49,1.925,.19],cottage);
  for(const x of [-.62,.08,.67]){
    box([.34,.47,.057],darkIron,[x,.64,.68],cottage);
    box([.28,.42,.039],dark?lamp:pane,[x,.64,.703],cottage);
    box([.023,.43,.03],roof,[x,.64,.73],cottage);
  }

  const point=new T.PointLight('#ffbd68',dark?5.3:2.1,5,2);
  point.position.set(0,9.62,0);
  scene.add(point);
  const rotor=group([0,9.62,0]);
  const shaft=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.BackSide,
    uniforms:{alpha:{value:dark?.48:c.weather==='fog'?.44:c.sky==='day'?.046:.19}},
    vertexShader:`varying vec2 st;varying float rim;
    void main(){
      st=uv;
      vec4 v=modelViewMatrix*vec4(position,1.);
      rim=abs(dot(normalMatrix*normal,normalize(v.xyz)));
      gl_Position=projectionMatrix*v;
    }`,
    fragmentShader:`uniform float alpha; varying vec2 st;varying float rim;
    void main(){
      float f=pow(1.-st.y,2.34)*(.79+.15*sin(st.x*75.))*smoothstep(0.,.54,rim);
      gl_FragColor=vec4(1.,.75,.34,f*alpha);
    }`
  });
  const cone=mesh(new T.CylinderGeometry(1.37,.17,18,34,1,true),shaft,[0,0,9],rotor);
  cone.rotation.x=Math.PI/2;
  const opposite=cone.clone();
  opposite.rotation.x=-Math.PI/2;
  opposite.position.z=-9;rotor.add(opposite);
  const haloMat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{intensity:{value:1}},
    vertexShader:`varying vec2 st;
      void main(){st=uv-.5;
        vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
        center.xy+=position.xy;gl_Position=projectionMatrix*center;}`,
    fragmentShader:`uniform float intensity;varying vec2 st;
    void main(){
      float r=length(st);
      float glow=max(0.,exp(-r*10.)-.0068)+.24*exp(-r*8.-abs(st.y)*143.);
      gl_FragColor=vec4(1.,.68,.26,glow*intensity);
    }`
  });
  mesh(new T.PlaneGeometry(5,5),haloMat,[0,9.62,.81]);
  return (u,az)=>{
    const a=az+(u-.58)*TAU*.78;
    rotor.rotation.y=a;
    haloMat.uniforms.intensity.value=(.48+1.42*Math.pow(Math.abs(Math.cos(a-az)),32))*(dark?1.5:c.sky==='day'?.42:1.);
  };
}

// Ballistic spray with a staggered impact front, evaluated from absolute time.
// Smaller droplets disperse and become translucent before falling into the sea.
function spray({T,random,scene,seconds,height},env,c){
  if(c.swell==='calm') return ()=>{};
  const geometry=new T.BufferGeometry();
  const count=15800,pos=[],start=[],vel=[],puff=[];
  for(let j=0;j<count;j++){
    const rnd=n=>random(j*17+82371+n);
    const first=j<count/2;
    const phase=first?.29:.72;
    const strength=c.swell==='rough'?1:.63;
    const offset=rnd(0)-.5;
    const angle=(first?-.67:.27)+.50*offset;
    const jet=.74+.16*Math.cos(19*angle)+.10*Math.sin(43*angle);
    const radius=5.15+.91*rnd(1);
    pos.push(Math.sin(angle)*radius*1.1,.04,Math.cos(angle)*radius*.93);
    start.push(phase*seconds-.16+rnd(2)*.34+.036*Math.sin(angle*19.));
    const speed=(1-rnd(3)**.87)*strength*jet*(1-.64*offset*offset);
    vel.push(.98*(rnd(4)-.5)+Math.sin(angle)*1.53,1.72+6.31*speed,
      1.8*(rnd(5)-.5)+Math.cos(angle)*.52);
    puff.push(.014+.083*(1-speed)**2*rnd(6));
  }
  const attribute=(name,arr,n)=>geometry.setAttribute(name,new T.Float32BufferAttribute(arr,n));
  attribute('position',pos,3);attribute('start',start,1);attribute('velocity',vel,3);attribute('puff',puff,1);
  const spray=new T.Points(geometry,new T.ShaderMaterial({
    uniforms:{...env,screenHeight:{value:height}},
    transparent:true,depthWrite:false,
    vertexShader:`attribute float start,puff;
      attribute vec3 velocity;
      uniform float time,screenHeight;
      varying float fade;
      void main(){
        float age=max(0.,time-start);
        vec3 p=position+velocity*age;
        p.y-=4.905*age*age;
        fade=smoothstep(.02,.22,p.y)*(1.-smoothstep(.5,1.54,age));
        vec4 v=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp(fade*puff*(1.+age)*screenHeight/max(1.,-v.z),1.,46.);
      }`,
    fragmentShader:weatherVars+`
      varying float fade;
      void main(){
        float density=1.-smoothstep(.045,.5,length(gl_PointCoord-.5));
        vec3 spindrift=mix(cloudHigh,haze,.5)+vec3(.015,.08,.15)+flash*.18;
        gl_FragColor=vec4(spindrift,.37*density*fade);
      }`
  }));
  spray.frustumCulled=false;scene.add(spray);
  return t=>{spray.visible=c.events.some(e=>t>e.start-.20&&t<e.start+1.87)};
}

function gulls({T,group,mesh,random,TAU}){
  const birds=[];
  const feathers=new T.MeshStandardMaterial({color:'#ddd8c9',side:T.DoubleSide});
  const wingtip=new T.MeshStandardMaterial({color:'#28252a',side:T.DoubleSide});
  for(let j=0;j<5;j++){
    const bird=group(),wings=[];
    const body=mesh(new T.SphereGeometry(.062,10,7),feathers,[0,0,0],bird);
    body.scale.set(.8,.9,2.89);
    mesh(new T.SphereGeometry(.047,10,7),feathers,[0,.026,.168],bird);
    for(const side of [-1,1]){
      const wing=group([0,0,0],bird);wings.push(wing);
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute([
        0,.015,.088, 0,0,-.079, .26,.115,-.091, .27,.115,.049, .49,.092,-.189, .48,.105,-.04, .71,.02,-.247
      ],3));
      geo.setIndex([0,1,2,0,2,3,3,2,4,3,4,5,5,4,6]);
      geo.addGroup(0,12,0);geo.addGroup(12,3,1);
      geo.computeVertexNormals();
      mesh(geo,[feathers,wingtip],[0,0,0],wing);
      wing.scale.x=side;
    }
    const phase=TAU*random(23+j);
    birds.push((t,u)=>{
      const z=3.53-10*u-1.58*j;
      bird.position.set(-9.1+15*u-1.09*j,6.1+.74*j+2.67*u+.64*Math.sin(phase+t*1.27),z);
      bird.rotation.set(-.046,2.16,.24*Math.sin(phase+t*.83));
      const spread=.47+.53*Math.sin(phase+2.41*t);
      const flap=.074+.49*Math.sin(12*t+phase)*spread;
      wings[0].rotation.z=-flap;wings[1].rotation.z=flap;
    });
  }
  return (t,u)=>birds.forEach(move=>move(t,u));
}

function rainSheet({T,mesh},env){
  const rain=mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:env,transparent:true,depthTest:false,depthWrite:false,
    vertexShader:`void main(){gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:weatherVars+`
    void main(){
      float opacity=0.;
      for(int i=0;i<3;i++){
        float f=float(i);
        vec2 p=gl_FragCoord.xy*vec2(.044,.008)/(1.+.7*f);
        p.x+=p.y*1.52;p.y+=time*(17.+4.*f);
        float seed=hash(floor(p));
        float d=abs(fract(p.x)-.07-.81*fract(seed*81.));
        opacity+=step(.76,seed)*(1.-smoothstep(.002,.045/(1.+.5*f),d))*smoothstep(.2,.48,fract(p.y))*(1.-smoothstep(.57,.88,fract(p.y)));
      }
      gl_FragColor=vec4(.56,.68,.77,.23*opacity);
    }`
  }));
  rain.castShadow=rain.receiveShadow=rain.frustumCulled=false;
  rain.renderOrder=40;
}

export default function build(k){
  const {T,prompt,seconds,width,height,camera,renderer,scene,lerp,smooth}=k;
  const c=describe(prompt,seconds),env=environment(k,c);
  const moon=c.sky==='moon',day=c.sky==='day';
  const storm=c.weather==='storm',fog=c.weather==='fog';
  const cool=storm||c.weather==='overcast'||moon;
  const sky=addSky(k,env);
  const normals=capillaryMap(k);
  env.normalSampler={value:normals};
  const reflect=addSea(k,env,sky);
  reef(k,normals);
  const rotateBeacon=addBeacon(k,c,env);
  const fly=c.birds?gulls(k):null;
  const splashes=spray(k,env,c);
  if(storm) rainSheet(k,env);
  scene.fog=new T.FogExp2(new T.Color(env.haze.value).convertSRGBToLinear(),fog?.027:storm?.011:moon?.003:.0034);
  const fill=new T.HemisphereLight(cool?'#a7c8ee':day?'#dceeff':'#f5e5e3',cool?'#50657e':'#d39479',moon?.60:storm?1.2:day?1.68:1.42);
  scene.add(fill);
  const key=new T.DirectionalLight(cool?'#b6d7ff':day?'#fff7e5':'#ffb55e',moon?1:storm?1.25:day?3.4:3.76);
  key.position.set(-14,day?19:9,-7.7);
  key.castShadow=true;
  Object.assign(key.shadow.camera,{left:-9,right:9,top:14,bottom:-7,near:.4,far:42});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(1024,1024);
  key.shadow.normalBias=.018;
  key.shadow.bias=-.00018;
  renderer.shadowMap.type=T.PCFShadowMap;
  scene.add(key);
  const startFill=fill.intensity;
  return ({t,u})=>{
    const progress=.53*u+.47*smooth(0,1,u);
    const pull=c.camera==='pull',orbit=c.camera==='orbit',locked=c.camera==='locked';
    const v=locked?.53:pull?1-progress:progress;
    const az=orbit?lerp(-.43,.69,v):lerp(.031,.095,v);
    const r=orbit?24.5:lerp(31.9,20.1,v);
    const rise=pull?lerp(13.6,3.9,v):orbit?lerp(4.26,8.24,v):lerp(1.29,5.81,v);
    const aim=width>height?3.53:1.63;
    camera.clearViewOffset();
    camera.near=.16;camera.far=4300;camera.fov=42;
    camera.position.set(Math.sin(az)*r,rise,Math.cos(az)*r);
    camera.up.set(0,1,0);
    camera.lookAt(-aim,lerp(3.89,5.13,v),0);
    camera.updateProjectionMatrix();
    const sunElevation=day?.281:moon?.192:c.sky==='dawn'?lerp(.027,.132,u):lerp(.112,.037,u);
    const sunAz=width>height?-.388:-.213;
    env.sunDirection.value.set(Math.sin(sunAz),sunElevation,-Math.cos(sunAz)).normalize();
    env.time.value=t;
    const pulse=(mid,width)=>Math.exp(-(((u-mid)/width)**2));
    env.gust.value=pulse(.29,.079)+pulse(.72,.079);
    env.flash.value=storm?.57*pulse(.27,.021)+.26*pulse(.317,.013)+.42*pulse(.81,.037):0;
    fill.intensity=startFill+env.flash.value*3;
    rotateBeacon(u,az);
    fly?.(t,u);
    splashes(t);
    reflect();
  };
}
