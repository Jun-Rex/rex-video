// Rex Video • Jewel. Shapes in calibrated local space, studio probe packed at EOF.
// Refraction loop adapted from N8Programs in pmndrs/drei (MIT, see SOURCES.json).
export const style={lighting:false,shadows:false,background:0x030304};
const {cos,sin,PI}=Math, TAU=2*PI;
const pieces={pendant:/吊坠|项链|项坠|吊饰|挂坠|pendant|necklace/i,ring:/戒指|婚戒|钻戒|指环|戒圈|对戒|女戒|男戒|宝石戒|钻环|\bring\b/i};
const metals={rose:/玫瑰金|粉金|红金|rose gold/i,platinum:/白金|铂金|银色|纯银|银质|银托|白银|platinum|silver/i,gold:/黄金|香槟金|金色|金质|金托|金戒|金项链|金吊坠|gold/i};
const stones={ruby:/红宝石|红钻|鸽血红|红色(?:的)?(?:主石|钻石|宝石|戒指|吊坠)|ruby/i,sapphire:/蓝宝石|蓝钻|矢车菊蓝|蓝色(?:的)?(?:主石|钻石|宝石|戒指|吊坠)|sapphire/i,emerald:/祖母绿|绿宝石|绿钻|绿色(?:的)?(?:主石|钻石|宝石|戒指|吊坠)|emerald/i,amethyst:/紫水晶|紫钻|紫宝石|紫色(?:的)?(?:主石|钻石|宝石|戒指|吊坠)|amethyst/i,diamond:/钻石|钻戒|白钻|钻饰|diamond/i};
const turns={left:/向左|往左|左绕|左环绕|从右到左|向左侧|左转|逆时针|left/i,right:/向右|往右|右绕|右环绕|从左到右|右转|顺时针|right/i};
const first=(patterns,text)=>Object.keys(patterns).find(k=>patterns[k].test(text));
function read(text) {
  const s=text.normalize('NFKC').replace(/(金色|银色|红色|蓝色|绿色|紫色)(的)?(背景|布景|光线|灯光|轮廓光|光斑|柔光|光)/g,'');
  const piece=first(pieces,s),stone=first(stones,s),metal=first(metals,s),orbit=first(turns,s);
  if(/耳环|耳钉|手镯|胸针|耳坠|手链|腕表|珍珠|翡翠|玉石|对戒|素戒|裸钻|裸石|心形|方形|公主方|水滴形|梨形/.test(s))
    throw Error('珠宝镜头仅支持一枚圆钻式戒指或一件椭圆宝石吊坠');
  if(!piece && !stone && s && !/珠宝|宝石/.test(s))throw Error('请指定戒指或吊坠');
  if(pieces.ring.test(s) && pieces.pendant.test(s))throw Error('戒指与吊坠请分镜表现');
  return {piece,stone,metal,orbit};
}
export function describe(prompt='',seconds=8) {
  const {piece='ring',stone='diamond',metal='platinum',orbit='right'}=read(prompt);
  if(!Number.isInteger(seconds)||seconds<5||seconds>12)throw Error('珠宝镜头需要 5 到 12 整秒');
  const pendant=piece==='pendant';
  const marks=pendant?[[0,'主石微距转向正面'],[.38,'正面停留'],[.445,'拉远露出闭合细链'],[.895,'整链定格与反光']]:[[0,'主石微距'],[.22,'掠过爪镶'],[.60,'拉远露出戒臂'],[.86,'棚灯扫过切面']];
  const events=marks.map(([u,label],i)=>({start:+(u*seconds).toFixed(3),end:+((marks[i+1]?.[0]??1)*seconds).toFixed(3),label}));
  return {piece,stone,metal,orbit,cut:pendant?'oval':'round',duration:seconds,events};
}
export function checkSource(source,prompt) {
  const expected=read(source),actual=describe(prompt);
  for(const field of Object.keys(expected))if(expected[field]&&expected[field]!==actual[field])
    throw Error('珠宝类型、主石、金属或环绕方向与原句不一致');
}

// Each face clips the other faces. Mesh and optical boundaries come from
// exactly the same list, including the narrow girdle. +Z points out of table.
export function brilliant(T,aspect=1){
  const planes=[],v=(x,y,z)=>new T.Vector3(x,y,z);
  function plane(x,y,z,d){
    const n=v(x/aspect,y,z),len=n.length();
    planes.push({n:n.divideScalar(len),d:d/len});
  }
  function tier(count,offset,slope,z,d){
    for(let i=0;i<count;i++){
      const a=(i+offset)*TAU/count;
      plane(slope*cos(a),slope*sin(a),z,d);
    }
  }
  plane(0,0,1,.315);
  tier(8,0,.685,1,.705);
  tier(8,.5,.44,1,.545);
  tier(16,.5,.82,1,.82*cos(PI/16)+.02);
  tier(32,.5,1,0,cos(PI/32));
  tier(8,0,.865,-1,.885);
  tier(16,.5,.95,-1,.95*cos(PI/16)+.02);
  const vertices=[],normals=[],active=[];
  for(const face of planes){
    const {n,d}=face;
    const axis=v(0,0,1);
    if(Math.abs(n.z)>.95)axis.set(1,0,0);
    const x=axis.cross(n).normalize(),y=n.clone().cross(x);
    let poly=[[-3,-3],[3,-3],[3,3],[-3,3]].map(([u,w])=>n.clone().multiplyScalar(d).addScaledVector(x,u).addScaledVector(y,w));
    for(const clip of planes){
      if(clip===face||!poly.length)continue;
      const out=[];
      poly.forEach((a,i)=>{
        const b=poly[(i+1)%poly.length],da=a.dot(clip.n)-clip.d,db=b.dot(clip.n)-clip.d;
        if(da<=0)out.push(a);
        if((da<=0)!==(db<=0))out.push(a.clone().lerp(b,da/(da-db)));
      });
      poly=out;
    }
    if(poly.length<3)continue;
    active.push(new T.Vector4(n.x,n.y,n.z,d));
    for(let i=2;i<poly.length;i++){
      const a=poly[0],b=poly[i-1],c=poly[i];
      if(b.clone().sub(a).cross(c.clone().sub(a)).lengthSq()<1e-14)continue;
      for(const p of [a,b,c]){vertices.push(p.x,p.y,p.z);normals.push(n.x,n.y,n.z);}
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  return {geometry,planes:active};
}

// A shared linear-light studio for the polished mount and gemstone.
function studio(T){
  const data=Uint8Array.from(atob(PROBE),v=>v.charCodeAt(0));
  const map=new T.DataTexture(data,256,128,T.RedFormat,T.UnsignedByteType);
  map.wrapS=T.RepeatWrapping;
  map.minFilter=map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return {lightMapKA:{value:map},sweepKA:{value:0}};
}
const vertexShader=`
varying vec3 vLocal, vWorld, vN;
varying mat3 vBasis;
void main(){
  mat4 world=modelMatrix;
  #ifdef USE_INSTANCING
    world=world*instanceMatrix;
  #endif
  vBasis=mat3(normalize(world[0].xyz),normalize(world[1].xyz),normalize(world[2].xyz));
  vLocal=position;
  vWorld=(world*vec4(position,1.)).xyz;
  vN=normalize(transpose(inverse(mat3(world)))*normal);
  gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}
`;
const lighting=`
varying vec3 vLocal, vWorld, vN;
varying mat3 vBasis;
uniform sampler2D lightMapKA;
uniform float sweepKA;
float soft(float dist, float size){float q=dist/size; return exp(-q*q);}
vec3 studio(vec3 dir){
  float c=cos(sweepKA),s=sin(sweepKA);
  vec3 d=vec3(c*dir.x-s*dir.z,dir.y,s*dir.x+c*dir.z);
  vec2 uv=vec2(.5+.15915494*atan(d.z,d.x),.5-.31830989*asin(clamp(d.y,-1.,1.)));
  float probe=exp2(25.5*texture2D(lightMapKA,uv).r-9.);
  vec3 env=vec3(.018,.021,.029)+vec3(1.,.966,.925)*min(9.,probe*.043);
  // Two long flags and a moving narrow reflector make readable rim lines.
  float rim=soft(d.x+.66,.115)*smoothstep(.23,.65,d.z);
  float strip=soft(d.x+.71*d.z,.035)*smoothstep(.05,.26,-d.z);
  float card=soft(d.y-.76,.055)*smoothstep(-.25,.45,d.x);
  float spot=soft(1.-dot(d,normalize(vec3(.4,.25,.9))),.012);
  return env+vec3(1.,.96,.83)*(rim*3.6+spot*15.)+vec3(.74,.87,1.)*(strip*4.+card*2.7);
}
`;
const alloy={platinum:[.88,.92,1],rose:[1,.47,.31],gold:[1,.638,.23]};
function metalMaterial(T,shared,metal,cable=false){
  return new T.ShaderMaterial({
    uniforms:{...shared,alloy:{value:new T.Vector3(...alloy[metal])}},
    vertexShader,fragmentShader:lighting+`
      uniform vec3 alloy;
      void main(){
        vec3 eye=normalize(vWorld-cameraPosition),n=normalize(vN);
        vec3 d=reflect(eye,n);
        vec3 fresnel=mix(alloy,vec3(1.),pow(max(0.,1.+dot(eye,n)),5.));
        vec3 light=studio(d);
        light=.64*light+.18*(studio(normalize(d+vec3(.019,.031,-.01)))+
            studio(normalize(d-vec3(.019,.031,-.01))));
        ${cable?`
          float softbox=.12+.15*pow(1.-abs(dot(n,eye)),2.);
          float highlight=soft(vWorld.y-(2.+sweepKA*5.8),.56);
          light+=vec3(1.,.96,.87)*(softbox+.72*highlight*max(0.,n.y+.12));
        `:''}
        gl_FragColor=vec4(fresnel*light,1.);
      }
    `
  });
}
// [index of refraction, stylised absorption per unit travelled, spectral split]
const optical={
  diamond:[2.417,[.028,.019,.009],.0095],
  sapphire:[1.766,[1.56,.91,.072],.0026],
  ruby:[1.77,[.084,1.74,1.03],.0029],
  emerald:[1.58,[1.9,.104,.66],.0033],
  amethyst:[1.55,[.46,1.37,.085],.0036]
};
function jewelMaterial(T,shared,cut,stone,small=false){
  const [ior,absorption,split]=optical[stone];
  return new T.ShaderMaterial({
    vertexShader,
    uniforms:{...shared,planes:{value:cut.planes},ior:{value:ior},
      tableFlag:{value:stone==='ruby'?2.7:0},
      absorption:{value:new T.Vector3(...absorption)},splitKA:{value:split}},
    fragmentShader:lighting+`
      uniform vec4 planes[${cut.planes.length}];
      uniform float ior,splitKA,tableFlag;
      uniform vec3 absorption;
      // pmndrs/drei, MeshRefractionMaterial.tsx, N8Programs, MIT.
      // In local space a convex gem only needs the nearest outward crossing.
      // Replace the BVH, track absorption and preserve partial exit reflections.
      vec3 totalInternalReflection(vec3 rd,vec3 normal){
        vec3 rayDirection=normalize(transpose(vBasis)*refract(rd,normal,1./ior));
        vec3 rayOrigin=vLocal+rayDirection*.0001;
        vec3 radiance=vec3(0.),weight=vec3(1.);
        for(int i=0;i<${small?3:5};i++){
          float dist=5.;
          vec3 faceNormal=vec3(0.,0.,1.);
          for(int j=0;j<${cut.planes.length};j++){
            vec4 facet=planes[j];
            float facing=dot(facet.xyz,rayDirection);
            float t=(facet.w-dot(facet.xyz,rayOrigin))/max(.000001,facing);
            if(facing>0. && t>.000001 && t<dist){dist=t;faceNormal=-facet.xyz;}
          }
          vec3 hitPos=rayOrigin+rayDirection*max(dist-.0001,0.);
          weight*=exp(-absorption*dist);
          vec3 tempDir=refract(rayDirection,faceNormal,ior);
          if(dot(tempDir,tempDir)>.01){
            vec3 ray=normalize(vBasis*tempDir);
            vec3 spread=splitKA*(1.+float(i)*.27)*normalize(vBasis*faceNormal);
            vec3 outgoing=vec3(studio(normalize(ray-spread)).r,studio(ray).g,studio(normalize(ray+spread)).b);
            float pass=.93-.6*pow(1.-abs(dot(tempDir,faceNormal)),5.);
            radiance+=weight*pass*outgoing;
            weight*=1.-pass;
            if(max(weight.r,max(weight.g,weight.b))<.09)break;
          }
          rayDirection=reflect(rayDirection,faceNormal);
          rayOrigin=hitPos+rayDirection*.0001;
        }
        return radiance+weight*.055;
      }
      void main(){
        vec3 rd=normalize(vWorld-cameraPosition),normal=normalize(vN);
        float f0=(ior-1.)/(ior+1.);
        float f=mix(f0*f0,1.,pow(clamp(1.+dot(rd,normal),0.,1.),5.));
        vec3 interior=totalInternalReflection(rd,normal);
        vec3 surface=studio(reflect(rd,normal));
        // Flag the frontal softbox on the ruby table. The crown and
        // oblique views keep their sparkle as the camera passes the stone.
        float table=step(.999,dot(normal,vBasis[2]));
        float frontal=smoothstep(.94,.999,-dot(rd,normal));
        surface=surface/(1.+surface*(.43+tableFlag*table*frontal));
        gl_FragColor=vec4(mix(interior*${small?'.92':'1.36'},surface,f),1.);
      }
    `
  });
}


// A symmetric, supported drape. Weighted catenary arms round off over the bail.
// A tangent-matched crown recedes in depth. Link zero passes through the bail.
export function cable(T){
  const wire=.0205, radius=.064, tilt=32*PI/180, pitch=.187;
  const inner=.202-.049, clearance=inner-wire-.002;
  const base=1.41+Math.sqrt(clearance**2-(radius*sin(tilt))**2)-radius*cos(tilt);
  // The pendant contributes vertical tension at the low point. Integrate
  // catenary arms from the loaded slope, rounding the cusp over two links.
  const halfWidth=3.10, a=4.6, load=.72, bend=.43;
  const phase=x=>load+(Math.hypot(x,bend)-bend)/a;
  const front=x=>{
    const rise=a*(Math.cosh(phase(x))-Math.cosh(load));
    return new T.Vector3(x,base+rise,-.015-.15*rise);
  };
  const flank=front(halfWidth),slope=Math.sinh(phase(halfWidth))*halfWidth/Math.hypot(halfWidth,bend);
  const arc=new T.CubicBezierCurve3(flank,flank.clone().add(new T.Vector3(.78,.78*slope,-.15*.78*slope)),
    new T.Vector3(2.25,7.72,-2.52),new T.Vector3(0,7.72,-2.52));
  const path=new T.Curve();
  path.arcLengthDivisions=1200;
  path.getPoint=u=>{
    const t=2*Math.min(u,1-u);
    const p=t<.50?front(2*halfWidth*t):arc.getPoint(2*t-1);
    if(u>.5)p.x=-p.x;
    return p;
  };
  const length=path.getLength(), count=2*Math.round(length/(2*pitch));
  // Allow the two facing bends to clear even at the steepest loaded turn.
  const step=length/count, major=(step+2*wire+.0048)/2;
  // Round wire following a racetrack, not a nonuniformly scaled torus.
  const rail=major-radius, cap=PI*radius, run=2*rail;
  const loop=new T.Curve();
  loop.getPoint=u=>{
    const t=2*(run+cap)*u;
    if(t<cap)return new T.Vector3(-radius*cos(t/radius),rail+radius*sin(t/radius),0);
    if(t<cap+run)return new T.Vector3(radius,rail-(t-cap),0);
    if(t<2*cap+run)return new T.Vector3(radius*cos((t-cap-run)/radius),-rail-radius*sin((t-cap-run)/radius),0);
    return new T.Vector3(-radius,-rail+(t-2*cap-run),0);
  };
  const links=[];
  const up=new T.Vector3(0,0,1);
  for(let i=0;i<count;i++){
    const u=i/count, p=path.getPointAt(u);
    const y=path.getPointAt((u+.08/count)%1).sub(path.getPointAt((u+1-.08/count)%1)).normalize();
    const x=y.clone().cross(up).normalize().applyAxisAngle(y,tilt-(i%2)*PI/2);
    const z=x.clone().cross(y).normalize();
    links.push(new T.Matrix4().makeBasis(x,y,z).setPosition(p));
  }
  return {links,wire,radius,major,step,loop};
}

// Absolute-time stages: the face settles completely before the dolly starts.
export function pendantPose(u,aspect,turn){
  const ease=x=>(x=Math.min(1,Math.max(0,x)),x*x*(3-2*x));
  const face=ease(u/.38),pull=ease((u-.445)/.45);
  const close=Math.max(2.98,2.42/aspect), far=Math.max(10.65,7.65/aspect);
  const height=close*Math.pow(far/close,pull), slide=(height-close)/(far-close);
  const tan=.146+.096*slide;
  return {
    rotation:turn*(1-face)*43*PI/180,
    view:{az:turn*(-18*(1-face)+4.0*sin(PI*pull)),elev:13*(1-face)+3*pull,
      roll:turn*8*(1-face),target:[0,.04+2.96*slide,.04*(1-slide)],
      dist:height/(2*tan),fov:2*Math.atan(tan)*180/PI,near:.2,far:40},
    aperture:6.5*(1-face)+1.55-1.15*pull
  };
}

// A single cut is instanced along shoulders and around the pendant.
function assemble(k,subject,params,shared){
  const {T,mesh,group,ball,tube}=k,pendant=params.piece==='pendant';
  const metal=metalMaterial(T,shared,params.metal),round=brilliant(T);
  const cut=pendant?brilliant(T,.77):round;
  const setting=group(pendant?[0,0,0]:[0,1.437,0],subject);
  if(!pendant)setting.rotation.x=-PI/2;
  const r=pendant?.96:.518;
  const stone=mesh(cut.geometry,jewelMaterial(T,shared,cut,params.stone),[0,0,0],setting);
  stone.scale.setScalar(r);
  const pave=[],beads=[];
  const vec=a=>new T.Vector3(...a);
  const axis=vec([0,0,1]);
  function at(list,point,radius,normal=axis){
    const rotation=new T.Quaternion().setFromUnitVectors(axis,normal);
    list.push(new T.Matrix4().compose(vec(point),rotation,new T.Vector3().setScalar(radius)));
  }
  function instanced(list,geometry,material,parent){
    const batch=new T.InstancedMesh(geometry,material,list.length);
    list.forEach((m,i)=>batch.setMatrixAt(i,m));
    parent.add(batch);
  }
  function band(rad,thick,at,parent,stretch=1){
    const t=mesh(new T.TorusGeometry(rad,thick,20,128),metal,at,parent);
    t.scale.x=stretch;
    return t;
  }
  // Six tapered claw settings and an open basket below the girdle.
  const aspect=pendant?.77:1;
  const local=(a,length,z)=>[r*aspect*length*cos(a),r*length*sin(a),r*z];
  band(.855*r,.067*r,[0,0,-.215*r],setting,aspect);
  band(.49*r,.069*r,[0,0,-.572*r],setting,aspect);
  band(.415*r,.091*r,[0,0,-.68*r],setting,aspect);
  for(let i=0;i<6;i++){
    const a=TAU*(i+.5)/6;
    const tip=local(a,.932,.103);
    tube([local(a,.39,-.70),local(a,.79,-.40),local(a,1.02,-.12),local(a,1.014,.035),tip],
        .056*r,metal,[0,0,0],setting);
    ball(.060*r,metal,tip,setting).scale.set(1,1,.75);
  }
  if(pendant){
    // Elliptical halo, milgrain perimeter and articulated oval cable.
    band(1.115,.086,[0,0,-.102],subject,.797);
    band(1.237,.029,[0,0,-.051],subject,.81);
    for(let i=0;i<28;i++){
      const a=TAU*i/28;
      at(pave,[.895*cos(a),1.114*sin(a),.01],.98*Math.hypot(.101*sin(a),.123*cos(a)));
      const t=a+PI/28;
      for(const j of [-1,1])at(beads,[(.895+.067*j)*cos(t),(1.114+.067*j)*sin(t),.005],.024);
    }
    for(let i=0;i<116;i++){
      const a=TAU*i/116;
      at(beads,[1.002*cos(a),1.238*sin(a),-.031],.022);
    }
    // The front of a single unbroken cable threads the X-axis bail.
    const bail=band(.202,.049,[0,1.41,-.015],subject);
    bail.rotation.y=PI/2;
    const {links,loop,wire}=cable(T);
    instanced(links,new T.TubeGeometry(loop,40,wire,12,true),
        metalMaterial(T,shared,params.metal,true),subject);
  }else{
    const profile=[];
    for(let i=0;i<=44;i++){
      const a=TAU*i/44;
      const round=x=>Math.sign(x)*Math.pow(Math.abs(x),.73);
      profile.push(new T.Vector2(1.029+.085*round(cos(a)),.124*round(sin(a))));
    }
    const hoop=mesh(new T.LatheGeometry(profile,192),metal,[0,0,0],subject);
    hoop.rotation.x=PI/2;
    for(const side of [-1,1]){
      // All three rails follow the pavé seats and terminate inside the basket.
      const normal=a=>vec([side*sin(a),cos(a),0]);
      const seat=(a,depth=0,z=0)=>{
        const lift=.212*Math.max(0,1-(a-.512)/.59)**2;
        return [side*(1.115-depth)*sin(a),(1.115-depth)*cos(a)+lift,z];
      };
      const path=Array.from({length:13},(_,i)=>.512+i*.09);
      const mount=[.404*side,1.322,0];
      tube([mount,...path.map(a=>seat(a,.073))],.08,metal,[0,0,0],subject);
      for(const face of [-1,1]){
        const inner=[[.85,.574,.05],[.642,.821,.055],[.436,.994,.078],[.21,1.135,.14]]
          .map(([x,y,z])=>[x*side,y,z*face]);
        tube(inner,.06,metal,[0,0,0],subject);
        const bridge=[[.41*side,1.329,.155*face],...path.map(a=>seat(a,.042,.091*face))];
        tube(bridge,.026,metal,[0,0,0],subject);
        at(beads,bridge[0],.032);
      }
      for(let i=0;i<8;i++){
        const a=.512+i*.13;
        at(pave,seat(a),.076-i*.0027,normal(a));
        for(const z of [-.068,.068])at(beads,seat(a+.063,.019,z),.022);
      }
    }
  }
  instanced(pave,round.geometry,jewelMaterial(T,shared,round,'diamond',true),subject);
  instanced(beads,new T.SphereGeometry(1,16,12),metal,subject);
  return {focus:stone.localToWorld(new T.Vector3(0,0,.185))};
}


const quadVertex=`
varying vec2 xy;
void main(){
  xy=uv;
  gl_Position=vec4(position.xy,1.,1.);
}
`;
// Large soft folds projected well outside the plane of focus.
function backdrop(T,shared,params){
  const colors={ruby:[.142,.027,.042],emerald:[.018,.114,.093],diamond:[.092,.072,.051],amethyst:[.082,.041,.137],sapphire:[.024,.055,.13]};
  const background=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthTest:false,depthWrite:false,vertexShader:quadVertex,
    uniforms:{...shared,velvet:{value:new T.Vector3(...colors[params.stone])}},
    fragmentShader:`
      varying vec2 xy;
      uniform vec3 velvet;
      uniform float sweepKA;
      float fold(float t,float w){return exp(-t*t/(w*w));}
      void main(){
        vec2 p=xy-.5;
        float wave=1.72*p.y+1.31*p.x+.21*sin(p.x*4.3+sweepKA*.23)+sweepKA*.08;
        float silk=fold(wave-.62,.24)+.54*fold(wave+.84,.29)+.15*fold(wave+.61,.15);
        float glow=fold(length(p-vec2(-.16,.04)),.38);
        float edge=1.-smoothstep(.26,.83,length(p));
        gl_FragColor=vec4((vec3(.0018,.0016,.0022)+velvet*(.025+.56*silk+.37*glow))*edge,1.);
      }
    `
  }));
  background.frustumCulled=false;
  background.renderOrder=-10;
  return background;
}
function lens(k){
  const {T,renderer,width,height,scene,camera}=k;
  const hdr=renderer.extensions.has('EXT_color_buffer_float');
  const target=new T.WebGLRenderTarget(width,height,{
    type:hdr?T.HalfFloatType:T.UnsignedByteType,
    depthTexture:new T.DepthTexture(width,height,T.UnsignedIntType),
    samples:hdr?2:0
  });
  const uniforms={picture:{value:target.texture},depthKA:{value:target.depthTexture},
    focusDist:{value:0},pixel:{value:new T.Vector2(1/width,1/height)},aperture:{value:0}};
  const screen=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthTest:false,depthWrite:false,vertexShader:quadVertex,uniforms,
    fragmentShader:`
      varying vec2 xy;
      uniform sampler2D picture,depthKA;
      uniform vec2 pixel;
      uniform float focusDist,aperture;
      float coc(vec2 uv){
        float z=texture2D(depthKA,uv).x;
        if(z>.99999)return 0.;
        float distanceKA=8./(40.-39.8*z);
        return clamp(abs(distanceKA-focusDist)*aperture-.7,0.,8.);
      }
      vec3 curve(vec3 x){
        vec3 v=x*1.05;
        return clamp((v*(1.62*v+.089))/(v*(1.42*v+.63)+.106),0.,1.);
      }
      void main(){
        vec3 center=texture2D(picture,xy).rgb;
        vec3 color=center;
        float radius=coc(xy);
        vec2 v=vec2(1.,0.);
        vec3 bloom=vec3(0.);
        const mat2 turn=mat2(-.73737,.67549,-.67549,-.73737);
        float w=1.;
        for(int i=0;i<16;i++){
          v=turn*v;
          float r=sqrt((float(i)+.5)/16.);
          if(radius>.18){
            vec2 uv=xy+r*radius*pixel*v;
            float tap=smoothstep(.0,.48,coc(uv)/radius);
            color+=texture2D(picture,uv).rgb*tap;
            w+=tap;
          }
          vec3 light=texture2D(picture,xy+v*r*r*10.*pixel).rgb;
          bloom+=max(light-vec3(1.15),vec3(.0));
        }
        color=color/w+bloom*.004;
        // Thin optical diffusion in highlights, then film response and sRGB.
        gl_FragColor=vec4(curve(color),1.);
        #include <colorspace_fragment>
      }
    `
  }));
  screen.frustumCulled=false;
  scene.add(screen);
  return (stage,focus,aperture)=>{
    uniforms.focusDist.value=-focus.clone().applyMatrix4(camera.matrixWorldInverse).z;
    uniforms.aperture.value=aperture;
    renderer.setRenderTarget(target);
    renderer.render(stage,camera);
    renderer.setRenderTarget(null);
  };
}
export default function build(k){
  const {T,prompt,seconds,width,height,view,smooth,lerp}=k;
  const params=describe(prompt,seconds),pendant=params.piece==='pendant';
  const stage=new T.Scene(),subject=new T.Group(),shared=studio(T);
  stage.add(backdrop(T,shared,params),subject);
  const {focus}=assemble(k,subject,params,shared);
  const expose=lens(k),turn=params.orbit==='left'?-1:1;
  const halfTan=Math.tan(8*PI/180),tall=width<height;
  const fov=2*Math.atan(halfTan*(tall?height/width:1))*180/PI;
  return ({u})=>{
    if(pendant){
      const pose=pendantPose(u,width/height,turn);
      subject.rotation.y=pose.rotation;
      view(pose.view);
      shared.sweepKA.value=-.81+1.43*u+.45*smooth(.58,.96,u);
      expose(stage,focus.clone().applyQuaternion(subject.quaternion),pose.aperture*Math.min(1,.25+.75*Math.min(width,height)/1080));
      return;
    }
    const reveal=smooth(.13,.795,u),arc=.26*u+.74*smooth(.017,.948,u);
    const start=tall?1.26:1.01;
    const end=tall?2.96:3.42;
    const field=lerp(start,end,reveal)-.113*smooth(.78,1,u);
    const center=[0,lerp(1.55,tall?.19:.25,reveal),0];
    const az=turn*lerp(-39,31,arc);
    const elev=lerp(48,24,arc);
    const roll=turn*lerp(-32,-15,arc);
    view({dist:field/(2*halfTan),fov,target:center,az,elev,roll,near:.2,far:40});
    shared.sweepKA.value=-.78+1.46*u+.32*smooth(.76,.96,u);
    expose(stage,focus,lerp(16,3.4,reveal));
  };
}

// CC0 Ferndale Studio 07, Dimitrios Savva and Greg Zaal. See pack-light.mjs.

const PROBE='QEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQUFAQEBAQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEA/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/P0BAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQUFBQUBBQUFBQUFBQkFBQUFBQUFBQUFBQUJCQkJCQkJCQUFBQUBAQEFBQkJCQkJCQkJAQEA/Pz8+P0FBQD8/Pz8/Pj4+Pj49PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj8/QEBAQEBAQEBAQEBAQEA/P0BAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEFBQUFBQUFBQUFBQUFBQUFCQkJDREVGRlFXVlRYV1dXVFRVVVZXVVZZV1dYWFdYWlhYWllYWlhYWVlXWFdXWFhYV1ZXWFlZWVhaVUhHRkVERERERENDQ0NDQ0NDQ0NDQ0JCQkJCQkJCQkJCQUFBQUFBQUFBQUBAQEBAQEBAQEBAQEBAQEBAQEFCQUFAPz4+PkBBQEA/Pj09PTw8PDw8Ozs7Ozs8PDw8PDw8PDw8PDw8PDw8PDw8PDw8PDw8PDw8PDw8PDw8PkBBQEBAQEBAQEBAPz8+Pj4+Pj4+Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz9AQEBAQEBAQEBBQUFBQUFBQUFBQUJCQkJCQkJDRUdSWFdXWFpbW1tbW1taWV1hZWhrbm9xc3V2eHl6ent7fHx9fX1+fn5+fn59fX18e3t6eXh3dnRxbWpmYl1YVFhbXFxcW1tbW1laWFdJR0VEREREQ0NDQ0NDQkJCQkJCQkJBQUFBQUFAQEBAQEA/QEBAQEBAQEA/Pz8/Pz4+Pj49PT09PDw8PDw9PT09PT4+PD09QD49PT08PDw7Ozs7Ozs7Ozs7Ozs7Ozs8PDw8PDw8PDw7Ojs/QUFBQD88PD09Pj4/Pz8+Pj09Pj4+Pj4+Pj4+Pz8/Pz8/Pz8/Pz8/Pz8/QEBAQEBAQEBAQEBBQUFBQUFBQUFBQUJCQkRHU1hYWFlaVVFXXGNqcHZ6fX+BgoOEhYaHh4iIiYmJiYmJioqKiouLi4uLioqKi4uKioqKioqKiomJiIiIiIiIh4aGhYSDgYB+e3dwamJYU1NVXF1cXFtbSUdFREREQ0NDQ0JCQkFBQUFBQEBAQEBAPz8/Pz8/Pz4+Pj4+Pj09PT08PDw8PD09PTw8PTw8PDs7PDs7PDs7PDs8PkA9PTs7Ojo6Ojo6Ojo6Ojo6Ozs7Ozs7Ozs7Ozk7QEFAPTs7PDw8PDw8PDw8PDw9Pj4/Pz8/QEA/Pj4+Pj4/Pz8/Pz8/Pz8/Pz9AQEBAQEBAQEBAQEFBQUFBQUFBQUFCQkJHT1VWWFRQVF9pcXl+gYOFhoeHiImJioqLjIyMjY2Oj4+Pj4+QkZGRkJCRkpOSkZGRkpKSkZGRkZKSkZCQj5CPj46OjY2NjIyLiomIh4eGhoWEgn98dm5nXFVUV15cXldIRENDQ0JCQkFBQEBAQD8/Pz4+Pj49PT09PDw8PDs7PDw7Ozs8PT09PDw7Ozs8PDs7Ozs7Ozo7Ozs7Ojw6Ozs6Ozw9PTs7Ojk5OTo6Ojo6Ojo6Ojs7Ozs7OTo/Pzs6Ozs7Ozw8PDw8PDw8PDw8PT09PT09PT09Pj9AQEA/Pj8/Pz8/Pz8/Pz8/Pz9AQEBAQEBAPz8/P0BAQEBAQEBBQklSVVJOUFlibHV8goWGhoeIiYmKi4yNj5CQkJCRkpKSkZKTk5OSkpKTlJOTk5SUlJOTk5SVlJOTlJSUlJOTlJSUk5KSk5OTkpGQkI+OjYyLiomJiIeGhYWFhIJ+dWlbVVRZX11QRkREQ0NCQkFBQEA/Pz8+Pj4+PT09PT08PDw8Ozs7PD09PDo6Ojo6OTk5Ojo5Ojs6Ozo7Ojs6Ozo6Ojo6Ojo6Ozo7Ozs6OTk5OTk5OTk6Ojo6Ojs7OTw+Ojo7Ozs7Ozs7Ozw8PDw8PDw8PD09PT09PT0+Pj4+Pj49P0BAPz4+Pz8/Pz4+Pj4+Pj4+Pz8/Pz8/Pz8/Pz8/QEBASFJRTExWYWxyeHx/goODhoeJi42NjpCRkZGRkpOTkpKTk5OTk5OUlJSUlJSVlJSUlZaVlJWWlpSUlZaVlJSUlZSUk5SUlJOTkpKTk5GQkI+Pjo6Ojo6OjYyLiomIh4eGgnlrW1ZUXl5ORURDQ0JCQUBAPz8/Pj4+PT09PT08PDw8PDs9PTw6Ojs6Ojo6Ojo5OTk4ODg4ODg5OTo6Ozk6Ojo6Ojo5Ozo9Ozs7Ozo5OTk5Ojo6Ojo6Ojs7OTw8OTs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozw8PDw9PT09PT09Pj4+Pj4+PT5AQD4+Pj8/Pj0+Pj4+Pj4+Pz8/Pz8/Pz8/Pz9ASFBQT05RWWBoaXJ3fH+Cg4WHiYqMjo+QkJGRkpKSkpOTk5OTlJSUlJSVlZSUlZWVlZWWlZWVlpaVlZWVlZSVlpWUlJWVlJOTlJOSkZGQkJCRkZGSk5OTkpKSkZCPjYyLioiIhoByXlZUXlpHRENDQkFBQEA/Pz4+Pj49PT09PDw8PD09Ojs7Ozs7Ojo6Ojo5OTk5OTk5ODg4ODg4ODg5Ojk6Ojk6OTk6Ojo6Ojs6Ojk5OTk6Ojo6Ojs7Ojs7OTs7Ozs7Ojo6Ojs7Ozs7Ozs7Ozs7PDw8PD09PT09PT09PT09PT4+PT0/Pz4+Pj8+PT4+Pj4+Pj4/Pz8/Pz8/Pz8/P0BAQUNGSElJSkxNUllkcXh+g4aHiYqLjY6QkZGRkpOTk5OUlJSUlJSUlJWVlJWWlpWVlpaVlZaVlZWWlZWVlZWUlJSUk5OUk5KRkZGRkZKSk5SUlJSUlZWVlJWUk5KRj46Mi4mIhn9uWVZaX0hEQ0NCQUFAPz8/Pj4+PT09PTw8PD07Ojs7Ozs7Ojo6Ojo5OTk5OTk5OTg4ODg4ODg4ODg4OTk5OTo5Ojo6Ojo7Ozs6OTo6Ojo6Ozs7Ozk8OTs7Ozs7Ozo6Ojo7Ozs7Ozs7Ozw8PDw8PDw8PDw8PT09PT09PT09PT09PT1APj4+Pz49Pj4+Pj4+Pz8/Pz8/Pz9AQEBAQEBAQUFBQUFBQUJGSEpNUFRoeIGGiYqLjI2PkJGRkpOTk5OUlJSUlZSUlZWVlpaVlZaWlZWVlZWWlZSUlZWUlZWUlJSUkpGRkZGSk5SUlJWWlpaWlpeWlpaWlpaVlJSSkY+Ni4mIhXdgVlphR0RDQkJBQEA/Pz4+Pj09PT08PD06Ozs7Ozs7Ojo6Ojo5OTk5OTg5ODg4ODg4ODg4ODg4ODg5OTk6Ojo6Ozs7Ozw8PDk5OTo6Ojo6Ojo7OTo6Ojs7Ozs6Ojo7Ozs7Ozs7Ozs7Ozs7Ozs8PDw8PDw8PD09PT09PT09PT4+PT8/Pz4+Pj0+Pj4+Pj4+Pj8/Pz8/QEBAQEBAQUFBQUFCQkJCQUFCQkNIT1FTYHSBh4mKjI2PkJGSkpOTk5SUlJSVlZWWlZWWlZWVlZWVlpWVlpWVlpWVlZWUlJSTkpKSkpKUlZaVlpeWlpaXl5eXl5eWlpaWlpaVlZSSkI+MioiHfGFWW15GQ0JCQUA/Pz4+Pj09PT08PDw6PDs7Ozs6Ojo6OTk5OTk4ODk4ODg4ODg4ODg4ODg4ODc3Nzc4OTk6Ozs7Ozs7PTs6OTk5Ojo6Ojo6Ozk5OTk5OTk5OTk6Ojo6Ozs7Ozs7Ozs7PDw8PDw8PDw8PDw8PT09PT09PT09Pj49Pj4+Pj49PT0+Pj4+Pj4+Pz8/Pz9AQEBAQEBBQUFBQkJCQkJCQkNDQ0RFR0xSVWR8homKjI2PkZKSk5OTlJSUlJWVlZWVlZWVlZWVlZWVlpaVlpaVlZWUlJWTk5KSk5OVlZWWl5eWl5eXl5eXl5eXl5eXl5aWlpWVlZSSj42LiId8ZFZdUkRDQkFAPz8+Pj09PTw8PDw7PDs7Ozs6Ojo6OTk5OTk5ODg4ODg4ODg4ODg4Nzc2NjU1NjY2Njc5OTo6Ojo7Ozs8PDs7PDw8PDs7Ozs7Ozs7Ojo6Ojk5OTk5OTk6Ojs7Ozs7PDw8PDw8PDw8PDw8PD09PT09PT09Pj4+Pj0+Pj4+PT09PT4+Pj4+Pz8/Pz8/Pz9AQEBAQEFBQUFBQkJCQkNDQ0NEREVFRkhNUl16hoqLjY6QkpKSk5OTlJSVlJSVlZSVlZWWlZaWlZaWlZaVlZWUlJWUk5OTk5SWlZaXl5aXl5eXl5eXl5eXl5eXl5aVlpaWlZWVlJKQjouIhnpfVFhHQ0JBQD8/Pj49PT08PDw7Ozs7Ozs6Ojo6OTk5OTk4ODg4Nzc4ODc3NzY1NTU1NTU2Njc4ODk5Ojo6Ojo7Ozs7PTw7PD09PT08PDw8PDw8PDw8Ozs7Ozs7Ozs6Ojo6Ojo7Ozs7PDw8PDw8PDw8PD09PT09PT4+Pj4+Pj4+PT8+Pj49PT0+Pj4+Pj4/Pz8/Pz8/QEBAQEBAQEFBQUFCQkJCQkNDQ0REREVFRkdNU2R/iIqMjo+RkpKTkpOVlJWUlJWUlZWVlpWWlpWWlZWWlZWVlJWUk5OTk5WVlZaWlpeXl5eXl5eXl5eXl5eXl5eWlpaWlpWVlZSUko+NioeDdVlVU0JBQD8/Pj49PT09PDw7Ozs7Ozo6Ojo5OTk5OTg4ODg4ODc3Nzc2NTU1NTU2Nzg4OTk5OTk5OTk5Ojo7Ozs7PDw8PDw9PT09PTw8PDw8PDw8PDw8PDw8PDw8PDw8PDw7Ozs7Ozs7PDw8PD09PT09PT09Pj4+Pj4+Pj4+Pj49Pj4+PT0+Pj4+Pj4/Pz8/Pz8/P0BAQEBAQEBBQUFBQUFCQkJCQ0NDQ0REREVFRkhOVnGFiYyOj5GSkpOTlJSUlJSVlZWVlZaVlpWVlpWWlZWWlJWUk5KTk5WVlZaWl5eXl5eXl5eXl5eXl5eXl5eWlpaWlZWVlJSUk5KQjYmHhX1rUlxEQUA/Pj49PT08PDw8Ozs7Ozo6Ojo5OTk5ODg4ODg3Nzc3NjU1NTU2Njc4ODg4ODg4ODk5Ojo6Ojo7Ozs7Ozw8PTw8PT09PT08PD09PTw8PDw8PDw8PDw8PDw8PDw8PDw8PDw8PDw8PD09PT0+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj8/Pz8/Pz8/P0BAQEBAQEBAQUFBQUFBQUJCQkJCQ0NDQ0REREVFRkhQYoCJi42PkZGSk5OUk5SUlJWVlZWVlZWVlZWVlpWVlJSUkpKTk5WVlZaWl5eXl5eXl5eXl5eXl5eXl5aWlpaVlZWUlJSUkpGPjYqIhoJ+c1xVUUA/Pj49PTw8PDs7Ojs7Ozo6Ojo5OTk5ODg4ODg4Nzc2NjY2Njc3ODg4Nzc3ODk5OTk5OTk5Ojo6Ozs8Ozw8PD09PD09PT09PD09PT09PT08PDw8PDw8PDw8PDw8PT09PT09PT09PT09PT4+Pj4+Pj4+Pj4+Pj4/Pz8/Pz8+Pz8+Pj4+Pj4/Pz8/Pz8/QEBAQEBAQEBAQUFBQUFBQUFBQUJCQkJCQ0NDQ0NEREVGRk5bfYiKjY+RkZKSk5OUlZWVlZaVlpWWlZaVlZWVlZSUk5KSk5SVlZaWl5eXl5eXl5eXl5eXl5eWlpaWlpaVlJSTk5GRkI2MioeGhIN/eHZoT1Q/Pj09PDw8Ozs7Ozo7Ojo6Ojo5OTk5ODg4ODg3NzY3NzY3Nzg4ODc3Nzg4ODg4ODg5OTk5Ojo6Ojo7Ozs8PDw9PTw9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0+Pj4+Pj4+Pj4+Pj4/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz9AQEBAQEBAQEBAQUFBQUFAQUFBQUFBQUFCQkJCQkJDQ0NEREVGSll7iIuNj5GRk5KUlJWVlZWVlZaVlZWWlZWVlZWUlJOSk5SVlZaWlpaXl5eXl5eXl5eXl5aWlpaWlZWUlJOSkY+NjIuKh4SDgYB+eXNtXUxJPTw8Ozs6Ojo6Ojo6Ojo6Ojo5OTk5ODg4ODg3Nzc3Nzc4ODg3Nzc4ODc3Nzc3ODg5ODg5OTk5OTk5OTs8PDw9PT49PD09PT09PT09PT09PT09PT09PT09PT09PT09Pj4+Pj4+Pj8/Pz8/Pz8/Pz8/Pz8/Pz8/P0BAQEBAQEA/QEA/Pz8/Pz9AQEBAQEBAQEBAQEBAQUFBQUFAQEBAQEBAQUFBQUFBQkJCQkJDQ0RERUVKWX2JjI6QkZKTlJSVlZWVlZWVlZaVlpWVlZWUlJOTk5SVlZaWlpaXlpeXl5eXl5eXlpaWlpaVlZSTkpGQjoyKiYiHg4GAfXhxZ1pLSz89PDs7Ozs7Ojo5Ojo6Ojo6Ojk5OTk5OTg4ODc3Njg4Nzg4ODc3Nzc3Nzc3Nzc3Nzc3ODg4ODg4OTk5OTo6Ozw8PT09PT09PT0+Pj4+Pj4+Pj09PT09PT09PT4+Pj4+Pj4+Pj8/Pz8/Pz9AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEFAQEBAQEBBQUFBQUFBQUFBQUBAQUFBQUFBQUBAQEBAQEBAQEFBQUFBQUJCQkJDQ0RERUlcgIqMjpCRk5OUlJWVlZWVlZWWlZWVlZWVlJSTk5OVlZWVlpaXl5eXl5eXl5aWlpaWlpWVlJOSkY+NjIqIhoSDf3pyZU5GQD4+PT08PDw8PDw8PDw9PT9APz8+Pz49PTs5OTg4ODg3Nzc4ODg4Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3ODg4ODk5OTo6Ojs8PDw9PT09PT4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4/Pz8/Pz9AQEBAQEBAQEBBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQkJCQkJCQkJCQkJCQkFBQUFBQUFAQEBAQEBAQEBAQEBBQUFBQUFCQkJDQ0RFS2KEioyOkZKTlJSVlJWVlZWVlZWVlZWVlZSTk5OUlZWWlZaWlpeXl5eXl5eWlpaWlZWUlJKQj42LiYeFg394bFhIQD8+PTw8Ozs6Ojo6OTk5OTg4ODg5OTk5OTk5OTk5Ozo6OTk3Nzc4ODg3Nzc3Nzc3Nzg3NzY2NjY2Nzc3Nzg4ODg5OTk6Ojo7PDw9PT0+PT4+Pj4+Pj4+Pj4+Pj4+Pj4/Pz8/Pz8/P0BAQEBAQUFBQUFBQUFBQUJCQkJCQkJCQkJCQkJCQkJCQkJCQUFCQkJCQkNDQ0NDQ0NDQ0NDQkJCQkJCQkJBQUBAQEBAQEBAQEBAQEBAQUFBQUFCQkJDREZQbYiKjZCSk5OUlJSVlZWVlZaVlZWVlZSUk5OTlJSWlpWWlpeWl5aXlpeWlpaVlZWUk5GPjYuJh4WCem1URj8+PT08PDs7Ojo6Ojk5OTk5ODg4ODc4OTg5OTk5OTk5OTk5OTg3ODg4ODg3Nzc3Nzc3NzY2NjY2NjY2Njc3Nzc4ODg4OTk5Ojo6Ozw8PT09Pj0+Pj4/Pz8/Pz8/Pz8/Pz8/Pz8/QEBAQEBBQUFBQUFCQkJCQkJCQkNDQ0NDQ0NDQ0NDQ0NDQ0NDQ0NCQkJCQkJCQ0NCQkJCQkJCQkJCQkNDQ0NDQkJCQkJCQUFAQEBAQEBAQEBAQEBAQEBBQUJDREZHR1J7iIyOkZKTlJSUlJSVlZWVlJSUlJSUlJKTlJSVlZWVlZaWl5aXlpaWlpaVlZSTko+NioiGhIB0YU1JQD49PDw7Ozo6Ojo5OTk5ODg4ODg4Nzc3ODg4ODg4ODg4ODk4ODg3Nzg4ODg4Nzc3ODc2NjY2NTU1NjY2NjY3Nzc3Nzg4ODk5OTo6Ozs7PD09PT4+Pj4+Pz8/Pz8/Pz8/Pz8/P0BAQEBBQUFBQUFCQkJCQ0NDQ0RERERERERERERERERERERERERERENDQ0NDQ0NCQkJCQkJCQkJCQkJCQkJCQkNDQ0NDQkJCQUJBQUFAQEBAQEBAQEBAQEBBQkNDQ0NEREVJXYOKjZCRkpOTlJSUlZSUlJSUlJSUlJOSk5SUlZWVlpaWlpaWlpaWlpaVlZSTkI6MiYaEf3JYSEA+Rko+PDs7Ojo5OTk5ODg4ODg3Nzc3Nzc3Nzc3ODg4ODg4ODg4ODg3Nzg4ODg4ODg3ODc2NjY1NTU1NTU1NjY2NjY3Nzc3ODg5OTk6Ojs7Ozw9PT0+PT4+Pj8/Pz8/Pz8/Pz8/QEBAQEFBQUFCQkJCQ0NERERERUVFRUZGRkZGRkdGRkZGRkZGRkVFRUVERERERENDQ0JCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkFBQUFAQEA/QEBAQEFCQkJCQkJCQ0NERU10h4uOkJGSk5OTk5OTk5SUlJSUlJSSkpOUlJSVlpaWlpaWlpaWlZWUlJORj42LiIaBdFhJPz4+PTxASUE6Ojk5OTg4ODg4Nzc3Nzc3NzY2NjY3Nzc3Nzc3Nzc3Nzc3Nzc4ODg4ODg4ODc3NjY2NTU1NTU1NTU2NjY2NjY3Nzc4ODk5Ojo7Ozw8PT4+Pz8/Pz8/QEBAPz8/Pz9AQEBAQUFBQUJCQ0NDRERERUVGRkdNXl9gbGxiY2JjYWJgXldLSEhHR0ZGRkVFRURERENDQ0NDQkJCQkJCQkJDQ0NCQkJCQkJCQkJCQkFCQUFBQUFAQEBAQUFBQUFBQUFCQkJDQ0RHXIGIi4+QkZKRkZKTk5OTk5OTk5KSkZGTk5SVlZWVlZWVlZWVlZWUk5ORj4yKh4R7Y0lAPj09PDw7OztIQzk4ODg4Nzc3Nzc2NjY2NjY2NjY2ODY3Nzc3Njc2NjY2NjY3Nzc4ODg4Nzc2NjY1NTU1NTU1NTU1NTU1NjY2Njc3ODg5Ojo7PDw9PT09Pj4+Pj4+Pz8/QEBAQEBAQEBBQUFBQUJDQ0NEREVFRkdJYWFheoKMk5aWlZaWmJWSiIJ/fGNiVklISEdGRkVFRERDQ0NDQ0NCQkJCQkJCQ0NDQ0NCQkJCQkJBQUFBQUFBQUFBQEBBQUFBQUFBQUFBQUFCQkNDRExxhYiLjo6Oj5CRkZGQkZGRkZGRkI+QkpOTlJSUlJWVlZWVlJSUk5KQjoyJhoFvTUI+PT08PDs7Ojo5OUZCODc3NzY2NjY2NTU1NTU1NTU1NTU2NjY2NjY2NjY1NTU2NjY2Nzc3NzY2NTU1NTU1NDQ0NDQ0NDU1NTU1NTY3Nzg4ODk5Ojo7Ozw8PT0+Pj4+Pj4/Pz8/Pz9AQEBAQUFBQkJDQ0RERUVGR1RicIWRk5eXlpeXmZiYmZqZmJiZmZqUiXRhX1FJSEdGRUVFRENDQ0NCQkJCQkJCQkJCQkJCQkJCQkFBQUFAQEBAQEBAQEFAQEBAQEBAQEBAQEFBQUFCQkNFWX6Eh4mLjI2NjY2NjY2NjY2NjY2MjY+QkZKSk5OTk5SUk5OTkpGPjYqIhHthSj8+PTw7Ozs6Ojk5ODg4REE3NjY1NTU1NTQ0NDQ0NDQ0NDQ0NTU1NTU1NTU0NDQ1NTQ1NTU1NTU1NDQ0NDQ0NDQ0NDQ0NDQ0NTU1NTY2NjY2Nzg4OTk6Ojs7PD09Pj4+Pj4+Pj8/Pz8/QEBAQEFBQUJDQ0RERUZGVmN4jJSWl5iYl5iZmZmZmZmZmZmZmZubmpqYkHxjXUlIR0ZFRURDQ0NCQkJCQkJCQkJCQkJCQkJBQUFBQUFAQD8/Pz8/QEA/QEA/Pz8/Pz8/P0BAQEBBQUFCQkxvfYKFhoeGhIODg4ODhIWGh4eHiIiJioyNjpCRkZKSkpKSkZCNi4mHg3VRRD8+PTw7Ojo6OTk4ODc3NjZDPzY1NTQ0NDQ0NDQ0NDQ0NDQ0MzQ0NDQ0NDMzMzM0NDMzMzQ0NDMzMzMzMzM0NDMzMzMzNDQ0NDQ1NDQ0NTU1NjY3ODg5OTo6Ozw9PT0+Pj4+Pj4+Pz8/P0BAQEFBQUJCQ0NERUZHXmqOlJWVlpeYmJiZmZmZmZmZmZmZmZqampmampqXj3NjVEhHRkVERENDQkJBQUFBQUFCQkFBQUFBQUFBQEBAPz8/Pj4/Pz8/Pz4+Pj8+Pj4+Pj4/P0BAQEBBQUFGYWVsZGJeVFVTU1RVVVVVVVZhaG93fIGEhoiJioyOjo+Pj4+MioiGgm5LQT4+PTw8Ozk5OTg4Nzc2NjY1NUI7NzQ0NDQzMzMzMzMzMjIyMjIzMzMzMzMzMjIyMzIyMjIzMjIyMjIyMzMzMjIzMzMzMzQ0NDQzMzQ0NDQ0NTU2Njc3ODk5Ojo7PD09Pj4+Pj4+Pj4/Pz9AQEBBQUFCQkNEREZHXnCOlJaWlpeXmJeYmJmZmZmZmZmZmZqampqampqamZiVgmNeSEdGRURDQ0JCQUFBQUFBQUFBQUFBQUBAQEA/Pz8+Pj4+Pj4+Pj4+PT09Pj4+Pj4+Pj4/Pz8/QEBAQVNNQ0JCQ0NDQ0NFRENFRkZGRUVGSU9RVFZkdX2ChomKioqIh4eEgGlJPz49PDw7Ozo5ODg3NzY2NjU1NTQ0QjY4MzMyMjIyMjIyMTExMTEyMjIyMjIyMTExMjEyMTEyMTExMTExMjIyMTIyMjIyMzMzMzMzMzMzMzQ0NDQ1NTY2Nzc4OTk6Ozw9PT0+Pj4+Pj4+Pz8/QEBAQUFCQkJDREVGYXORlZWWl5iYmJiYl5eYmJmZmZmZmZmampqampqampmZmJeJYVtHRkVEQ0NCQkFBQEBAQEFBQUFBQUFAQEA/Pz4+Pj4+Pj49PT09PT09PT09Pz49PT4+Pj4+Pz8/P0BAQEFBQUJCQkJCRENDRUVFREREREREREREREdUVVtwe4GDgYKAfWZHPj09PDs7Ojo5OTg3Nzc2NTU0NDMzMzVCMzY0MjIyMTExMTEwMDAwMDExMTExMTAwMTEwMDAwMDAwMDAwMDAwMDExMTIyMjIzMzMzMzMzMzMzMzM0NDQ1NTY3ODg5Ojo8PT09PT4+Pj4+Pj4/P0BAQEFBQkJDQ0RFXHWSlZWVlpeYmJiXl5eYmJiZmZqampqampqampqampqZmJiXlYpgXUdGRERDQkJBQUFAQEBAQEBAQEBAQD8/Pz4+Pj4+Pj09PT09PTw8PD09PT09Pjw9PT09PT4+Pj8/P0BAQEFBQUFCQkNDQkRFRUNDQ0NDQ0NDQ0NCQkJCQ05SZ3R0dWNGPT08PDs7Ojo5ODg3NzY2NTQ0MzMzMzIyOUAyNjQxMTExMjIzMzQ1NTQwMDAwMDAvMDAwMC8wLy8vLy8vLy8vMDAwMDExMTEyMjMzMzMzMzMzMzMzMzM0NDU2Njc4OTk6Oz0/Pj09PT09Pj4+Pj8/QEBBQUJCQ0RETmuOlJSVlpeXl5iYmJeYmJiZmZmampqam5qbmpqampqZmZiXlpWUil5aRkVEQ0JBQUFAQEBAQEBAQEBAQD8/Pj4+Pj4+PT09PTw8PDw8PDw9PDw8PDw+PDw8PD09PT4+Pj8/QEBBQUFBQUFCQ0JDRERCQkJDQ0NCQkJCQUFBQUBBQD9ESFZHPTw8Ozs6Ojk5ODg3NzY2NTQ0MzMyMjMzMzVIS0pIRzMzMzIxMC8vLzozNTU0MzMyMTEwMC8vLy4uLi4uLi4uLy8vMDAwMDExMTIyMjMzMjIyMzIyMjMzMzQ1NTY3ODg5OjpKTEU8PD09PT0+Pj4/P0BAQUFCQkNERWKGk5OUlZaXl5eXl5iYmJiZmZmam5ubm5ubm5uampqamZiYl5eXlpWEYkpFRENDQkFBQUFAQEBAQD8/Pz8/Pz8+Pj4+PT09PTw8PDw8Ozs8PDw8Ozs7Oz07Ozs8PD09PT4+Pz9AQUJCQ0NDQ0NDRERDQkJCQ0JCQkJCQkFBQEBBQD49PT0+PDw7Ozo6OTk5ODg3NzY2NTU0MzMzNDQ0NDNNVFhWV0kwMDAvLy4uLi0uLi4uLi4uLi4uLi8vLy8uLi0tLS0tLS0uLy8vLzAwMDExMTIyMjIyMjIyMjIyMzM0NDU2Nzc4OTk6Q0dCPDw9PT09Pj4+Pz8/QEBBQkJDRFx7kZOTlJSWl5eXl5eXmJiZmZqampubnJycnJubm5qamZmYmJeXl5eVkmRhRkRDQkFAQEBAPz8/Pz8/Pz8/Pz4+Pj4+PT09PT08PDw8Ozs7PDs7Ozo6Ojo6Ozw7Ozw8PT4/P0BBQkNDQkFBQUJCQEFCQkJDQ0pERENCQkJBQEBBQD49PTw8Ozs7Ojo6OTk4ODg4NzY2NTU1NTQzMzIyMzIyRTc7R0k3MC8vLy4uLi0tLS0tLS0tLS0uLS0uLS0tLS0tLS0sLCwtLS0uLi8wMDAwMDExMTExMTEyMjIyMjIzNDQ1NjY3ODg5OUBGQjs8PD09PT0+Pj4/P0BAQUJCQ0VhjZOTlJWVlZaWlpeXmJiZmZqam5ucnJycnJycm5uampmYmJeXl5eYlZaEZEZEQ0JBQEA/Pz8/Pj4+Pj4+Pj4+Pj4+PT09PTw8PDw8Ozs7Ozs7Ojo6Ojk5OkQ9PDw8PD09PT0+P0BAQUFBQUFBQkBAQUFBQkJCQkNCQkFBQUFCQT8+PTw8Ozs7Ojo5OTk4ODg3Nzc2NjY2NTMzMjIxMjIyMjExMTs4Ny8vLy4uLi0tLCwtLS0tLSwtLS0tLSwsLC0tLCwsLCwtLSwtLS4vLzAwMDAwMDAxMTExMTExMTIyMzM0NTY2Nzg4OTk9REE7Ozw8PT09Pj4+Pz9AQEFBQ0RLc5CSlJWWlpaWlpaXl5iYmZqam5ucnJ2dnZ2cnJubm5qZmZiYl5eYmJmXjmRHRENCQUBAPz8/Pj4+Pj4+Pj49PT09PT09PT08PDw7Ozs7Ozo6Ojo6OTk6Oz5kPzs8Ojs8PT0+P0FGSUtMTk9QUVJRUFBOTUxJR0NCQkJCQkFBQT8/Pz49PDs8PDo6OTg4ODg3Nzc3NzY1NDMzMjIxMTExMTIxMTA2OjUvLy8uLi0tLSwsLCwsLCwsLSwsLCwrKysrLCwrKyssLCwsLS0uLi4vLy8vLy8wMDAwMDAwMTExMjMzNDU2Njc4OTk6O0E/PDw8PT0+Pj4+Pj4/P0BBQUNEWXuRkpOUlZWWlpaWl5eYmZmam5ycnZ2dnZ2dnZycm5uamZmYmJeXl5eYlpJiTkVDQkFAQD8/Pj4+PT49PT09PT08PDw8PDw8PDw8Ozs6Ojo6Ojk5OT06OzxCg2Y7OjtBSE1QVFZXWFhZWVpaWlpaWlpaWlpaWVlZWFdUUk5IQ0A/Pz49PD09Pz48Ojk5ODc3ODg3NjU1NDQzMjIxMTExMTExMTExNjw1MTAwMDAvLy4tLS4uLS0sLCssKysqKyorKysrKysrKysrKywtLS0tLS4uLi4vLy8vLzAwMDAxMTIzNDQ1Njc3ODg4ODlCQTo7Ozw8PT09Pj4/Pz9AQUFCQ12CkpKTk5SVlZWWlpeYmJmam5ucnJ2dnp6enZ2dnJubmpmZmJiXl5aWl5aVd19FQ0JBQUA/Pz4+PT09PT09PTw8PDw7Ozs7Ojo6Ojs7Ozo6Ojo6Ojo7OTo9TJt/TVBUVlZWV1hYWFlaWlpaWltbW1tbW1tbWlpaW1paWlpZWVdVUk1FPj49Pl6HVjw6ODg5ODc2NjU1NDQ0MzIyMTExMjEyMjIyMjZAMjEwMDAwLy8uLS4uLi4vLSsrLCsrKysrKyoqKioqKioqKysrLCwsLCwtLS0uLi4uLy8vLzAwMTEyMjM0NDU2Nzc3ODg4QkI6Ojs7PD09PT4+Pj8/QEBBQkNfh5GRkpOTlJWVlpaXmJmZmpucnJ2dnp6enp2dnJybm5qZmZiYl5aVlZaXlYRgRUNBQUA/Pz8+Pj49PT09PTw8PDw7Ozs6Ojo6Ojo6Ojo7Ozo6OTk5OTpETF+cgFVVVldXV1hYWVlaWltbW1tbXFxcW1tbW1tbW1tbW1taWllZWFhXVlRRR0VtmWM8Ojo6NzY2NjU1NDQzMzMzMjIyMjIyMTIyMjI4QDEwMTEwMDAwMTEzMjAuLi0rKyoqKysrKysrKioqKioqKioqKisrKywsLCwtLS0uLi4uLy8vLzAwMTIzNDQ1NTY2Nzc4ODo6OTo6Ozs9PTw9PT4+Pz9AQUFCX4qQkJGSk5SVlZaWl5iZmpucnJ2dnp6enp6enZycm5uamZmYmJeWlZWVlpSKYEVDTUxMS0pJSEZEQT89PTw8PDw8PDs6Ojo6Ojo6Ojk6Ojo6OTg6REtQUlJYn4BIVFdXWFhZWVpaWltbXFxcXFxcXFxcXFxcXFxcXFtbW1paWVlYWFdWU0tUbpxgPzs4Nzc3NTU1NDQ0NDQzMzMyMjIyMTIyMTEwOT4vLy4wMTIzMjEyMS4rKywsLCwsLCwrKysrKioqKioqKioqKioqKisrKyssLCwtLS0tLS4uLi8vMDEyNTY7P0FDPjc3ODg4OTk6Ojo7R0hHR0ZFRENAP0BBQl6HkJCRkpKUlJWWlpeYmZqbnJydnp6enp6enZ2cnJuampmZmJiXlpWVlZWTil5MTU9OTk5OTk5OTU1NTUtIRkM+PDs7Ozs6Ojk5OTo6Ojk5OkJJTlBRUlNRWqCAVlZXWFhZWVpaW1tcXFxcXF1dXV1dXV1dXFxcXFxcW1tbWlpZWFhXVlFRVHGdYFBKQTc2NjU1NTQ1NDQ0MzMzMzIxMTEyNTg4OEFFODg4ODc2NTUzNTY3OTk3Nzg2LykpKSkpKSkqKioqKioqKiopKSoqKiorKywsLCwsLC0tLS4uLzA8REVEQ0hJSUM2Nzg4ODg5OTo6OkhISElJSUlJQz9AQUJfiZCQkZKTk5SVlpaXmJmam5ycnZ6enp6enp2dnJubmpqZmZiXlpaVlJSUlI5gUE9PT09OTk5OTk5OTk5NTU1NTUtIREA7Ojo6Ojo5OTo/RkxNTk9QUVJTVVigf1pXWFhZWlpbW1xcXF1dXV1dXV1dXV1dXV1dXV1cXFxbW1taWVlYV1dWVVVznV5SUU9MRDk1NDQ0NDQ0NDMyMjU3Nzc4NzMwMDBDSDAvLy4uLi4tLS0sKysrKysqKioqKSkpKSkpKSkpKSkpKSkpKSkpKSkqKisqKysrLCwsLC0uLy8wPkZFQz1APz46Njc3ODk5OTk6Ojo8PD0+P0FDREA/QEFCX4yQkZKSk5OUlZaWl5iZmpucnZ2enp6enp6dnJybmpqZmZiYl5aWlZSTk5KLYFBPT09PT09OTk5OTk5OTk5OTU1NTUxMSkdDPDk6O0FHSkxNTk9QUVJTVFZboX9fWFlZWlpbW1xcXV1dXV5eXl5eXl5eXl1dXV1dXVxcXFtbWlpZWFhXVlVTdJ5bUlFPTk5NRzw0NDQ0NTc3NzczMTAwMDAwMDAwRU8wLy8uLi4tLS0sLCsrKysqKioqKikpKSkpKSgpKSkoKCgoKCkpKSkpKSkpKSoqKisrLC0tLi4vLzE0MzIyMzM0NTU2Njc3ODg4OTk5OTo6Ozs8PD0+P0BAQl2JkJGRkpOTk5SVlpeYmZqbnJ2enp6enp6dnZybm5qamZmYmJeWlZSUk5ORhl9QUE9PT09PT09OTk9PTk5OTk5OTU1NTExLS0pJSUlJSktMTU9QUVJTVFVWXKJ+ZFlZWlpbW1xcXV1eXl5eXl5fXl5eXl5eXl5dXV1dXFxbW1taWVlYV1ZVUnaeWVBQT05NTUxLRz43ODYzMjIxMTAwMDAwMDAwMEZaMC8vLi4uLS0tLCwrKysrKyoqKiopKSkpKSgoKCkpKCgoKCgoKCgoKCgoKCkpKioqKyssLC0tLi4vMDAxMjIzNDQ1NTY2Nzc4OTk5OTk5Ojo7Ozw9PT4/QEJbhY6PkJGSk5OUlZaXmJmam5ydnZ6enp6dnZybm5uamZmYmJeWlpWUk5OTkYRgUFBQUFBPT09PT09PT09PT05OTk5NTU1MTEtLSkpKSktMTU5PUFFSU1RVV12ifWVZWlpbW1xdXV1eXl9fX19fX19fX19fXl5eXl1dXV1cXFtbWllZWFdWVlR4nlhRUVBOTU1MS0pJNDMzMzIyMTEwMDAvLy8vLzBFYjAvLy4uLi0tLCwsKysrKysqKiopKSkpKSgoKCgoKCgoJycnJycnJycnJycoKCkpKioqKyssLS0uLzAwMTIyMzQ0NTU2Njc3Nzk5OTg5OTk6Ojs8PD0+P0FDWnqPj5CQkZKTk5SVl5eZmpucnJ2dnZ6dnZycm5uampmZmJeXlpaUlJOTkpB/XVBQUFBQUFBQT09PT09PT09PTk5OTk5NTUxMS0tLS0tMTE1PUFFSU1RVVldeo31nWlpbXFxdXV5eX19fX2BgYF9fX19fX19eXl5dXV1dXFxbW1paWVhXVlZWep9aVVFQT05NTEtKSTQzMzMyMjExMDAwLy8vLy8wQWoxLy8uLi4tLS0sLCsrKysrKioqKSkpKSgoKCgoKCcnJycnJiYmJiYmJiYmJycoKCkpKSorLCwtLi8vMDExMjMzNDQ1NTY2Nzc4OTk4ODk5Ojo7Ozw9PT5AQVd4jo6PkJGRkpOUlZaXmZmbm5ydnZ2dnZycm5uampmZmJiXlpaVlJOTkpGOdVFQUFBQUFBQUFBPT09PT09PT09PT05OTU1NTExMS0tMTE1OT1BRUlNUVVdYYKN8Z1tbXFxdXV5eX19fYGBgYGBgYGBgX19fX19eXl1dXV1cXFtbWllYWFdWVnufWlBRUE9OTUxLSkgzMzMzMjIxMDAwMC8vLy8vMEFvMS8vLi4uLS0tLCwrKysrKyoqKSkpKSgoKCgoJycnJyYmJiYlJSUlJSUlJSYmJygoKSkqKyssLS4vLzAxMTIzMzQ0NTU2Njc3ODk5ODg4OTk6Ojs8PD0+P0BDYouNjo+QkZKTlJSWl5iZmpucnJydnJycm5uampmZmJiXl5aVlJOTkpKQjWNLUFBQUFBQUFBQUE9QUE9PT09PT09PTk5OTk1MTExMTE1OT1BRUlNUVVZXWGGkfGlbW1xdXV5eX19gYGBgYWFgYF1gYGBfX19fXl5eXV1dXFxbW1paWVhXVlZ9n2JRUVBPT01MS0pIMzMzMjIxMTAwMC8vLy8vLzA/bTEvLy4uLi0tLCwsLCsqKysqKikpKSkoKCgoJycnJiYmJSUlJSQkJCQlJSUlJicnKCgpKiorLC0uLy8wMTEyMzM0NDU1NTY2Nzg5OTg4ODk5OTo7Ozw9Pj9AQVuDjY6PkJCRkpOUlZaYmZmam5ucnJybm5qampmZmJiXl5aVlJSTkpKRj4RdUFBQUFBQUFBQUFBQUFBQUFBQT09PT09OTk5OTU1MTU1NTk9QUVJTVFVWWFljpHtrXFxdXV5eXl9gYGFhYWFhYWFfYWBgYGBfX19eXl5dXV1cXFtbWllYV1dXfp9mVFFQT09OTUtLSTMzMjIyMTEwMC8vLy8vLy8wPG40Ly8uLi4uLS0tLCwrKisqKiopKSkpKCgoJycnJyYlJSQkJCQkIyMkJCQkJSYnJycoKSkqKywtLi4vMDExMjMzNDQ1NTU2NjY3OTk4ODg4OTk6Ojs8PT0+P0FUco2Oj5CQkZKTlJWWl5iZmpqbm5ubmpqZmZmYmJiXl5aVlZSTkpGRj41uV1BQUFBQUFBQUFBQUFBQT1BQUFBPT09PT05OTk1NTU1NTk9QUVJRVFVWV1hZZKR6a1xcXV5eX19fYGBhYWFhYWFhYWFhYWBgYF9fXl5eXl1dXFxbW1pZWVhXV3+gZ1RRUE9OTk1MS0kzMzIyMTEwMDAvLy8vLy8vLztuMi8vLi4uLi0tLSwsKyoqKiopKSkpKCgoKCcmJygpKCcmJSQjIyMjIyMkJCUmJicnKCgpKissLS4uLzAxMTIzMzQ0NTU1NjY2Nzk5ODc4ODk5Ojo7PDw9Pj9AQV6JjY+PkJCRkpOUlZaXmJmZmpqampmZmZiYmJeXlpaVlZSTkpGRkI6GXlFQUFBQUFBQUFBQUFBQUE5QUFBQUFBPT09PT05OTU1NTk5PUFFSU1RVVldZWmalemtcXV1eX19fYGBhYWJiYmJiYmJiYmFhYGBgX19eXl5dXV1cXFtaWllYV1eBoWhUUlBOT05NTEtJMzIyMjEwMDAvLy8vLy8uLy85ZDAvLy4uLi4tLS0sLCsrKiopKSk5MCgoKCcnJiY9PjoyKiYkJCMjIyMjIyQkJSYmJygoKSorLC0uLy8wMTIyMzQ0NDU1NTY2Njc4Ozo3ODg5OTo6Ozs8PT0+P0FZe42Njo+QkZKTlJWVlpeXmJmZmZmYmJiYl5eWlpaVlJSTkpGRkI+NeFtRUVBQUVFQUFBQUVBQUFBQUFBQUFBQUE9PT09OTk5OTk5OT1BSU1RVVldYWVpnpHprXV1eXl9fYGBhYWJiYmJiYmJiYmJiYWFgYF9fX15eXl1dXVxbW1pZWFhXgqBsVFJRUE9OTUxLSTMyMjExMDAvLy8uLjc9Li8vO2wwLy8uLi4uLS0sLCwrKyoqKSkpLi0oKCcnJiUlQkdGRURBPDUzKyQjJCQjJSUlJiYnKCkqKywtLi80MjEyMjM0NDQ2NjU1NjY3ODk4Nzg4ODk6Ojs7PDw9PkBAQ2aJjY6Pj5CQkZKTlJWWl5eXl5eXl5eXl5aWlZWVlJOTkpGQj4+NhFpRUVFRUVFRUVBQUVFQUFBQUFBQUFBQUFBQT09PT05OTk5OT1BRUlNUVVZXWFlaaKR5bF1dXl9fYGBhYWJiYmJiY2NjY2NiYmFhYGBgX19eXl5eXV1cW1taWllYWIOfbVRSUVBPTk1MS0kzMjExMDAvLy4uLi4uLi4vL0VvMS8vLi4uLi4tLSwsKyoqKikpKCgoKCgnJyYlJUJHR0ZFREE+QUA+OzYlJCwlKDE5OCcpKissLS4vMDAxMjMzNDQ0Njc1NTY2Njg3Nzc3ODg5OTo7Ozw8PT0+P0JUeY2Oj4+PkJGSk5SUlZWWlpaWlpaWlpWVlZSUlJOSkpGQj46OjXVTUVFRUVFRUVFRUVFRUFBRUVBQUFBQUFBQUFBQT09OTk5PT09QUVJTVVVWV1hZWmiidl5aXV1eYGBhYWFiY2NjY2NjY2NjYmJiYWFgYF9fX15eXl1dXFxbW1pZWFiDn21VU1FQUE9OTUtKMzExMTAwLy8uLi4uLi4uLzVCcDEvLy4uLi4tLS0sLCsqKikpKCgoKCgoJycmJSVDR0dGRURBPkFAPz85JSQsN0VGR0EnKSorLC0uLzAwMTIzMzQ0NTU3NzY2NjY4ODc3Nzg4OTk6Ojs8PDw9PT9AQVqEjo6Ojo+QkZKSk5SUlZWVlZWVlZSUlJSTk5KSkZCQj46NjIJaTVFRUVFRUVFRUVFRUVBQUVFQUFBQUFBQUFBQUFBPT09PT09PUVJSVFVWV1hZWltooXVVV1taXmBhYWFiYmNjY2NjY2NjY2NiYmFhYGBfX19fXl5eXV1cW1taWVlZhZ9sVVNSUVBPTk1MSjIxMTEwLy8uLi4uLi4uLi5ANm4wLy4uLi4uLi0tLCwrKiopKSgoKCgoJycnJiUlREhHRkVEQj9BQEBANyUlJDhGRkdBJygqKywtLi8vMDEyMjM0NDQ1NTc3NjY2ODg3Nzc4ODk5Ojo7Ozw8PD09Pj9MZIiNjY6Pj5CRkZKTk5OTlJOTk5OTk5KSkpKRkJCPj46NjIZgVFFRUVFRUVFRUVFRUVFQUVFRUFBQUFBQUFBQUFBQUE9PT09PUFFSU1RVVldYWVpbaaF0XlpbXV5gYWFiYmJjY2NjY2NjY2NjYmJhYWBgYF9fX15eXl1dXFxbWlpZWYafalRUU1FQT05NTEoyMTEwMC8vLi4tLS0tLS4uQDNtLy4uLi4uLi0tLSwrKyopKSgoJygnJycnJyUkJURIR0ZFREI/QkBAQDglJSQ4RUZHQSYoKSorLC0uLzAxMTIzMzQ0NDQ1Nzc3Nzg4Nzc3ODg4OTk6Ojs7PDw8PT0+PlJpioyNjo6PkJCRkZKSkpKSkpKSkpKRkZGQkI+Pjo2NjIlqWFFRUVFRUVFRUVFRUVFRUFFRUVBQUFBQUFBQUFBQUFBPT09PUFBRUlNUVVZXWFlaW2qhdGZcW19fYGFhYmJjY2NjY2NjY2NjY2JiYmFgYGBfX19eXl5dXVxcW1taWlqHnmpUVFNSUVBOTUxKMTAwMC8vLi4tLS0tLS0tLkA8bD4tLi4uLi4tLSwsKyopKSgoJyYnJycmJiYlJCRFSEhHRkVCQEJBQEA5JSQkOEVGR0ElJygpKissLS4vMDAxMjIzMzM0NDQ2Njc3Nzc3Nzc3ODk5OTo6Ojs7Ozw9PT4+VXaLjIyMjo6Pj5CQkJGRkZGRkJCQkI+Pj46OjY2Mi4lwWlBQUVFRUVFRUVFRUVFRUVBRUVFQUFBQUFBQUFBRUFBQT09QUFBQUVJTVFVWV1hZWltronNkXV9dW2BhYWJiY2NjY2NjY2NjY2NiYmFhYGBgX19fX15eXl1dXFxbW1paiZ9gUVNTUlFQT05MSzAwMDAvLi4tLS0tLS0tLS1EWFcyNy0tLS4uLS0sLCsqKSknJyYmJiYmJiYlJCMjRUhIR0ZFQ0BCQUBAOSUkIzhGRkdBJCYnKCkqKywtLi8vMDEyMjMzMzMzNDQ0NTU1NjY3Nzc4ODk5OTo6Ojs7PDw9PT1XeYqMjI2NjY2Oj4+Pj4+Pj4+Pj46Ojo2NjYyLi4pwWFBQUFBRUVBQUVFRUVBRUVFQUFFQUFBQUFBQUFBQUVBQUFBQUFBQUFFSU1RVVlhYWVpbbKJzYlxaXV9gYWJiYmNjY2NjY2NjY2NjYmJiYWFgYGBfX19eXl5dXVxcW1taWoqeYlBUVFJRUE9OTUsvLy8vLy4uLS0tLCwsLCwsLEpROi0tLS0tLS0tLCsrKikoJyYmJSYmJSUlJCQiI0VISEdGRUNBQkFAQTolIyM4RUZGPiMkJicoKSorLC0uLi8wMTIyMjIzMzMzMzQ0NTU1NjY3Nzg4ODk5Ojo6Ozs8PDw9PlVqiYyMjIyMjY2Ojo6Ojo6NjY2NjY2MjIyLiohxVUtPUFBQUFBQUFBQUVBQUFBQUFBRUFBQUFBQUFBQUFFQUFBQUFBQUFBSUlRUVldYWVlaW2yicmBcXV5cYGFhYmJiY2NjY2NjY2NjY2JiYmFhYGBgYF9fXl5eXV1dXFxbWlqLnlxSVVRTUlBPTk1MLy8vLy8vLi4tLSwsLCwsLEFQUTgrLCwsLS0tLCsrKikoKCclJSUlJSUkJCMjIiNFSUhHRkVDQUJBQUE5JSMiOEVGR0EhIyQlJicpKissLS4vMDExMjIyMjIyMjMzMzQ0NTU2NjY3Nzg4ODk5Ojo7Ozw8PD4+Ul+Di4uMjI2MjY2NjY2NjY2MjIyMi4uLioFlVktPT1BQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBRUFBQUFBQUFBRUlNUVVZXWFlaWlttonJdXF1dX2BhYmJiYmNjY2NjY2NjY2NiYmJhYWFgYGBfX19eXl5dXVxcW1tajJ5bUFRUU1JQUE9OTC8vLy8vLi4uLS0tLCwsLCs7UVpQLiw5RSwtLCwrKyopKCcmJiUlJCQkJCMjIiEiRUhIR0ZFQ0BCQUFBOiQkMjdFRkZAICEjJCUmKCkqKywtLi8wMTEyMjIyMjIyMjMzNTQ1NTU2Njc3Nzg4OTk6Ojs7PDw9Pj5JWXWFioyLi4yMjIyMjIyMjIuLi4qJh3daUk5PT09PUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUE9QUFBQUVJTVFVWV1hZWlpbbqJxXFtYXmBhYWFiYmJjY2NjY2NkY2NjY2JiYWFhYWBgX19fX15eXV1dXFxbW42eXFJVVFNSUVBPTkwwMC8vLy8uLi4tLSwsLCwsK0lZQi8sLCwsLCwsKysqKikoJyYlJSUlJCQjIyIhIkVISEdGRUNAQkFBQTkkIiA3RUVGQB4gIiMkJScoKSosLS4vMDExMTEyMjIyMjIyMzc0NDQ1NTY2Nzc3ODk5Ozo6Ozs8PD09QENRW3iFiYuLi4qLi4uKiouKioqFdVpYTU5OTk9PT09QUFBQT1BQUFBQUFBQT1BQUFBQUFBQUFBQUFBQUFBPUFBQUFFSU1RVVldYWVpaW2+icVpbVGBgYGFhYmJiY2NjY2NjZGNjZGNiYmJhYWFhYGBfX19eXl5dXVxcW1uPnVxSVlVUU1FQT05MMTAwLy8vLi4uLS0sLCwsLCs8W1RSMDAsLCwsLCsrKikoKCcmJSQlJCQjIyIiISJFSEhHRkVCP0JBQUE5IyIgN0VFRj8dHyAiIyQlJiopKywtLzAxMjIyMzMzMzMzMzM0NDQ0NTU2NjY3Nzg4OTk5Ojs7PDw9PUBCQkNUWXF+g4aHiYqKiYmIg3tuVlNKTU1NTk5OT09PT09PT09PUFBQUFBQUE9PUE9PT1BQUFBQUFBQUFBPT09QUFBRUlNUVVZXWFlaWltwonBZW1RgYGBhYWFiYmNjY2NjY2NjY2VkY2NiYmJhYWBgYF9fX15eXl1cXFtbj51YUlZVVFNSUVBPTTIxMDAvLy8uLi0tLSwsLCsrPFxDRzpBLSwsLCsrKiopKCgnJiUkJCQkIyIiISAiRUhIR0ZFQ0BCQUFAOSMhHzZERUU/HB0fICIjJCYyKSorLS4wMTEyMjIzMzMzMzMzMzMzNDU1NjY2Njc3ODg5OTo7Ozs8PD0/QUFDQ0BJVVhXXmhtampnX1hXVEpIS0xMTU1OTk5PT09PT09PT09PT09PT09PT09PT09PUFBQUFBQUFBQT09QUFBQUVJTVFVWV1hZWlpbcKFwWVtTYGBgYWFhYmJjY2NjY2NjY2RlZWRjY2NiYWFhYGBgX19eXl5dXVxcW5CcV1NWVVRUUlFQT00zMTEwMC8vLy4uLS0sLCwrKzxVOEM+OzYrKysrKioqKSgoJyUlJCQkIyMjISEgIUVISEdGRUNAQkFAQDgiIB40QkJDPhscHh8hIiQlJigpKiwtLzAxMjIyMjM0MzMzMzMzNDQ1NTU1NjY3Nzg4OTk6Ozs7PDw8P0FBQkNDQ0VFSUlHTUxJRUlJSkpLS0tMTE1NTk5OT09PT09PT09PT09PT09PTk9PT0xPT09PT09QUFBQUE9PT1BQUFFSU1RVU1dYWVpaW3Chb1haUl9gYGBhYWJiY2NjY2NjZGRlZ2dmZWVkYmFhYWBgYF9fXl5eXV1cXFyRnFZTV1VTVFJRUVBNMzEwMDAwLy8vLi0tLCwrKys7UjhCRTMsKysrKioqKikoJyYlJCMjIyMwQSEgHyFESEhHRkVDQEJBQD83IScpHiAhIyEbHB0fICEjJCUnKCorLC4vMDExMTIyMzMyMzIyMzM0NDU1NTY2Nzc3ODg5OTo7Ozs7Oz5AQUFCQ0RERUZIRkdGRkhISUlKSUpLS0xMTU1NTk5OT09PT09PT09PT09PT05OT09PTk5PT09PT09PT09PT09PUFBRUlNUVVZXWFlaWltxoW9YWk9fYGBgYWFiYmNjZGNkZGRlZmptaWhnZGNiYWFgYGBfX15eXl1dXFxckptUVFdWU1RTUlFQTjYxMDAwMDAvLzU1LSwsKysrOk42OzU1MysrKysqKikoJzBHJiUjIyMjKj4hICAhREhIR0ZFQ0BCQUA/NyImKSkqKyglHRsdHh8hIiMlJigpKisuLy8wMTExMTIzMjMyMjMzNDQ1NTU1NjY3Nzg4OTk5Ozs7Ozs+QEBAQUJCQ0RIRUVGRkZHSEhJSUlKS0tMTExNTU5OTk5OTk5OT05OTk5OTk5NTk5OTk1OTk5OTk5OTk5PTk5OT09PUFFSU1RWV1hZWVpbcaFuWFpPX2BgYGFhYWJiY2NjZGVlZ2pweoxyZ2VjYmFhYGBgX19eXl5dXVxcXJOaU1RXVlVUU1JRUE9CMTAxMTAwMC9ATC0sLCsrKzlLOTgsMzcrKysrKiopKCg1SSclJCQjIyIiISEgIURISEdGREI9PDguKCIiJCIhICAhHhwbHR4fISIjJSooKSorLS0uMDExMTExMjIzMjIyMzM0NDU1NTY2Nzg4ODk5OTo6Ozs7PD0+QEBBQkJDSkZERUVGRkZHSEhISUpKS0tLTExNTU5OTk5OTk5NTU1NTU1NTExNTU1MTU1NTU5OTk5OTk5OTk5OT1BRUlNUVVZXWFlaW3GhbVhZT19gYGFhYWFiYmNjY2RlZGdvftfXqodmZGNiYWBgX19eXl5dXV1cXFyUmlNUV1VUVFNSUVBPTDsxMTEwMDAvLy4tLCsrKys5Szc6MjU2KysrKyoqKSkoKCgmJSQkJCMiIiEhICJER0M4KCIjJSgrLTExLy4tLCsqKCcoKCgnJycnKCkrKistLi0sLS8wMTExMTExMjIyMjMzMzQ1NjY3Nzg5OTo6Ojs7Ozs7PDw9Pj5AQEFBQktFQ0RERUVGRkZHSEhJSUpKS0tMTExNTE1NTU1NTExMTExMTEtLTExMTExNTU1NTU5OTk5OTk1OTk9QUVJTVFVWV1hZWVpyoG1XWVBfX2BgYWFhYmJjY2RkZGZpcazi16iRZGVjYmFgX19eXl1dXVxcXFtblJlRVFZVVFRTUlFQT05MSEVBPTg0MS8uLSoqKysrOEsxNjUzNCoqKioqKSkoKSgmJiYlJCQjIyQiIygwOjg3MzQ1Njc3NzY1NDEwMDEyMjAvLi0sLS0tLi4vMDM0NDU0NDQ0NTU2ODk4ODc3Nzc3Nzc3ODk5Ojo6Ozo7Ozs7Ozs7Ozs8PD09Pj4/P0BLTUZCQ0FAREVGRkdHSElJSkpLS0tMTExMTExMTEtLS0tLS0tLS0tLS0xMTExNTU1NTU1NTk5OTk9PUFFSU1RVVldYWFlacqFsV1hRXl9fX2BgYGFhYmJjY2RlZ26U4dalj2NkYmBfXl5dXV1cXFxcXFtbW5WYUFRWVVRTUlFRUE9PTk5OTU1LSklHQjgxOjs7OT1ONTY1NDIuLi4tLCsrMzg2Njc4Ojw9PkBCQ0RERERCPzw7Ojk4OTk4ODc1NDM0NTQ0MzEwMC8vLy8wMDEyMzQ0NTY2NzY2Nzc3NjY2NjY3Nzc3ODg5OTo6Ozs7Ozs8PDw8Ozw8PDw9PT0+Pj5CU0ROQz89Pj5ERUZHR0hISUlKSktLS0tLS0tLS0tKSkpKSkpKSkpKS0tLS0xMTE1NTU5OT09PUFBRUVFSUlNUVVZXV1hZWnKga1hYUl5eXl9fX2BgYGFhYmJjZWNodsXHkW1jYmBfXl1dXFxcXFtbW1tbWlqTlFFTVVRTU1JSUlJRUVBQUE9PT05NTElHSUhJSEhJUUVFR0ZGSklJSUlISEhIR0dIR0dHR0ZGRkZGRkZGRUZFQj47Ojo6Ojk4NzY2Njc4NzY0MzMyMjIzMzMzNDQ0NTU2NjY3Nzc3Nzc3ODc3Nzg4ODg5Ojo7Ozw8PDw8PDw8PDw8PDw9PT0+Pj5CQldDQVI9Pj49PkRGRkdHSEhJSUlKSkpKSkpKSkpKSkpKSkpKSkpKS0tMTE1NTU5OT09PUFBRUVJSUlNTU1RUVVVWVldYWFlwnWlYV1NdXV5eX19fYGBhYWFiYmNkZGtxbmpkY2FfXl1cXFtbW1tbW1taWlpZb29TU1VUVFRTU1NTU1JSUlJSUVFQTk1OTU1MS0tLS1VJRklIR01NTExMTEtLS0tJR0dJSkpJSUlJSUlJSUlISEhIRkI+PDw8Ozo6OTk5OTk4NzY2NjU1NjY2Njc3Nzc3Nzg4ODg4OTk5OTk5OTk5OTk6Ozs8PD09PT09PT49PT09PT09PT09PT0+Rz9YQ0BHUT4+PT0/RkdISEhJSUlJSkpKSkpKSkpKSkpKSkpKS0tLTExMTU5OTk9QUFFRUVJSU1NTVFRVVVVWVlZXV1hYWFlZXHZZWVdVXF1dXl5fX19gYWFhYWFiYmFnaGJlYWFgXl1cW1taWlpaWlpaWVlZWE9OVlVWVlVVVVVVVFRUVFRUVFNTUVFRUFBPTk1NTU5YSkpHSUlPT09OTk5OTk1NS01NTExMTExMTExMTEtLS0tLSkpKSUdEQD09PT09PTw7Ojo6Ojo5OTk5OTk6OTk5Ojo6OTo6Ojo7Ojo7Ozs7Ozs7Ozw8PT4+Pj8/Pz8/Pz8+Pj4+Pj4+Pj4+SkA/V0VDQ01SPT09PUNISUlJSkpKSkpKSkpKSkpKSkpLS0tLTExMTU1OTk9QUFFRUlJTU1RUVFRVVVZWVldXV1hYWFhZWVlaWldOVltYV1xcXF1dXl5fX2BgYGBgYGFeYGBaXltdX11cW1paWVlZWVlZWVlZWVlNTFhVV1dXVlZWVlZWVlVVVlVVU1JUU1JRUVBQT09PWkxMSUlMUlFRUVBQUFBQT01QT09PT09PT05OTk5OTU1NTU1NTExMS0tJRUJAP0A/Pz49PTw9PDw8PDw7Ozs8PDw7Ojo7PTw8PDw9PT09Pj09PT0+Pj4/Pz8/Pz9AQEA/Pz8/QD9APz9ASUtAQlVEQkFBQ1c8PUNJSkpKSkpKSkpKSkpLS0tLSkpLTExMTU1OT09QUFFRUlNTVFRVVVZWVlZXV1dYWFhYWVlZWVpaWlpbW1tYSlZcW1ldXV1dXl5eXl9fX19fX1xcXGFfWl9eXF5dW1paWVlZWVpaWlpaWlpaV1ZaVlhXV1dXV1dXVVVVVVVUVFVWVVVUU1JSUVFRUVxPSkpLUFRTU1NTUlJSUVBRUVFRUVFRUVFRUFBQUFBPT09PT09PTk5OTk5NTElGQ0JCQEA/Pj4+Pj4+Pj4+Pj4+PT49PD0+Pj4+Pj4+Pz4+Pj8/Pz8/Pz9AQEBBQUFBQUBAQEFBQ0RGRlJEQ0NTREVEQkFQVUFJSktLS0tLS0tLS0tLS0tLS0tLS05OT09QUVFSU1NUVFVVVlZXV1dYWFhZWVlZWlpaWlpaW1tbW1xcXFxcXFhcXVxZXl5eXl5fX19fX19fX1xfX1pcVlFVWl1dXFtaWVlZWVpaWlpbW1tbW1pYXFdZWFhYWFhVVlhYWFhYWFhYV1ZWVlVUU1NTU1NeU09OT1RVVVVVVFRUU1JTVFNTU1NTU1NTUlJSUlJSUlJSUlFRUVFRUFBQUFBQT05NSkhEQkJBQUFBQUFAQEFBQUFAQEBAPz8/P0A/QEA/QEBAQEBBQUFBQUJCQkJCQkJCREVHSElJSFFIRkdERURAPz4+RVRNRUpLTExMTExMTExMTExMTExMTU1QUVJSU1RUVVVWVldXWFhZWVlaWlpaW1tbW1tcXFxcXFxdXV1dXV1dXl5cXl5eW19fX19fX19gYGBfX19eXV9dX1hVXl5dXFxbWlpaWlpbW1tcXFxcXFxbWV1YWVlZWVlZV1lZWlpaWVlZWFhYWFdWVlVUVFRUYFRST1FVVlZWVlZWU1RVVlVVVVVVVVVVVVVVVFRUVFNTU1NTU1NTU1NTU1NSUlJRUVFQUE9NS0lGREREQ0NDQ0NDQ0NCQkJCQUFBQUFBQUFCQkJCQ0NDQ0NDREVGR0lKSkpKSkpKSkhPTEtJRUZEOzw9PUBHTU1KSkxMTExMS0tLS01NTU1OTk9QVFRVVlZXV1hYWVlaWlpbW1tcXFxcXV1dXV1eXV5eXl5eXl5eXl5eX19fXV9fYF1gYGBgYGBgYGBgYGBgYF1dWl1dVF5eXV1cW1tbW1tbXFxcXV1dXF1cXFpdWlpaWlpaW1lYWFlaW1paWlpaWVlYWFdWVlZVVmBVVElMVFdXV1dXVFZXV1dXV1dXV1dXV1dWVlZWVlZWVlZVVVVVVVVVVFRUVFRUVFNTU1NSUlJSUlFQT01MS0lIRkVFRUVFRENDQ0JCQ0JERERDREVGR0lKS0xMTExMTEtLS0tLS0lMSElJRUNCPzs9P0A+SEtNTUhHS0tLTE5OTk1LT1BQUVFSU1dXWFhZWlpbW1tcXFxdXV1eXl5eXl5fX19fX19fX2BfYGBgYGBgYGBgYF5gYGJfYWFhYWFhYWFhYWBgYGBgYF1fXFleXl1dXVxcXFxcXV1dXl5eXl5eXl1bXltbW1tbW1tcXFxbWllZWVtbW1paWllYWFdXV1deV1hTPlRZWFhYVFdYWFhYWFhYWFhYWFhYWFhYWFhYWFdXV1dXV1dXV1ZXVlZWVlZVVVVUVFRUVFRUU1NTUlJSUlFRUE9PTk1MTExLS0tLS0tMTExMTU1NTU1NTU1NTU1NTExMTUtMSUlLS0lMTEE8PT4/QUxMS0tPTE1OTk9PT09OUFJTU1RVVVZaWltbXFxdXV1eXl5eX19fX2BgYGBgYGBhYWFhYWFhYWFhYWFhYWFhYWFfYWFjYWJiYmJiYmJiYmFhYGBgYGBdX1xdXl5eXV1dXV5eXl9fX19fX19fX19eXF9bXFxcXFxcXFxdXV1dXFtbXFxcW1taWlpZWVlZXllaWlVYWlpZVVhZWVpaWlpaWlpaWllaWllaWVlZWVlZWVlZWVhYWFhYWFhYWFhYWFdXV1ZWVlZWVlZWVVVVVFRUVFNTU1JSUVFRUFBPT09PTk5OTk5OTk5OTk5PTk5OTk5NTU1LS01OTk5LTU5ISEhIR0hNTU5MSUxOUFBPT1BSVFVVVldXWFlZXV1eXl5fX2BgYGBhYWFhYWFhYmJiYmJiYmJiYmNjYmJiYmJiYmJiY2JiYGJjZGFjY2NjY2NjY2JiYmFhYGFgXl5YXl9fXl5eXl9fYGBhYWFgYGBgYGBfX1xfXF1cXF1dXV5eXl5eXVpaXV1dXV1cXFtbW1tbWl9aW1tbW1pVVlpaW1tbW1xcXFxcXFtbW1tbW1pbW1taWlpaWlpaWlpaWlpaWllZWVlZWVhYWFhYWFhYWFdXV1dXVlZWVlVVVFRUU1NTUlJSUVFRUFBQUFBQT09PUE9PT09OTk5LTE5PUE9PT0xMTU1NTU1NTU1NTk9NTVFSVVZWV1hYWVlaW1tcXF9gYGBhYWJiYmJiY2NjY2NjY2NkZGRkZGNkZGRkZGRkZGNjY2NjY2NjY2FkZGRhZGRkZGRkZGNjYmJiYmFhYWFcWl5fX15eX2BgYWFhYmJiYWFhYWFhYGBdXV1dXV1dXl5fX19eWlpVXFxcXFxeXl1dXFxbXFtfXF1cXFVXW1xcXFxdXV1dXV1dXV1cXFxcXFxcXFxcXFxcXFxcXFxcW1tbW1tbW1tbWlpaWlpaWlpZWlpaWVlZWVlYWFhYV1dXVlZWVVVVVFRUVFRTU1JSUlJSUVJRUVFQUE9MTlBQUFBQUVFRUVFRUlJSU1NUVFVWV1ZYWFlZWltbXFxdXV1eXl9iYmNjY2NkZGRkZGRkZGRlZWVlZWVlZWVlZWVlZWVlZWVlZWVkZGVkZGRiZWRkYmVlZWRkZGRkY2NjY2NiYmFjXltbXVxdXl9gYWJiYmJiYmJiYmJhYWFhXlxeXl5eXl5fYGBcXV9fXV9fX19fXl1dXl5dXF1dXV1eWlpdXV1dXV5eXl5fXl5eXV1eXl5eXV5eXl1dXV1dXV1dXV1dXV1cXFxcXFxcXFxcXFxcXFtbW1tbW1tbW1taWlpaWVlZWVlZWFhYV1dXV1ZWVlZVVVVVVVVVVFRUU1NOTlNUVFRUVFRUVVVVVVZWV1dYWFlZWlpaW1xcXV1eXl9fX2BgYWFhZGRlZWVlZWVmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZlZWVlY2VlZWNlZWVlZWVlZGRkY2NjY2JiYl9XWllYXF1fYGFiY2NjY2NjY2NjYmJiYWBbXl5eXFpeYGBcYGFhYF5gYGBgYGBgXV9eXl1dXVtXW15eXl1dXl5fX19fX19fX19fXl9fXl9fXl9eXl5eXl5eXl5eXl5eXl5eXl5eXV1dXV1dXV1dXV1dXF1dXFxcXFxcXFtbW1tbW1taWlpaWlpZWVlYWFhYV1hYWFdXV1dXVVhYWFhYWFhYWVlZWVpaWltbW1xcXV1dXl9fYGBhYWFhYmJiY2NjZGZmZmdnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dmZmZmZmRlZmVkZmZmZmZmZWVlZGRkY2NgX2JgVF9dWVVdX2FiY2RkZGRkZGRkY2NjY2JhW15dWVRaW2BdYWJiYmJfYGFhYWFhXl9fX19dWlpYXV1fXl5eXl9fYGBgYGBgYGBgYGBgYGBgYGBfX19fX19fX19fX19fX19fX19fX19fX19fXl9fX15eXl5eXl5eXl5eXl5dXV1dXV1dXFxcXFxcW1xbW1tbW1tbW1tbW1paWlpbW1tbW1tcXFxcXF1dXV5eXl5fX2BgYGFiYmJjY2NjZGRkZWVlZWZoaGhoaGhoaGloaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoZ2dnZ2dnZ2JeZGVjYWZnZ2dmZmZlZWVkZGRkXmRjXFZjYF5dWF1iZGRlZWVlZWVlZGRjY2NiWldcVlZdX1pdY2NiYmJiYmFgYGBgYF1dWldWWFxdVF5cX19eXl5fXmBhYWFhYWFhYWFhYWFhYWFhYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBgX19fX19fX19fX19fX19fX19fX15eXl5eXl5eXl5eXl5eXV1dXV1dXV1dXl5eXl9fX19fX2BgYGBgYWFhYmJjY2NkZGRkZWVlZmZmZmZnZ2dnaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWhpaWlpaWlpaWlpaGlpaWhoaGZhXV1iYlxfZ2dnZ2ZlZWVlZWVlZWBiYVpZYmBfYF9jXmVmZmZmZmVkY2NjY2NjYl5QTVdcXmBfY2NjY2NjY2NjY2NjY2JZVVtbVFZZWU9aW15dWldXWFpbYGJiYmJiYmJiYmJiYWJiYmFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWBgYGFhYWFhYWFhYWFhYGBgYGBgYGBgYGBgYGBgYGBgYGBgYGBfYGBgYGBhYWFhYWFiYmJiYmNjY2NkZGRlZWVmZmZmZ2dnZ2hoaGhoaGlpaWpqamtra2pra2tqamtra2pqampqampqampqampqampqamlpaWlpaWppaGVeXFNVZWdnZ2ZkY2RgX19eXl1dXV1aWF9eYGNkYF1lZ2dnZmZhXl5fY2doYGBbUlJaWVxhY2NkY2NkY2NjY2NjY2JdY15hXVhUUU9ET1NVWV5hYmJgXVxgYmNjY2NjY2NiY2NiYmJiYmJiYmNiYmJiYmJiYmJiYmJiY2JiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJjY2NjY2RkZGRkZWVlZWVmZmZnZ2dnaGhoaGhoaWlpaWlqampqampra2tra2tra2tra2tra2tra2tra2tra2tra2tra2tnZ2VmZWhpampqampjZVhQUVdmZmVmZmVfY2NfY2RkY2NiXl9ZV11gYWFhY2NjY2JhXV5hYmNjYmplVVJSUmFjY2RkZGRkZGRkZGRkZGNeY2FhYF1XR0xEP0FHXGFiYmJhYmNhX2FkZGRkZGRjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NkZGRkZGRkZGRkZGVlZWVlZWVlZmZmZmZmZ2dnZ2hoaGlpaWlpaWpqampqampra2tra2trbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGtra2tqZGddZGZpZmpra2pqY1tjV1lmZGNiYmFfYWBiZGJhYmNnZ2dnZ2VfXGBkZWVmZ2hmZmdnZ2ZkY2NjY2NfXVxcY2RkZGRkZGRkZGVkZWJfZGNeYF1RPkBJPj07OjlOW11kZGVlZWZmZWVlZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGVkZGRkZGRlZWVlZWVlZWVlZWVlZWVlZWVlZmVmZmZmZmZmZ2dnZ2doaGhoaGhpaWlpaWpqampra2tra2tra2trbGxsbGxsbG1tbW1tbW1tbW1tbW1tbW1tbGxsbW1tbGxsbGxsbGRgQkJdaGtoaGloXWFlZWZnZmJgYWBcXmJmaGhpZmJnampqaWloaGhpYmRlZmhpaWloaGloaGhoZ2dmYmFkW11kZGRkZWVlZWVlZWFgZWRhXltMPUdOQD9BPTg4OD1WZWVlZmZmZmVlZWVlZWVlZWVlZWVlZGRlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWZlZWVmZmVmZmZmZmZmZmZmZmZmZmZmZ2dmZ2dnZ2dnZ2doaGhoaGhoaGlpaWlpampqampqamtra2tra2xsbGxsbGxsbG1tbW1tbW1ubm5ubm5ubm5tbW1tbW1tbW1tbW1tbW1tbW1sbGxrZklBSF5kZmdfXWdmZmpmaWlnZ2dkaGpra2tra2tqa2tra2pqamloaGZcZGVoaWlpaWlpaGhoaGhoaGRkYmRYX2RkZGVlZmVlZWBhZWVkYVhKQU5SQT9FRj07OThGYWNlZmZmZmZmZmZmZmZmZmVmZWVlZWVlZmVlZWVmZmZmZmZmZmZmZmZmZWZmZmZmZmZmZmZmZmZnZ2dnZmdnZ2dnZ2dnZ2dnZ2dnZ2dnaGhoaGhoZ2hoaGlpaWlpaWlqampqampra2tra2trbGxsbGxsbGxtbW1tbW1tbW1tbm5ubm5ubm5ubm5ubm5ubm5ubm5ubm5ubm1tbW1tbW1tbW1tbWxhRUhia2dlZGRlaGlramZpaWlpamtra2xra2psbGtra2tra2tra2poY1xlampqamlpaWlpaWhoaGhhZGBjZGtjZGRlZWVlYV5jZWVlY1xJQk9WR0lHR0A+PDo4Ul1jZmZmZ2dnZ2dnZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZmZnZmdmZmdnZ2dnZ2dnZ2dnZ2dnZ2dnZ2doaGhoaGhoaGhoaGhoaGhoaGlpaWlpaWlpaWlpampqampra2tra2trbGxsbGxsbG1tbW1tbW1ubm5ubm5ubm5ubm5ubm5ubm9vb29vb29vb29vb29vbm5ubm5ubm5ubm5ubm1tbW1tbWthaWlzamxpW2pra2ppYmlpa2xsbGxsbGtqbGxsa2tra2tra2tra2piYmpqampqampqaWlpaWloZmViYmRsWmRjYWBdXGJmZmZlY2FOQj49b0dMQ0dJSEQ+PVhfZWZmZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnZ2dnaGhoZ2hoaGhoaGhoaGhnaGhoaGhoaGlpaWlpaWlpaWlpaWlpampqampqampqampra2tra2tsbGxsbGxtbW1tbW1ubm5ubm5ubm9vb29vb29vb29vb29vb29vb29vb29vb29vb29vb29vb29vbm5ubm5ubm5ubm5ubm5ubGRbaWtpZ2pgZmlqZ2hqbGxtbWxsbGxsbGxsbGxsa2tra2tra2xsa2prampqampqamlpaWlpaWloZ2ZfWVFVTlxfZWVjZmZkZGVcPz1HTmdGQkNFQUJEREZfY2ZnZ2dnZ2dnZ2dnZ2dnaGhoaGdoaGhoaGhoaGhoZ2dnZ2dnZ2hoaGhoaGhoaGhoaGhoaGhoaGhpaWlpaWlpaWlpaWlpampqampqampqampqampqa2tra2tra2trbGxsbGxtbW1tbW1tbW5ubm5vb29vb29ub29vb29vb29vb29wcHBvcHBwcHBvb29wcHBwb29vb29vb29vb29vbm5vbm5ubm5ubm1iZmprbW1rYmhnaGpsbG1tbW1tbW1sbGxsbGxsbGxsbGxsbGxsbGtra2tra2tqampqampqamlpaWhaTUtXS1RhZ2dnZWRjZWZlXVdbWlRVSVBHRUdHVE5CYWVnaGhoaGhoaGhoaGhoaGhoaGhoaGloaGhoaGhoaGhoaGhoaGhoaWlpaWhpaWlpaWlpaWlpaWlpaWlpaWpqampqampqampqampqa2tra2tra2tra2trbGxsbGxsbG1tbW1tbW1tbW5ubm5ub29vb29vb29vb29wcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwb29vb29vb29vb29vb29vb29vb25oYG1ubmxramRra2xtbW1ubm5ubW1tbW1tbW1tbW1tbW1sbGxsbGxsbGxsa2tra2tra2pqamlpaGZfWlNYX1RhZmdoZ2dlZWViW1VTXVxXV1hjWkRIVWFiXmNmaGhoaWlpaWloaGlpaWhpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlpamlpampqampqampqampqampra2tra2tra2tra2xsbGxsbGxsbGxsbGxsbW1tbW1tbm5ubm5ubm5vb29vb29vcHBwcHBwcHBwcHBwcHBwcXBxcHBxcHBwcHBwcHBwcHBwcHBwcHBvb29vb29vb29vb29vb29sYGxubWtqaWVrbW1ubm5ubm5ubm5tbW1tbW1tbW1tbW1tbWxtbGxsbGxsbGxsbGtpZmRkZGNjY2RlW2ZoaWZbXmZoZ2diX1hXS0tMTE1WW2BkZ2dZSGNnaGdmZ2lpaWlpaWlpaWlpaWlpaWlpaWlpaWlpamlpaWlpaWlpaWlpaWlpaWpqampqampqampqampqampqampra2tra2tra2tra2trbGxsbGxsbGxsbGxsbGxsbW1tbW1tbW5ubm5ubm5vb29vb29vb29vb29wcHBwcHBwcHBwcXFxcXFxcXBxcXFxcXFxcXFwcHBwcHBwcHBwcHBwcHBwb29vb29vb29tY2praWlpZV9sbm5ubm9ubm5ubm1ubm5ubm5ubm5tbW1tbW1tbW1tbGxsbGxpZmRlZ2pra2trampqaVxnamlpY1hhYWBgXlxXV1RXWF5bVmNlZ2hpaGNoaWlpaWlpampqampqaWpqamppaWpqampqampqampqampqamlpaWpqampqampqampqa2tra2pra2pqampqa2tra2tra2tra2xsbGxsbGxsbGxsbGxtbW1tbW1tbW1tbW1ubm5ubm5vb29vb29vcG9vcHBwcHBwcHBwcHBwcHBwcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXBwcHBwcHBwcHBwcHBwcG9wcG9uZ2Rnam1uZ1dVaG5ub29vb29vbm5ubm5ubm5ubm5ubm5ubm1tbW1tbW1sa2VWV15ra2tra2tra2tqamppYmJkZGNeYWhoaGhoaGhoaGhnXl1kZ2lpaWlpaWlpampqampqampqampqampqampqampra2tqampqampqampqampqampqampqa2tra2tra2tra2tra2tra2tra2tsbGxsa2trbGxsbGxsbG1sbW1tbW1tbW1tbW1tbm5ubm5ubm9vb29vb29vcHBwcHBwcHBwcHBwcHFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFwcHBwcHBwcHBwcHBwb2xvb29vb21bQ0NZZWxub29vb29ubm5ubm5ubm5ubm5ubm5ubW1tbW1qYE1KS1tqbGxsbGxra2trampqampqampqZ2dpaWlpaWloaGhoZltjZ2lpaWlpamlqampqampqampqampqampqampqamtra2pra2pra2pqampqampra2tra2tra2tra2tra2tra2tra2tra2tsbGxsbGxsbGxsbGxqamprbW1tbW1tbW1tbW5ubm5ubm5ubm5ubm9vb29vb29vcHBwcHBwcHBwcHBwcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXBwcHBwcHBwcHBwcHBwcG9sWE5IQ1Nia25vb29vb29vb25ubm5ubm5ubm5ubm5ubWpjUE1HSl1qbG1sbGxsbGxra2tra2pqampqamppaWlpaWlpaWlpaWhkaWlpaWlpaWpqampqampramtra2tramtra2tra2tra2tra2tra2pqampra2tra2tra2tra2tsbGxra2tra2tsbGxsbGxsbGxsbGxsbGxsbW1tXGhjY21tbW1tbm1tbm5ubm5ubm5ubm9vb29vb29vb29vcHBwcHBwcHBwcHFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcW5iZ2JvcXBwcHBwcHBwcHBwcHBwcG9rY2BjZGVnaWxub29vb29vbm5vb25ubm5ubm5ubWRbWlRRWWFrbW1tbW1sbGxsbGtra2trampqampqamlpaWlpaWlpaGdoaGlpampqampqampra2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2tsbGxsbGxsbGtsbGxsbGxsbGxsbGxsbGxsbWxtbW1tbW1ubm5ubm5ubm5ubm5ubm5ub29vb29vb29vb29vb3BvcHBwcHBwcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFsb3Fqb3FxcHBwcHBwcHBwcHBwcHBwcHBwb29vbm1qZ2dnZ2hqbG1ubm9vb25ubWtnZWRpa2tram1tbW1tbW1tbWxsbGxsa2tra2trampqampqamlpaWlpaV9cYllmaWpqampqampra2tra2tra2tra2tra2tra2tra2tra2trbGxrbGxsa2xsbGxra2tsbGxsbGxsbGxsbGxsbGxsbGxtbGxsbW1tbWxtbW1tbW1ubW5ubm5ubm5ubm5ubm5ubm9vb29vb29vb29wcHBwcHBwcHBwcHBwcHFxcXFxcXFxcXFxcXFxcnJycnFycXFxcXJycnFxcXFxcXFxcXFxcXFxcXFxcXFxcXFwcHFwcHBwcHBwcHBwcHBwcHBwb3Bvb29vb29ubGtpaGhnaGhoZ2hrbW5ubm5ubm5tbW1tbW1tbW1tbGxsbGxsa2tra2tra2trampqaWlpaWlnaGloaGppampqa2pqa2tra2tra2tra2tra2tra2tra2tra2trbGxsbGxsbGxsbGxrbGxsbGxsbGxsbGxsbGxsbGxsbW1tbW1tbW1tbW1tbW1tbW1ubm1ubm5ubm5ubm5vb25ubm5vb29vb29vb29wcHBwcHBwcHBwcHBwcHFxcXFxcXFxcXFxcXFxcXJycnJycnFxcXJycnFycXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXBwcHBwcHBwcHBwcHBwcHBvb29vb29vb29vb29vbm5vbm9ubm5ubm5ubm5ubm5tbW1tbW1sbGxsbGxra2tra2tra2trampqampqampqampqampqa2tra2tra2tra2tra2tra2tra2tra2xsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxtbW1tbW1tbGxtbGxtbW1tbW1tbW1ubm5ubm5ubm5ubm5ubm5ubm9vb25ubm5ubm9vb29vb29vb3BwcHBwcHBwcHBwcHFxcXFxcXFxcXFxcXFxcXFxcXFycnJycnJycnJycXFxcXFxcXFxcXFxcXFycXFxcXFxcXFxcXFxcXFxcHBwcHBwcHBwcHBwcHBwcG9vb29vb29vb29vb29vb29vb29vbm5ubm5ubm5ubm1tbW1tbGxsbGxsbGxsa2tra2tra2tra2tqampqampqampra2tra2tra2tra2tsbGxsa2tra2xsbGxsbGxsbGxsbGxsbGxsbGxsbG1tbW1sbGxtbW1tbW1tbW1tbW1tbW1ubm5ubm5ubm5ubm5ubm5ubm9vb29vb29vb29vb29vb29vb29vb29vcHBwcHBwcHBwcHBwcHBxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXJycnJycnJycnJycnJxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcHBwcHBwcHBwcHBwcHBwcG9vb29vb29vb29vb29vb25ubm5ubm5ubm5ubm5tbW1tbW1tbWxsbGxsbGxsbGxsbGxra2tra2tra2tra2tra2trbGtsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbG1tbW1tbW1tbW1tbW1tbW5ubW5ubm5ubm5ubm5ubm5ubm5ub25ubm9vb29vb29vb29vb29vb29vb29vb29vb29vb3BwcHBwcHBwcHBwcHBwcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcnJycnJycnJycnJycnJxcXFxcXFxcXFxcXFxcXFxcXFxcXFwcHBwcHBwcHBwcHBwcHBwb3Bwb29vb29vb29vb25ubm5ubm5ubm5ubm5tbW1tbW1tbW1tbW1tbWxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbW1sbGxsbW1tbW1ubm5ubm5ubm5ubm5ubm5ubm5ubm5ubm9ub29vb25ub29vb3BwcG9wcG9vb29vb29vb29vb29vcHBwcHBwcHFxcXFxcXBxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcnJxcXFxcXFycnJycnJycnJycnJycnJycnJxcXFxcXFxcXFxcXFxcXFxcHBwcHBwcHBwcHBwcHBwcHBvb29vb29vb29vb29vb25ubm5ubm5ubm5ubm5ubm5tbW1tbW1tbW1tbG1sbW1tbW1tbW1tbW1tbW1tbGxsbW1tbW1tbW1tbW1tbW1tbG1tbW1sbGxsbGxsbGxtbWxsbG1tbW1tbW1tbm5ubm5ubm9vbm9vb29vb29vb29vb25ubm9vb29vb29vb29wcHBwcHBwcHBwcG9vb3BvcG9vcG9wcHBwcHBwcHBwcHFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcnFxcXFxcnFxcnFxcnJycXFycnJycnJycnJycXFxcXFxcXFxcXFxcXBwcHBwcHBwcHBwcHBwcHBvb29vb29vb29vb29vb29vb29vbm5ubm5ubm5ubm5ubm5ubm5ubW5tbW1tbW1tbW1tbW1tbW1ubm5ubm5ubm5tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1ubm5ubm5ubm9vb29vb29vb29vb29vb29vb29vb29vb29vb29vb3BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFycnJxcnJycnJycXFxcXFxcXFxcXFxcXFycnJycnJycnFxcnFxcXFxcXFxcHBwcHBwcHBwcHBwcHBwcHBvb29vb29vb29vb29vb29vb29vb29ub29vb29ubm5ubm5ubm5ubm5ubm5ubm5ubm5ubm5ubm5ubm9vb29vb29vb29vbm5ubm1ubm5ubm5ubm5ubm5tbW1tbW1tbW1ubW5ubm5ubm5ubm5ubm9vb29vb29vb29vb29vb29vb29vb29vb29ubm9vb29vb29wcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcnJycnJycnJycnFxcXJxcXFxcXFxcXFxcXJycnJycnJycnFxcnJycXFxcXFxcXFxcXFxcXFxcXFwcHBwcHBwcHBwcG9vb29vb29vb29vb29vb29vb29vb29vb29vbm9vbm5ubm5ubm5ubm5ubm5ubm5vb29vb29vb29vb29vb29vb29vb29ubm5tbm5vb29ubm5ubm5ubm5ubm5ubm5ubm9vb29vb29vb29vb29vb29vb29vb29vb29vcHBwb29vb29vb29vb29vb29vcHBwcHBxcXBwcHBwcHBwcHBwcHBwcHBwcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXJycnJycnFycnJycXJxcXFxcXFxcXFxcXFxcnFycXJycnFxcXFxcXFxcXJxcXFxcXFxcXFxcXFxcXFxcXFxcXFwcHBwcHBwcG9vb29vb29vb29vb29vb29vb29vb29vb29vb29vb29vb29vb29vb25ub29vb29vb29vb29vb3Bwb29vb29wb29vb29vb29vb29vb29vb29vb29vb29vb29vb29vb29vb29wcHBwcHBwcHBwcHBwcHBwcHBwcHBwcG9vb29vb29vb29vb3BwcHBwcHFxcXFxcXFxcXFwcHBwcHFwcXFxcXFxcXFxcXFxcXFxcXFxcXJycnFxcnJycnJycnJycnJycnJycnJycnJycXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFycnJycXFxcXFxcXFxcXFxcXFxcXFxcXFxcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBvb3BwcHBwcG9vb29vcG9wcHBwcHBwcHBwcHBwb29vb29wb3Bvb29vb29vcG9vb29vb3BvcHBwcHBwb3BvcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBvcHBwcHBwcHBwcHBxcXBxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcnFxcnJycnJycnJycnJycnJycnJycnJycnFycnJxcG9vcHFxcXFycXFxcnJycnJycnFycXFxcXFxcXFxcXJycnJycnJxcXFxcXFxcXFxcXBwcXBwcHBwcHBwcHBwcHBxcXFxcXFxcHBxcXBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcnJycnJycnJycnFxcnJycnJycnJycnJycnJycnJycnJycnJxcnJycnJxcnJycnJycnJycnFycnJycnJycnFxcXFxcXFxcXFxcXJycnJxcnJxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFwcHBwcHBwcG9wcHBwcHBwcHBwcHBwcHFxcXFxcXFxcXFwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBxcXFxcXFxcXFxcXFxcXFxcXFxcXJycXFxcXFxcXJycnJycnJycnJycnJycnJycnJycnJycnJxcXFxcXJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycXJycnJycnJycXFxcXJycnFycXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXBwcHBwcHBwcHBwcHBwcHBwcHBwcHBxcXFxcXFxcXFxcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBxcXBxcXBxcHBxcXBwcHFwcHBxcXFxcXFxcXFxcXFxcXFxcXFxcXJxcXJycnFxcXFxcXFxcnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycXJycnJycnJycnJycnJycnJycnJycXJycXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXBxcXBwcHBwcHBwcHBwcHBwcHBxcHBwcHBwcHBwcHBwcXBwcHBwcHBwcHBwcHBwcHBwcXBwcXBwcHBwcXBxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXJxcXFycnJycnJycnJycnJxcXFxcXFxcXFycnJycnJycnJycnJycnJycnJycnJycnJycnJycXFxcnJycnJycnJxcnJycnJycnJycnJycnJycnJycnJycnJycnJycnFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXBwcHBwcHBwcHBwcHBwcHBwcHBxcXFxcXFxcXFxcXFxcXFxcXFwcHBwcHBwcXBwcXFwcXBwcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXJycnJycnJxcnJycXJycnFycnJycnJycnJycnFxcnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnFycnJycnJycnJycnJycnJycnJycnJycnJxcnFxcnFxcXFxcXFxcXFxcXFxcXFycnFycnJxcnFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFwcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXJycXFxcnFycnJycnJycnJycnJxcXFycnJycnJxcXFxcnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnFxcXFxcnFycnFycXJycnJycnJycnJycnFxcXFxcXFxcXFxcXJxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJxcXFxcnJxcnJycnJycnJycnFxcXJycXFycXFxcXFxcXFxcXFxcnFycnFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFycnFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcnJycnJxcnJxcXFxcnFycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJxcnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycXFycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycXFycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJxcnJxcXFxcXFxcXFycnJycnJycnJycnJycnJycnJycXFycnJycnFxcXFxcnJycnJycnJxcnJycnJycnJycnJycnJycnJycXJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnJycnI=';
