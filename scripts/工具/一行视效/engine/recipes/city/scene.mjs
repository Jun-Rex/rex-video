// Layout and camera from window-to-city (Rex, 2026, MIT). Count driven by the
// supplied sentence only. The renderer never queries session or event history.
const grow=1.8,hold=.10,full=.78;
function countValue(s){
 if(/^[0-9,，]+$/.test(s))return Number(s.replace(/[,，]/g,''));
 let n=0,v=0;
 for(const ch of s){
   if('千百十'.includes(ch)){n+=(v||1)*({千:1000,百:100,十:10}[ch]);v=0}
   else v=10*v+(ch==='两'?2:'零一二三四五六七八九'.indexOf(ch));
 }
 return n+v;
}
export function describe(prompt){
 const p=prompt.normalize('NFKC').replace(/\s+/g,'');
 const token='([0-9]+(?:,[0-9]{3})*|[零一二三四五六七八九十百千两]+)';
 const amounts=[...p.matchAll(new RegExp(token+'(?:扇|个|盏)(?:亮着的|亮起的|发光的|亮|灯光|明亮的)?(?:窗户?|灯)','g'))].map(m=>countValue(m[1]));
 const data=[...p.matchAll(new RegExp(token+'(?:次|条|份|天|项|笔|个项目|名学生|位同学|位学员)','g'))].map(m=>countValue(m[1]));
 const distinct=[...new Set([...data,...amounts].filter(n=>n>1))];
 if(distinct.length>1)throw Error('数量不一致，要求每条记录对应一扇窗');
 const count=distinct[0]??data[0]??amounts[0];
 if([...data,...amounts].includes(0))throw Error('数量必须为正数');
 if(!Number.isInteger(count)||count<1||count>1268||/(?:-\d+|\d+\.\d+)(?:扇|盏|次|条|笔|份|天)/.test(p))
   throw Error('请输入 1 到 1268 的整数窗数，例如「把 128 次提问点亮成 128 扇窗」');
 const theme=/冰蓝|冷光|蓝光|蓝色灯光|冷色/.test(p)?'ice':/红色|橙红|落日|夕阳/.test(p)?'ember':'amber';
 return {count,theme,growth:grow,hold,full,source:'prompt',unit:'一条记录对应一扇目标窗，含开场窗'};
}
export function litAt(count,u){
 return count===1?1:1+Math.floor((count-1)*Math.pow(Math.min(1,Math.max(0,(u-hold)/(full-hold))),grow)+1e-8)
}
export const style={lighting:false,shadows:false};
const mix=(a,b,u)=>a+(b-a)*u;
function rise(a,b,t){const q=Math.min(1,Math.max(0,(t-a)/(b-a)));return q*q*(3-2*q)}
const PI=Math.PI;
function paintSky(T,scene,cfg,portrait){
 const uniforms={clock:{value:0},pull:{value:0},aspect:{value:portrait?9/16:16/9},warm:{value:cfg.theme==='ember'?1:0}};
 const sky=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
   uniforms,depthWrite:false,depthTest:false,
   vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,.9999,1.);}',
   fragmentShader:`
    varying vec2 st;uniform float clock,pull,aspect,warm;
    float hash(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    float noise2(vec2 p){vec2 i=floor(p),v=fract(p);v=v*v*(3.-2.*v);return mix(mix(hash(i),hash(i+vec2(1.,0.)),v.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),v.x),v.y);}
    float fb(vec2 p){float s=0.;float b=.55;for(int i=0;i<6;i++){s+=b*noise2(p);p=mat2(1.57,-1.18,1.18,1.57)*p+37.;b*=.47;}return s;}
    void main(){
      vec2 uv=(st-.5)*vec2(aspect,1.);float horiz=aspect>1.?-.07:-.01;
      vec2 sky=uv+vec2(.035*(1.-pull),.015*(1.-pull));
      vec2 m=sky-vec2(aspect>.9?.37:.145,aspect>.9?.278:.269);
      float r=aspect>.9?.069:.064,d=length(m)/r;
      vec3 deep=vec3(.018,.047,.115),blue=vec3(.09,.26,.39),glow=mix(vec3(.32,.52,.65),vec3(.83,.33,.16),warm);
      vec3 c=mix(deep,blue,exp(-4.2*abs(sky.y-.065)))+glow*exp(-abs(sky.y-horiz)*7.)*.59;
      c+=glow*(.39*exp(-.49*d)+.42*exp(-abs(d-1.)*3.));
      vec2 uv2=sky*vec2(2.55,10.5)+vec2(2.+.013*clock,-1.);
      float vapour=fb(uv2+fb(uv2*.65)*.9);
      for(int j=0;j<3;j++){
        vec2 q=sky*(63.+68.*float(j));vec2 a=fract(q)-.5;
        float k=hash(floor(q));if(k>.966)c+=vec3(.91,.94,1.)*exp(-dot(a,a)*290.)*(.44+.36*sin(clock*2.7+k*1821.))*(1.-vapour*.78);
      }
      vec3 orb=vec3(.98,.94,.87)-vec3(.52,.39,.21)*smoothstep(.47,.83,fb(m/r*4.1+51.)+.17*fb(m/r*16.));
      c=mix(c,orb,1.-smoothstep(.98,1.015,d));
      c=mix(c,glow*.88,smoothstep(.48,.77,vapour)*.61);
      for(int j=0;j<5;j++){
        float k=float(j);
        float land=horiz+.014*(1.-k)+.145*(fb(vec2(sky.x*(3.+k),k*37.8+213.))-.39)+.045*abs(uv.x);
        float mask=1.-smoothstep(land-.003,land,sky.y);
        c=mix(c,mix(glow,deep,.42+.105*k),mask);
      }
      c+=.012*(hash(gl_FragCoord.xy)-.5);
      gl_FragColor=vec4(c,1.);
    }`
 }));sky.renderOrder=-200;sky.frustumCulled=false;scene.add(sky);
 return {sky,uniforms};
}
function waterPlane(T,scene,renderer,camera,sky,width,height){
 const offscreen=new T.WebGLRenderTarget(Math.round(width/2),Math.round(height/2));
 const mirror=new T.PerspectiveCamera();
 const map=new T.Matrix4();
 const uniforms={reflection:{value:offscreen.texture},transformMirror:{value:map},clock:{value:0}};
 const surface=new T.Mesh(new T.PlaneGeometry(2400,2400),new T.ShaderMaterial({
  uniforms,vertexShader:`
    uniform mat4 transformMirror;varying vec3 p;varying vec4 q;
    void main(){p=(modelMatrix*vec4(position,1.)).xyz;q=transformMirror*vec4(p,1.);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}
  `,fragmentShader:`
    varying vec3 p;varying vec4 q;uniform sampler2D reflection;uniform float clock;
    float hash(vec2 c){vec3 r=fract(c.xyx*.1031);r+=dot(r,r.yzx+33.33);return fract((r.x+r.y)*r.z);}
    void main(){
      vec2 uv=.5+.5*q.xy/q.w;
      float t=clock;float z=p.z+.38*sin(.14*p.x+.29*t);
      float wave=.33*sin(z*1.7+.4*t)+.28*sin(3.1*z-.76*t+.07*p.x)+.21*sin(5.2*z+1.58*t)+.12*sin(z*11.17-.65*t);
      uv.y+=wave*.043;uv.x+=.003*sin(12.*p.z+.58*t);
      vec3 refl=texture2D(reflection,clamp(uv,.001,.999)).rgb;
      vec3 c=mix(vec3(.014,.058,.104),refl,.49+.2*wave);
      c+=vec3(.05,.10,.13)*pow(max(0.,wave),4.);
      c+=.012*(hash(gl_FragCoord.xy)-.5);
      gl_FragColor=vec4(c,1.);
    }`
 }));
 surface.rotation.x=-PI/2;surface.position.y=-60.5;scene.add(surface);
 return t=>{
   uniforms.clock.value=t;
   if(camera.position.z<48){surface.visible=false;return}
   surface.visible=false;
   mirror.copy(camera);mirror.position.y=-121-camera.position.y;
   const forward=camera.getWorldDirection(new T.Vector3());forward.y*=-1;
   mirror.up.set(0,-1,0);mirror.lookAt(mirror.position.clone().add(forward));mirror.updateMatrixWorld(true);
   map.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
   renderer.setRenderTarget(offscreen);renderer.render(scene,mirror);renderer.setRenderTarget(null);
   surface.visible=true;
 };
}
function cameraAt(camera,width,height,u,T){
 const ratio=width/height,p=ratio<1;
 const progress=Math.min(1,u/full);
 const n=(ROUTE.length-1)*progress,lo=Math.min(ROUTE.length-2,Math.floor(n)),t=n-lo;
 // The source uses horizontal FOV and Z-up. Only the terminal lens and framing adapt.
 const [d,x,z,tx,ty,tz,fov]=ROUTE[lo].map((a,i)=>mix(a,ROUTE[lo+1][i],t));
 const s=rise(0.30,full,u),extra=rise(.06,.32,u);
 const reach=p?1-.065*s:1+.19*s;
 const angle=p?fov-1.7-10.2*s:fov+3.0*s;
 camera.position.set(x*(p?1-.39*s:1),z+31*s,d*reach);
 camera.fov=Math.atan(Math.tan(angle*PI/360)/ratio)*360/PI;
 camera.aspect=ratio;camera.near=.09+Math.min(1,d/200)*1.85;camera.far=3200;
 camera.clearViewOffset();
 camera.lookAt(tx*(p?1-.92*s:1-.74*s),tz+8*s-.105*(1-extra),-ty);
 camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
}
function construction(T,scene,random){
 const cube=new T.BoxGeometry(),cone=new T.ConeGeometry(1,1,4,1),round=new T.CylinderGeometry(1,1,1,16);
 cone.rotateY(PI/4);cone.scale(Math.SQRT1_2,1,Math.SQRT1_2);
 const parts=new Map(),windows=[],Y=new T.Vector3(0,1,0);
 const unit=new T.Vector3(),rot=new T.Quaternion();
 const colour=c=>new T.Color().setRGB(c[0],c[1],c[2]);
 function place(g,p,s,a,c){
   if(!parts.has(g))parts.set(g,[]);
   parts.get(g).push([new T.Matrix4().compose(p,rot.setFromAxisAngle(Y,a),unit.set(...s)),typeof c==='number'?new T.Color(c):c]);
 }
 function frame(x,y,z,a){
   const ca=Math.cos(a),sa=Math.sin(a);
   const v=(u,h,b=0)=>new T.Vector3(x+ca*u+sa*b,y+h,z-sa*u+ca*b);
   const box=(u,h,z,w,H,d,c)=>place(cube,v(u,h,z),[w,H,d],a,c);
   const lit=(u,h,b,w,H,arch,tag)=>windows.push({p:v(u,h,b),w,h:H,a,arch,tag});
   return {v,box,lit}
 }
 const stone=0x385062,rim=0x668192,dark=0x172e46,tile=0x234056,iron=0x102236;
 // The original hero room opening, (0,0,0) and the warm keyboard table behind it.
 const home=frame(0,0,0,0);
 const {box,lit}=home;
 const plaster=0x8e7157;
 box(1.7,5.94,-4.05,13.8,10.48,8.1,plaster);
 box(1.7,-12.39,-4.05,13.8,23.38,8.1,plaster);
 box(-3.025,0,-4.05,4.35,1.4,8.1,plaster);
 box(4.725,0,-4.05,7.75,1.4,8.1,plaster);
 box(0,0,-6,1.7,1.4,3,plaster);
 lit(0,0,.012,1.70,1.35,0,1);
 for(const s of [-1,1]){
   box(.91*s,0,.07,.12,1.69,.19,0x977652);
   box(.868*s,0,.14,.045,1.45,.09,0xd8ad74);
   box(0,.74*s,.07,1.89,.13,.24,0xd8ad74);
   box(0,.855*s,.1,2.21,.117,.35,0xb68b55);
   box(s*1.35,0,.065,.69,1.43,.095,0x174652);
   for(let j=0;j<13;j++)box(s*1.35,(j-6)*.095,.14,.59,.057,.078,0x276067);
   for(let j=-1;j<=1;j++)box(s*1.35,j*.61,.155,.65,.039,.092,0x172d37);
 }
 for(let level=-3;level<=3;level++){
   const h=level*3.2;
   box(1.7,h-1.16,.075,13.95,.16,.32,0xb09975);
   for(const x of [-3.75,-1.75,-.02,1.72,3.42,5.12,7]){
     if(level===0&&Math.abs(x)<3)continue;
     const w=level===0&&x===3.42?1.78:1.03;
     const height=1.61;
     box(x,h,.03,w+.31,height+.27,.13,0x594332);
     box(x,h-.84,.095,w+.4,.15,.38,0xc3a677);
     box(x,h+.85,.095,w+.34,.15,.32,0xab895d);
     lit(x,h,.118,w,height,0,1);
   }
 }
 for(let j=0;j<5;j++){
    const x=-3.9+2.8*j;
    box(x,-13.74,.074,2.27,3.87,.18,0x203646);
    box(x,-11.85,.12,1.92,.81,.15,0x203646);
    box(x,-11.45,.117,2.37,.15,.29,0x8f816b);
  }
  for(const [y,w]of [[-16.1,.31],[-11.69,.23],[11.16,.42]])box(1.7,y,0,14.35,w,.68,0x8f816b);
 place(cone,home.v(-.6,12.52,-4),[9.8,3.1,8.5],0,tile);
 const prism=new T.ConeGeometry(1,1,10),cap=new T.SphereGeometry(1,18,12,0,PI*2,0,PI/2);
 const houses=BUILDINGS;
 for(const [id,x,y,z,a,w,d,H,m,tileNum,arch,rh,pane] of houses){
    const {v,box,lit}=frame(x,z,-y,a);
    const b=PALETTE[m],q=random(id*1317);
    const wall=colour([.35*b[0]+.046,.48*b[1]+.074,.68*b[2]+.116]);
    const trim=wall.clone().multiplyScalar(1.47);
    const roof=tileNum===22?0x306071:tileNum===20?0x6f4140:0x304356;
    box(w/2,H/2,-d/2,w,H,d,wall);
    if(id!==2)box(w/2,-6.6,-d/2,w,13.25,d,wall.clone().multiplyScalar(.69));
    // Recesses and support arches in the exposed basement of each terrace.
    if(id!==2&&Math.abs(a)<1.49){
       const n=Math.max(1,Math.floor(w/2.1)),space=w/n;
       for(let j=0;j<n;j++){
          const cx=(j+.5)*space;
          box(cx,-6.79,.046,space-.51,10.7,.094,0x1c3245);
          box(cx,-.8,.049,space-.76,.62,.089,0x263b4a);
       }
       box(w/2,-.38,.16,w+.31,.15,.39,trim);
       box(w/2,-4.94,.117,w+.09,.22,.33,stone);
    }
    box(w/2,H-.12,-d/2,w+.35,.38,d+.38,trim);
    box(w/2,H-.51,.06,w+.12,.19,.21,stone);
    box(w/2,-.14,.055,w+.19,.19,.24,stone);
    if(q>.65)box(w-.18,H/2,.066,.12,H,.125,tile);
    for(const [u,h,ww,hh] of pane){
      lit(u,h,.071,ww,hh,arch,id);
      if(Math.abs(x)<56&&Math.abs(y)<47){
        box(u,h,.024,ww+.18,hh+.21,.073,0x233142);
        box(u,h-hh/2-.075,.12,ww+.33,.13,.35,trim);
        if(q>.48)box(u,h+hh/2+.087,.08,ww+.26,.12,.25,trim);
        if(q<.31){
           for(const sign of [-1,1])box(u+sign*(ww/2+.184),h,.068,.25,hh,.094,0x22515c);
        }
      }
    }
    if(rh>1.34&&rh<6.45){
      place(cone,v(w/2,H+rh*.42,-d/2),[w+.57,rh*.86,d+.48],a,roof);
      if(q>.47)box(w*.67,H+rh*.65,-d*.54,.64,rh*.8,.62,stone);
    }else{
      box(w/2,H+.14,-d/2,w+.4,.24,d+.5,roof);
      if(q<.41){
        box(w*.28,H+1.0,-d*.48,w*.33,1.6,d*.37,wall);
        box(w*.28,H+1.93,-d*.48,w*.36,.19,d*.39,trim);
      }
    }
    if(id===2)place(cone,v(w*.5,H+3.6,-d*.5),[w+.51,7.52,d+.58],a,tile);
    if(q>.9)box(w*.24,H+1.7,-d*.65,.102,4.7,.102,iron);
 }
 // The underlying terrace is four turns of city.py's hillside. Wall rims separate the streets.
 for(let j=-3;j<=4;j++){
   const y=-14.05+16*j,R=71-(y-2)*.68;
   const base=new T.CylinderGeometry(R-3,R+7,18,96);
   place(base,new T.Vector3(1.65,y-10,-80),[1.24,1,1],0,j%2?0x334250:0x32475b);
 }
 place(round,new T.Vector3(1.65,-61,-80),[156,5.5,121],0,stone);
 place(round,new T.Vector3(1.65,-58.5,-80),[157,.47,122],0,rim);
 // Crown. The original helix winds 4.08 turns between radii 37.5 and 17.
 const phi0=-1.6,phi1=2*PI*4.08;
 for(let phi=phi0,w=0;phi<phi1;w++){
    const t=(phi-phi0)/(phi1-phi0),r=37.5-20.5*t,dp=4.9/r;
    const az=phi+dp/2,h=55.5+37.872*t;
    const {box,lit,v}=frame(3.65+r*Math.sin(az),h,-80+r*Math.cos(az),az);
    box(0,-8,-2,5.02,18,4.04,0x455764);
    box(0,3.92,-.72,5,6.7,1.25,0x4d6174);
    box(-2.08,3.53,.14,.61,7.42,.65,rim);
    box(0,7.29,-.4,5.04,.5,2.47,0x98a096);
    for(const dx of [-.86,.86])lit(dx,3.92,.071,1.33,4.92,1,470+Math.floor(w/6));
    phi+=dp;
 }
 // Pier, towers, lookout crowns and the aqueduct to the left.
 for(const [x,y,z,r,H,dome]of [[-96,-59,-42,5,48,1],[79,-23,-14,4,46,1],[-53,19,-28,4.4,42,0],[49,37,-50,3.4,43,1],[0,78,-80,6,20,0],[114,-57,-53,5,47,0],[-41,43,-63,3.8,38,1],[-155,-59,-43,5,39,0]]){
   place(round,new T.Vector3(x,y+H/2,z),[r,H,r],0,0x72828c);
   for(const h of [H-7,H-5,H])place(round,new T.Vector3(x,y+h,z),[r+.68,.59,r+.68],0,rim);
   if(dome)place(cap,new T.Vector3(x,y+H,z),[r+1,1.31*r,r+1],0,0x349191);
   else place(prism,new T.Vector3(x,y+H+1.22*r,z),[r+.71,2.56*r,r+.71],0,0x31506e);
   const tip=y+H+(dome?1.31:2.5)*r;
   place(round,new T.Vector3(x,tip+.55,z),[.18,4.92,.18],0,0xddae5a);
   for(let j=0;j<5;j++){
     const a=(j-2)*.49,fac=frame(x+r*Math.sin(a),y,z+r*Math.cos(a),a);
     for(let k=0;k<Math.floor(H/4)-1;k++)fac.lit(0,3.1+k*3.95,.034,1.16,2.63,1,500+j);
   }
 }
 // The wing of buildings and the large clock tower cast into the water.
 for(let k=0;k<6;k++){
    const x=-153+8*k;
    place(cube,new T.Vector3(x,-45,-43),[1.48,32,4.16],0,stone);
    for(const y of [-45,-31]){
      place(cube,new T.Vector3(x+4,y,-43),[8,.87,4.63],0,rim);
      for(let j=0;j<10;j++){
         const a=PI*(j+.5)/10;
         const theta=-PI/2+a;
         const m=new T.Matrix4().makeRotationZ(theta);
         m.scale(new T.Vector3(1.28,1,4.08));m.setPosition(x+4+3.62*Math.cos(a),y-3.65+3.62*Math.sin(a),-43);
         parts.get(cube).push([m,new T.Color(0x596779)]);
      }
    }
 }
 // city.py outskirts(): the diagonal viaduct is the foundation of houses 983 and 984.
 const causeway=frame(-112,-53,168,1.02882);
 const L=148.6,span=L/15;
 causeway.box(L/2,-.37,0,L,.81,6.6,rim);
 for(let j=0;j<=15;j++){
    causeway.box(j*span,-4.43,0,1.51,8.6,6.8,stone);
    if(j===15)break;
    const midpoint=(j+.5)*span;
    for(let i=0;i<13;i++){
       const a=PI*(i+.5)/13,dh=span*.5-.46;
       const mat=new T.Matrix4().makeRotationY(1.02882);
       mat.multiply(new T.Matrix4().makeRotationZ(a-PI/2));
       mat.scale(new T.Vector3(1.23,.91,6.54));
       mat.setPosition(causeway.v(midpoint+dh*Math.cos(a),-4.92+dh*Math.sin(a),0));
       parts.get(cube).push([mat,new T.Color(0x4b6374)]);
    }
    for(const sg of [-1,1]){
      causeway.box(midpoint,.44,sg*3.21,span,.83,.27,stone);
      causeway.box(midpoint,.88,sg*3.21,span,.19,.45,rim);
    }
 }
 // Two rocky islands and the eight mast / fishing boat placements from base().
 const rock=new T.DodecahedronGeometry(1,0);
 for(const [x,z,r] of [[158,-22,14],[136,52,10]]){
    place(round,new T.Vector3(x,-59.9,z),[1.41*r,4.9,r],0,stone);
    for(let i=0;i<24;i++){
       const a=i*PI/12,d=2.6+random(i+361)*3;
       place(rock,new T.Vector3(x+1.41*r*Math.cos(a),-60.45,z+r*Math.sin(a)),[1.5*d,.65*d,d],a,0x254158);
    }
 }
 for(const [x,z,ang,size,mast] of [[-70,98,.4,8,1],[-18,88,2.7,6,0],[28,104,-.3,9.5,1],[60,72,.9,6,0],[8,128,.15,5,0],[-105,60,1.4,7,1],[92,52,-.6,8,1],[-44,132,-.25,5.5,0]]){
    const v=frame(x,-60.48,z,ang);
    v.box(0,.21,0,size,.62,.28*size,0x753828);
    v.box(0,.59,0,size,.14,.29*size,0xb58351);
    v.box(-.1*size,1.13,0,.35*size,1.18,.24*size,0x6a766b);
    v.box(-.1*size,1.78,0,.41*size,.18,.27*size,0x385666);
    if(mast)v.box(.2*size,.52*size,0,.14,1.04*size,.14,0x9b8b67);
 }
 for(const [g,batch] of parts){
   const item=new T.InstancedMesh(g,new T.MeshLambertMaterial({color:0xffffff}),batch.length);
   for(let i=0;i<batch.length;i++){item.setMatrixAt(i,batch[i][0]);item.setColorAt(i,batch[i][1]);}
   item.frustumCulled=false;scene.add(item);
 }
 return windows;
}
// Depth-tested emissive panes. The visibility pass writes a unique integer ID,
// including the hero opening. No decorative light is counted as another window.
function windowsRig(T,scene,renderer,camera,panes,width,height,random,cfg){
 const N=panes.length;
 const plane=new T.PlaneGeometry(1,1);
 const index=new Float32Array(N*4),time=new Float32Array(N).fill(8),rank=new Float32Array(N).fill(N);
 for(let j=0;j<N;j++)index.set([j+1,random(j+1921),panes[j].arch,random(88+j)],4*j);
 plane.setAttribute('parameters',new T.InstancedBufferAttribute(index,4));
 plane.setAttribute('rank',new T.InstancedBufferAttribute(rank,1));
 plane.setAttribute('timeOn',new T.InstancedBufferAttribute(time,1));
 const uniforms={clock:{value:0},pass:{value:0},heroFade:{value:0},lit:{value:1},shade:{value:cfg.theme==='ice'?1:cfg.theme==='ember'?2:0}};
 const vertexShader=`
 attribute vec4 parameters;attribute float timeOn;attribute float rank;varying float priority;
 varying vec2 st;varying vec4 p;varying float start;varying float dist;
 void main(){st=uv;p=parameters;start=timeOn;priority=rank;
  vec4 v=modelViewMatrix*instanceMatrix*vec4(position,1.);
  dist=-v.z;gl_Position=projectionMatrix*v;
 }`;
 const light=`varying vec2 st; varying vec4 p; varying float start; varying float dist;
 uniform int pass;uniform float clock,heroFade,shade,lit;varying float priority;
 vec3 tint(){
   if(shade==1.)return mix(vec3(.16,.72,1.),vec3(.73,.94,1.),p.y);
   if(shade==2.)return mix(vec3(1.,.19,.073),vec3(1.,.71,.27),p.y);
   return mix(vec3(1.,.42,.095),vec3(1.,.89,.55),p.y);
 }
 float bulb(){
   if(p.x<1.5)return 1.;
   if(priority>=lit)return 0.;
   float age=max(0.,clock-start)*264.;
   return (.64+.36*smoothstep(0.,2.5,age))*(1.+.90*exp(-age/5.)*clamp((22.-age)/8.,0.,1.));
 }`;
 const material=new T.ShaderMaterial({uniforms,vertexShader,
  fragmentShader:light+`
   void main(){
    vec2 q=st-.5;
    if(p.z>.5&&st.y>.73&&length(vec2(2.*q.x,(st.y-.73)/.27))>1.)discard;
    if(pass!=0){
       if(pass==2&&bulb()==0.)discard;
       gl_FragColor=vec4(mod(p.x,256.)/255.,floor(p.x/256.)/255.,0.,1.);return;
    }
    if(p.x<1.5&&heroFade<.5)discard;
    float opening=bulb();
    float far=smoothstep(16.,222.,dist);
    vec3 dark=vec3(.024,.065,.125)+st.y*vec3(.042,.054,.086);
    vec3 warm=tint();
    float lines=step(.027,abs(q.x))*step(.023,abs(q.y-.146));
    float shadeX=step(.27+.16*p.w,abs(q.x))*.26;
    float person=(1.-smoothstep(.07,.15,length(vec2(q.x+.16-.34*p.y,q.y+.11))))*.57;
    float desk=step(st.y,.21+.08*p.y)*.33;
    float inside=.97+.13*st.y-(shadeX+person+desk)*(1.-far);
    vec3 c=mix(dark,warm*inside*opening,step(.01,opening));
    c=mix(c,c*.32+vec3(.020,.025,.025),(1.-lines)*(1.-far));
    gl_FragColor=vec4(c,1.);
   }`});
 const model=new T.InstancedMesh(plane,material,N);
 const rot=new T.Quaternion(),worldUp=new T.Vector3(0,1,0),m=new T.Matrix4();
 for(let i=0;i<N;i++){
   const w=panes[i];model.setMatrixAt(i,m.compose(w.p,rot.setFromAxisAngle(worldUp,w.a),new T.Vector3(w.w,w.h,1)));
 }
 model.renderOrder=9;model.frustumCulled=false;scene.add(model);
 // An ID-buffer pass corresponds to pick.py's look_win. Opaque surfaces write
 // depth only; the ID target has no MSAA, no tone mapping, no gamma transform.
 const target=new T.WebGLRenderTarget(width,height,{minFilter:T.NearestFilter,magFilter:T.NearestFilter});
 const pixels=new Uint8Array(width*height*4);
 function measure(mode){
   const saved=new Set();
   scene.traverse(o=>{if(o.material&&o.material!==material&&o.material.colorWrite){saved.add(o.material);o.material.colorWrite=false}});
   uniforms.pass.value=mode;
   renderer.setRenderTarget(target);renderer.clear();renderer.render(scene,camera);
   renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
   renderer.setRenderTarget(null);uniforms.pass.value=0;
   for(const mat of saved)mat.colorWrite=true;
   const freq=new Int32Array(N);
   for(let i=0;i<pixels.length;i+=4){
     const j=pixels[i]+256*pixels[i+1]-1;
     if(j>=0&&j<N)freq[j]++;
   }
   return freq;
 }
 const fullPx=measure(1);
 const candidate=[],origin=panes[0].p.clone().project(camera);
 if(fullPx[0]<22)throw Error('开场窗在终点不可见，请检查街区布局');
 for(let j=1;j<N;j++){
   if(fullPx[j]<22)continue;
   const v=panes[j].p.clone().project(camera);
   if(Math.abs(v.x)>.969||Math.abs(v.y)>.977||v.z>1)continue;
   const dist=Math.hypot(v.x-origin.x,(v.y-origin.y)*height/width*1.15);
   const x=panes[j].p.x*.035,z=panes[j].p.y*.035;
   const pattern=Math.sin(x*1.9+1.3)*Math.sin(z*2.7+.4)+Math.sin(x*.9+z*1.7+2.);
   const normal=id=>Math.sqrt(-2*Math.log(.00001+random(id*2)))*Math.cos(PI*2*random(1+id*2));
   const score=.45*normal(9111+panes[j].tag)+.35*pattern+normal(j)+.23*Math.log(fullPx[j]/60)+.56*Math.exp(-((dist/.15)**2));
   candidate.push({j,dist,score,key:dist*.8+normal(15123+j)*.13-.05*Math.log(random(j+53)+1e-8)});
 }
 if(candidate.length+1<cfg.count)throw Error('终点清楚可见的窗只有 '+(candidate.length+1)+' 扇，低于 '+cfg.count);
 const selected=candidate.sort((a,b)=>b.score-a.score).slice(0,cfg.count-1).sort((a,b)=>a.key-b.key);
 // Make sure the first visible cluster starts on the same hero building.
 for(let i=0;i<Math.min(8,selected.length);i++){
   const nearest=selected.slice(i).reduce((a,b)=>a.dist<b.dist?a:b);
   const k=selected.indexOf(nearest);[selected[i],selected[k]]=[selected[k],selected[i]];
 }
 const order=[0,...selected.map(q=>q.j)];
 if(new Set(order).size!==cfg.count)throw Error('窗编号重复');
 time[0]=-1;
 for(let i=1;i<order.length;i++)time[order[i]]=hold+(full-hold)*(i/(order.length-1))**(1/grow);
 order.forEach((j,i)=>rank[j]=i);plane.attributes.rank.needsUpdate=true;
 plane.attributes.timeOn.needsUpdate=true;uniforms.lit.value=cfg.count;
 uniforms.clock.value=1;
 const proof=measure(2);target.dispose();
 const visible=proof.filter(v=>v>0).length;
 if(visible!==cfg.count||order.some(j=>!proof[j]))throw Error('亮窗遮挡，预期 '+cfg.count+' 实得 '+visible);
 const audit={hold,full,grow,format:[width,height],count:cfg.count,visible,capacity:candidate.length+1,unique:new Set(order).size,minPx:Math.min(...order.map(j=>proof[j])),windows:order.map((j,i)=>[j,+time[j].toFixed(6),proof[j]])};
 if(typeof window!=='undefined')window.__cityAudit=audit;

 const haloPlane=plane.clone();
 const halo=new T.InstancedMesh(haloPlane,new T.ShaderMaterial({
   uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
   vertexShader:vertexShader.replace('vec4(position,1.)','vec4(position.xy*4.,position.z+.25,1.)'),
   fragmentShader:light+`
    void main(){float lamp=bulb();if(lamp<.001||p.x<1.5&&heroFade<.5)discard;
      float d=length(st-.5),light=.55*exp(-d*d*42.)+.23*exp(-d*d*14.);
      gl_FragColor=vec4(tint(),lamp*light*mix(1.,1.6,smoothstep(90.,273.,dist)));}
   `
 }),N);
 halo.instanceMatrix=model.instanceMatrix;halo.frustumCulled=false;halo.renderOrder=21;scene.add(halo);
 return uniforms;
}
export default function build({T,scene,camera,renderer,width,height,random,prompt}){
 const config=describe(prompt),portrait=height>width;
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
 scene.fog=new T.FogExp2(0x19375b,.00158);
 const sky=paintSky(T,scene,config,portrait);
 const ambient=new T.HemisphereLight(0xa0d6ff,0x303046,.75),sun=new T.DirectionalLight(0xb5d5ff,1.5);
 sun.position.set(-94,135,76);scene.add(sun,ambient);
 const panes=construction(T,scene,random);
 cameraAt(camera,width,height,1,T);
 const lights=windowsRig(T,scene,renderer,camera,panes,width,height,random,config);
 const animate=heroRoom(T,scene),room=scene.getObjectByName('OtterRoom');
 const water=waterPlane(T,scene,renderer,camera,sky,width,height);
 return ({t,u})=>{
   cameraAt(camera,width,height,u,T);
   sky.uniforms.clock.value=t;sky.uniforms.pull.value=u;
   lights.clock.value=u;lights.lit.value=litAt(config.count,u);lights.heroFade.value=rise(.388,.446,u);
   room.visible=u<.419;if(room.visible)animate(t);
   water(t);
 };
}
// Local port of Jun-Rex/rex-vfx, window-to-city/source/otter, MIT (c) 2026 Rex.
// Ellipsoid proportions and typing keys from xc_sdf.py + xc_otter.py.
// The near room is in Three coordinates (x, z, -y), metres. No exterior frame.
function heroRoom(T,parent){
  const room=new T.Group();room.name='OtterRoom';parent.add(room);
  const solid=new T.Group();room.add(solid);
  const V=(...v)=>new T.Vector3(...v),pi=Math.PI;
  const mats=new Map(),cube=new T.BoxGeometry(),orb=new T.SphereGeometry(1,26,18);
  function finish(c,shine=.52,lit=.14){
    const k=c+'/'+shine+'/'+lit;
    if(!mats.has(k))mats.set(k,new T.MeshStandardMaterial({color:c,emissive:c,roughness:shine,emissiveIntensity:lit}));
    return mats.get(k);
  }
  const put=(p,g,m,x,y,z)=>{
    const o=new T.Mesh(g,typeof m==='number'?finish(m):m);p.add(o);o.position.set(x,y,z);return o;
  };
  const group=(p,x,y,z)=>{const a=new T.Group();p.add(a);a.position.set(x,y,z);return a};
  function box(p,c,x,y,z,w,h,d){const a=put(p,cube,c,x,y,z);a.scale.set(w,h,d);return a}
  function ell(p,c,x,y,z,w,h,d){const a=put(p,orb,c,x,y,z);a.scale.set(w,h,d);return a}
  function lathe(p,c,x,y,z,top,base,h){return put(p,new T.CylinderGeometry(top,base,h,32),c,x,y,z)}
  function tube(p,c,r,pts){
    const curve=new T.CatmullRomCurve3(pts.map(v=>V(...v)));
    return put(p,new T.TubeGeometry(curve,pts.length*5,r,7,false),c,0,0,0)
  }
  const wood=finish(0x98502c),oak=finish(0xd88f50),gold=finish(0xffb95f,.27,.29),
    ivory=finish(0xffe7b9,.45,.21),teal=finish(0x235660),ink=finish(0x11152a,.22,.015),
    blue=finish(0x1979ea,.48,.22),lit=finish(0xffbc52,.67,2.9);
  // otter_room.py • plaster, wainscot, pleated curtains, shelf, framed print.
  box(solid,finish(0xe8af70,.95,.37),0,.05,-2.06,3.1,2.6,.08);
  box(solid,teal,0,-.68,-1.97,3,.86,.08);
  box(solid,wood,0,-.235,-1.915,3,.041,.062);
  for(const side of [-1,1]){
    box(solid,wood,1.25*side,.0,-1.11,.06,2.6,1.9);
    for(let i=0;i<6;i++){
      const x=side*(.735+i*.041);
      tube(solid,finish(i%2?0xc27331:0xe59a46,.87,.30),.041,[[x-.118*side,.79,-.32],[x-.059*side,.51,-.31],[x-.01*side,.13,-.30],[x,-.27,-.33],[x-.095*side,-.84,-.32]]);
    }
    ell(solid,gold,side*.818,-.235,-.31,.128,.034,.081);
  }
  const books=[0xab4329,0xdb8731,0xe4d3ad,0x2f5d62,0x264058,0x7f8f4e,0x92373b];
  for(let j=0;j<2;j++){
    const y=.18+j*.405;
    box(solid,wood,-.76,y,-1.86,.86,.046,.25);
    for(let i=0;i<10;i++){
      const h=.16+.14*(.5+.5*Math.sin(73*i+11*j)),x=-1.108+i*.077;
      box(solid,books[(i*3+j)%7],x,y+.023+h/2,-1.86,.071,h,.18);
      box(solid,ivory,x,y+.070,-1.767,.059,.008,.004);
    }
  }
  box(solid,wood,.11,.435,-1.972,.50,.605,.046);
  box(solid,ivory,.11,.435,-1.943,.45,.55,.018);
  box(solid,teal,.11,.435,-1.931,.39,.49,.012);
  ell(solid,finish(0xfdb760,.8,.7),.163,.498,-1.915,.091,.091,.005);
  for(let i=0;i<4;i++)box(solid,0x7fa9a2,.11,.26+.024*i,-1.918,.34-.073*i,.013,.006);
  // Plant, clay pot, oak desk.
  lathe(solid,0x733a25,-.636,-.30,-.83,.088,.062,.152);
  for(let i=0;i<8;i++){
    const a=2.4*i,leaf=ell(solid,i%2?0x4f9161:0x3c8059,-.636+.078*Math.cos(a),-.125+.048*Math.sin(i*7),-.83+.06*Math.sin(a),.047,.138,.028);
    leaf.rotation.z=-.76*Math.cos(a);leaf.rotation.x=.48*Math.sin(a);
  }
  box(solid,wood,.026,-.423,-.635,1.55,.061,.93);
  box(solid,oak,.026,-.389,-.635,1.552,.018,.93);
  box(solid,gold,.026,-.421,-.166,1.54,.006,.007);
  for(const x of [-.64,.66])lathe(solid,wood,x,-.685,-.269,.036,.023,.50);
  // CRT, abstract luminous bars and two paper notes, adapted from computer().
  const crt=group(solid,.468,-.378,-.70);crt.rotation.y=-.76;
  for(const [i,c] of [teal,0x99392a].entries()){
    const b=group(crt,0,.021+i*.044,0);b.rotation.y=i?-.09:.04;
    box(b,c,0,0,0,.382,.043,.242);box(b,ivory,0,0,.009,.36,.029,.234)
  }
  box(crt,ivory,0,.109,0,.234,.044,.169);
  box(crt,ivory,0,.28,0,.38,.296,.17);
  box(crt,ink,0,.292,.087,.328,.234,.012);
  box(crt,finish(0x0c5362,.35,.4),0,.292,.095,.304,.211,.006);
  for(let i=0;i<8;i++){
    const w=.062+.07*(.5+.5*Math.sin(39*i));
    box(crt,finish([0x66ffff,0xff9f53,0xb1f5c5][i%3],.8,1.45),-.115+w/2+(i%3)*.021,.371-i*.021,.101,w,.007,.003)
  }
  for(let i=0;i<2;i++)box(crt,i?0xff8e63:0xffdc61,.116-i*.056,.414,.108,.05,.056,.005).rotation.z=i?-.14:.075;
  // Brass lamp and illuminated shade, placed higher than the CRT silhouette.
  lathe(solid,gold,.7,-.36,-.96,.095,.112,.038);
  tube(solid,gold,.012,[[.70,-.35,-.96],[.73,.26,-.96],[.66,.417,-.96],[.489,.41,-.96],[.475,.35,-.96]]);
  lathe(solid,lit,.475,.254,-.96,.076,.16,.19);
  lathe(solid,gold,.475,.35,-.96,.077,.08,.012);
  lathe(solid,gold,.475,.16,-.96,.161,.162,.008);
  ell(solid,finish(0xffedbb,.5,4),.475,.166,-.96,.061,.043,.061);
  const lamp=new T.PointLight(0xffb45c,1.79,2.95,2);lamp.position.set(.352,.193,-.79);room.add(lamp);
  const fill=new T.PointLight(0x82deff,.32,1.33,2);fill.position.set(.17,.024,-.419);room.add(fill);
  const character=group(room,-.205,-.708,-.816);character.rotation.y=.53;
  const table=group(solid,-.205,-.708,-.816);table.rotation.y=character.rotation.y;
  // A plywood modesty panel hides the seated torso behind the keyboard.
  box(solid,finish(0x673d23,.72,.075),.026,-.623,-.265,1.41,.365,.049);
  for(let j=-8;j<=8;j++) box(solid,finish(0x864e22,.67,.085),.026+j*.078,-.642,-.229,.043,.337,.031);
  // Decrease roughness toward the lamp; contact darkening weakens at the edges.
  const shadowMat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 st;void main(){vec2 q=st-.5;gl_FragColor=vec4(.056,.018,.005,.64*exp(-dot(q,q)*14.));}'
  });
  for(const [x,z,w,d] of [[.47,-.70,.86,.61],[-.636,-.83,.49,.43],[-.075,-.48,.74,.32],[-.22,-.833,1.03,.51]]){
    const shadow=put(room,new T.PlaneGeometry(w,d),shadowMat,x,-.379,z);
    shadow.rotation.x=-pi/2;
  }
  const pitch=.0288;
  box(table,ivory,0,.344,.447,.407,.031,.171);
  box(table,ink,0,.359,.447,.392,.009,.159);
  for(let r=0;r<5;r++)for(let j=0;j<13;j++){
    if(r===4&&j>=4&&j<=8&&j!==6)continue;
    const tone=(r===0&&j===0)||(r===2&&j===12)?0xf56629:j===0||j===12?0x5f928c:ivory;
    box(table,tone,(j-6)*pitch,.371,.447+(.5*r-1)*.057,.026+(r===4&&j===6?pitch*4:0),.016,.023)
  }
  // xc_sdf.py head() and torso() centres, turned towards the room's monitor.
  ell(character,blue,0,.36,0,.243,.237,.212);
  ell(character,blue,0,.244,-.025,.276,.199,.24);
  ell(character,ivory,0,.313,.131,.17,.166,.111);
  const head=group(character,0,.574,.041);
  ell(head,blue,0,.201,0,.302,.238,.262);
  const eyes=[],ears=[],hands=[];
  for(const side of [-1,1]){
    ell(head,blue,.122*side,.125,.022,.196,.164,.216);
    const ear=group(head,.298*side,.292,-.035);ears.push(ear);
    ell(ear,blue,0,0,0,.067,.07,.054);
    ell(ear,finish(0x22529c),0,.003,.034,.044,.042,.023);
    const eye=group(head,.151*side,.188,.222);eyes.push(eye);
    ell(eye,ink,0,0,0,.038,.049,.029);
    ell(eye,finish(0xffffff,.12,1.8),-.008,.014,.025,.010,.013,.006);
    ell(head,ivory,.052*side,.089,.252,.091,.069,.057);
    tube(head,ink,.0041,[[0,.073,.308],[side*.035,.056,.309],[side*.063,.07,.305]]);
    for(let k=0;k<3;k++)tube(head,ivory,.0023,[[side*.096,.101-k*.019,.279],[side*.166,.103-k*.02,.272],[side*.226,.118-k*.032,.257]]);
    const arm=group(character,.193*side,.464,.057);hands.push(arm);
    tube(arm,blue,.068,[[0,0,0],[.046*side,-.07,.106],[-.072*side,-.027,.305]]);
    ell(arm,blue,-.077*side,-.027,.333,.069,.054,.072);
    for(const shift of [-.038,0,.038])ell(arm,blue,-.077*side+shift,-.045,.389,.022,.028,.047)
  }
  ell(head,ink,0,.126,.306,.045,.026,.024);
  tube(head,ink,.0045,[[0,.119,.312],[0,.071,.309]]);
  // Merge static room parts per material. Keep rig groups separate for blinking and key presses.
  solid.updateMatrixWorld(true);
  const batches=new Map();
  solid.traverse(o=>{
    if(!o.isMesh)return;
    const g=o.geometry.clone().applyMatrix4(o.matrixWorld);
    if(!batches.has(o.material))batches.set(o.material,{p:[],n:[],ix:[]});
    const b=batches.get(o.material),offset=b.p.length/3;
    b.p.push(...g.attributes.position.array);b.n.push(...g.attributes.normal.array);
    for(const k of g.index.array)b.ix.push(k+offset);
    g.dispose()
  });
  room.remove(solid);
  for(const [m,b] of batches){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));g.setAttribute('normal',new T.Float32BufferAttribute(b.n,3));g.setIndex(b.ix);
    room.add(new T.Mesh(g,m))
  }
  // xc_otter.py STR, YAW, PIT, BLK tracks. 120-frame loop with the original rest at 56–79.
  const strikes=[[2,9.5,17,24.5,33,40.5,48,55.5,84,91,99,106,113.5],[6,13.5,21,29,36.5,44.5,52,80,87.5,95,102.5,110,116.5]];
  function curve(keys,f){
    let i=1;while(i<keys.length&&f>=keys[i][0])i++;
    const [a,x]=keys[i-1],[b,y]=keys[i]||[120+keys[0][0],keys[0][1]];
    const u=(f-a)/(b-a);return x+(y-x)*u*u*(3-2*u)
  }
  return function(t){
    const f=t*24%120;
    const yaw=curve([[0,7],[12,10],[24,1],[31,-4],[42,5],[54,8],[64,-10],[74,-11],[86,5],[100,10],[112,8]],f);
    const pit=curve([[0,-1],[12,-3],[24,6],[32,8],[42,-1],[54,-3],[64,9],[73,11],[85,0],[100,-3],[112,0]],f);
    const blink=curve([[0,0],[23,0],[25.2,1],[26.4,1],[30,0],[58,0],[60,1],[61.4,1],[65,0],[100,0]],f);
    let nod=0;
    hands.forEach((a,i)=>{
      const tap=strikes[i].reduce((sum,v)=>sum+Math.exp(-Math.pow((((f-v+60)%120+120)%120-60)/1.5,2)),0);
      a.rotation.x=-.019+.092*tap;nod+=tap
    });
    head.rotation.set((7+pit+1.7*nod)*pi/180,(-13+yaw)*pi/180,.018*Math.sin(t*2*pi));
    head.position.y=.574-.004*nod+.005*Math.sin(t*2*pi/5);
    eyes.forEach(a=>a.scale.y=1-.935*blink);
    ears.forEach((a,i)=>a.rotation.z=(i?1:-1)*.26*Math.exp(-(((f-49)/1.3)**2)));
  }
}
// Generated layout from Rex window-to-city (MIT). See extract.py.
const BUILDINGS=[
[2.0,4.0,-0.05,8.15,0.0,4.6,4.6,6.7,5.0,21.0,0.0,0.0,[[3.45,1.585,1.58,1.93],[1.15,5.16,1.2316,1.62],[3.45,5.16,1.2316,1.62]]],
[4.0,143.26902,111.47768,-47.72147,2.10669,4.88212,5.33417,2.70389,6.0,22.0,1.0,1.94846,[[0.8137,1.5909,1.2113,1.6074],[2.4411,1.5909,1.2113,1.6074],[4.0684,1.5909,1.2113,1.6074]]],
[3.0,145.91944,111.60015,-59.33315,2.10669,6.83311,7.67557,11.61168,6.0,22.0,1.0,4.65235,[[5.1248,1.585,1.96,1.93],[2.5624,5.0909,1.2113,1.6074],[4.2707,5.0909,1.2113,1.6074],[5.979,5.0909,1.2113,1.6074],[0.8541,7.7948,1.2113,1.6074],[2.5624,7.7948,1.2113,1.6074],[4.2707,7.7948,1.2113,1.6074],[5.979,7.7948,1.2113,1.6074],[0.8541,10.4987,1.2113,1.6074],[2.5624,10.4987,1.2113,1.6074],[4.2707,10.4987,1.2113,1.6074],[5.979,10.4987,1.2113,1.6074]]],
[25.0,49.43228,-34.73719,-59.07268,0.17705,4.09292,8.55849,11.67952,7.0,20.0,0.0,1.0,[[1.0232,5.0178,1.2775,1.7561],[3.0697,5.0178,1.2775,1.7561],[1.0232,7.7443,1.2775,1.7561],[3.0697,7.7443,1.2775,1.7561],[1.0232,10.4708,1.2775,1.7561],[3.0697,10.4708,1.2775,1.7561]]],
[27.0,66.50227,-25.69352,-43.22949,0.37726,5.65763,4.28474,2.8038,11.0,21.0,1.0,2.02874,[[0.9429,1.6625,1.271,1.571],[2.8288,1.6625,1.271,1.571],[4.7147,1.6625,1.271,1.571]]],
[26.0,65.7385,-29.19679,-57.94469,0.37726,9.93223,7.2603,14.7152,11.0,21.0,1.0,4.83254,[[1.6554,1.585,1.96,1.93],[4.9661,1.585,1.96,1.93],[0.9932,5.1625,1.271,1.571],[2.9797,5.1625,1.271,1.571],[4.9661,5.1625,1.271,1.571],[6.9526,5.1625,1.271,1.571],[8.939,5.1625,1.271,1.571],[0.9932,7.9663,1.271,1.571],[2.9797,7.9663,1.271,1.571],[4.9661,7.9663,1.271,1.571],[6.9526,7.9663,1.271,1.571],[8.939,7.9663,1.271,1.571],[0.9932,10.7701,1.271,1.571],[2.9797,10.7701,1.271,1.571],[4.9661,10.7701,1.271,1.571],[6.9526,10.7701,1.271,1.571],[8.939,10.7701,1.271,1.571],[0.9932,13.5739,1.271,1.571],[2.9797,13.5739,1.271,1.571],[4.9661,13.5739,1.271,1.571],[6.9526,13.5739,1.271,1.571],[8.939,13.5739,1.271,1.571]]],
[28.0,75.21141,-26.08732,-57.2732,0.50795,8.92303,7.94561,13.90991,12.0,22.0,0.0,1.0,[[0.8923,4.867,1.3415,1.7034],[2.6769,4.867,1.3415,1.7034],[4.4615,4.867,1.3415,1.7034],[8.0307,4.867,1.3415,1.7034],[0.8923,7.4695,1.3415,1.7034],[2.6769,7.4695,1.3415,1.7034],[6.2461,7.4695,1.3415,1.7034],[8.0307,7.4695,1.3415,1.7034],[0.8923,10.0719,1.3415,1.7034],[2.6769,10.0719,1.3415,1.7034],[4.4615,10.0719,1.3415,1.7034],[6.2461,10.0719,1.3415,1.7034],[8.0307,10.0719,1.3415,1.7034],[0.8923,12.6744,1.3415,1.7034],[2.6769,12.6744,1.3415,1.7034],[4.4615,12.6744,1.3415,1.7034],[6.2461,12.6744,1.3415,1.7034],[8.0307,12.6744,1.3415,1.7034]]],
[30.0,81.6756,-18.30141,-42.25858,0.60252,4.37353,4.86506,5.44614,10.0,21.0,0.0,1.0,[[1.0934,1.5427,1.3318,1.5951],[3.2802,1.5427,1.3318,1.5951],[1.0934,4.2657,1.3318,1.5951],[3.2802,4.2657,1.3318,1.5951]]],
[29.0,83.59147,-22.56051,-56.65087,0.60252,8.11163,9.45995,14.39229,10.0,21.0,0.0,6.44614,[[1.3519,1.585,1.96,1.93],[4.0558,1.585,1.96,1.93],[1.014,5.0427,1.3318,1.5951],[3.0419,5.0427,1.3318,1.5951],[5.0698,5.0427,1.3318,1.5951],[7.0977,5.0427,1.3318,1.5951],[1.014,7.7657,1.3318,1.5951],[3.0419,7.7657,1.3318,1.5951],[5.0698,7.7657,1.3318,1.5951],[7.0977,7.7657,1.3318,1.5951],[1.014,10.4888,1.3318,1.5951],[3.0419,10.4888,1.3318,1.5951],[5.0698,10.4888,1.3318,1.5951],[1.014,13.2119,1.3318,1.5951],[3.0419,13.2119,1.3318,1.5951],[5.0698,13.2119,1.3318,1.5951],[7.0977,13.2119,1.3318,1.5951]]],
[32.0,88.41353,-13.16606,-44.73925,0.67116,2.91655,3.95139,5.21976,6.0,20.0,1.0,1.55062,[[0.7291,1.4277,1.0983,1.6702],[2.1874,1.4277,1.0983,1.6702],[0.7291,4.0376,1.0983,1.6702],[2.1874,4.0376,1.0983,1.6702]]],
[31.0,89.35087,-16.65772,-56.06889,0.67116,5.67387,7.26864,11.32963,6.0,20.0,1.0,6.77038,[[4.2554,1.585,1.96,1.93],[0.9456,4.9277,1.3536,1.6702],[2.8369,4.9277,1.3536,1.6702],[4.7282,4.9277,1.3536,1.6702],[0.9456,7.5376,1.3536,1.6702],[2.8369,7.5376,1.3536,1.6702],[4.7282,7.5376,1.3536,1.6702],[0.9456,10.1475,1.3536,1.6702],[2.8369,10.1475,1.3536,1.6702],[4.7282,10.1475,1.3536,1.6702]]],
[34.0,94.36488,-10.0812,-43.53066,0.75093,7.08546,5.79655,5.70342,10.0,21.0,1.0,2.39048,[[0.8857,1.7011,1.2488,1.5637],[4.4284,1.7011,1.2488,1.5637],[6.1998,1.7011,1.2488,1.5637],[0.8857,4.5528,1.2488,1.5637],[2.657,4.5528,1.2488,1.5637],[4.4284,4.5528,1.2488,1.5637],[6.1998,4.5528,1.2488,1.5637]]],
[33.0,94.85938,-13.01269,-55.58578,0.75093,9.65428,8.27704,12.05513,10.0,21.0,1.0,8.0939,[[4.8271,1.585,1.96,1.93],[8.0452,1.585,1.96,1.93],[0.9654,5.2011,1.2488,1.5637],[2.8963,5.2011,1.2488,1.5637],[4.8271,5.2011,1.2488,1.5637],[6.758,5.2011,1.2488,1.5637],[8.6889,5.2011,1.2488,1.5637],[0.9654,8.0528,1.2488,1.5637],[2.8963,8.0528,1.2488,1.5637],[4.8271,8.0528,1.2488,1.5637],[6.758,8.0528,1.2488,1.5637],[8.6889,8.0528,1.2488,1.5637],[0.9654,10.9045,1.2488,1.5637],[2.8963,10.9045,1.2488,1.5637],[4.8271,10.9045,1.2488,1.5637],[6.758,10.9045,1.2488,1.5637],[8.6889,10.9045,1.2488,1.5637]]],
[36.0,100.30236,-4.68922,-45.68991,0.82759,4.50639,6.50275,5.6641,13.0,22.0,0.0,2.31122,[[1.1266,1.6316,1.1811,1.7022],[3.3798,1.6316,1.1811,1.7022],[1.1266,4.4637,1.1811,1.7022],[3.3798,4.4637,1.1811,1.7022]]],
[35.0,102.29937,-6.74946,-54.85401,0.82759,8.64697,9.36721,9.1641,13.0,22.0,0.0,7.97533,[[0.8647,5.1316,1.1811,1.7022],[2.5941,5.1316,1.1811,1.7022],[4.3235,5.1316,1.1811,1.7022],[6.0529,5.1316,1.1811,1.7022],[7.7823,5.1316,1.1811,1.7022],[0.8647,7.9637,1.1811,1.7022],[2.5941,7.9637,1.1811,1.7022],[4.3235,7.9637,1.1811,1.7022],[6.0529,7.9637,1.1811,1.7022],[7.7823,7.9637,1.1811,1.7022]]],
[37.0,107.79527,-0.0292,-54.17563,0.89828,11.46706,7.70571,14.86698,13.0,20.0,0.0,1.0,[[1.4334,1.585,1.96,1.93],[7.1669,1.585,1.96,1.93],[10.0337,1.585,1.96,1.93],[0.9556,5.1584,1.1913,1.6106],[2.8668,5.1584,1.1913,1.6106],[4.7779,5.1584,1.1913,1.6106],[6.6891,5.1584,1.1913,1.6106],[8.6003,5.1584,1.1913,1.6106],[10.5115,5.1584,1.1913,1.6106],[0.9556,8.0002,1.1913,1.6106],[2.8668,8.0002,1.1913,1.6106],[4.7779,8.0002,1.1913,1.6106],[6.6891,8.0002,1.1913,1.6106],[8.6003,8.0002,1.1913,1.6106],[10.5115,8.0002,1.1913,1.6106],[0.9556,10.8419,1.1913,1.6106],[2.8668,10.8419,1.1913,1.6106],[4.7779,10.8419,1.1913,1.6106],[6.6891,10.8419,1.1913,1.6106],[8.6003,10.8419,1.1913,1.6106],[10.5115,10.8419,1.1913,1.6106],[0.9556,13.6837,1.1913,1.6106],[2.8668,13.6837,1.1913,1.6106],[4.7779,13.6837,1.1913,1.6106],[8.6003,13.6837,1.1913,1.6106],[10.5115,13.6837,1.1913,1.6106]]],
[38.0,115.35898,8.66848,-53.24247,0.95557,8.22194,9.26068,11.85208,13.0,20.0,0.0,5.06931,[[1.3703,1.585,1.96,1.93],[6.8516,1.585,1.96,1.93],[1.0277,5.122,1.2144,1.5627],[3.0832,5.122,1.2144,1.5627],[5.1387,5.122,1.2144,1.5627],[7.1942,5.122,1.2144,1.5627],[1.0277,7.906,1.2144,1.5627],[3.0832,7.906,1.2144,1.5627],[7.1942,7.906,1.2144,1.5627],[1.0277,10.69,1.2144,1.5627],[3.0832,10.69,1.2144,1.5627],[5.1387,10.69,1.2144,1.5627],[7.1942,10.69,1.2144,1.5627]]],
[40.0,118.27597,18.16945,-38.51492,0.9977,5.41122,5.79948,2.63378,9.0,21.0,1.0,2.85294,[[0.9019,1.4535,1.2458,1.7059],[2.7056,1.4535,1.2458,1.7059],[4.5094,1.4535,1.2458,1.7059]]],
[39.0,119.70707,15.68803,-52.55003,0.9977,8.29981,8.34744,14.03512,9.0,21.0,1.0,5.48672,[[1.3833,1.585,1.96,1.93],[6.9165,1.585,1.96,1.93],[1.0375,4.9535,1.2458,1.7059],[3.1124,4.9535,1.2458,1.7059],[5.1874,4.9535,1.2458,1.7059],[7.2623,4.9535,1.2458,1.7059],[1.0375,7.5872,1.2458,1.7059],[3.1124,7.5872,1.2458,1.7059],[5.1874,7.5872,1.2458,1.7059],[7.2623,7.5872,1.2458,1.7059],[1.0375,10.221,1.2458,1.7059],[3.1124,10.221,1.2458,1.7059],[5.1874,10.221,1.2458,1.7059],[7.2623,10.221,1.2458,1.7059],[1.0375,12.8548,1.2458,1.7059],[3.1124,12.8548,1.2458,1.7059],[5.1874,12.8548,1.2458,1.7059],[7.2623,12.8548,1.2458,1.7059]]],
[41.0,123.69826,22.97857,-51.83342,1.04762,10.5647,7.21189,14.2376,12.0,21.0,0.0,4.25713,[[1.3206,1.585,1.9212,1.93],[3.9618,1.585,1.9212,1.93],[9.2441,1.585,1.9212,1.93],[1.0565,4.9833,1.2183,1.6485],[5.2823,4.9833,1.2183,1.6485],[7.3953,4.9833,1.2183,1.6485],[9.5082,4.9833,1.2183,1.6485],[1.0565,7.6677,1.2183,1.6485],[3.1694,7.6677,1.2183,1.6485],[5.2823,7.6677,1.2183,1.6485],[7.3953,7.6677,1.2183,1.6485],[9.5082,7.6677,1.2183,1.6485],[1.0565,10.3521,1.2183,1.6485],[3.1694,10.3521,1.2183,1.6485],[5.2823,10.3521,1.2183,1.6485],[7.3953,10.3521,1.2183,1.6485],[9.5082,10.3521,1.2183,1.6485],[1.0565,13.0365,1.2183,1.6485],[3.1694,13.0365,1.2183,1.6485],[5.2823,13.0365,1.2183,1.6485],[7.3953,13.0365,1.2183,1.6485],[9.5082,13.0365,1.2183,1.6485]]],
[42.0,129.50593,31.84794,-50.89924,1.10092,6.19552,7.92915,14.59776,12.0,21.0,0.0,3.82551,[[1.5489,1.585,1.96,1.93],[1.0326,5.135,1.2265,1.5844],[3.0978,5.135,1.2265,1.5844],[5.1629,5.135,1.2265,1.5844],[1.0326,7.9095,1.2265,1.5844],[3.0978,7.9095,1.2265,1.5844],[5.1629,7.9095,1.2265,1.5844],[1.0326,10.6839,1.2265,1.5844],[3.0978,10.6839,1.2265,1.5844],[5.1629,10.6839,1.2265,1.5844],[1.0326,13.4584,1.2265,1.5844],[3.0978,13.4584,1.2265,1.5844],[5.1629,13.4584,1.2265,1.5844]]],
[43.0,132.31975,37.39005,-50.34024,1.17581,11.2946,8.3242,14.67235,13.0,20.0,0.0,1.0,[[1.4118,1.585,1.96,1.93],[7.0591,1.585,1.96,1.93],[9.8828,1.585,1.96,1.93],[0.9412,5.0585,1.3167,1.7065],[2.8236,5.0585,1.3167,1.7065],[4.7061,5.0585,1.3167,1.7065],[6.5885,5.0585,1.3167,1.7065],[8.4709,5.0585,1.3167,1.7065],[10.3534,5.0585,1.3167,1.7065],[0.9412,7.8515,1.3167,1.7065],[2.8236,7.8515,1.3167,1.7065],[4.7061,7.8515,1.3167,1.7065],[6.5885,7.8515,1.3167,1.7065],[8.4709,7.8515,1.3167,1.7065],[10.3534,7.8515,1.3167,1.7065],[0.9412,10.6446,1.3167,1.7065],[2.8236,10.6446,1.3167,1.7065],[4.7061,10.6446,1.3167,1.7065],[6.5885,10.6446,1.3167,1.7065],[8.4709,10.6446,1.3167,1.7065],[10.3534,10.6446,1.3167,1.7065],[0.9412,13.4377,1.3167,1.7065],[2.8236,13.4377,1.3167,1.7065],[4.7061,13.4377,1.3167,1.7065],[8.4709,13.4377,1.3167,1.7065],[10.3534,13.4377,1.3167,1.7065]]],
[44.0,137.62901,47.54214,-49.30335,1.27478,6.67014,8.81825,14.38477,14.0,21.0,0.0,1.0,[[5.0026,1.585,1.96,1.93],[3.3351,4.9945,1.2047,1.7315],[5.5585,4.9945,1.2047,1.7315],[1.1117,7.7157,1.2047,1.7315],[3.3351,7.7157,1.2047,1.7315],[5.5585,7.7157,1.2047,1.7315],[1.1117,10.4369,1.2047,1.7315],[3.3351,10.4369,1.2047,1.7315],[5.5585,10.4369,1.2047,1.7315],[1.1117,13.1581,1.2047,1.7315],[3.3351,13.1581,1.2047,1.7315],[5.5585,13.1581,1.2047,1.7315]]],
[46.0,135.66732,55.6178,-34.71505,1.39012,7.26594,5.60043,5.23205,5.0,21.0,0.0,3.77571,[[0.9082,1.4681,1.2742,1.6842],[2.7247,1.4681,1.2742,1.6842],[4.5412,1.4681,1.2742,1.6842],[6.3577,1.4681,1.2742,1.6842],[0.9082,4.0841,1.2742,1.6842],[2.7247,4.0841,1.2742,1.6842],[4.5412,4.0841,1.2742,1.6842],[6.3577,4.0841,1.2742,1.6842]]],
[45.0,139.60697,54.05356,-48.67914,1.39012,9.89685,9.75704,13.96409,5.0,21.0,0.0,9.00776,[[1.6495,1.585,1.96,1.93],[4.9484,1.585,1.96,1.93],[0.9897,4.9681,1.2742,1.6842],[2.9691,4.9681,1.2742,1.6842],[4.9484,4.9681,1.2742,1.6842],[6.9278,4.9681,1.2742,1.6842],[8.9072,4.9681,1.2742,1.6842],[0.9897,7.5841,1.2742,1.6842],[2.9691,7.5841,1.2742,1.6842],[4.9484,7.5841,1.2742,1.6842],[6.9278,7.5841,1.2742,1.6842],[8.9072,7.5841,1.2742,1.6842],[0.9897,10.2001,1.2742,1.6842],[2.9691,10.2001,1.2742,1.6842],[6.9278,10.2001,1.2742,1.6842],[8.9072,10.2001,1.2742,1.6842],[0.9897,12.8162,1.2742,1.6842],[2.9691,12.8162,1.2742,1.6842],[4.9484,12.8162,1.2742,1.6842],[6.9278,12.8162,1.2742,1.6842],[8.9072,12.8162,1.2742,1.6842]]],
[47.0,139.8042,64.01118,-47.73966,1.53365,8.17363,8.12465,14.33263,1.0,20.0,0.0,4.95812,[[4.0868,1.585,1.96,1.93],[6.8114,1.585,1.96,1.93],[3.0651,5.042,1.3462,1.6092],[5.1085,5.042,1.3462,1.6092],[7.1519,5.042,1.3462,1.6092],[1.0217,7.7501,1.3462,1.6092],[3.0651,7.7501,1.3462,1.6092],[5.1085,7.7501,1.3462,1.6092],[7.1519,7.7501,1.3462,1.6092],[1.0217,10.4583,1.3462,1.6092],[3.0651,10.4583,1.3462,1.6092],[5.1085,10.4583,1.3462,1.6092],[7.1519,10.4583,1.3462,1.6092],[3.0651,13.1664,1.3462,1.6092],[5.1085,13.1664,1.3462,1.6092],[7.1519,13.1664,1.3462,1.6092]]],
[49.0,137.16392,72.04674,-32.47227,1.69248,6.85856,3.9287,2.74569,11.0,21.0,0.0,1.0,[[1.1431,1.5112,1.3734,1.7096],[3.4293,1.5112,1.3734,1.7096],[5.7155,1.5112,1.3734,1.7096]]],
[48.0,140.7067,72.17687,-46.95503,1.69248,10.89059,7.46109,14.48276,11.0,21.0,0.0,3.74569,[[1.3613,1.585,1.96,1.93],[4.084,1.585,1.96,1.93],[6.8066,1.585,1.96,1.93],[1.0891,5.0112,1.3734,1.7096],[3.2672,5.0112,1.3734,1.7096],[5.4453,5.0112,1.3734,1.7096],[7.6234,5.0112,1.3734,1.7096],[9.8015,5.0112,1.3734,1.7096],[1.0891,7.7569,1.3734,1.7096],[3.2672,7.7569,1.3734,1.7096],[5.4453,7.7569,1.3734,1.7096],[7.6234,7.7569,1.3734,1.7096],[9.8015,7.7569,1.3734,1.7096],[1.0891,10.5026,1.3734,1.7096],[3.2672,10.5026,1.3734,1.7096],[5.4453,10.5026,1.3734,1.7096],[7.6234,10.5026,1.3734,1.7096],[9.8015,10.5026,1.3734,1.7096],[1.0891,13.2482,1.3734,1.7096],[3.2672,13.2482,1.3734,1.7096],[7.6234,13.2482,1.3734,1.7096],[9.8015,13.2482,1.3734,1.7096]]],
[50.0,139.11568,84.19081,-45.79032,1.87295,9.901,8.89981,11.86721,7.0,20.0,0.0,3.77923,[[1.6502,1.585,1.96,1.93],[8.2508,1.585,1.96,1.93],[0.8251,5.1763,1.197,1.6046],[2.4753,5.1763,1.197,1.6046],[4.1254,5.1763,1.197,1.6046],[5.7756,5.1763,1.197,1.6046],[7.4258,5.1763,1.197,1.6046],[9.0759,5.1763,1.197,1.6046],[0.8251,7.9654,1.197,1.6046],[2.4753,7.9654,1.197,1.6046],[4.1254,7.9654,1.197,1.6046],[5.7756,7.9654,1.197,1.6046],[7.4258,7.9654,1.197,1.6046],[9.0759,7.9654,1.197,1.6046],[0.8251,10.7545,1.197,1.6046],[2.4753,10.7545,1.197,1.6046],[4.1254,10.7545,1.197,1.6046],[5.7756,10.7545,1.197,1.6046],[7.4258,10.7545,1.197,1.6046],[9.0759,10.7545,1.197,1.6046]]],
[51.0,135.614,93.41795,-44.84249,1.98956,8.22939,8.26795,11.50619,6.0,21.0,0.0,3.44752,[[4.1147,1.585,1.96,1.93],[6.8578,1.585,1.96,1.93],[1.0287,4.9959,1.3629,1.6044],[3.086,4.9959,1.3629,1.6044],[5.1434,4.9959,1.3629,1.6044],[7.2007,4.9959,1.3629,1.6044],[1.0287,7.6647,1.3629,1.6044],[3.086,7.6647,1.3629,1.6044],[5.1434,7.6647,1.3629,1.6044],[7.2007,7.6647,1.3629,1.6044],[1.0287,10.3334,1.3629,1.6044],[3.086,10.3334,1.3629,1.6044],[5.1434,10.3334,1.3629,1.6044]]],
[52.0,131.90786,102.95298,-43.87215,2.09084,8.70253,8.24755,13.95911,14.0,20.0,0.0,1.0,[[1.0878,4.9457,1.3946,1.6797],[3.2634,4.9457,1.3946,1.6797],[5.4391,4.9457,1.3946,1.6797],[7.6147,4.9457,1.3946,1.6797],[1.0878,7.5605,1.3946,1.6797],[3.2634,7.5605,1.3946,1.6797],[5.4391,7.5605,1.3946,1.6797],[7.6147,7.5605,1.3946,1.6797],[1.0878,10.1752,1.3946,1.6797],[3.2634,10.1752,1.3946,1.6797],[5.4391,10.1752,1.3946,1.6797],[7.6147,10.1752,1.3946,1.6797],[1.0878,12.79,1.3946,1.6797],[3.2634,12.79,1.3946,1.6797],[5.4391,12.79,1.3946,1.6797],[7.6147,12.79,1.3946,1.6797]]],
[53.0,127.07086,110.19339,-43.04585,2.15039,7.98601,8.29512,11.577,6.0,20.0,0.0,1.0,[[1.331,4.9597,1.3607,1.7218],[3.993,4.9597,1.3607,1.7218],[6.655,4.9597,1.3607,1.7218],[1.331,7.652,1.3607,1.7218],[6.655,7.652,1.3607,1.7218],[1.331,10.3444,1.3607,1.7218],[3.993,10.3444,1.3607,1.7218],[6.655,10.3444,1.3607,1.7218]]],
[112.0,-140.77244,50.65073,-59.49473,-1.43127,6.05056,7.81695,14.27458,5.0,21.0,0.0,1.0,[[1.5126,1.585,1.96,1.93],[1.0084,5.0757,1.3403,1.5699],[3.0253,5.0757,1.3403,1.5699],[5.0421,5.0757,1.3403,1.5699],[1.0084,7.7694,1.3403,1.5699],[3.0253,7.7694,1.3403,1.5699],[5.0421,7.7694,1.3403,1.5699],[1.0084,10.463,1.3403,1.5699],[3.0253,10.463,1.3403,1.5699],[5.0421,10.463,1.3403,1.5699],[1.0084,13.1567,1.3403,1.5699],[3.0253,13.1567,1.3403,1.5699],[5.0421,13.1567,1.3403,1.5699]]],
[113.0,-140.28525,43.68734,-58.88028,-1.37349,10.30343,9.22551,14.19883,5.0,20.0,1.0,1.0,[[0.8586,4.9614,1.2876,1.7178],[2.5759,4.9614,1.2876,1.7178],[4.2931,4.9614,1.2876,1.7178],[6.0103,4.9614,1.2876,1.7178],[7.7276,4.9614,1.2876,1.7178],[9.4448,4.9614,1.2876,1.7178],[0.8586,7.6361,1.2876,1.7178],[2.5759,7.6361,1.2876,1.7178],[4.2931,7.6361,1.2876,1.7178],[6.0103,7.6361,1.2876,1.7178],[9.4448,7.6361,1.2876,1.7178],[0.8586,10.3108,1.2876,1.7178],[2.5759,10.3108,1.2876,1.7178],[4.2931,10.3108,1.2876,1.7178],[6.0103,10.3108,1.2876,1.7178],[7.7276,10.3108,1.2876,1.7178],[9.4448,10.3108,1.2876,1.7178],[0.8586,12.9855,1.2876,1.7178],[2.5759,12.9855,1.2876,1.7178],[4.2931,12.9855,1.2876,1.7178],[6.0103,12.9855,1.2876,1.7178],[7.7276,12.9855,1.2876,1.7178],[9.4448,12.9855,1.2876,1.7178]]],
[115.0,-133.71005,34.46438,-43.39743,-1.27698,4.52674,4.67244,2.77286,10.0,20.0,0.0,2.58613,[[1.1317,1.5521,1.2069,1.6441],[3.3951,1.5521,1.2069,1.6441]]],
[114.0,-137.77026,33.66245,-57.98885,-1.27698,7.26373,8.79091,14.59142,10.0,20.0,0.0,5.35898,[[1.2106,1.585,1.7012,1.93],[3.6319,1.585,1.7012,1.93],[1.2106,5.0521,1.2069,1.6441],[3.6319,5.0521,1.2069,1.6441],[6.0531,5.0521,1.2069,1.6441],[1.2106,7.8249,1.2069,1.6441],[3.6319,7.8249,1.2069,1.6441],[6.0531,7.8249,1.2069,1.6441],[1.2106,10.5978,1.2069,1.6441],[3.6319,10.5978,1.2069,1.6441],[6.0531,10.5978,1.2069,1.6441],[1.2106,13.3706,1.2069,1.6441],[3.6319,13.3706,1.2069,1.6441],[6.0531,13.3706,1.2069,1.6441]]],
[117.0,-132.40008,25.37974,-45.59778,-1.17553,3.67875,5.5642,5.51894,5.0,21.0,0.0,2.38947,[[0.9197,1.5803,1.2672,1.5768],[2.7591,1.5803,1.2672,1.5768],[0.9197,4.3397,1.2672,1.5768],[2.7591,4.3397,1.2672,1.5768]]],
[116.0,-135.65988,26.69117,-57.37619,-1.17553,6.608,8.06767,11.77841,5.0,21.0,0.0,7.90841,[[1.652,1.585,1.96,1.93],[1.1013,5.0803,1.2672,1.5768],[3.304,5.0803,1.2672,1.5768],[5.5067,5.0803,1.2672,1.5768],[1.1013,7.8397,1.2672,1.5768],[3.304,7.8397,1.2672,1.5768],[5.5067,7.8397,1.2672,1.5768],[1.1013,10.5992,1.2672,1.5768],[3.304,10.5992,1.2672,1.5768],[5.5067,10.5992,1.2672,1.5768]]],
[119.0,-129.3001,21.38216,-44.86709,-1.06508,4.219,4.30035,2.82113,5.0,20.0,0.0,1.92548,[[1.0547,1.6118,1.393,1.6246],[3.1642,1.6118,1.393,1.6246]]],
[118.0,-133.10674,20.57467,-56.83048,-1.06508,6.61392,8.02168,11.9634,5.0,20.0,0.0,4.74661,[[1.6535,1.585,1.96,1.93],[0.8267,5.1118,1.2935,1.6246],[2.4802,5.1118,1.2935,1.6246],[4.1337,5.1118,1.2935,1.6246],[5.7872,5.1118,1.2935,1.6246],[0.8267,7.9329,1.2935,1.6246],[2.4802,7.9329,1.2935,1.6246],[4.1337,7.9329,1.2935,1.6246],[5.7872,7.9329,1.2935,1.6246],[0.8267,10.7541,1.2935,1.6246],[2.4802,10.7541,1.2935,1.6246],[4.1337,10.7541,1.2935,1.6246],[5.7872,10.7541,1.2935,1.6246]]],
[120.0,-129.89202,14.77173,-56.29655,-0.95512,5.81407,7.82993,11.34607,11.0,20.0,0.0,3.48871,[[4.3606,1.585,1.96,1.93],[1.4535,4.9307,1.3929,1.5924],[4.3606,4.9307,1.3929,1.5924],[1.4535,7.5461,1.3929,1.5924],[4.3606,7.5461,1.3929,1.5924],[1.4535,10.1614,1.3929,1.5924],[4.3606,10.1614,1.3929,1.5924]]],
[121.0,-126.08855,10.42442,-55.83833,-0.80721,10.96049,7.87715,9.15524,2.0,20.0,0.0,2.7,[[1.3701,1.585,1.96,1.93],[4.1102,1.585,1.96,1.93],[9.5904,1.585,1.96,1.93],[0.9134,5.0595,1.2087,1.7534],[2.7401,5.0595,1.2087,1.7534],[6.3936,5.0595,1.2087,1.7534],[8.2204,5.0595,1.2087,1.7534],[10.0471,5.0595,1.2087,1.7534],[0.9134,7.8871,1.2087,1.7534],[2.7401,7.8871,1.2087,1.7534],[6.3936,7.8871,1.2087,1.7534],[8.2204,7.8871,1.2087,1.7534],[10.0471,7.8871,1.2087,1.7534]]],
[122.0,-118.9275,2.07897,-55.00621,-0.62664,11.19036,8.80681,11.54194,1.0,22.0,0.0,6.02468,[[1.3988,1.585,1.96,1.93],[4.1964,1.585,1.96,1.93],[6.994,1.585,1.96,1.93],[0.9325,4.9929,1.1995,1.6671],[2.7976,4.9929,1.1995,1.6671],[4.6627,4.9929,1.1995,1.6671],[6.5277,4.9929,1.1995,1.6671],[8.3928,4.9929,1.1995,1.6671],[10.2578,4.9929,1.1995,1.6671],[0.9325,7.6736,1.1995,1.6671],[2.7976,7.6736,1.1995,1.6671],[4.6627,7.6736,1.1995,1.6671],[6.5277,7.6736,1.1995,1.6671],[8.3928,7.6736,1.1995,1.6671],[10.2578,7.6736,1.1995,1.6671],[0.9325,10.3542,1.1995,1.6671],[2.7976,10.3542,1.1995,1.6671],[4.6627,10.3542,1.1995,1.6671],[8.3928,10.3542,1.1995,1.6671],[10.2578,10.3542,1.1995,1.6671]]],
[123.0,-110.07444,-4.93857,-54.19838,-0.47408,10.69468,8.86184,11.33755,8.0,21.0,1.0,4.95081,[[4.0105,1.585,1.9537,1.93],[6.6842,1.585,1.9537,1.93],[9.3578,1.585,1.9537,1.93],[0.8912,4.986,1.2297,1.6328],[2.6737,4.986,1.2297,1.6328],[4.4561,4.986,1.2297,1.6328],[6.2386,4.986,1.2297,1.6328],[9.8035,4.986,1.2297,1.6328],[0.8912,7.5986,1.2297,1.6328],[2.6737,7.5986,1.2297,1.6328],[4.4561,7.5986,1.2297,1.6328],[6.2386,7.5986,1.2297,1.6328],[8.021,7.5986,1.2297,1.6328],[0.8912,10.2111,1.2297,1.6328],[2.6737,10.2111,1.2297,1.6328],[4.4561,10.2111,1.2297,1.6328],[6.2386,10.2111,1.2297,1.6328],[8.021,10.2111,1.2297,1.6328],[9.8035,10.2111,1.2297,1.6328]]],
[124.0,-98.85044,-11.08053,-53.32805,-0.3336,10.41073,9.24567,11.68956,13.0,21.0,1.0,1.0,[[1.3013,1.585,1.8827,1.93],[3.904,1.585,1.8827,1.93],[6.5067,1.585,1.8827,1.93],[0.8676,5.1403,1.2714,1.5749],[2.6027,5.1403,1.2714,1.5749],[4.3378,5.1403,1.2714,1.5749],[6.0729,5.1403,1.2714,1.5749],[7.808,5.1403,1.2714,1.5749],[9.5432,5.1403,1.2714,1.5749],[0.8676,7.8701,1.2714,1.5749],[2.6027,7.8701,1.2714,1.5749],[4.3378,7.8701,1.2714,1.5749],[6.0729,7.8701,1.2714,1.5749],[7.808,7.8701,1.2714,1.5749],[9.5432,7.8701,1.2714,1.5749],[0.8676,10.6,1.2714,1.5749],[2.6027,10.6,1.2714,1.5749],[4.3378,10.6,1.2714,1.5749],[6.0729,10.6,1.2714,1.5749],[7.808,10.6,1.2714,1.5749],[9.5432,10.6,1.2714,1.5749]]],
[126.0,-86.47369,-11.82129,-41.02675,-0.25003,3.54385,5.72872,5.35242,1.0,22.0,0.0,2.13251,[[0.886,1.5123,1.3222,1.6253],[2.6579,1.5123,1.3222,1.6253],[0.886,4.1886,1.3222,1.6253],[2.6579,4.1886,1.3222,1.6253]]],
[125.0,-87.54858,-13.87055,-52.55538,-0.25003,5.82943,7.98022,11.52864,1.0,22.0,0.0,7.48493,[[4.3721,1.585,1.96,1.93],[0.9716,5.0123,1.3222,1.6253],[2.9147,5.0123,1.3222,1.6253],[4.8579,5.0123,1.3222,1.6253],[0.9716,7.6886,1.3222,1.6253],[2.9147,7.6886,1.3222,1.6253],[4.8579,7.6886,1.3222,1.6253],[0.9716,10.3648,1.3222,1.6253],[2.9147,10.3648,1.3222,1.6253],[4.8579,10.3648,1.3222,1.6253]]],
[127.0,-81.88093,-15.31744,-52.16979,-0.19035,10.86324,7.40684,14.04758,7.0,21.0,0.0,4.99225,[[1.3579,1.585,1.96,1.93],[4.0737,1.585,1.96,1.93],[9.5053,1.585,1.96,1.93],[1.0863,4.9374,1.3354,1.6586],[3.259,4.9374,1.3354,1.6586],[5.4316,4.9374,1.3354,1.6586],[7.6043,4.9374,1.3354,1.6586],[9.7769,4.9374,1.3354,1.6586],[1.0863,7.5743,1.3354,1.6586],[3.259,7.5743,1.3354,1.6586],[5.4316,7.5743,1.3354,1.6586],[7.6043,7.5743,1.3354,1.6586],[9.7769,7.5743,1.3354,1.6586],[1.0863,10.2112,1.3354,1.6586],[3.259,10.2112,1.3354,1.6586],[5.4316,10.2112,1.3354,1.6586],[7.6043,10.2112,1.3354,1.6586],[9.7769,10.2112,1.3354,1.6586],[1.0863,12.8481,1.3354,1.6586],[3.259,12.8481,1.3354,1.6586],[5.4316,12.8481,1.3354,1.6586],[7.6043,12.8481,1.3354,1.6586],[9.7769,12.8481,1.3354,1.6586]]],
[128.0,-71.10051,-16.78329,-51.45176,-0.15672,9.15419,7.36031,17.32627,5.0,20.0,0.0,1.0,[[1.5257,1.585,1.96,1.93],[4.5771,1.585,1.96,1.93],[1.1443,5.1233,1.2151,1.6464],[3.4328,5.1233,1.2151,1.6464],[5.7214,5.1233,1.2151,1.6464],[8.0099,5.1233,1.2151,1.6464],[1.1443,7.8886,1.2151,1.6464],[3.4328,7.8886,1.2151,1.6464],[5.7214,7.8886,1.2151,1.6464],[8.0099,7.8886,1.2151,1.6464],[1.1443,10.6538,1.2151,1.6464],[3.4328,10.6538,1.2151,1.6464],[5.7214,10.6538,1.2151,1.6464],[8.0099,10.6538,1.2151,1.6464],[1.1443,13.4191,1.2151,1.6464],[3.4328,13.4191,1.2151,1.6464],[8.0099,13.4191,1.2151,1.6464],[1.1443,16.1843,1.2151,1.6464],[3.4328,16.1843,1.2151,1.6464],[5.7214,16.1843,1.2151,1.6464],[8.0099,16.1843,1.2151,1.6464]]],
[129.0,-62.04492,-18.21413,-50.8329,-0.14629,10.44304,7.68706,14.18965,2.0,22.0,1.0,1.0,[[3.9161,1.585,1.8908,1.93],[6.5269,1.585,1.8908,1.93],[9.1377,1.585,1.8908,1.93],[1.0443,4.9499,1.2413,1.6771],[3.1329,4.9499,1.2413,1.6771],[5.2215,4.9499,1.2413,1.6771],[7.3101,4.9499,1.2413,1.6771],[9.3987,4.9499,1.2413,1.6771],[1.0443,7.6223,1.2413,1.6771],[3.1329,7.6223,1.2413,1.6771],[5.2215,7.6223,1.2413,1.6771],[7.3101,7.6223,1.2413,1.6771],[9.3987,7.6223,1.2413,1.6771],[1.0443,10.2948,1.2413,1.6771],[3.1329,10.2948,1.2413,1.6771],[5.2215,10.2948,1.2413,1.6771],[7.3101,10.2948,1.2413,1.6771],[9.3987,10.2948,1.2413,1.6771],[3.1329,12.9672,1.2413,1.6771],[5.2215,12.9672,1.2413,1.6771],[7.3101,12.9672,1.2413,1.6771],[9.3987,12.9672,1.2413,1.6771]]],
[130.0,-51.91789,-21.32334,-50.10596,-0.13725,5.71714,9.35434,14.26983,6.0,20.0,0.0,4.37531,[[1.4293,5.0214,1.2784,1.6232],[4.2879,5.0214,1.2784,1.6232],[1.4293,7.7138,1.2784,1.6232],[4.2879,7.7138,1.2784,1.6232],[1.4293,10.4063,1.2784,1.6232],[4.2879,10.4063,1.2784,1.6232],[1.4293,13.0988,1.2784,1.6232],[4.2879,13.0988,1.2784,1.6232]]],
[131.0,-46.22617,-22.10938,-49.6993,-0.12865,7.55014,9.01419,14.42115,13.0,21.0,0.0,4.48506,[[1.2584,1.585,1.7967,1.93],[6.2918,1.585,1.7967,1.93],[0.9438,5.0058,1.2147,1.6714],[2.8313,5.0058,1.2147,1.6714],[4.7188,5.0058,1.2147,1.6714],[6.6064,5.0058,1.2147,1.6714],[0.9438,7.7361,1.2147,1.6714],[2.8313,7.7361,1.2147,1.6714],[4.7188,7.7361,1.2147,1.6714],[6.6064,7.7361,1.2147,1.6714],[0.9438,10.4664,1.2147,1.6714],[2.8313,10.4664,1.2147,1.6714],[4.7188,10.4664,1.2147,1.6714],[6.6064,10.4664,1.2147,1.6714],[0.9438,13.1966,1.2147,1.6714],[2.8313,13.1966,1.2147,1.6714],[6.6064,13.1966,1.2147,1.6714]]],
[132.0,-38.70482,-23.08212,-49.15579,-0.1148,7.127,9.81218,14.57153,11.0,22.0,0.0,1.0,[[0.8909,5.1454,1.3067,1.6411],[2.6726,5.1454,1.3067,1.6411],[4.4544,5.1454,1.3067,1.6411],[6.2361,5.1454,1.3067,1.6411],[0.8909,7.9133,1.3067,1.6411],[2.6726,7.9133,1.3067,1.6411],[6.2361,7.9133,1.3067,1.6411],[0.8909,10.6812,1.3067,1.6411],[2.6726,10.6812,1.3067,1.6411],[4.4544,10.6812,1.3067,1.6411],[6.2361,10.6812,1.3067,1.6411],[0.8909,13.4491,1.3067,1.6411],[2.6726,13.4491,1.3067,1.6411],[6.2361,13.4491,1.3067,1.6411]]],
[134.0,-30.52193,-19.5687,-31.07527,-0.09516,3.59057,5.00101,2.81244,6.0,21.0,0.0,2.16851,[[1.7953,1.6322,1.2087,1.5782]]],
[133.0,-31.43329,-22.3099,-48.63744,-0.09516,6.87763,7.8164,17.56218,6.0,21.0,0.0,4.98095,[[1.1463,5.1322,1.2087,1.5782],[3.4388,5.1322,1.2087,1.5782],[5.7314,5.1322,1.2087,1.5782],[1.1463,7.9447,1.2087,1.5782],[3.4388,7.9447,1.2087,1.5782],[5.7314,7.9447,1.2087,1.5782],[1.1463,10.7571,1.2087,1.5782],[3.4388,10.7571,1.2087,1.5782],[5.7314,10.7571,1.2087,1.5782],[1.1463,13.5695,1.2087,1.5782],[3.4388,13.5695,1.2087,1.5782],[5.7314,13.5695,1.2087,1.5782],[1.1463,16.382,1.2087,1.5782],[3.4388,16.382,1.2087,1.5782],[5.7314,16.382,1.2087,1.5782]]],
[136.0,-23.67702,-21.79291,-33.781,-0.06628,5.26021,6.66597,2.71328,5.0,20.0,0.0,3.06148,[[0.8767,1.5397,1.2635,1.5956],[2.6301,1.5397,1.2635,1.5956],[4.3835,1.5397,1.2635,1.5956]]],
[135.0,-24.6901,-24.56015,-48.13412,-0.06628,8.00906,9.49423,14.35312,5.0,20.0,0.0,5.77476,[[1.3348,1.585,1.9497,1.93],[6.6742,1.585,1.9497,1.93],[1.0011,5.0397,1.2635,1.5956],[3.0034,5.0397,1.2635,1.5956],[5.0057,5.0397,1.2635,1.5956],[7.0079,5.0397,1.2635,1.5956],[1.0011,7.753,1.2635,1.5956],[3.0034,7.753,1.2635,1.5956],[5.0057,7.753,1.2635,1.5956],[7.0079,7.753,1.2635,1.5956],[1.0011,10.4662,1.2635,1.5956],[3.0034,10.4662,1.2635,1.5956],[7.0079,10.4662,1.2635,1.5956],[1.0011,13.1795,1.2635,1.5956],[3.0034,13.1795,1.2635,1.5956],[5.0057,13.1795,1.2635,1.5956],[7.0079,13.1795,1.2635,1.5956]]],
[137.0,-16.62829,-24.59352,-47.54593,-0.03177,6.19211,9.10778,11.73653,6.0,20.0,0.0,1.0,[[4.6441,1.585,1.96,1.93],[0.774,4.9919,1.188,1.7554],[2.322,4.9919,1.188,1.7554],[3.8701,4.9919,1.188,1.7554],[5.4181,4.9919,1.188,1.7554],[0.774,7.7374,1.188,1.7554],[3.8701,7.7374,1.188,1.7554],[5.4181,7.7374,1.188,1.7554],[0.774,10.4829,1.188,1.7554],[2.322,10.4829,1.188,1.7554],[3.8701,10.4829,1.188,1.7554],[5.4181,10.4829,1.188,1.7554]]],
[138.0,-8.81574,-24.30719,-46.97277,0.01827,8.07862,8.09961,11.32071,1.0,21.0,1.0,4.42296,[[0.8079,4.9617,1.2511,1.6862],[2.4236,4.9617,1.2511,1.6862],[4.0393,4.9617,1.2511,1.6862],[5.655,4.9617,1.2511,1.6862],[7.2708,4.9617,1.2511,1.6862],[0.8079,7.5686,1.2511,1.6862],[2.4236,7.5686,1.2511,1.6862],[4.0393,7.5686,1.2511,1.6862],[5.655,7.5686,1.2511,1.6862],[7.2708,7.5686,1.2511,1.6862],[0.8079,10.1755,1.2511,1.6862],[2.4236,10.1755,1.2511,1.6862],[4.0393,10.1755,1.2511,1.6862],[5.655,10.1755,1.2511,1.6862],[7.2708,10.1755,1.2511,1.6862]]],
[139.0,-0.71848,-24.15873,-46.37545,0.05311,7.09029,8.55143,11.98366,1.0,21.0,1.0,5.11214,[[1.7726,1.585,1.96,1.93],[0.8863,5.1979,1.2147,1.6226],[2.6589,5.1979,1.2147,1.6226],[6.204,5.1979,1.2147,1.6226],[0.8863,8.0258,1.2147,1.6226],[2.6589,8.0258,1.2147,1.6226],[4.4314,8.0258,1.2147,1.6226],[6.204,8.0258,1.2147,1.6226],[0.8863,10.8536,1.2147,1.6226],[2.6589,10.8536,1.2147,1.6226],[4.4314,10.8536,1.2147,1.6226],[6.204,10.8536,1.2147,1.6226]]],
[140.0,6.40484,-24.28076,-45.84831,0.04615,9.75885,9.0561,11.91955,8.0,20.0,1.0,3.72925,[[4.8794,1.585,1.96,1.93],[8.1324,1.585,1.96,1.93],[0.9759,5.0638,1.3097,1.7442],[2.9277,5.0638,1.3097,1.7442],[4.8794,5.0638,1.3097,1.7442],[6.8312,5.0638,1.3097,1.7442],[2.9277,7.8703,1.3097,1.7442],[4.8794,7.8703,1.3097,1.7442],[6.8312,7.8703,1.3097,1.7442],[0.9759,10.6768,1.3097,1.7442],[2.9277,10.6768,1.3097,1.7442],[4.8794,10.6768,1.3097,1.7442],[6.8312,10.6768,1.3097,1.7442],[8.783,10.6768,1.3097,1.7442]]],
[141.0,16.12269,-22.73088,-45.12119,0.04589,7.70075,6.89569,14.2448,14.0,20.0,1.0,1.0,[[1.2835,1.585,1.8469,1.93],[3.8504,1.585,1.8469,1.93],[0.9626,4.9243,1.3468,1.7448],[2.8878,4.9243,1.3468,1.7448],[4.813,4.9243,1.3468,1.7448],[6.7382,4.9243,1.3468,1.7448],[0.9626,7.6105,1.3468,1.7448],[2.8878,7.6105,1.3468,1.7448],[4.813,7.6105,1.3468,1.7448],[6.7382,7.6105,1.3468,1.7448],[0.9626,10.2967,1.3468,1.7448],[2.8878,10.2967,1.3468,1.7448],[6.7382,10.2967,1.3468,1.7448],[0.9626,12.9829,1.3468,1.7448],[2.8878,12.9829,1.3468,1.7448],[4.813,12.9829,1.3468,1.7448],[6.7382,12.9829,1.3468,1.7448]]],
[143.0,25.64997,-20.21295,-32.50301,0.06352,5.7707,5.22148,2.84901,8.0,20.0,1.0,2.52609,[[0.9618,1.6348,1.3998,1.6619],[2.8854,1.6348,1.3998,1.6619],[4.8089,1.6348,1.3998,1.6619]]],
[142.0,23.86284,-22.97599,-44.55004,0.06352,8.93972,7.86551,12.04704,8.0,20.0,1.0,5.3751,[[0.894,5.1348,1.3998,1.6619],[2.6819,5.1348,1.3998,1.6619],[4.4699,5.1348,1.3998,1.6619],[6.2578,5.1348,1.3998,1.6619],[8.0457,5.1348,1.3998,1.6619],[0.894,7.9838,1.3998,1.6619],[2.6819,7.9838,1.3998,1.6619],[4.4699,7.9838,1.3998,1.6619],[6.2578,7.9838,1.3998,1.6619],[8.0457,7.9838,1.3998,1.6619],[4.4699,10.8328,1.3998,1.6619],[6.2578,10.8328,1.3998,1.6619],[8.0457,10.8328,1.3998,1.6619]]],
[144.0,32.7378,-21.81064,-43.89273,0.11133,10.71017,7.36524,11.7877,13.0,20.0,0.0,4.92364,[[1.3388,1.585,1.9575,1.93],[6.6939,1.585,1.9575,1.93],[9.3714,1.585,1.9575,1.93],[0.8925,5.0804,1.3296,1.6686],[2.6775,5.0804,1.3296,1.6686],[4.4626,5.0804,1.3296,1.6686],[6.2476,5.0804,1.3296,1.6686],[8.0326,5.0804,1.3296,1.6686],[9.8177,5.0804,1.3296,1.6686],[0.8925,7.843,1.3296,1.6686],[2.6775,7.843,1.3296,1.6686],[4.4626,7.843,1.3296,1.6686],[6.2476,7.843,1.3296,1.6686],[8.0326,7.843,1.3296,1.6686],[0.8925,10.6055,1.3296,1.6686],[2.6775,10.6055,1.3296,1.6686],[4.4626,10.6055,1.3296,1.6686],[6.2476,10.6055,1.3296,1.6686],[8.0326,10.6055,1.3296,1.6686],[9.8177,10.6055,1.3296,1.6686]]],
[145.0,43.5493,-21.70738,-43.11016,0.16313,3.44813,8.06271,8.8384,2.0,21.0,1.0,1.59178,[[0.862,5.0402,1.3641,1.5919],[2.5861,5.0402,1.3641,1.5919],[0.862,7.7093,1.3641,1.5919],[2.5861,7.7093,1.3641,1.5919]]],
[146.0,59.56082,-17.45142,-41.89122,0.37538,7.2891,8.40348,11.79513,1.0,21.0,0.0,4.16753,[[0.9111,5.0452,1.3209,1.6681],[2.7334,5.0452,1.3209,1.6681],[4.5557,5.0452,1.3209,1.6681],[6.378,5.0452,1.3209,1.6681],[0.9111,7.8102,1.3209,1.6681],[2.7334,7.8102,1.3209,1.6681],[4.5557,7.8102,1.3209,1.6681],[6.378,7.8102,1.3209,1.6681],[0.9111,10.5753,1.3209,1.6681],[2.7334,10.5753,1.3209,1.6681],[4.5557,10.5753,1.3209,1.6681],[6.378,10.5753,1.3209,1.6681]]],
[148.0,65.70177,-11.0866,-29.43073,0.51314,7.53014,4.92393,2.80225,11.0,20.0,0.0,3.91179,[[1.255,1.6409,1.2183,1.5932],[3.7651,1.6409,1.2183,1.5932],[6.2751,1.6409,1.2183,1.5932]]],
[147.0,66.85146,-15.64193,-41.33748,0.51314,9.54931,9.45697,11.90675,11.0,20.0,0.0,6.71404,[[1.5916,1.585,1.96,1.93],[7.9578,1.585,1.96,1.93],[1.1937,5.1409,1.2183,1.5932],[3.581,5.1409,1.2183,1.5932],[8.3556,5.1409,1.2183,1.5932],[1.1937,7.9431,1.2183,1.5932],[3.581,7.9431,1.2183,1.5932],[5.9683,7.9431,1.2183,1.5932],[1.1937,10.7454,1.2183,1.5932],[3.581,10.7454,1.2183,1.5932],[5.9683,10.7454,1.2183,1.5932],[8.3556,10.7454,1.2183,1.5932]]],
[149.0,74.69669,-10.07184,-40.58831,0.64063,10.2586,7.9378,11.81252,11.0,20.0,1.0,5.0077,[[1.2823,1.585,1.8447,1.93],[3.847,1.585,1.8447,1.93],[6.4116,1.585,1.8447,1.93],[1.0259,5.0821,1.3602,1.5986],[3.0776,5.0821,1.3602,1.5986],[5.1293,5.0821,1.3602,1.5986],[7.181,5.0821,1.3602,1.5986],[1.0259,7.8529,1.3602,1.5986],[3.0776,7.8529,1.3602,1.5986],[5.1293,7.8529,1.3602,1.5986],[7.181,7.8529,1.3602,1.5986],[9.2327,7.8529,1.3602,1.5986],[3.0776,10.6238,1.3602,1.5986],[5.1293,10.6238,1.3602,1.5986],[7.181,10.6238,1.3602,1.5986],[9.2327,10.6238,1.3602,1.5986]]],
[151.0,81.04285,-0.94104,-25.42079,0.7328,4.07155,5.40041,5.4157,5.0,20.0,0.0,2.61778,[[1.0179,1.5206,1.2189,1.6127],[3.0537,1.5206,1.2189,1.6127],[1.0179,4.2284,1.2189,1.6127],[3.0537,4.2284,1.2189,1.6127]]],
[150.0,83.27101,-4.29906,-39.75219,0.7328,6.16732,9.38698,14.3314,5.0,20.0,0.0,8.03348,[[1.5418,1.585,1.96,1.93],[1.0279,5.0206,1.2189,1.6127],[3.0837,5.0206,1.2189,1.6127],[5.1394,5.0206,1.2189,1.6127],[3.0837,7.7284,1.2189,1.6127],[5.1394,7.7284,1.2189,1.6127],[1.0279,10.4363,1.2189,1.6127],[3.0837,10.4363,1.2189,1.6127],[5.1394,10.4363,1.2189,1.6127],[1.0279,13.1441,1.2189,1.6127],[3.0837,13.1441,1.2189,1.6127],[5.1394,13.1441,1.2189,1.6127]]],
[153.0,85.57839,2.5603,-24.72607,0.8124,6.55638,5.85564,5.50286,9.0,22.0,1.0,2.77136,[[1.0927,1.479,1.2682,1.7509],[3.2782,1.479,1.2682,1.7509],[5.4636,1.479,1.2682,1.7509],[1.0927,4.2304,1.2682,1.7509],[3.2782,4.2304,1.2682,1.7509],[5.4636,4.2304,1.2682,1.7509]]],
[152.0,87.53514,0.21212,-39.23179,0.8124,9.77149,8.8911,14.50572,9.0,22.0,1.0,8.27422,[[1.6286,1.585,1.96,1.93],[4.8857,1.585,1.96,1.93],[0.9771,4.979,1.2682,1.7509],[2.9314,4.979,1.2682,1.7509],[4.8857,4.979,1.2682,1.7509],[6.84,4.979,1.2682,1.7509],[8.7943,4.979,1.2682,1.7509],[0.9771,7.7304,1.2682,1.7509],[2.9314,7.7304,1.2682,1.7509],[4.8857,7.7304,1.2682,1.7509],[6.84,7.7304,1.2682,1.7509],[0.9771,10.4818,1.2682,1.7509],[2.9314,10.4818,1.2682,1.7509],[6.84,10.4818,1.2682,1.7509],[8.7943,10.4818,1.2682,1.7509],[0.9771,13.2333,1.2682,1.7509],[2.9314,13.2333,1.2682,1.7509],[4.8857,13.2333,1.2682,1.7509],[6.84,13.2333,1.2682,1.7509],[8.7943,13.2333,1.2682,1.7509]]],
[155.0,92.35583,10.05969,-24.01615,0.8815,3.19532,4.90565,2.71577,6.0,20.0,0.0,2.32621,[[1.5977,1.4841,1.2546,1.7493]]],
[154.0,94.26863,7.32078,-38.37922,0.8815,6.36444,8.12368,14.36307,6.0,20.0,0.0,5.04198,[[4.7733,1.585,1.96,1.93],[1.0607,4.9841,1.2546,1.7493],[3.1822,4.9841,1.2546,1.7493],[5.3037,4.9841,1.2546,1.7493],[1.0607,7.6999,1.2546,1.7493],[3.1822,7.6999,1.2546,1.7493],[5.3037,7.6999,1.2546,1.7493],[1.0607,10.4156,1.2546,1.7493],[3.1822,10.4156,1.2546,1.7493],[5.3037,10.4156,1.2546,1.7493],[3.1822,13.1314,1.2546,1.7493],[5.3037,13.1314,1.2546,1.7493]]],
[156.0,97.84905,12.60833,-37.80363,0.92641,6.46256,7.12225,13.98407,7.0,20.0,0.0,2.83096,[[4.8469,1.585,1.96,1.93],[1.0771,4.9676,1.2291,1.67],[3.2313,4.9676,1.2291,1.67],[5.3855,4.9676,1.2291,1.67],[1.0771,7.5886,1.2291,1.67],[3.2313,7.5886,1.2291,1.67],[5.3855,7.5886,1.2291,1.67],[1.0771,10.2097,1.2291,1.67],[3.2313,10.2097,1.2291,1.67],[1.0771,12.8307,1.2291,1.67],[3.2313,12.8307,1.2291,1.67],[5.3855,12.8307,1.2291,1.67]]],
[157.0,103.04611,16.86355,-37.20325,0.96769,7.85021,9.61061,23.36688,9.0,20.0,0.0,1.0,[[0.9813,5.1705,1.1991,1.6291],[2.9438,5.1705,1.1991,1.6291],[4.9064,5.1705,1.1991,1.6291],[6.8689,5.1705,1.1991,1.6291],[0.9813,8.0086,1.1991,1.6291],[2.9438,8.0086,1.1991,1.6291],[4.9064,8.0086,1.1991,1.6291],[6.8689,8.0086,1.1991,1.6291],[0.9813,10.8467,1.1991,1.6291],[2.9438,10.8467,1.1991,1.6291],[4.9064,10.8467,1.1991,1.6291],[6.8689,10.8467,1.1991,1.6291],[0.9813,13.6849,1.1991,1.6291],[2.9438,13.6849,1.1991,1.6291],[4.9064,13.6849,1.1991,1.6291],[6.8689,13.6849,1.1991,1.6291],[0.9813,16.523,1.1991,1.6291],[2.9438,16.523,1.1991,1.6291],[6.8689,16.523,1.1991,1.6291],[0.9813,19.3611,1.1991,1.6291],[2.9438,19.3611,1.1991,1.6291],[4.9064,19.3611,1.1991,1.6291],[6.8689,19.3611,1.1991,1.6291],[0.9813,22.1992,1.1991,1.6291],[2.9438,22.1992,1.1991,1.6291],[4.9064,22.1992,1.1991,1.6291],[6.8689,22.1992,1.1991,1.6291]]],
[159.0,105.15162,27.08411,-22.19862,1.01107,6.01264,5.38241,5.37765,10.0,21.0,0.0,1.0,[[1.0021,1.5236,1.3296,1.7001],[5.0105,1.5236,1.3296,1.7001],[1.0021,4.2124,1.3296,1.7001],[5.0105,4.2124,1.3296,1.7001]]],
[158.0,106.68621,23.9127,-36.45391,1.01107,9.28668,8.36669,14.25529,10.0,21.0,0.0,6.37765,[[1.5478,1.585,1.96,1.93],[4.6433,1.585,1.96,1.93],[1.1608,5.0236,1.3296,1.7001],[5.8042,5.0236,1.3296,1.7001],[8.1258,5.0236,1.3296,1.7001],[1.1608,7.7124,1.3296,1.7001],[3.4825,7.7124,1.3296,1.7001],[5.8042,7.7124,1.3296,1.7001],[8.1258,7.7124,1.3296,1.7001],[1.1608,10.4012,1.3296,1.7001],[3.4825,10.4012,1.3296,1.7001],[5.8042,10.4012,1.3296,1.7001],[8.1258,10.4012,1.3296,1.7001],[1.1608,13.0901,1.3296,1.7001],[3.4825,13.0901,1.3296,1.7001],[5.8042,13.0901,1.3296,1.7001],[8.1258,13.0901,1.3296,1.7001]]],
[161.0,108.91702,34.75169,-21.07212,1.06754,6.59923,4.47127,2.71993,1.0,22.0,1.0,2.1097,[[1.0999,1.5683,1.3696,1.6179],[3.2996,1.5683,1.3696,1.6179],[5.4994,1.5683,1.3696,1.6179]]],
[160.0,112.52796,32.34216,-35.45186,1.06754,8.79313,8.79658,14.37974,1.0,22.0,1.0,4.82964,[[1.4655,1.585,1.96,1.93],[4.3966,1.585,1.96,1.93],[0.8793,5.0683,1.3696,1.6179],[2.6379,5.0683,1.3696,1.6179],[4.3966,5.0683,1.3696,1.6179],[6.1552,5.0683,1.3696,1.6179],[0.8793,7.7882,1.3696,1.6179],[2.6379,7.7882,1.3696,1.6179],[4.3966,7.7882,1.3696,1.6179],[6.1552,7.7882,1.3696,1.6179],[7.9138,7.7882,1.3696,1.6179],[0.8793,10.5081,1.3696,1.6179],[2.6379,10.5081,1.3696,1.6179],[4.3966,10.5081,1.3696,1.6179],[6.1552,10.5081,1.3696,1.6179],[7.9138,10.5081,1.3696,1.6179],[0.8793,13.2281,1.3696,1.6179],[2.6379,13.2281,1.3696,1.6179],[4.3966,13.2281,1.3696,1.6179],[6.1552,13.2281,1.3696,1.6179],[7.9138,13.2281,1.3696,1.6179]]],
[162.0,116.25512,41.46468,-34.46056,1.15428,9.82991,6.87063,13.91985,14.0,20.0,1.0,2.72009,[[4.915,1.585,1.96,1.93],[8.1916,1.585,1.96,1.93],[0.983,4.9345,1.3386,1.61],[4.915,4.9345,1.3386,1.61],[6.8809,4.9345,1.3386,1.61],[8.8469,4.9345,1.3386,1.61],[0.983,7.5394,1.3386,1.61],[2.949,7.5394,1.3386,1.61],[4.915,7.5394,1.3386,1.61],[6.8809,7.5394,1.3386,1.61],[8.8469,7.5394,1.3386,1.61],[2.949,10.1444,1.3386,1.61],[4.915,10.1444,1.3386,1.61],[6.8809,10.1444,1.3386,1.61],[8.8469,10.1444,1.3386,1.61],[0.983,12.7494,1.3386,1.61],[2.949,12.7494,1.3386,1.61],[4.915,12.7494,1.3386,1.61],[6.8809,12.7494,1.3386,1.61],[8.8469,12.7494,1.3386,1.61]]],
[163.0,121.74659,49.94582,-33.44525,1.28252,10.42549,9.22706,11.31871,7.0,21.0,0.0,3.32919,[[1.3032,1.585,1.8864,1.93],[3.9096,1.585,1.8864,1.93],[9.1223,1.585,1.8864,1.93],[1.0425,4.9319,1.3741,1.634],[3.1276,4.9319,1.3741,1.634],[5.2127,4.9319,1.3741,1.634],[7.2978,4.9319,1.3741,1.634],[9.3829,4.9319,1.3741,1.634],[1.0425,7.5382,1.3741,1.634],[3.1276,7.5382,1.3741,1.634],[5.2127,7.5382,1.3741,1.634],[7.2978,7.5382,1.3741,1.634],[9.3829,7.5382,1.3741,1.634],[1.0425,10.1444,1.3741,1.634],[3.1276,10.1444,1.3741,1.634],[5.2127,10.1444,1.3741,1.634],[7.2978,10.1444,1.3741,1.634],[9.3829,10.1444,1.3741,1.634]]],
[164.0,124.25291,60.19024,-32.34309,1.46108,10.46217,8.00125,8.78851,14.0,21.0,0.0,3.72139,[[0.8718,4.9441,1.3458,1.6841],[2.6155,4.9441,1.3458,1.6841],[4.3592,4.9441,1.3458,1.6841],[6.1029,4.9441,1.3458,1.6841],[7.8466,4.9441,1.3458,1.6841],[0.8718,7.5884,1.3458,1.6841],[2.6155,7.5884,1.3458,1.6841],[4.3592,7.5884,1.3458,1.6841],[6.1029,7.5884,1.3458,1.6841],[7.8466,7.5884,1.3458,1.6841],[9.5903,7.5884,1.3458,1.6841]]],
[166.0,121.80701,72.09143,-19.72457,1.63196,4.21673,5.28686,2.6635,2.0,21.0,1.0,1.0,[[1.0542,1.489,1.3006,1.5671],[3.1625,1.489,1.3006,1.5671]]],
[165.0,124.30273,70.62757,-31.21506,1.63196,6.95138,7.68844,11.49049,2.0,21.0,1.0,3.6635,[[1.7378,1.585,1.96,1.93],[1.1586,4.989,1.3006,1.5671],[3.4757,4.989,1.3006,1.5671],[5.7928,4.989,1.3006,1.5671],[1.1586,7.6525,1.3006,1.5671],[3.4757,7.6525,1.3006,1.5671],[5.7928,7.6525,1.3006,1.5671],[1.1586,10.316,1.3006,1.5671],[3.4757,10.316,1.3006,1.5671],[5.7928,10.316,1.3006,1.5671]]],
[167.0,124.47412,77.62246,-30.46021,1.78111,8.32535,8.78634,14.0537,2.0,21.0,0.0,1.0,[[1.3876,1.585,1.96,1.93],[6.9378,1.585,1.96,1.93],[1.0407,4.9269,1.3146,1.7577],[3.122,4.9269,1.3146,1.7577],[5.2033,4.9269,1.3146,1.7577],[7.2847,4.9269,1.3146,1.7577],[1.0407,7.5653,1.3146,1.7577],[3.122,7.5653,1.3146,1.7577],[5.2033,7.5653,1.3146,1.7577],[7.2847,7.5653,1.3146,1.7577],[1.0407,10.2037,1.3146,1.7577],[3.122,10.2037,1.3146,1.7577],[5.2033,10.2037,1.3146,1.7577],[7.2847,10.2037,1.3146,1.7577],[1.0407,12.8421,1.3146,1.7577],[3.122,12.8421,1.3146,1.7577],[5.2033,12.8421,1.3146,1.7577],[7.2847,12.8421,1.3146,1.7577]]],
[169.0,118.75257,84.47746,-14.70771,1.90923,3.80642,4.21244,5.67546,2.0,21.0,0.0,2.12215,[[0.9516,1.649,1.2775,1.6921],[2.8548,1.649,1.2775,1.6921],[0.9516,4.4867,1.2775,1.6921],[2.8548,4.4867,1.2775,1.6921]]],
[168.0,122.7304,85.78355,-29.55862,1.90923,6.14785,8.39827,14.85091,2.0,21.0,0.0,7.79761,[[1.537,1.585,1.96,1.93],[1.0246,5.149,1.2775,1.6921],[3.0739,5.149,1.2775,1.6921],[5.1232,5.149,1.2775,1.6921],[1.0246,7.9867,1.2775,1.6921],[3.0739,7.9867,1.2775,1.6921],[5.1232,7.9867,1.2775,1.6921],[1.0246,10.8244,1.2775,1.6921],[3.0739,10.8244,1.2775,1.6921],[5.1232,10.8244,1.2775,1.6921],[1.0246,13.6622,1.2775,1.6921],[3.0739,13.6622,1.2775,1.6921],[5.1232,13.6622,1.2775,1.6921]]],
[170.0,121.12989,91.82287,-28.89677,2.03012,10.96424,8.34215,12.06873,7.0,22.0,0.0,1.0,[[1.0964,5.1293,1.3274,1.7048],[3.2893,5.1293,1.3274,1.7048],[5.4821,5.1293,1.3274,1.7048],[7.675,5.1293,1.3274,1.7048],[9.8678,5.1293,1.3274,1.7048],[1.0964,7.9855,1.3274,1.7048],[3.2893,7.9855,1.3274,1.7048],[5.4821,7.9855,1.3274,1.7048],[7.675,7.9855,1.3274,1.7048],[9.8678,7.9855,1.3274,1.7048],[1.0964,10.8418,1.3274,1.7048],[3.2893,10.8418,1.3274,1.7048],[5.4821,10.8418,1.3274,1.7048],[7.675,10.8418,1.3274,1.7048],[9.8678,10.8418,1.3274,1.7048]]],
[172.0,110.81805,102.10078,-13.67923,2.1253,3.74624,3.55519,5.27256,14.0,20.0,0.0,2.05741,[[0.9366,1.4496,1.2571,1.6515],[2.8097,1.4496,1.2571,1.6515],[0.9366,4.0859,1.2571,1.6515]]],
[171.0,115.30069,101.13042,-27.72434,2.1253,7.15804,6.85523,14.04511,14.0,20.0,0.0,7.32996,[[5.3685,1.585,1.96,1.93],[0.8948,4.9496,1.2571,1.6515],[2.6843,4.9496,1.2571,1.6515],[4.4738,4.9496,1.2571,1.6515],[6.2633,4.9496,1.2571,1.6515],[0.8948,7.5859,1.2571,1.6515],[2.6843,7.5859,1.2571,1.6515],[4.4738,7.5859,1.2571,1.6515],[6.2633,7.5859,1.2571,1.6515],[0.8948,10.2222,1.2571,1.6515],[2.6843,10.2222,1.2571,1.6515],[4.4738,10.2222,1.2571,1.6515],[6.2633,10.2222,1.2571,1.6515],[0.8948,12.8585,1.2571,1.6515],[2.6843,12.8585,1.2571,1.6515],[4.4738,12.8585,1.2571,1.6515],[6.2633,12.8585,1.2571,1.6515]]],
[173.0,112.03089,107.54851,-26.95896,2.17486,6.26536,8.94905,16.89892,11.0,21.0,0.0,1.0,[[4.699,1.585,1.96,1.93],[1.0442,5.011,1.2017,1.7061],[3.1327,5.011,1.2017,1.7061],[5.2211,5.011,1.2017,1.7061],[1.0442,7.6908,1.2017,1.7061],[3.1327,7.6908,1.2017,1.7061],[5.2211,7.6908,1.2017,1.7061],[1.0442,10.3705,1.2017,1.7061],[3.1327,10.3705,1.2017,1.7061],[5.2211,10.3705,1.2017,1.7061],[1.0442,13.0503,1.2017,1.7061],[3.1327,13.0503,1.2017,1.7061],[5.2211,13.0503,1.2017,1.7061],[1.0442,15.7301,1.2017,1.7061],[3.1327,15.7301,1.2017,1.7061],[5.2211,15.7301,1.2017,1.7061]]],
[264.0,-84.18253,-2.25324,-36.62778,-0.29006,7.0,7.0,22.28602,2.0,21.0,1.0,0.0,[[5.25,1.585,1.96,1.93],[0.875,4.9313,1.3075,1.7362],[2.625,4.9313,1.3075,1.7362],[4.375,4.9313,1.3075,1.7362],[6.125,4.9313,1.3075,1.7362],[0.875,7.6151,1.3075,1.7362],[2.625,7.6151,1.3075,1.7362],[4.375,7.6151,1.3075,1.7362],[6.125,7.6151,1.3075,1.7362],[0.875,10.2988,1.3075,1.7362],[4.375,10.2988,1.3075,1.7362],[6.125,10.2988,1.3075,1.7362],[0.875,12.9825,1.3075,1.7362],[2.625,12.9825,1.3075,1.7362],[4.375,12.9825,1.3075,1.7362],[6.125,12.9825,1.3075,1.7362],[0.875,15.6662,1.3075,1.7362],[2.625,15.6662,1.3075,1.7362],[4.375,15.6662,1.3075,1.7362],[6.125,15.6662,1.3075,1.7362],[0.875,18.3499,1.3075,1.7362],[2.625,18.3499,1.3075,1.7362],[4.375,18.3499,1.3075,1.7362],[6.125,18.3499,1.3075,1.7362],[0.875,21.0336,1.3075,1.7362],[4.375,21.0336,1.3075,1.7362],[6.125,21.0336,1.3075,1.7362]]],
[268.0,-131.89708,118.45965,-36.2109,-1.63821,5.50042,5.26078,2.60005,9.0,21.0,0.0,1.0,[[1.3751,1.4125,1.2037,1.6818],[4.1253,1.4125,1.2037,1.6818]]],
[267.0,-134.94121,121.68889,-50.11111,-1.63821,9.80566,8.51552,13.90021,9.0,21.0,0.0,3.60005,[[4.9028,1.585,1.96,1.93],[8.1714,1.585,1.96,1.93],[1.2257,4.9125,1.2037,1.6818],[3.6771,4.9125,1.2037,1.6818],[6.1285,4.9125,1.2037,1.6818],[8.58,4.9125,1.2037,1.6818],[1.2257,7.5126,1.2037,1.6818],[3.6771,7.5126,1.2037,1.6818],[8.58,7.5126,1.2037,1.6818],[1.2257,10.1127,1.2037,1.6818],[3.6771,10.1127,1.2037,1.6818],[8.58,10.1127,1.2037,1.6818],[1.2257,12.7127,1.2037,1.6818],[3.6771,12.7127,1.2037,1.6818],[6.1285,12.7127,1.2037,1.6818],[8.58,12.7127,1.2037,1.6818]]],
[270.0,-132.39248,111.18544,-31.63228,-1.45792,5.41203,6.21954,2.82119,2.0,20.0,1.0,2.34429,[[0.902,1.6604,1.2291,1.577],[2.706,1.6604,1.2291,1.577],[4.51,1.6604,1.2291,1.577]]],
[269.0,-135.10232,111.85183,-49.23822,-1.45792,10.55337,8.83707,17.60594,2.0,20.0,1.0,5.16548,[[0.8794,5.1604,1.2291,1.577],[2.6383,5.1604,1.2291,1.577],[4.3972,5.1604,1.2291,1.577],[6.1561,5.1604,1.2291,1.577],[7.915,5.1604,1.2291,1.577],[9.6739,5.1604,1.2291,1.577],[0.8794,7.9816,1.2291,1.577],[2.6383,7.9816,1.2291,1.577],[4.3972,7.9816,1.2291,1.577],[6.1561,7.9816,1.2291,1.577],[7.915,7.9816,1.2291,1.577],[9.6739,7.9816,1.2291,1.577],[0.8794,10.8028,1.2291,1.577],[2.6383,10.8028,1.2291,1.577],[4.3972,10.8028,1.2291,1.577],[6.1561,10.8028,1.2291,1.577],[7.915,10.8028,1.2291,1.577],[9.6739,10.8028,1.2291,1.577],[0.8794,13.624,1.2291,1.577],[2.6383,13.624,1.2291,1.577],[4.3972,13.624,1.2291,1.577],[6.1561,13.624,1.2291,1.577],[7.915,13.624,1.2291,1.577],[9.6739,13.624,1.2291,1.577],[0.8794,16.4452,1.2291,1.577],[2.6383,16.4452,1.2291,1.577],[4.3972,16.4452,1.2291,1.577],[6.1561,16.4452,1.2291,1.577],[7.915,16.4452,1.2291,1.577],[9.6739,16.4452,1.2291,1.577]]],
[271.0,-132.96818,99.67251,-48.11966,-1.33999,6.05278,7.97574,14.10483,7.0,22.0,0.0,3.55292,[[4.5396,1.585,1.96,1.93],[1.0088,4.926,1.229,1.7146],[3.0264,4.926,1.229,1.7146],[5.044,4.926,1.229,1.7146],[1.0088,7.5773,1.229,1.7146],[3.0264,7.5773,1.229,1.7146],[5.044,7.5773,1.229,1.7146],[1.0088,10.2285,1.229,1.7146],[3.0264,10.2285,1.229,1.7146],[5.044,10.2285,1.229,1.7146],[1.0088,12.8797,1.229,1.7146],[3.0264,12.8797,1.229,1.7146],[5.044,12.8797,1.229,1.7146]]],
[272.0,-133.1266,93.35757,-47.56074,-1.30151,10.96821,9.54725,14.76257,11.0,22.0,0.0,2.7,[[1.0968,5.1991,1.1904,1.6055],[5.4841,5.1991,1.1904,1.6055],[7.6777,5.1991,1.1904,1.6055],[9.8714,5.1991,1.1904,1.6055],[1.0968,8.0148,1.1904,1.6055],[3.2905,8.0148,1.1904,1.6055],[7.6777,8.0148,1.1904,1.6055],[9.8714,8.0148,1.1904,1.6055],[1.0968,10.8304,1.1904,1.6055],[3.2905,10.8304,1.1904,1.6055],[5.4841,10.8304,1.1904,1.6055],[7.6777,10.8304,1.1904,1.6055],[9.8714,10.8304,1.1904,1.6055],[1.0968,13.646,1.1904,1.6055],[3.2905,13.646,1.1904,1.6055],[5.4841,13.646,1.1904,1.6055],[7.6777,13.646,1.1904,1.6055],[9.8714,13.646,1.1904,1.6055]]],
[274.0,-126.11377,83.78441,-32.0637,-1.31142,4.53421,4.52493,2.7369,7.0,20.0,0.0,1.0,[[1.1336,1.5063,1.357,1.7567],[3.4007,1.5063,1.357,1.7567]]],
[273.0,-129.72257,82.90316,-46.5113,-1.31142,6.07912,8.23903,14.4476,7.0,20.0,0.0,3.7369,[[1.0132,5.0063,1.357,1.7567],[3.0396,5.0063,1.357,1.7567],[5.0659,5.0063,1.357,1.7567],[1.0132,7.7432,1.357,1.7567],[3.0396,7.7432,1.357,1.7567],[5.0659,7.7432,1.357,1.7567],[1.0132,10.4801,1.357,1.7567],[3.0396,10.4801,1.357,1.7567],[5.0659,10.4801,1.357,1.7567],[1.0132,13.217,1.357,1.7567],[3.0396,13.217,1.357,1.7567],[5.0659,13.217,1.357,1.7567]]],
[276.0,-124.31744,74.1189,-34.07233,-1.36076,4.95089,5.5094,2.77667,5.0,22.0,0.0,2.74652,[[1.2377,1.652,1.3344,1.6421],[3.7132,1.652,1.3344,1.6421]]],
[275.0,-128.16431,77.03199,-45.90235,-1.36076,9.44084,8.66437,11.83002,5.0,22.0,0.0,5.52319,[[0.9441,5.152,1.3344,1.6421],[2.8323,5.152,1.3344,1.6421],[4.7204,5.152,1.3344,1.6421],[6.6086,5.152,1.3344,1.6421],[8.4968,5.152,1.3344,1.6421],[0.9441,7.9287,1.3344,1.6421],[2.8323,7.9287,1.3344,1.6421],[4.7204,7.9287,1.3344,1.6421],[6.6086,7.9287,1.3344,1.6421],[8.4968,7.9287,1.3344,1.6421],[0.9441,10.7054,1.3344,1.6421],[2.8323,10.7054,1.3344,1.6421],[4.7204,10.7054,1.3344,1.6421],[6.6086,10.7054,1.3344,1.6421],[8.4968,10.7054,1.3344,1.6421]]],
[278.0,-120.9597,64.65993,-30.39165,-1.44483,6.21145,4.67984,5.42472,8.0,21.0,0.0,2.75613,[[1.0352,1.502,1.2913,1.6224],[3.1057,1.502,1.2913,1.6224],[5.1762,1.502,1.2913,1.6224],[1.0352,4.2144,1.2913,1.6224],[3.1057,4.2144,1.2913,1.6224],[5.1762,4.2144,1.2913,1.6224]]],
[277.0,-125.40943,66.11835,-44.7411,-1.44483,10.59691,8.91108,14.34945,8.0,21.0,0.0,8.18086,[[1.3246,1.585,1.9292,1.93],[3.9738,1.585,1.9292,1.93],[6.6231,1.585,1.9292,1.93],[1.0597,5.002,1.2913,1.6224],[3.1791,5.002,1.2913,1.6224],[5.2985,5.002,1.2913,1.6224],[7.4178,5.002,1.2913,1.6224],[9.5372,5.002,1.2913,1.6224],[1.0597,7.7144,1.2913,1.6224],[3.1791,7.7144,1.2913,1.6224],[5.2985,7.7144,1.2913,1.6224],[7.4178,7.7144,1.2913,1.6224],[1.0597,10.4267,1.2913,1.6224],[3.1791,10.4267,1.2913,1.6224],[5.2985,10.4267,1.2913,1.6224],[7.4178,10.4267,1.2913,1.6224],[9.5372,10.4267,1.2913,1.6224],[1.0597,13.1391,1.2913,1.6224],[3.1791,13.1391,1.2913,1.6224],[5.2985,13.1391,1.2913,1.6224],[7.4178,13.1391,1.2913,1.6224],[9.5372,13.1391,1.2913,1.6224]]],
[279.0,-124.076,55.5855,-43.64409,-1.45586,10.30262,8.80658,11.38952,8.0,21.0,0.0,1.0,[[1.2878,1.585,1.8557,1.93],[6.4391,1.585,1.8557,1.93],[9.0148,1.585,1.8557,1.93],[1.2878,4.9848,1.2139,1.5865],[3.8635,4.9848,1.2139,1.5865],[6.4391,4.9848,1.2139,1.5865],[1.2878,7.6146,1.2139,1.5865],[3.8635,7.6146,1.2139,1.5865],[6.4391,7.6146,1.2139,1.5865],[9.0148,7.6146,1.2139,1.5865],[1.2878,10.2445,1.2139,1.5865],[3.8635,10.2445,1.2139,1.5865],[6.4391,10.2445,1.2139,1.5865],[9.0148,10.2445,1.2139,1.5865]]],
[280.0,-123.87343,45.14117,-42.61317,-1.37975,9.78366,8.69668,8.94539,11.0,20.0,1.0,1.0,[[2.9351,5.0939,1.3837,1.5777],[4.8918,5.0939,1.3837,1.5777],[6.8486,5.0939,1.3837,1.5777],[8.8053,5.0939,1.3837,1.5777],[2.9351,7.8166,1.3837,1.5777],[4.8918,7.8166,1.3837,1.5777],[6.8486,7.8166,1.3837,1.5777],[8.8053,7.8166,1.3837,1.5777]]],
[281.0,-121.97984,35.3969,-41.66983,-1.2565,7.17641,9.10555,11.43989,2.0,20.0,0.0,3.40571,[[5.3823,1.585,1.96,1.93],[0.8971,5.0062,1.3298,1.6378],[2.6912,5.0062,1.3298,1.6378],[4.4853,5.0062,1.3298,1.6378],[6.2794,5.0062,1.3298,1.6378],[0.8971,7.6528,1.3298,1.6378],[2.6912,7.6528,1.3298,1.6378],[4.4853,7.6528,1.3298,1.6378],[6.2794,7.6528,1.3298,1.6378],[0.8971,10.2994,1.3298,1.6378],[2.6912,10.2994,1.3298,1.6378],[4.4853,10.2994,1.3298,1.6378],[6.2794,10.2994,1.3298,1.6378]]],
[282.0,-119.70209,28.4251,-40.99713,-1.11798,7.39755,9.94019,12.04348,7.0,21.0,0.0,2.7,[[1.2329,5.2248,1.3675,1.6181],[6.1646,5.2248,1.3675,1.6181],[1.2329,8.0726,1.3675,1.6181],[3.6988,8.0726,1.3675,1.6181],[6.1646,8.0726,1.3675,1.6181],[1.2329,10.9204,1.3675,1.6181],[3.6988,10.9204,1.3675,1.6181],[6.1646,10.9204,1.3675,1.6181]]],
[284.0,-112.53675,22.74354,-28.27847,-0.97741,3.34882,4.79174,2.84775,13.0,20.0,0.0,1.54374,[[0.8372,1.6123,1.2295,1.6965],[2.5116,1.6123,1.2295,1.6965]]],
[283.0,-115.55637,22.1933,-40.32172,-0.97741,5.99191,7.60284,12.04325,13.0,20.0,0.0,4.39149,[[2.996,5.1123,1.2295,1.6965],[4.9933,5.1123,1.2295,1.6965],[0.9987,7.96,1.2295,1.6965],[2.996,7.96,1.2295,1.6965],[4.9933,7.96,1.2295,1.6965],[0.9987,10.8078,1.2295,1.6965],[2.996,10.8078,1.2295,1.6965],[4.9933,10.8078,1.2295,1.6965]]],
[285.0,-112.19364,17.20988,-39.79001,-0.84906,6.06424,7.691,11.45166,9.0,21.0,0.0,1.0,[[4.5482,1.585,1.96,1.93],[1.0107,4.9418,1.1947,1.7087],[3.0321,4.9418,1.1947,1.7087],[5.0535,4.9418,1.1947,1.7087],[1.0107,7.5923,1.1947,1.7087],[3.0321,7.5923,1.1947,1.7087],[5.0535,7.5923,1.1947,1.7087],[1.0107,10.2429,1.1947,1.7087],[3.0321,10.2429,1.1947,1.7087],[5.0535,10.2429,1.1947,1.7087]]],
[286.0,-108.17291,12.64357,-39.26792,-0.71471,7.17461,7.53439,13.90357,7.0,20.0,0.0,4.01648,[[0.8968,4.931,1.327,1.579],[2.6905,4.931,1.327,1.579],[6.2778,4.931,1.327,1.579],[0.8968,7.5319,1.327,1.579],[2.6905,7.5319,1.327,1.579],[4.4841,7.5319,1.327,1.579],[6.2778,7.5319,1.327,1.579],[0.8968,10.1328,1.327,1.579],[4.4841,10.1328,1.327,1.579],[6.2778,10.1328,1.327,1.579],[0.8968,12.7337,1.327,1.579],[4.4841,12.7337,1.327,1.579],[6.2778,12.7337,1.327,1.579]]],
[287.0,-103.2615,7.07725,-38.67213,-0.55088,11.02055,8.68095,14.15144,7.0,20.0,0.0,1.0,[[1.3776,1.585,1.96,1.93],[6.8878,1.585,1.96,1.93],[9.643,1.585,1.96,1.93],[1.1021,5.0202,1.2703,1.5989],[3.3062,5.0202,1.2703,1.5989],[5.5103,5.0202,1.2703,1.5989],[9.9185,5.0202,1.2703,1.5989],[1.1021,7.6831,1.2703,1.5989],[3.3062,7.6831,1.2703,1.5989],[5.5103,7.6831,1.2703,1.5989],[7.7144,7.6831,1.2703,1.5989],[9.9185,7.6831,1.2703,1.5989],[1.1021,10.3459,1.2703,1.5989],[3.3062,10.3459,1.2703,1.5989],[5.5103,10.3459,1.2703,1.5989],[7.7144,10.3459,1.2703,1.5989],[9.9185,10.3459,1.2703,1.5989],[1.1021,13.0088,1.2703,1.5989],[3.3062,13.0088,1.2703,1.5989],[5.5103,13.0088,1.2703,1.5989],[7.7144,13.0088,1.2703,1.5989],[9.9185,13.0088,1.2703,1.5989]]],
[289.0,-92.02435,4.88265,-20.23982,-0.42015,4.55729,4.3896,2.81193,5.0,20.0,0.0,3.05902,[[3.418,1.5943,1.3006,1.6602]]],
[288.0,-93.08519,2.69969,-37.79947,-0.42015,5.96735,6.81541,17.55964,5.0,20.0,0.0,5.87094,[[2.9837,5.0943,1.3006,1.6602],[4.9728,5.0943,1.3006,1.6602],[0.9946,7.9063,1.3006,1.6602],[2.9837,7.9063,1.3006,1.6602],[4.9728,7.9063,1.3006,1.6602],[2.9837,10.7182,1.3006,1.6602],[4.9728,10.7182,1.3006,1.6602],[0.9946,13.5301,1.3006,1.6602],[2.9837,13.5301,1.3006,1.6602],[4.9728,13.5301,1.3006,1.6602],[0.9946,16.342,1.3006,1.6602],[2.9837,16.342,1.3006,1.6602],[4.9728,16.342,1.3006,1.6602]]],
[290.0,-87.863,-0.28961,-37.34392,-0.35547,3.84764,7.47425,14.61895,13.0,21.0,0.0,2.7,[[0.9619,5.1207,1.287,1.6261],[2.8857,5.1207,1.287,1.6261],[0.9619,7.9005,1.287,1.6261],[2.8857,7.9005,1.287,1.6261],[0.9619,10.6802,1.287,1.6261],[2.8857,13.4599,1.287,1.6261]]],
[292.0,-74.40654,-0.51199,-13.73887,-0.21971,4.93507,3.97204,2.7518,6.0,20.0,0.0,2.71122,[[0.8225,1.6286,1.2545,1.5695],[2.4675,1.6286,1.2545,1.5695],[4.1126,1.6286,1.2545,1.5695]]],
[291.0,-76.94158,-3.19172,-36.50147,-0.21971,7.03386,7.13986,22.76259,6.0,20.0,0.0,5.46302,[[1.7585,1.585,1.96,1.93],[0.8792,5.1286,1.2545,1.5695],[2.6377,5.1286,1.2545,1.5695],[4.3962,5.1286,1.2545,1.5695],[6.1546,5.1286,1.2545,1.5695],[0.8792,7.8804,1.2545,1.5695],[2.6377,7.8804,1.2545,1.5695],[4.3962,7.8804,1.2545,1.5695],[6.1546,7.8804,1.2545,1.5695],[0.8792,10.6322,1.2545,1.5695],[2.6377,10.6322,1.2545,1.5695],[4.3962,10.6322,1.2545,1.5695],[6.1546,10.6322,1.2545,1.5695],[0.8792,13.384,1.2545,1.5695],[2.6377,13.384,1.2545,1.5695],[4.3962,13.384,1.2545,1.5695],[6.1546,13.384,1.2545,1.5695],[0.8792,16.1358,1.2545,1.5695],[2.6377,16.1358,1.2545,1.5695],[4.3962,16.1358,1.2545,1.5695],[6.1546,16.1358,1.2545,1.5695],[0.8792,18.8876,1.2545,1.5695],[2.6377,18.8876,1.2545,1.5695],[4.3962,18.8876,1.2545,1.5695],[6.1546,18.8876,1.2545,1.5695],[0.8792,21.6394,1.2545,1.5695],[2.6377,21.6394,1.2545,1.5695],[4.3962,21.6394,1.2545,1.5695],[6.1546,21.6394,1.2545,1.5695]]],
[293.0,-70.18794,-5.3141,-35.98386,-0.15527,10.52677,8.73473,14.81338,12.0,22.0,0.0,3.90916,[[1.3158,1.585,1.9117,1.93],[3.9475,1.585,1.9117,1.93],[6.5792,1.585,1.9117,1.93],[1.0527,5.2055,1.263,1.6335],[3.158,5.2055,1.263,1.6335],[5.2634,5.2055,1.263,1.6335],[7.3687,5.2055,1.263,1.6335],[9.4741,5.2055,1.263,1.6335],[1.0527,8.0338,1.263,1.6335],[3.158,8.0338,1.263,1.6335],[5.2634,8.0338,1.263,1.6335],[7.3687,8.0338,1.263,1.6335],[9.4741,8.0338,1.263,1.6335],[1.0527,10.8622,1.263,1.6335],[3.158,10.8622,1.263,1.6335],[5.2634,10.8622,1.263,1.6335],[7.3687,10.8622,1.263,1.6335],[9.4741,10.8622,1.263,1.6335],[1.0527,13.6905,1.263,1.6335],[3.158,13.6905,1.263,1.6335],[5.2634,13.6905,1.263,1.6335],[7.3687,13.6905,1.263,1.6335],[9.4741,13.6905,1.263,1.6335]]],
[295.0,-57.21519,-5.10317,-17.60446,-0.13894,8.37465,5.97656,5.64025,1.0,22.0,0.0,4.056,[[3.1405,1.5598,1.3243,1.7248],[5.2342,1.5598,1.3243,1.7248],[7.3278,1.5598,1.3243,1.7248],[1.0468,4.3799,1.3243,1.7248],[5.2342,4.3799,1.3243,1.7248],[7.3278,4.3799,1.3243,1.7248]]],
[294.0,-59.90652,-7.93535,-35.20508,-0.13894,11.02873,9.15418,17.60062,1.0,22.0,0.0,9.69625,[[4.1358,1.585,1.96,1.93],[6.893,1.585,1.96,1.93],[9.6501,1.585,1.96,1.93],[1.1029,5.0598,1.3243,1.7248],[3.3086,5.0598,1.3243,1.7248],[5.5144,5.0598,1.3243,1.7248],[7.7201,5.0598,1.3243,1.7248],[9.9259,5.0598,1.3243,1.7248],[1.1029,7.8799,1.3243,1.7248],[3.3086,7.8799,1.3243,1.7248],[5.5144,7.8799,1.3243,1.7248],[7.7201,7.8799,1.3243,1.7248],[9.9259,7.8799,1.3243,1.7248],[1.1029,10.7001,1.3243,1.7248],[3.3086,10.7001,1.3243,1.7248],[5.5144,10.7001,1.3243,1.7248],[7.7201,10.7001,1.3243,1.7248],[9.9259,10.7001,1.3243,1.7248],[1.1029,13.5202,1.3243,1.7248],[3.3086,13.5202,1.3243,1.7248],[5.5144,13.5202,1.3243,1.7248],[7.7201,13.5202,1.3243,1.7248],[9.9259,13.5202,1.3243,1.7248],[1.1029,16.3403,1.3243,1.7248],[3.3086,16.3403,1.3243,1.7248],[5.5144,16.3403,1.3243,1.7248],[7.7201,16.3403,1.3243,1.7248],[9.9259,16.3403,1.3243,1.7248]]],
[296.0,-48.82576,-8.47506,-34.35541,-0.12968,9.87962,8.70559,14.08673,13.0,21.0,0.0,3.50017,[[0.988,4.9216,1.3219,1.7348],[2.9639,4.9216,1.3219,1.7348],[4.9398,4.9216,1.3219,1.7348],[6.9157,4.9216,1.3219,1.7348],[8.8917,4.9216,1.3219,1.7348],[0.988,7.5683,1.3219,1.7348],[2.9639,7.5683,1.3219,1.7348],[4.9398,7.5683,1.3219,1.7348],[6.9157,7.5683,1.3219,1.7348],[8.8917,7.5683,1.3219,1.7348],[0.988,10.2149,1.3219,1.7348],[2.9639,10.2149,1.3219,1.7348],[4.9398,10.2149,1.3219,1.7348],[6.9157,10.2149,1.3219,1.7348],[8.8917,10.2149,1.3219,1.7348],[0.988,12.8616,1.3219,1.7348],[2.9639,12.8616,1.3219,1.7348],[4.9398,12.8616,1.3219,1.7348],[6.9157,12.8616,1.3219,1.7348]]],
[297.0,-38.93933,-9.15924,-33.56735,-0.1168,11.40295,6.82069,14.42567,1.0,20.0,1.0,1.0,[[0.9502,5.0887,1.2066,1.674],[2.8507,5.0887,1.2066,1.674],[4.7512,5.0887,1.2066,1.674],[6.6517,5.0887,1.2066,1.674],[8.5522,5.0887,1.2066,1.674],[10.4527,5.0887,1.2066,1.674],[0.9502,7.8201,1.2066,1.674],[2.8507,7.8201,1.2066,1.674],[4.7512,7.8201,1.2066,1.674],[6.6517,7.8201,1.2066,1.674],[10.4527,7.8201,1.2066,1.674],[0.9502,10.5515,1.2066,1.674],[2.8507,10.5515,1.2066,1.674],[4.7512,10.5515,1.2066,1.674],[6.6517,10.5515,1.2066,1.674],[8.5522,10.5515,1.2066,1.674],[10.4527,10.5515,1.2066,1.674],[0.9502,13.2829,1.2066,1.674],[2.8507,13.2829,1.2066,1.674],[4.7512,13.2829,1.2066,1.674],[6.6517,13.2829,1.2066,1.674],[8.5522,13.2829,1.2066,1.674],[10.4527,13.2829,1.2066,1.674]]],
[298.0,-27.75676,-12.08178,-32.6359,-0.09279,6.77722,9.33462,11.54661,1.0,20.0,1.0,2.7,[[5.0829,1.585,1.96,1.93],[1.1295,4.9492,1.2846,1.7443],[3.3886,4.9492,1.2846,1.7443],[1.1295,7.6314,1.2846,1.7443],[3.3886,7.6314,1.2846,1.7443],[5.6477,7.6314,1.2846,1.7443],[1.1295,10.3136,1.2846,1.7443],[3.3886,10.3136,1.2846,1.7443],[5.6477,10.3136,1.2846,1.7443]]],
[300.0,-19.69562,-7.72682,-20.10544,-0.06416,4.15661,4.23317,2.82334,12.0,22.0,0.0,1.50854,[[1.0392,1.6336,1.373,1.7508],[3.1175,1.6336,1.373,1.7508]]],
[299.0,-20.8961,-11.71565,-32.07546,-0.06416,6.35316,8.29076,11.97002,12.0,22.0,0.0,4.33188,[[1.5883,1.585,1.96,1.93],[0.7941,5.1336,1.2283,1.7508],[2.3824,5.1336,1.2283,1.7508],[3.9707,5.1336,1.2283,1.7508],[5.559,5.1336,1.2283,1.7508],[0.7941,7.957,1.2283,1.7508],[2.3824,7.957,1.2283,1.7508],[3.9707,7.957,1.2283,1.7508],[5.559,7.957,1.2283,1.7508],[0.7941,10.7803,1.2283,1.7508],[2.3824,10.7803,1.2283,1.7508],[3.9707,10.7803,1.2283,1.7508],[5.559,10.7803,1.2283,1.7508]]],
[301.0,-13.50228,-12.16981,-31.46207,-0.01595,8.04285,7.91779,11.88325,13.0,21.0,0.0,2.8661,[[4.0214,1.585,1.96,1.93],[6.7024,1.585,1.96,1.93],[0.8043,5.0957,1.2486,1.6546],[2.4129,5.0957,1.2486,1.6546],[4.0214,5.0957,1.2486,1.6546],[5.63,5.0957,1.2486,1.6546],[7.2386,5.0957,1.2486,1.6546],[0.8043,7.8902,1.2486,1.6546],[2.4129,7.8902,1.2486,1.6546],[4.0214,7.8902,1.2486,1.6546],[5.63,7.8902,1.2486,1.6546],[7.2386,7.8902,1.2486,1.6546],[0.8043,10.6846,1.2486,1.6546],[2.4129,10.6846,1.2486,1.6546],[4.0214,10.6846,1.2486,1.6546],[5.63,10.6846,1.2486,1.6546]]],
[302.0,-5.41962,-12.79741,-30.79213,0.04168,8.98101,8.97226,11.62943,6.0,21.0,0.0,5.23153,[[5.6131,5.0553,1.215,1.6469],[7.8584,5.0553,1.215,1.6469],[1.1226,7.7652,1.215,1.6469],[3.3679,7.7652,1.215,1.6469],[5.6131,7.7652,1.215,1.6469],[7.8584,7.7652,1.215,1.6469],[1.1226,10.475,1.215,1.6469],[3.3679,10.475,1.215,1.6469],[5.6131,10.475,1.215,1.6469],[7.8584,10.475,1.215,1.6469]]],
[303.0,3.5769,-12.42192,-30.04028,0.04835,8.39134,8.47091,11.95506,5.0,22.0,1.0,4.0244,[[0.8391,5.1118,1.3183,1.7014],[2.5174,5.1118,1.3183,1.7014],[4.1957,5.1118,1.3183,1.7014],[5.8739,5.1118,1.3183,1.7014],[7.5522,5.1118,1.3183,1.7014],[0.8391,7.9301,1.3183,1.7014],[2.5174,7.9301,1.3183,1.7014],[4.1957,7.9301,1.3183,1.7014],[5.8739,7.9301,1.3183,1.7014],[0.8391,10.7485,1.3183,1.7014],[2.5174,10.7485,1.3183,1.7014],[4.1957,10.7485,1.3183,1.7014],[5.8739,10.7485,1.3183,1.7014],[7.5522,10.7485,1.3183,1.7014]]],
[304.0,11.93145,-10.91653,-29.33324,0.03801,7.11566,8.08648,14.01977,12.0,21.0,1.0,2.7,[[1.7789,1.585,1.96,1.93],[0.8895,4.9673,1.3578,1.6928],[2.6684,4.9673,1.3578,1.6928],[4.4473,4.9673,1.3578,1.6928],[6.2262,4.9673,1.3578,1.6928],[0.8895,7.5973,1.3578,1.6928],[2.6684,7.5973,1.3578,1.6928],[4.4473,7.5973,1.3578,1.6928],[6.2262,7.5973,1.3578,1.6928],[0.8895,10.2272,1.3578,1.6928],[2.6684,10.2272,1.3578,1.6928],[4.4473,10.2272,1.3578,1.6928],[6.2262,10.2272,1.3578,1.6928],[2.6684,12.8572,1.3578,1.6928],[4.4473,12.8572,1.3578,1.6928],[6.2262,12.8572,1.3578,1.6928]]],
[305.0,20.52739,-11.18829,-28.61538,0.05186,8.62187,7.84245,11.39744,1.0,20.0,1.0,2.7,[[1.437,1.585,1.96,1.93],[7.1849,1.585,1.96,1.93],[0.8622,4.9657,1.3583,1.731],[4.3109,4.9657,1.3583,1.731],[6.0353,4.9657,1.3583,1.731],[7.7597,4.9657,1.3583,1.731],[2.5866,7.5982,1.3583,1.731],[4.3109,7.5982,1.3583,1.731],[6.0353,7.5982,1.3583,1.731],[7.7597,7.5982,1.3583,1.731],[0.8622,10.2306,1.3583,1.731],[2.5866,10.2306,1.3583,1.731],[4.3109,10.2306,1.3583,1.731]]],
[306.0,29.15762,-10.74003,-27.90039,0.1065,10.99566,7.41084,14.75942,10.0,22.0,0.0,1.0,[[4.1234,1.585,1.96,1.93],[6.8723,1.585,1.96,1.93],[9.6212,1.585,1.96,1.93],[1.0996,5.129,1.3532,1.608],[3.2987,5.129,1.3532,1.608],[5.4978,5.129,1.3532,1.608],[7.697,5.129,1.3532,1.608],[9.8961,5.129,1.3532,1.608],[1.0996,7.9439,1.3532,1.608],[3.2987,7.9439,1.3532,1.608],[5.4978,7.9439,1.3532,1.608],[7.697,7.9439,1.3532,1.608],[1.0996,10.7587,1.3532,1.608],[3.2987,10.7587,1.3532,1.608],[5.4978,10.7587,1.3532,1.608],[7.697,10.7587,1.3532,1.608],[1.0996,13.5736,1.3532,1.608],[3.2987,13.5736,1.3532,1.608],[5.4978,13.5736,1.3532,1.608],[7.697,13.5736,1.3532,1.608],[9.8961,13.5736,1.3532,1.608]]],
[307.0,53.73,-6.24837,-25.82858,0.43142,9.9728,7.75279,14.41084,6.0,20.0,0.0,1.0,[[1.6621,1.585,1.96,1.93],[4.9864,1.585,1.96,1.93],[1.2466,5.1202,1.2994,1.5889],[6.233,5.1202,1.2994,1.5889],[8.7262,5.1202,1.2994,1.5889],[1.2466,7.8479,1.2994,1.5889],[3.7398,7.8479,1.2994,1.5889],[6.233,7.8479,1.2994,1.5889],[8.7262,7.8479,1.2994,1.5889],[1.2466,10.5756,1.2994,1.5889],[3.7398,10.5756,1.2994,1.5889],[6.233,10.5756,1.2994,1.5889],[8.7262,10.5756,1.2994,1.5889],[1.2466,13.3033,1.2994,1.5889],[3.7398,13.3033,1.2994,1.5889],[6.233,13.3033,1.2994,1.5889],[8.7262,13.3033,1.2994,1.5889]]],
[308.0,64.05659,-1.2936,-24.83224,0.61735,7.27631,7.64506,14.62068,10.0,21.0,0.0,1.0,[[1.2127,1.585,1.7054,1.93],[6.0636,1.585,1.7054,1.93],[0.9095,5.0746,1.2141,1.7119],[2.7286,5.0746,1.2141,1.7119],[4.5477,5.0746,1.2141,1.7119],[6.3668,5.0746,1.2141,1.7119],[0.9095,7.8548,1.2141,1.7119],[2.7286,7.8548,1.2141,1.7119],[4.5477,7.8548,1.2141,1.7119],[2.7286,10.6349,1.2141,1.7119],[4.5477,10.6349,1.2141,1.7119],[6.3668,10.6349,1.2141,1.7119],[0.9095,13.4151,1.2141,1.7119],[2.7286,13.4151,1.2141,1.7119],[4.5477,13.4151,1.2141,1.7119],[6.3668,13.4151,1.2141,1.7119]]],
[310.0,69.43088,7.76198,-7.15707,0.71925,3.96755,4.96326,5.40543,9.0,21.0,0.0,1.94331,[[0.9919,1.4773,1.2391,1.7223],[2.9757,1.4773,1.2391,1.7223],[0.9919,4.18,1.2391,1.7223],[2.9757,4.18,1.2391,1.7223]]],
[309.0,70.3349,2.55472,-24.17064,0.71925,7.30729,9.47628,17.01357,9.0,21.0,0.0,7.34874,[[1.2179,4.9773,1.2391,1.7223],[3.6536,4.9773,1.2391,1.7223],[6.0894,4.9773,1.2391,1.7223],[1.2179,7.68,1.2391,1.7223],[3.6536,7.68,1.2391,1.7223],[6.0894,7.68,1.2391,1.7223],[1.2179,10.3827,1.2391,1.7223],[3.6536,10.3827,1.2391,1.7223],[6.0894,10.3827,1.2391,1.7223],[1.2179,13.0855,1.2391,1.7223],[3.6536,13.0855,1.2391,1.7223],[6.0894,13.0855,1.2391,1.7223],[1.2179,15.7882,1.2391,1.7223],[3.6536,15.7882,1.2391,1.7223],[6.0894,15.7882,1.2391,1.7223]]],
[312.0,74.76754,10.62394,-6.3301,0.81877,5.32576,5.34686,5.46106,11.0,21.0,0.0,2.26279,[[0.8876,1.5185,1.3792,1.6976],[2.6629,1.5185,1.3792,1.6976],[4.4381,1.5185,1.3792,1.6976],[0.8876,4.249,1.3792,1.6976],[2.6629,4.249,1.3792,1.6976],[4.4381,4.249,1.3792,1.6976]]],
[311.0,75.88233,7.41738,-23.48274,0.81877,8.42155,8.35146,17.15265,11.0,21.0,0.0,7.72385,[[1.0527,5.0185,1.3792,1.6976],[3.1581,5.0185,1.3792,1.6976],[5.2635,5.0185,1.3792,1.6976],[7.3689,5.0185,1.3792,1.6976],[1.0527,7.749,1.3792,1.6976],[3.1581,7.749,1.3792,1.6976],[5.2635,7.749,1.3792,1.6976],[7.3689,7.749,1.3792,1.6976],[1.0527,10.4795,1.3792,1.6976],[3.1581,10.4795,1.3792,1.6976],[5.2635,10.4795,1.3792,1.6976],[7.3689,10.4795,1.3792,1.6976],[1.0527,13.2101,1.3792,1.6976],[3.1581,13.2101,1.3792,1.6976],[5.2635,13.2101,1.3792,1.6976],[7.3689,13.2101,1.3792,1.6976],[1.0527,15.9406,1.3792,1.6976],[3.1581,15.9406,1.3792,1.6976],[5.2635,15.9406,1.3792,1.6976],[7.3689,15.9406,1.3792,1.6976]]],
[313.0,80.8129,14.29727,-22.65773,0.90042,6.90283,7.46345,14.10275,7.0,21.0,0.0,3.81665,[[1.7257,1.585,1.96,1.93],[1.1505,4.9049,1.3369,1.6984],[3.4514,4.9049,1.3369,1.6984],[5.7524,4.9049,1.3369,1.6984],[1.1505,7.5556,1.3369,1.6984],[3.4514,7.5556,1.3369,1.6984],[5.7524,7.5556,1.3369,1.6984],[1.1505,10.2063,1.3369,1.6984],[3.4514,10.2063,1.3369,1.6984],[5.7524,10.2063,1.3369,1.6984],[1.1505,12.857,1.3369,1.6984],[3.4514,12.857,1.3369,1.6984],[5.7524,12.857,1.3369,1.6984]]],
[315.0,89.80678,30.14698,-6.38734,1.01458,5.71646,5.72985,2.78112,13.0,20.0,1.0,1.0,[[0.9527,1.6194,1.3775,1.629],[2.8582,1.6194,1.3775,1.629],[4.7637,1.6194,1.3775,1.629]]],
[314.0,91.4945,26.11604,-21.01182,1.01458,8.48124,9.29141,14.62448,13.0,20.0,1.0,3.78112,[[4.2406,1.585,1.96,1.93],[7.0677,1.585,1.96,1.93],[1.0602,5.1194,1.3775,1.629],[3.1805,5.1194,1.3775,1.629],[5.3008,5.1194,1.3775,1.629],[7.4211,5.1194,1.3775,1.629],[1.0602,7.9006,1.3775,1.629],[3.1805,7.9006,1.3775,1.629],[5.3008,7.9006,1.3775,1.629],[7.4211,7.9006,1.3775,1.629],[1.0602,10.6817,1.3775,1.629],[3.1805,10.6817,1.3775,1.629],[5.3008,10.6817,1.3775,1.629],[7.4211,10.6817,1.3775,1.629],[1.0602,13.4628,1.3775,1.629],[3.1805,13.4628,1.3775,1.629],[5.3008,13.4628,1.3775,1.629],[7.4211,13.4628,1.3775,1.629]]],
[316.0,96.00206,33.36861,-20.07294,1.05255,7.06927,9.32521,13.97852,6.0,20.0,0.0,1.0,[[1.7673,1.585,1.96,1.93],[0.8837,4.922,1.3364,1.6975],[2.651,4.922,1.3364,1.6975],[4.4183,4.922,1.3364,1.6975],[6.1856,4.922,1.3364,1.6975],[0.8837,7.5416,1.3364,1.6975],[2.651,7.5416,1.3364,1.6975],[4.4183,7.5416,1.3364,1.6975],[6.1856,7.5416,1.3364,1.6975],[0.8837,10.1612,1.3364,1.6975],[2.651,10.1612,1.3364,1.6975],[4.4183,10.1612,1.3364,1.6975],[6.1856,10.1612,1.3364,1.6975],[0.8837,12.7809,1.3364,1.6975],[2.651,12.7809,1.3364,1.6975],[4.4183,12.7809,1.3364,1.6975],[6.1856,12.7809,1.3364,1.6975]]],
[318.0,96.93772,42.28672,-10.20249,1.10009,4.96439,5.29315,5.45951,8.0,20.0,1.0,1.0,[[0.8274,1.5786,1.2473,1.6247],[2.4822,1.5786,1.2473,1.6247],[4.137,1.5786,1.2473,1.6247],[0.8274,4.3084,1.2473,1.6247],[2.4822,4.3084,1.2473,1.6247],[4.137,4.3084,1.2473,1.6247]]],
[317.0,99.07663,40.81926,-19.16201,1.10009,6.63906,7.86497,8.95951,8.0,20.0,1.0,6.45951,[[1.1065,5.0786,1.2473,1.6247],[3.3195,5.0786,1.2473,1.6247],[5.5325,5.0786,1.2473,1.6247],[1.1065,7.8084,1.2473,1.6247],[3.3195,7.8084,1.2473,1.6247],[5.5325,7.8084,1.2473,1.6247]]],
[319.0,101.5437,46.98855,-18.38658,1.16987,8.04477,7.42376,11.39695,6.0,21.0,0.0,1.0,[[1.3408,1.585,1.96,1.93],[4.0224,1.585,1.96,1.93],[1.3408,4.9796,1.2718,1.5751],[4.0224,4.9796,1.2718,1.5751],[6.704,4.9796,1.2718,1.5751],[1.3408,7.6119,1.2718,1.5751],[4.0224,7.6119,1.2718,1.5751],[6.704,7.6119,1.2718,1.5751],[1.3408,10.2443,1.2718,1.5751],[4.0224,10.2443,1.2718,1.5751],[6.704,10.2443,1.2718,1.5751]]],
[320.0,105.2426,54.18,-17.42912,1.27966,7.50917,8.7847,11.99947,7.0,21.0,0.0,1.0,[[3.7546,1.585,1.7831,1.93],[6.2576,1.585,1.7831,1.93],[1.2515,5.207,1.195,1.585],[3.7546,5.207,1.195,1.585],[6.2576,5.207,1.195,1.585],[1.2515,8.0401,1.195,1.585],[3.7546,8.0401,1.195,1.585],[6.2576,8.0401,1.195,1.585],[1.2515,10.8733,1.195,1.585],[3.7546,10.8733,1.195,1.585],[6.2576,10.8733,1.195,1.585]]],
[322.0,104.74603,64.47769,-4.72593,1.45301,7.15803,5.02965,5.52762,9.0,20.0,0.0,1.0,[[0.8948,1.5671,1.2675,1.658],[2.6843,1.5671,1.2675,1.658],[4.4738,1.5671,1.2675,1.658],[6.2633,1.5671,1.2675,1.658],[0.8948,4.3309,1.2675,1.658],[2.6843,4.3309,1.2675,1.658],[4.4738,4.3309,1.2675,1.658],[6.2633,4.3309,1.2675,1.658]]],
[321.0,108.39558,61.27516,-16.51735,1.45301,10.2243,9.03025,11.79143,9.0,20.0,0.0,6.52762,[[1.278,1.585,1.8361,1.93],[3.8341,1.585,1.8361,1.93],[8.9463,1.585,1.8361,1.93],[1.0224,5.0671,1.2675,1.658],[3.0673,5.0671,1.2675,1.658],[5.1122,5.0671,1.2675,1.658],[7.157,5.0671,1.2675,1.658],[9.2019,5.0671,1.2675,1.658],[1.0224,7.8309,1.2675,1.658],[3.0673,7.8309,1.2675,1.658],[7.157,7.8309,1.2675,1.658],[9.2019,7.8309,1.2675,1.658],[1.0224,10.5947,1.2675,1.658],[3.0673,10.5947,1.2675,1.658],[5.1122,10.5947,1.2675,1.658],[7.157,10.5947,1.2675,1.658],[9.2019,10.5947,1.2675,1.658]]],
[323.0,109.60044,71.65073,-15.25246,1.65549,7.55456,8.40896,14.28616,9.0,20.0,0.0,1.0,[[0.9443,5.003,1.3497,1.6886],[2.833,5.003,1.3497,1.6886],[4.7216,5.003,1.3497,1.6886],[6.6102,5.003,1.3497,1.6886],[0.9443,7.6995,1.3497,1.6886],[2.833,7.6995,1.3497,1.6886],[4.7216,7.6995,1.3497,1.6886],[6.6102,7.6995,1.3497,1.6886],[0.9443,10.3961,1.3497,1.6886],[2.833,10.3961,1.3497,1.6886],[4.7216,10.3961,1.3497,1.6886],[6.6102,10.3961,1.3497,1.6886],[0.9443,13.0926,1.3497,1.6886],[2.833,13.0926,1.3497,1.6886],[4.7216,13.0926,1.3497,1.6886],[6.6102,13.0926,1.3497,1.6886]]],
[324.0,107.38683,78.94111,-14.31166,1.86193,11.40396,7.4961,14.52171,10.0,20.0,1.0,1.0,[[1.4255,1.585,1.96,1.93],[4.2765,1.585,1.96,1.93],[9.9785,1.585,1.96,1.93],[0.9503,5.0638,1.2051,1.5907],[2.851,5.0638,1.2051,1.5907],[6.6523,5.0638,1.2051,1.5907],[8.553,5.0638,1.2051,1.5907],[10.4536,5.0638,1.2051,1.5907],[0.9503,7.8192,1.2051,1.5907],[2.851,7.8192,1.2051,1.5907],[4.7516,7.8192,1.2051,1.5907],[6.6523,7.8192,1.2051,1.5907],[10.4536,7.8192,1.2051,1.5907],[0.9503,10.5747,1.2051,1.5907],[2.851,10.5747,1.2051,1.5907],[4.7516,10.5747,1.2051,1.5907],[6.6523,10.5747,1.2051,1.5907],[8.553,10.5747,1.2051,1.5907],[10.4536,10.5747,1.2051,1.5907],[0.9503,13.3301,1.2051,1.5907],[2.851,13.3301,1.2051,1.5907],[4.7516,13.3301,1.2051,1.5907],[8.553,13.3301,1.2051,1.5907],[10.4536,13.3301,1.2051,1.5907]]],
[326.0,101.62649,88.83573,3.69969,2.03119,5.82486,5.10635,5.24042,12.0,21.0,1.0,2.15687,[[0.9708,1.5109,1.281,1.5863],[2.9124,1.5109,1.281,1.5863],[4.854,1.5109,1.281,1.5863],[0.9708,4.1311,1.281,1.5863],[2.9124,4.1311,1.281,1.5863]]],
[325.0,104.68052,90.05585,-12.90135,2.03119,8.71711,8.38449,16.60104,12.0,21.0,1.0,7.39728,[[4.3586,1.585,1.96,1.93],[7.2643,1.585,1.96,1.93],[4.3586,5.0109,1.281,1.5863],[6.102,5.0109,1.281,1.5863],[7.8454,5.0109,1.281,1.5863],[0.8717,7.6311,1.281,1.5863],[4.3586,7.6311,1.281,1.5863],[6.102,7.6311,1.281,1.5863],[7.8454,7.6311,1.281,1.5863],[0.8717,10.2513,1.281,1.5863],[2.6151,10.2513,1.281,1.5863],[4.3586,10.2513,1.281,1.5863],[6.102,10.2513,1.281,1.5863],[7.8454,10.2513,1.281,1.5863],[0.8717,12.8715,1.281,1.5863],[2.6151,12.8715,1.281,1.5863],[4.3586,12.8715,1.281,1.5863],[6.102,12.8715,1.281,1.5863],[7.8454,12.8715,1.281,1.5863],[0.8717,15.4917,1.281,1.5863],[2.6151,15.4917,1.281,1.5863],[4.3586,15.4917,1.281,1.5863],[6.102,15.4917,1.281,1.5863],[7.8454,15.4917,1.281,1.5863]]],
[328.0,97.43137,96.57028,2.66335,2.11639,4.90059,4.90162,2.74886,13.0,20.0,0.0,1.79118,[[0.8168,1.5717,1.2735,1.5635],[2.4503,1.5717,1.2735,1.5635],[4.0838,1.5717,1.2735,1.5635]]],
[327.0,100.79763,97.88271,-11.83209,2.11639,6.42793,8.46021,14.49544,13.0,20.0,0.0,4.54004,[[1.607,1.585,1.96,1.93],[0.8035,5.0717,1.247,1.5635],[2.4105,5.0717,1.247,1.5635],[4.0175,5.0717,1.247,1.5635],[5.6244,5.0717,1.247,1.5635],[0.8035,7.8206,1.247,1.5635],[2.4105,7.8206,1.247,1.5635],[4.0175,7.8206,1.247,1.5635],[5.6244,7.8206,1.247,1.5635],[2.4105,10.5694,1.247,1.5635],[4.0175,10.5694,1.247,1.5635],[5.6244,10.5694,1.247,1.5635],[0.8035,13.3183,1.247,1.5635],[2.4105,13.3183,1.247,1.5635],[4.0175,13.3183,1.247,1.5635],[5.6244,13.3183,1.247,1.5635]]],
[330.0,94.78264,104.21681,6.45713,2.1632,3.61448,6.74683,5.59958,5.0,20.0,0.0,2.04944,[[0.9036,1.5905,1.344,1.7371],[2.7109,1.5905,1.344,1.7371],[0.9036,4.3903,1.344,1.7371],[2.7109,4.3903,1.344,1.7371]]],
[329.0,98.28075,103.95258,-11.04181,2.1632,6.11071,9.50132,17.49895,5.0,20.0,0.0,7.64902,[[1.5277,1.585,1.96,1.93],[1.0185,5.0905,1.344,1.7371],[3.0554,5.0905,1.344,1.7371],[5.0923,5.0905,1.344,1.7371],[1.0185,7.8903,1.344,1.7371],[3.0554,7.8903,1.344,1.7371],[5.0923,7.8903,1.344,1.7371],[1.0185,10.6901,1.344,1.7371],[3.0554,10.6901,1.344,1.7371],[1.0185,13.4899,1.344,1.7371],[3.0554,13.4899,1.344,1.7371],[5.0923,13.4899,1.344,1.7371],[1.0185,16.2897,1.344,1.7371],[3.0554,16.2897,1.344,1.7371],[5.0923,16.2897,1.344,1.7371]]],
[407.0,-105.13871,33.55447,-24.36111,-1.10588,7.5,7.5,27.39489,2.0,21.0,0.0,0.0,[[1.25,1.585,1.78,1.93],[6.25,1.585,1.78,1.93],[0.9375,5.0345,1.2571,1.5694],[2.8125,5.0345,1.2571,1.5694],[4.6875,5.0345,1.2571,1.5694],[6.5625,5.0345,1.2571,1.5694],[0.9375,7.6895,1.2571,1.5694],[2.8125,7.6895,1.2571,1.5694],[4.6875,7.6895,1.2571,1.5694],[6.5625,7.6895,1.2571,1.5694],[0.9375,10.3445,1.2571,1.5694],[2.8125,10.3445,1.2571,1.5694],[4.6875,10.3445,1.2571,1.5694],[6.5625,10.3445,1.2571,1.5694],[0.9375,12.9995,1.2571,1.5694],[4.6875,12.9995,1.2571,1.5694],[6.5625,12.9995,1.2571,1.5694],[0.9375,15.6545,1.2571,1.5694],[2.8125,15.6545,1.2571,1.5694],[4.6875,15.6545,1.2571,1.5694],[6.5625,15.6545,1.2571,1.5694],[0.9375,18.3095,1.2571,1.5694],[2.8125,18.3095,1.2571,1.5694],[4.6875,18.3095,1.2571,1.5694],[6.5625,18.3095,1.2571,1.5694],[0.9375,20.9644,1.2571,1.5694],[2.8125,20.9644,1.2571,1.5694],[4.6875,20.9644,1.2571,1.5694],[6.5625,20.9644,1.2571,1.5694],[0.9375,23.6194,1.2571,1.5694],[2.8125,23.6194,1.2571,1.5694],[4.6875,23.6194,1.2571,1.5694],[6.5625,23.6194,1.2571,1.5694],[0.9375,26.2744,1.2571,1.5694],[2.8125,26.2744,1.2571,1.5694],[4.6875,26.2744,1.2571,1.5694],[6.5625,26.2744,1.2571,1.5694]]],
[408.0,84.21102,39.83594,-3.38333,1.04706,6.6,6.6,24.31585,2.0,21.0,0.0,0.0,[[1.65,1.585,1.96,1.93],[0.825,4.9358,1.29,1.5823],[4.125,4.9358,1.29,1.5823],[5.775,4.9358,1.29,1.5823],[0.825,7.5377,1.29,1.5823],[2.475,7.5377,1.29,1.5823],[4.125,7.5377,1.29,1.5823],[5.775,7.5377,1.29,1.5823],[0.825,10.1397,1.29,1.5823],[2.475,10.1397,1.29,1.5823],[4.125,10.1397,1.29,1.5823],[5.775,10.1397,1.29,1.5823],[0.825,12.7417,1.29,1.5823],[2.475,12.7417,1.29,1.5823],[4.125,12.7417,1.29,1.5823],[5.775,12.7417,1.29,1.5823],[0.825,15.3437,1.29,1.5823],[2.475,15.3437,1.29,1.5823],[4.125,15.3437,1.29,1.5823],[5.775,15.3437,1.29,1.5823],[0.825,17.9457,1.29,1.5823],[2.475,17.9457,1.29,1.5823],[5.775,17.9457,1.29,1.5823],[0.825,20.5477,1.29,1.5823],[2.475,20.5477,1.29,1.5823],[4.125,20.5477,1.29,1.5823],[5.775,20.5477,1.29,1.5823],[0.825,23.1496,1.29,1.5823],[2.475,23.1496,1.29,1.5823],[4.125,23.1496,1.29,1.5823],[5.775,23.1496,1.29,1.5823]]],
[409.0,-118.74292,117.02074,-34.11111,-1.59211,10.14018,8.11091,14.54556,1.0,20.0,1.0,6.27902,[[1.69,1.585,1.96,1.93],[5.0701,1.585,1.96,1.93],[1.014,5.0544,1.2436,1.6563],[3.0421,5.0544,1.2436,1.6563],[5.0701,5.0544,1.2436,1.6563],[7.0981,5.0544,1.2436,1.6563],[9.1262,5.0544,1.2436,1.6563],[1.014,7.8158,1.2436,1.6563],[3.0421,7.8158,1.2436,1.6563],[5.0701,7.8158,1.2436,1.6563],[7.0981,7.8158,1.2436,1.6563],[9.1262,7.8158,1.2436,1.6563],[1.014,10.5772,1.2436,1.6563],[3.0421,10.5772,1.2436,1.6563],[5.0701,10.5772,1.2436,1.6563],[7.0981,10.5772,1.2436,1.6563],[9.1262,10.5772,1.2436,1.6563],[1.014,13.3386,1.2436,1.6563],[3.0421,13.3386,1.2436,1.6563],[5.0701,13.3386,1.2436,1.6563],[7.0981,13.3386,1.2436,1.6563],[9.1262,13.3386,1.2436,1.6563]]],
[411.0,-116.40247,105.32157,-18.79907,-1.4142,4.69174,5.01986,5.40061,10.0,21.0,0.0,2.10245,[[0.782,1.483,1.2039,1.7529],[2.3459,1.483,1.2039,1.7529],[3.9098,1.483,1.2039,1.7529],[0.782,4.1834,1.2039,1.7529],[2.3459,4.1834,1.2039,1.7529],[3.9098,4.1834,1.2039,1.7529]]],
[410.0,-119.55706,106.87574,-33.1003,-1.4142,7.0435,7.89346,14.30123,10.0,21.0,0.0,7.50306,[[0.8804,4.983,1.345,1.7529],[2.6413,4.983,1.345,1.7529],[4.4022,4.983,1.345,1.7529],[6.1631,4.983,1.345,1.7529],[0.8804,7.6834,1.345,1.7529],[2.6413,7.6834,1.345,1.7529],[4.4022,7.6834,1.345,1.7529],[6.1631,7.6834,1.345,1.7529],[0.8804,10.3837,1.345,1.7529],[2.6413,10.3837,1.345,1.7529],[4.4022,10.3837,1.345,1.7529],[6.1631,10.3837,1.345,1.7529],[0.8804,13.084,1.345,1.7529],[4.4022,13.084,1.345,1.7529],[6.1631,13.084,1.345,1.7529]]],
[413.0,-115.55029,99.44688,-20.73834,-1.31317,4.73596,5.17253,2.71826,7.0,20.0,0.0,2.70194,[[1.184,1.482,1.3876,1.6978],[3.552,1.482,1.3876,1.6978]]],
[412.0,-118.45434,99.89888,-32.3931,-1.31317,7.84378,7.86558,11.65477,7.0,20.0,0.0,5.4202,[[1.3073,1.585,1.8946,1.93],[3.9219,1.585,1.8946,1.93],[1.3073,4.982,1.3876,1.6978],[3.9219,4.982,1.3876,1.6978],[6.5365,4.982,1.3876,1.6978],[1.3073,7.7002,1.3876,1.6978],[3.9219,7.7002,1.3876,1.6978],[6.5365,7.7002,1.3876,1.6978],[1.3073,10.4185,1.3876,1.6978],[3.9219,10.4185,1.3876,1.6978],[6.5365,10.4185,1.3876,1.6978]]],
[414.0,-116.45011,92.29481,-31.59102,-1.26301,8.80069,8.42722,11.36047,13.0,20.0,0.0,1.0,[[1.4668,1.585,1.96,1.93],[7.3339,1.585,1.96,1.93],[0.8801,4.9607,1.3517,1.6846],[2.6402,4.9607,1.3517,1.6846],[4.4003,4.9607,1.3517,1.6846],[6.1605,4.9607,1.3517,1.6846],[7.9206,4.9607,1.3517,1.6846],[0.8801,7.5808,1.3517,1.6846],[2.6402,7.5808,1.3517,1.6846],[4.4003,7.5808,1.3517,1.6846],[6.1605,7.5808,1.3517,1.6846],[7.9206,7.5808,1.3517,1.6846],[0.8801,10.201,1.3517,1.6846],[2.6402,10.201,1.3517,1.6846],[6.1605,10.201,1.3517,1.6846],[7.9206,10.201,1.3517,1.6846]]],
[415.0,-113.77784,83.88864,-30.65266,-1.28671,8.80651,7.59962,11.88302,8.0,20.0,0.0,2.7,[[4.4033,1.585,1.96,1.93],[7.3388,1.585,1.96,1.93],[1.1008,5.0983,1.3153,1.6184],[3.3024,5.0983,1.3153,1.6184],[5.5041,5.0983,1.3153,1.6184],[7.7057,5.0983,1.3153,1.6184],[1.1008,7.8926,1.3153,1.6184],[3.3024,7.8926,1.3153,1.6184],[5.5041,7.8926,1.3153,1.6184],[1.1008,10.687,1.3153,1.6184],[3.3024,10.687,1.3153,1.6184],[5.5041,10.687,1.3153,1.6184],[7.7057,10.687,1.3153,1.6184]]],
[416.0,-111.79427,75.31427,-29.65484,-1.36648,7.22306,8.90424,11.78103,9.0,20.0,0.0,1.0,[[0.9029,5.0706,1.2942,1.5923],[2.7086,5.0706,1.2942,1.5923],[4.5144,5.0706,1.2942,1.5923],[6.3202,5.0706,1.2942,1.5923],[0.9029,7.831,1.2942,1.5923],[2.7086,7.831,1.2942,1.5923],[4.5144,7.831,1.2942,1.5923],[6.3202,7.831,1.2942,1.5923],[0.9029,10.5913,1.2942,1.5923],[2.7086,10.5913,1.2942,1.5923],[4.5144,10.5913,1.2942,1.5923],[6.3202,10.5913,1.2942,1.5923]]],
[417.0,-110.82854,68.2016,-28.80067,-1.44895,7.17328,9.87594,12.05285,1.0,20.0,1.0,4.72292,[[0.8967,5.162,1.297,1.651],[2.69,5.162,1.297,1.651],[4.4833,5.162,1.297,1.651],[6.2766,5.162,1.297,1.651],[0.8967,8.013,1.297,1.651],[2.69,8.013,1.297,1.651],[4.4833,8.013,1.297,1.651],[6.2766,8.013,1.297,1.651],[0.8967,10.8639,1.297,1.651],[2.69,10.8639,1.297,1.651],[4.4833,10.8639,1.297,1.651],[6.2766,10.8639,1.297,1.651]]],
[418.0,-109.95891,61.10154,-27.95024,-1.48912,11.45395,9.94012,11.54102,9.0,22.0,0.0,4.34125,[[1.4317,1.585,1.96,1.93],[4.2952,1.585,1.96,1.93],[7.1587,1.585,1.96,1.93],[3.4362,4.9554,1.3374,1.6687],[5.727,4.9554,1.3374,1.6687],[8.0178,4.9554,1.3374,1.6687],[10.3086,4.9554,1.3374,1.6687],[1.1454,7.6358,1.3374,1.6687],[5.727,7.6358,1.3374,1.6687],[8.0178,7.6358,1.3374,1.6687],[10.3086,7.6358,1.3374,1.6687],[1.1454,10.3161,1.3374,1.6687],[3.4362,10.3161,1.3374,1.6687],[5.727,10.3161,1.3374,1.6687],[10.3086,10.3161,1.3374,1.6687]]],
[420.0,-105.40536,48.44462,-11.75668,-1.43628,4.53337,6.06005,5.69365,13.0,20.0,0.0,1.0,[[1.1333,1.6322,1.2365,1.7589],[3.4,1.6322,1.2365,1.7589],[1.1333,4.479,1.2365,1.7589],[3.4,4.479,1.2365,1.7589]]],
[419.0,-108.02573,49.74747,-26.64398,-1.43628,6.32263,8.48201,14.8873,13.0,20.0,0.0,6.69365,[[1.5807,1.585,1.96,1.93],[0.7903,5.1322,1.2207,1.7589],[2.371,5.1322,1.2207,1.7589],[3.9516,5.1322,1.2207,1.7589],[5.5323,5.1322,1.2207,1.7589],[0.7903,7.979,1.2207,1.7589],[2.371,7.979,1.2207,1.7589],[3.9516,7.979,1.2207,1.7589],[5.5323,7.979,1.2207,1.7589],[0.7903,10.8258,1.2207,1.7589],[2.371,10.8258,1.2207,1.7589],[3.9516,10.8258,1.2207,1.7589],[5.5323,10.8258,1.2207,1.7589],[0.7903,13.6726,1.2207,1.7589],[2.371,13.6726,1.2207,1.7589],[3.9516,13.6726,1.2207,1.7589],[5.5323,13.6726,1.2207,1.7589]]],
[422.0,-104.10188,42.31325,-11.41615,-1.31751,4.96435,5.79804,2.72832,10.0,20.0,1.0,1.0,[[0.8274,1.5497,1.2076,1.6372],[2.4822,1.5497,1.2076,1.6372],[4.137,1.5497,1.2076,1.6372]]],
[421.0,-106.96452,42.34167,-25.82942,-1.31751,6.39705,8.56222,14.41327,10.0,20.0,1.0,3.72832,[[4.7978,1.585,1.96,1.93],[0.7996,5.0497,1.2076,1.6372],[2.3989,5.0497,1.2076,1.6372],[3.9982,5.0497,1.2076,1.6372],[5.5974,5.0497,1.2076,1.6372],[0.7996,7.778,1.2076,1.6372],[2.3989,7.778,1.2076,1.6372],[3.9982,7.778,1.2076,1.6372],[5.5974,7.778,1.2076,1.6372],[0.7996,10.5063,1.2076,1.6372],[2.3989,10.5063,1.2076,1.6372],[3.9982,10.5063,1.2076,1.6372],[5.5974,10.5063,1.2076,1.6372],[0.7996,13.2347,1.2076,1.6372],[2.3989,13.2347,1.2076,1.6372],[3.9982,13.2347,1.2076,1.6372],[5.5974,13.2347,1.2076,1.6372]]],
[423.0,-101.79982,26.29937,-24.1068,-0.86463,10.84286,8.81205,14.4509,6.0,20.0,0.0,5.09966,[[1.3554,1.585,1.96,1.93],[4.0661,1.585,1.96,1.93],[6.7768,1.585,1.96,1.93],[0.9036,5.1057,1.2115,1.5906],[2.7107,5.1057,1.2115,1.5906],[4.5179,5.1057,1.2115,1.5906],[6.325,5.1057,1.2115,1.5906],[8.1321,5.1057,1.2115,1.5906],[9.9393,5.1057,1.2115,1.5906],[0.9036,7.8434,1.2115,1.5906],[2.7107,7.8434,1.2115,1.5906],[4.5179,7.8434,1.2115,1.5906],[6.325,7.8434,1.2115,1.5906],[8.1321,7.8434,1.2115,1.5906],[9.9393,7.8434,1.2115,1.5906],[0.9036,10.5812,1.2115,1.5906],[2.7107,10.5812,1.2115,1.5906],[4.5179,10.5812,1.2115,1.5906],[6.325,10.5812,1.2115,1.5906],[8.1321,10.5812,1.2115,1.5906],[9.9393,10.5812,1.2115,1.5906],[0.9036,13.3189,1.2115,1.5906],[2.7107,13.3189,1.2115,1.5906],[4.5179,13.3189,1.2115,1.5906],[6.325,13.3189,1.2115,1.5906],[8.1321,13.3189,1.2115,1.5906],[9.9393,13.3189,1.2115,1.5906]]],
[425.0,-89.87367,18.20567,-6.02009,-0.60634,5.7024,6.32798,5.38255,5.0,21.0,0.0,1.0,[[0.9504,1.5227,1.3468,1.7067],[2.8512,1.5227,1.3468,1.7067],[4.752,1.5227,1.3468,1.7067],[0.9504,4.214,1.3468,1.7067],[2.8512,4.214,1.3468,1.7067],[4.752,4.214,1.3468,1.7067]]],
[424.0,-93.95954,17.33918,-22.97645,-0.60634,9.41508,9.36838,16.95637,5.0,21.0,0.0,6.38255,[[4.7075,1.585,1.96,1.93],[7.8459,1.585,1.96,1.93],[0.9415,5.0227,1.3468,1.7067],[2.8245,5.0227,1.3468,1.7067],[4.7075,5.0227,1.3468,1.7067],[6.5906,5.0227,1.3468,1.7067],[8.4736,5.0227,1.3468,1.7067],[0.9415,7.714,1.3468,1.7067],[4.7075,7.714,1.3468,1.7067],[6.5906,7.714,1.3468,1.7067],[8.4736,7.714,1.3468,1.7067],[0.9415,10.4053,1.3468,1.7067],[2.8245,10.4053,1.3468,1.7067],[4.7075,10.4053,1.3468,1.7067],[6.5906,10.4053,1.3468,1.7067],[8.4736,10.4053,1.3468,1.7067],[0.9415,13.0965,1.3468,1.7067],[2.8245,13.0965,1.3468,1.7067],[4.7075,13.0965,1.3468,1.7067],[6.5906,13.0965,1.3468,1.7067],[8.4736,13.0965,1.3468,1.7067],[0.9415,15.7878,1.3468,1.7067],[2.8245,15.7878,1.3468,1.7067],[4.7075,15.7878,1.3468,1.7067],[6.5906,15.7878,1.3468,1.7067],[8.4736,15.7878,1.3468,1.7067]]],
[427.0,-82.04297,15.4289,-8.00367,-0.42166,5.55477,4.88911,2.65475,13.0,22.0,0.0,2.62115,[[0.9258,1.4386,1.221,1.6589],[2.7774,1.4386,1.221,1.6589],[4.629,1.4386,1.221,1.6589]]],
[426.0,-85.8401,12.3297,-22.12269,-0.42166,9.90406,9.27094,14.11902,13.0,22.0,0.0,5.2759,[[1.6507,1.585,1.96,1.93],[4.952,1.585,1.96,1.93],[0.8253,4.9386,1.221,1.6589],[2.476,4.9386,1.221,1.6589],[4.1267,4.9386,1.221,1.6589],[5.7774,4.9386,1.221,1.6589],[7.428,4.9386,1.221,1.6589],[9.0787,4.9386,1.221,1.6589],[0.8253,7.5934,1.221,1.6589],[2.476,7.5934,1.221,1.6589],[4.1267,7.5934,1.221,1.6589],[5.7774,7.5934,1.221,1.6589],[7.428,7.5934,1.221,1.6589],[9.0787,7.5934,1.221,1.6589],[0.8253,10.2481,1.221,1.6589],[2.476,10.2481,1.221,1.6589],[4.1267,10.2481,1.221,1.6589],[5.7774,10.2481,1.221,1.6589],[7.428,10.2481,1.221,1.6589],[9.0787,10.2481,1.221,1.6589],[0.8253,12.9029,1.221,1.6589],[2.476,12.9029,1.221,1.6589],[4.1267,12.9029,1.221,1.6589],[5.7774,12.9029,1.221,1.6589],[7.428,12.9029,1.221,1.6589],[9.0787,12.9029,1.221,1.6589]]],
[428.0,-76.58005,8.72568,-21.27257,-0.29447,6.795,7.48913,12.04024,14.0,21.0,0.0,2.75297,[[5.0963,1.585,1.96,1.93],[0.8494,5.1684,1.2271,1.5727],[2.5481,5.1684,1.2271,1.5727],[4.2469,5.1684,1.2271,1.5727],[5.9456,5.1684,1.2271,1.5727],[0.8494,8.0152,1.2271,1.5727],[4.2469,8.0152,1.2271,1.5727],[5.9456,8.0152,1.2271,1.5727],[0.8494,10.8619,1.2271,1.5727],[2.5481,10.8619,1.2271,1.5727],[4.2469,10.8619,1.2271,1.5727],[5.9456,10.8619,1.2271,1.5727]]],
[430.0,-66.48909,9.28598,-9.11956,-0.18886,4.61945,5.45781,5.31829,7.0,20.0,0.0,2.73319,[[1.1549,1.5505,1.2335,1.5669],[3.4646,1.5505,1.2335,1.5669],[1.1549,4.2096,1.2335,1.5669],[3.4646,4.2096,1.2335,1.5669]]],
[429.0,-68.64002,7.01538,-20.59699,-0.18886,8.56585,8.09186,11.47743,7.0,20.0,0.0,8.05148,[[1.4276,1.585,1.96,1.93],[7.1382,1.585,1.96,1.93],[1.0707,5.0505,1.2335,1.5669],[3.2122,5.0505,1.2335,1.5669],[5.3537,5.0505,1.2335,1.5669],[7.4951,5.0505,1.2335,1.5669],[1.0707,7.7096,1.2335,1.5669],[3.2122,7.7096,1.2335,1.5669],[5.3537,7.7096,1.2335,1.5669],[7.4951,7.7096,1.2335,1.5669],[1.0707,10.3688,1.2335,1.5669],[3.2122,10.3688,1.2335,1.5669],[5.3537,10.3688,1.2335,1.5669],[7.4951,10.3688,1.2335,1.5669]]],
[431.0,-60.43657,3.82182,-19.89401,-0.11749,10.98013,9.91888,14.74901,11.0,21.0,0.0,1.0,[[1.3725,1.585,1.96,1.93],[4.1175,1.585,1.96,1.93],[9.6076,1.585,1.96,1.93],[1.098,5.1043,1.3777,1.6999],[5.4901,5.1043,1.3777,1.6999],[7.6861,5.1043,1.3777,1.6999],[9.8821,5.1043,1.3777,1.6999],[1.098,7.9166,1.3777,1.6999],[3.294,7.9166,1.3777,1.6999],[5.4901,7.9166,1.3777,1.6999],[7.6861,7.9166,1.3777,1.6999],[9.8821,7.9166,1.3777,1.6999],[1.098,10.7288,1.3777,1.6999],[3.294,10.7288,1.3777,1.6999],[5.4901,10.7288,1.3777,1.6999],[7.6861,10.7288,1.3777,1.6999],[9.8821,10.7288,1.3777,1.6999],[1.098,13.5411,1.3777,1.6999],[3.294,13.5411,1.3777,1.6999],[5.4901,13.5411,1.3777,1.6999],[7.6861,13.5411,1.3777,1.6999],[9.8821,13.5411,1.3777,1.6999]]],
[432.0,-49.32896,4.12194,-18.9777,-0.11037,6.30543,8.02907,11.67678,6.0,21.0,0.0,1.0,[[4.7291,1.585,1.96,1.93],[1.0509,5.0546,1.1858,1.7325],[3.1527,5.0546,1.1858,1.7325],[5.2545,5.0546,1.1858,1.7325],[1.0509,7.7802,1.1858,1.7325],[3.1527,7.7802,1.1858,1.7325],[5.2545,7.7802,1.1858,1.7325],[1.0509,10.5058,1.1858,1.7325],[3.1527,10.5058,1.1858,1.7325],[5.2545,10.5058,1.1858,1.7325]]],
[433.0,-43.16265,2.33191,-18.42586,-0.10934,5.98453,8.34373,9.19367,5.0,20.0,1.0,1.0,[[4.4884,1.585,1.96,1.93],[0.9974,5.187,1.3666,1.6667],[2.9923,5.187,1.3666,1.6667],[4.9871,5.187,1.3666,1.6667],[0.9974,8.0338,1.3666,1.6667],[2.9923,8.0338,1.3666,1.6667],[4.9871,8.0338,1.3666,1.6667]]],
[435.0,-35.63468,6.47495,-6.31214,-0.10935,4.38299,4.01102,2.69137,1.0,20.0,1.0,1.6347,[[1.0957,1.4644,1.3749,1.6632],[3.2872,1.4644,1.3749,1.6632]]],
[434.0,-37.07394,2.77013,-17.88626,-0.10935,6.19378,7.85078,11.57412,1.0,20.0,1.0,4.32607,[[1.5484,1.585,1.96,1.93],[1.0323,4.9644,1.3749,1.6632],[3.0969,4.9644,1.3749,1.6632],[5.1615,4.9644,1.3749,1.6632],[1.0323,7.6557,1.3749,1.6632],[3.0969,7.6557,1.3749,1.6632],[5.1615,7.6557,1.3749,1.6632],[1.0323,10.3471,1.3749,1.6632],[3.0969,10.3471,1.3749,1.6632],[5.1615,10.3471,1.3749,1.6632]]],
[436.0,-31.01353,0.9982,-17.31405,-0.10173,9.13426,8.17917,12.05515,7.0,21.0,0.0,1.0,[[4.5671,1.585,1.96,1.93],[7.6119,1.585,1.96,1.93],[0.9134,5.168,1.1827,1.6856],[2.7403,5.168,1.1827,1.6856],[4.5671,5.168,1.1827,1.6856],[6.394,5.168,1.1827,1.6856],[8.2208,5.168,1.1827,1.6856],[0.9134,8.0197,1.1827,1.6856],[2.7403,8.0197,1.1827,1.6856],[4.5671,8.0197,1.1827,1.6856],[6.394,8.0197,1.1827,1.6856],[8.2208,8.0197,1.1827,1.6856],[0.9134,10.8714,1.1827,1.6856],[2.7403,10.8714,1.1827,1.6856],[4.5671,10.8714,1.1827,1.6856],[6.394,10.8714,1.1827,1.6856],[8.2208,10.8714,1.1827,1.6856]]],
[437.0,-21.8924,0.06753,-16.45337,-0.07326,8.64869,8.34852,11.30807,10.0,21.0,0.0,3.90742,[[1.4414,1.585,1.96,1.93],[7.2072,1.585,1.96,1.93],[1.0811,4.9512,1.2423,1.6178],[3.2433,4.9512,1.2423,1.6178],[5.4054,4.9512,1.2423,1.6178],[7.5676,4.9512,1.2423,1.6178],[1.0811,7.5539,1.2423,1.6178],[3.2433,7.5539,1.2423,1.6178],[5.4054,7.5539,1.2423,1.6178],[7.5676,7.5539,1.2423,1.6178],[1.0811,10.1565,1.2423,1.6178],[3.2433,10.1565,1.2423,1.6178],[5.4054,10.1565,1.2423,1.6178],[7.5676,10.1565,1.2423,1.6178]]],
[439.0,-13.03807,2.47069,-3.88843,-0.02887,4.76357,5.32765,2.7465,8.0,21.0,0.0,2.26844,[[1.1909,1.5342,1.2813,1.6776],[3.5727,1.5342,1.2813,1.6776]]],
[438.0,-13.23921,-1.06746,-15.62793,-0.02887,6.71318,8.87014,11.7395,8.0,21.0,0.0,5.01495,[[5.0349,1.585,1.96,1.93],[1.1189,5.0342,1.2813,1.6776],[3.3566,5.0342,1.2813,1.6776],[5.5943,5.0342,1.2813,1.6776],[1.1189,7.7807,1.2813,1.6776],[3.3566,7.7807,1.2813,1.6776],[5.5943,7.7807,1.2813,1.6776],[1.1189,10.5272,1.2813,1.6776],[3.3566,10.5272,1.2813,1.6776],[5.5943,10.5272,1.2813,1.6776]]],
[440.0,8.71134,-0.20603,-13.5153,0.02273,6.79587,9.437,14.76686,11.0,20.0,0.0,3.06235,[[1.1326,5.1689,1.378,1.6863],[3.3979,5.1689,1.378,1.6863],[5.6632,5.1689,1.378,1.6863],[1.1326,7.9856,1.378,1.6863],[3.3979,7.9856,1.378,1.6863],[5.6632,7.9856,1.378,1.6863],[1.1326,10.8023,1.378,1.6863],[3.3979,10.8023,1.378,1.6863],[5.6632,10.8023,1.378,1.6863],[1.1326,13.619,1.378,1.6863],[3.3979,13.619,1.378,1.6863],[5.6632,13.619,1.378,1.6863]]],
[441.0,15.51409,0.44863,-12.85623,0.0205,6.13029,8.99593,14.20642,2.0,20.0,0.0,3.99611,[[4.5977,1.585,1.96,1.93],[1.0217,5.0527,1.3624,1.5944],[3.0651,5.0527,1.3624,1.5944],[5.1086,5.0527,1.3624,1.5944],[1.0217,7.7293,1.3624,1.5944],[3.0651,7.7293,1.3624,1.5944],[5.1086,7.7293,1.3624,1.5944],[1.0217,10.4059,1.3624,1.5944],[3.0651,10.4059,1.3624,1.5944],[5.1086,10.4059,1.3624,1.5944],[1.0217,13.0825,1.3624,1.5944],[3.0651,13.0825,1.3624,1.5944],[5.1086,13.0825,1.3624,1.5944]]],
[443.0,25.04577,3.37712,10.63796,0.06085,7.4122,5.30107,2.77237,7.0,20.0,0.0,2.89301,[[0.9265,1.5889,1.394,1.6987],[2.7796,1.5889,1.394,1.6987],[4.6326,1.5889,1.394,1.6987],[6.4857,1.5889,1.394,1.6987]]],
[442.0,21.69349,0.07579,-12.26865,0.06085,11.21222,8.39244,22.90661,7.0,20.0,0.0,5.66539,[[1.4015,1.585,1.96,1.93],[4.2046,1.585,1.96,1.93],[9.8107,1.585,1.96,1.93],[0.9344,5.0889,1.394,1.6987],[2.8031,5.0889,1.394,1.6987],[4.6718,5.0889,1.394,1.6987],[6.5405,5.0889,1.394,1.6987],[8.4092,5.0889,1.394,1.6987],[10.2779,5.0889,1.394,1.6987],[0.9344,7.8613,1.394,1.6987],[2.8031,7.8613,1.394,1.6987],[4.6718,7.8613,1.394,1.6987],[6.5405,7.8613,1.394,1.6987],[8.4092,7.8613,1.394,1.6987],[10.2779,7.8613,1.394,1.6987],[0.9344,10.6337,1.394,1.6987],[2.8031,10.6337,1.394,1.6987],[4.6718,10.6337,1.394,1.6987],[6.5405,10.6337,1.394,1.6987],[8.4092,10.6337,1.394,1.6987],[10.2779,10.6337,1.394,1.6987],[0.9344,13.4061,1.394,1.6987],[2.8031,13.4061,1.394,1.6987],[6.5405,13.4061,1.394,1.6987],[8.4092,13.4061,1.394,1.6987],[10.2779,13.4061,1.394,1.6987],[0.9344,16.1784,1.394,1.6987],[2.8031,16.1784,1.394,1.6987],[4.6718,16.1784,1.394,1.6987],[6.5405,16.1784,1.394,1.6987],[8.4092,16.1784,1.394,1.6987],[10.2779,16.1784,1.394,1.6987],[0.9344,18.9508,1.394,1.6987],[2.8031,18.9508,1.394,1.6987],[4.6718,18.9508,1.394,1.6987],[6.5405,18.9508,1.394,1.6987],[8.4092,18.9508,1.394,1.6987],[10.2779,18.9508,1.394,1.6987],[0.9344,21.7232,1.394,1.6987],[2.8031,21.7232,1.394,1.6987],[8.4092,21.7232,1.394,1.6987],[10.2779,21.7232,1.394,1.6987]]],
[444.0,48.31258,3.65259,-9.74813,0.46522,10.05241,8.73034,14.61045,1.0,21.0,1.0,1.0,[[1.0052,5.0698,1.2656,1.624],[3.0157,5.0698,1.2656,1.624],[5.0262,5.0698,1.2656,1.624],[7.0367,5.0698,1.2656,1.624],[9.0472,5.0698,1.2656,1.624],[1.0052,7.8474,1.2656,1.624],[3.0157,7.8474,1.2656,1.624],[5.0262,7.8474,1.2656,1.624],[9.0472,7.8474,1.2656,1.624],[1.0052,10.625,1.2656,1.624],[3.0157,10.625,1.2656,1.624],[5.0262,10.625,1.2656,1.624],[7.0367,10.625,1.2656,1.624],[9.0472,10.625,1.2656,1.624],[1.0052,13.4026,1.2656,1.624],[3.0157,13.4026,1.2656,1.624],[5.0262,13.4026,1.2656,1.624],[7.0367,13.4026,1.2656,1.624],[9.0472,13.4026,1.2656,1.624]]],
[445.0,58.73242,9.12914,-8.58312,0.66106,6.29038,8.77676,13.92465,11.0,20.0,1.0,1.0,[[1.0484,4.887,1.3477,1.6762],[3.1452,4.887,1.3477,1.6762],[5.242,4.887,1.3477,1.6762],[1.0484,7.4932,1.3477,1.6762],[3.1452,7.4932,1.3477,1.6762],[5.242,7.4932,1.3477,1.6762],[1.0484,10.0994,1.3477,1.6762],[3.1452,10.0994,1.3477,1.6762],[5.242,10.0994,1.3477,1.6762],[1.0484,12.7055,1.3477,1.6762],[3.1452,12.7055,1.3477,1.6762],[5.242,12.7055,1.3477,1.6762]]],
[447.0,60.67233,16.35723,6.03128,0.78751,5.84248,4.38167,2.61261,2.0,20.0,0.0,1.0,[[0.9737,1.4301,1.2892,1.7336],[2.9212,1.4301,1.2892,1.7336],[4.8687,1.4301,1.2892,1.7336]]],
[446.0,63.45318,13.44074,-7.91916,0.78751,10.36814,8.41009,13.95044,2.0,20.0,0.0,3.61261,[[1.296,1.585,1.872,1.93],[6.4801,1.585,1.872,1.93],[9.0721,1.585,1.872,1.93],[0.864,4.9301,1.2892,1.7336],[2.592,4.9301,1.2892,1.7336],[6.0481,4.9301,1.2892,1.7336],[7.7761,4.9301,1.2892,1.7336],[9.5041,4.9301,1.2892,1.7336],[0.864,7.5427,1.2892,1.7336],[2.592,7.5427,1.2892,1.7336],[4.3201,7.5427,1.2892,1.7336],[6.0481,7.5427,1.2892,1.7336],[7.7761,7.5427,1.2892,1.7336],[9.5041,7.5427,1.2892,1.7336],[0.864,10.1553,1.2892,1.7336],[2.592,10.1553,1.2892,1.7336],[4.3201,10.1553,1.2892,1.7336],[6.0481,10.1553,1.2892,1.7336],[7.7761,10.1553,1.2892,1.7336],[9.5041,10.1553,1.2892,1.7336],[0.864,12.7679,1.2892,1.7336],[2.592,12.7679,1.2892,1.7336],[4.3201,12.7679,1.2892,1.7336],[6.0481,12.7679,1.2892,1.7336],[7.7761,12.7679,1.2892,1.7336],[9.5041,12.7679,1.2892,1.7336]]],
[448.0,70.42782,21.15555,-6.77335,0.89962,7.88583,8.97646,11.7818,14.0,21.0,0.0,5.62335,[[1.3143,1.585,1.9086,1.93],[3.9429,1.585,1.9086,1.93],[0.9857,5.0553,1.2203,1.6787],[2.9572,5.0553,1.2203,1.6787],[4.9286,5.0553,1.2203,1.6787],[6.9001,5.0553,1.2203,1.6787],[0.9857,7.8159,1.2203,1.6787],[2.9572,7.8159,1.2203,1.6787],[4.9286,7.8159,1.2203,1.6787],[6.9001,7.8159,1.2203,1.6787],[0.9857,10.5765,1.2203,1.6787],[2.9572,10.5765,1.2203,1.6787],[4.9286,10.5765,1.2203,1.6787],[6.9001,10.5765,1.2203,1.6787]]],
[449.0,74.84809,27.68491,-5.85371,0.97257,9.8268,7.00359,11.89639,13.0,22.0,0.0,4.85038,[[4.9134,1.585,1.96,1.93],[8.189,1.585,1.96,1.93],[0.9827,5.136,1.1852,1.7112],[2.948,5.136,1.1852,1.7112],[4.9134,5.136,1.1852,1.7112],[6.8788,5.136,1.1852,1.7112],[8.8441,5.136,1.1852,1.7112],[0.9827,7.9348,1.1852,1.7112],[2.948,7.9348,1.1852,1.7112],[4.9134,7.9348,1.1852,1.7112],[6.8788,7.9348,1.1852,1.7112],[8.8441,7.9348,1.1852,1.7112],[0.9827,10.7336,1.1852,1.7112],[2.948,10.7336,1.1852,1.7112],[4.9134,10.7336,1.1852,1.7112],[6.8788,10.7336,1.1852,1.7112],[8.8441,10.7336,1.1852,1.7112]]],
[450.0,80.37919,35.8006,-4.64904,1.01511,5.18285,7.98848,11.31828,13.0,20.0,0.0,1.0,[[1.2957,1.585,1.8714,1.93],[0.8638,4.9485,1.3676,1.7151],[2.5914,4.9485,1.3676,1.7151],[4.319,4.9485,1.3676,1.7151],[0.8638,7.5546,1.3676,1.7151],[2.5914,7.5546,1.3676,1.7151],[4.319,7.5546,1.3676,1.7151],[0.8638,10.1607,1.3676,1.7151],[2.5914,10.1607,1.3676,1.7151],[4.319,10.1607,1.3676,1.7151]]],
[451.0,88.06634,45.59473,-3.06984,1.11238,9.16306,8.92219,11.46953,14.0,22.0,0.0,1.0,[[4.5815,1.585,1.96,1.93],[7.6359,1.585,1.96,1.93],[0.9163,4.9677,1.2485,1.6103],[2.7489,4.9677,1.2485,1.6103],[4.5815,4.9677,1.2485,1.6103],[6.4141,4.9677,1.2485,1.6103],[8.2468,4.9677,1.2485,1.6103],[0.9163,7.6242,1.2485,1.6103],[2.7489,7.6242,1.2485,1.6103],[4.5815,7.6242,1.2485,1.6103],[6.4141,7.6242,1.2485,1.6103],[8.2468,7.6242,1.2485,1.6103],[0.9163,10.2807,1.2485,1.6103],[2.7489,10.2807,1.2485,1.6103],[4.5815,10.2807,1.2485,1.6103],[6.4141,10.2807,1.2485,1.6103],[8.2468,10.2807,1.2485,1.6103]]],
[452.0,91.70077,54.09769,-1.84885,1.21331,6.23072,8.33413,11.97925,5.0,21.0,0.0,2.7,[[4.673,1.585,1.96,1.93],[0.7788,5.0882,1.1977,1.6866],[3.8942,5.0882,1.1977,1.6866],[5.4519,5.0882,1.1977,1.6866],[2.3365,7.9147,1.1977,1.6866],[3.8942,7.9147,1.1977,1.6866],[5.4519,7.9147,1.1977,1.6866],[0.7788,10.7411,1.1977,1.6866],[2.3365,10.7411,1.1977,1.6866],[3.8942,10.7411,1.1977,1.6866],[5.4519,10.7411,1.1977,1.6866]]],
[453.0,93.4186,60.12855,-1.0005,1.38207,10.44239,8.40974,14.08927,7.0,20.0,0.0,1.0,[[3.9159,1.585,1.8906,1.93],[6.5265,1.585,1.8906,1.93],[9.1371,1.585,1.8906,1.93],[1.0442,5.0011,1.229,1.6444],[3.1327,5.0011,1.229,1.6444],[5.2212,5.0011,1.229,1.6444],[7.3097,5.0011,1.229,1.6444],[9.3981,5.0011,1.229,1.6444],[1.0442,7.6485,1.229,1.6444],[3.1327,7.6485,1.229,1.6444],[5.2212,7.6485,1.229,1.6444],[7.3097,7.6485,1.229,1.6444],[9.3981,7.6485,1.229,1.6444],[1.0442,10.2958,1.229,1.6444],[5.2212,10.2958,1.229,1.6444],[7.3097,10.2958,1.229,1.6444],[9.3981,10.2958,1.229,1.6444],[1.0442,12.9431,1.229,1.6444],[3.1327,12.9431,1.229,1.6444],[5.2212,12.9431,1.229,1.6444],[7.3097,12.9431,1.229,1.6444],[9.3981,12.9431,1.229,1.6444]]],
[455.0,92.4256,72.53654,17.03644,1.63021,6.57153,4.61282,2.61703,5.0,20.0,0.0,3.15336,[[1.0953,1.484,1.301,1.5766],[3.2858,1.484,1.301,1.5766],[5.4763,1.484,1.301,1.5766]]],
[454.0,94.77996,70.36986,0.45129,1.63021,9.28734,6.83437,16.58515,5.0,20.0,0.0,5.77039,[[4.6437,1.585,1.96,1.93],[7.7394,1.585,1.96,1.93],[0.9287,4.984,1.301,1.5766],[2.7862,4.984,1.301,1.5766],[4.6437,4.984,1.301,1.5766],[6.5011,4.984,1.301,1.5766],[8.3586,4.984,1.301,1.5766],[0.9287,7.6011,1.301,1.5766],[2.7862,7.6011,1.301,1.5766],[4.6437,7.6011,1.301,1.5766],[6.5011,7.6011,1.301,1.5766],[8.3586,7.6011,1.301,1.5766],[0.9287,10.2181,1.301,1.5766],[2.7862,10.2181,1.301,1.5766],[4.6437,10.2181,1.301,1.5766],[6.5011,10.2181,1.301,1.5766],[8.3586,10.2181,1.301,1.5766],[0.9287,12.8351,1.301,1.5766],[4.6437,12.8351,1.301,1.5766],[6.5011,12.8351,1.301,1.5766],[8.3586,12.8351,1.301,1.5766],[0.9287,15.4522,1.301,1.5766],[2.7862,15.4522,1.301,1.5766],[4.6437,15.4522,1.301,1.5766],[6.5011,15.4522,1.301,1.5766],[8.3586,15.4522,1.301,1.5766]]],
[456.0,95.77864,79.99346,1.75682,1.87271,10.69311,8.90468,14.25354,8.0,21.0,0.0,4.18864,[[1.3366,1.585,1.9533,1.93],[6.6832,1.585,1.9533,1.93],[9.3565,1.585,1.9533,1.93],[0.8911,4.9906,1.2639,1.6612],[4.4555,4.9906,1.2639,1.6612],[6.2376,4.9906,1.2639,1.6612],[8.0198,4.9906,1.2639,1.6612],[9.802,4.9906,1.2639,1.6612],[0.8911,7.679,1.2639,1.6612],[2.6733,7.679,1.2639,1.6612],[4.4555,7.679,1.2639,1.6612],[6.2376,7.679,1.2639,1.6612],[8.0198,7.679,1.2639,1.6612],[9.802,7.679,1.2639,1.6612],[0.8911,10.3673,1.2639,1.6612],[2.6733,10.3673,1.2639,1.6612],[6.2376,10.3673,1.2639,1.6612],[8.0198,10.3673,1.2639,1.6612],[9.802,10.3673,1.2639,1.6612],[0.8911,13.0557,1.2639,1.6612],[2.6733,13.0557,1.2639,1.6612],[4.4555,13.0557,1.2639,1.6612],[6.2376,13.0557,1.2639,1.6612],[8.0198,13.0557,1.2639,1.6612],[9.802,13.0557,1.2639,1.6612]]],
[457.0,92.04356,91.45649,3.40868,2.06248,8.54895,9.25878,14.72673,7.0,20.0,1.0,1.0,[[1.4248,1.585,1.96,1.93],[7.1241,1.585,1.96,1.93],[0.8549,5.09,1.3498,1.6864],[2.5647,5.09,1.3498,1.6864],[4.2745,5.09,1.3498,1.6864],[5.9843,5.09,1.3498,1.6864],[7.6941,5.09,1.3498,1.6864],[0.8549,7.8967,1.3498,1.6864],[2.5647,7.8967,1.3498,1.6864],[4.2745,7.8967,1.3498,1.6864],[5.9843,7.8967,1.3498,1.6864],[7.6941,7.8967,1.3498,1.6864],[0.8549,10.7034,1.3498,1.6864],[2.5647,10.7034,1.3498,1.6864],[4.2745,10.7034,1.3498,1.6864],[5.9843,10.7034,1.3498,1.6864],[7.6941,10.7034,1.3498,1.6864],[0.8549,13.5101,1.3498,1.6864],[2.5647,13.5101,1.3498,1.6864],[4.2745,13.5101,1.3498,1.6864],[5.9843,13.5101,1.3498,1.6864],[7.6941,13.5101,1.3498,1.6864]]],
[458.0,87.11563,98.53774,4.59214,2.15002,8.06309,7.74641,12.03345,5.0,21.0,0.0,3.82481,[[1.3438,1.585,1.96,1.93],[6.7192,1.585,1.96,1.93],[1.0079,5.1023,1.2328,1.7293],[3.0237,5.1023,1.2328,1.7293],[5.0394,5.1023,1.2328,1.7293],[7.0552,5.1023,1.2328,1.7293],[1.0079,7.9468,1.2328,1.7293],[3.0237,7.9468,1.2328,1.7293],[5.0394,7.9468,1.2328,1.7293],[7.0552,7.9468,1.2328,1.7293],[1.0079,10.7913,1.2328,1.7293],[3.0237,10.7913,1.2328,1.7293],[5.0394,10.7913,1.2328,1.7293],[7.0552,10.7913,1.2328,1.7293]]],
[533.0,61.21017,26.61296,9.59444,0.88639,6.0,6.0,26.21172,2.0,20.0,1.0,0.0,[[1.5,1.585,1.96,1.93],[1.0,5.1932,1.2741,1.6147],[3.0,5.1932,1.2741,1.6147],[5.0,5.1932,1.2741,1.6147],[1.0,8.0322,1.2741,1.6147],[3.0,8.0322,1.2741,1.6147],[5.0,8.0322,1.2741,1.6147],[1.0,10.8711,1.2741,1.6147],[3.0,10.8711,1.2741,1.6147],[5.0,10.8711,1.2741,1.6147],[3.0,13.7101,1.2741,1.6147],[5.0,13.7101,1.2741,1.6147],[1.0,16.5491,1.2741,1.6147],[3.0,16.5491,1.2741,1.6147],[5.0,16.5491,1.2741,1.6147],[1.0,19.388,1.2741,1.6147],[3.0,19.388,1.2741,1.6147],[5.0,19.388,1.2741,1.6147],[1.0,22.227,1.2741,1.6147],[3.0,22.227,1.2741,1.6147],[5.0,22.227,1.2741,1.6147],[1.0,25.066,1.2741,1.6147],[3.0,25.066,1.2741,1.6147],[5.0,25.066,1.2741,1.6147]]],
[535.0,-31.5427,10.98559,11.49444,-0.10606,16.0,7.5,5.37392,2.0,20.0,1.0,2.7,[[1.0,1.562,1.3129,1.6237],[3.0,1.562,1.3129,1.6237],[7.0,1.562,1.3129,1.6237],[9.0,1.562,1.3129,1.6237],[11.0,1.562,1.3129,1.6237],[13.0,1.562,1.3129,1.6237],[15.0,1.562,1.3129,1.6237],[1.0,4.249,1.3129,1.6237],[3.0,4.249,1.3129,1.6237],[5.0,4.249,1.3129,1.6237],[7.0,4.249,1.3129,1.6237],[9.0,4.249,1.3129,1.6237],[11.0,4.249,1.3129,1.6237],[13.0,4.249,1.3129,1.6237]]],
[536.0,-104.12214,112.45653,-18.11111,-1.52919,9.41021,7.4266,11.36896,5.0,21.0,0.0,3.32452,[[4.7051,1.585,1.96,1.93],[7.8418,1.585,1.96,1.93],[0.941,4.919,1.3581,1.7094],[2.8231,4.919,1.3581,1.7094],[4.7051,4.919,1.3581,1.7094],[6.5871,4.919,1.3581,1.7094],[8.4692,4.919,1.3581,1.7094],[0.941,7.542,1.3581,1.7094],[2.8231,7.542,1.3581,1.7094],[4.7051,7.542,1.3581,1.7094],[6.5871,7.542,1.3581,1.7094],[8.4692,7.542,1.3581,1.7094],[0.941,10.165,1.3581,1.7094],[2.8231,10.165,1.3581,1.7094],[4.7051,10.165,1.3581,1.7094],[6.5871,10.165,1.3581,1.7094],[8.4692,10.165,1.3581,1.7094]]],
[538.0,-100.80697,102.87821,-5.55829,-1.34172,5.06884,6.15364,2.66501,11.0,22.0,0.0,2.86274,[[0.8448,1.4771,1.2371,1.6229],[2.5344,1.4771,1.2371,1.6229],[4.224,1.4771,1.2371,1.6229]]],
[537.0,-104.21442,102.92119,-17.05331,-1.34172,6.48606,9.46232,11.49502,11.0,22.0,0.0,5.52774,[[1.6215,1.585,1.96,1.93],[1.081,4.9771,1.2371,1.6229],[3.243,4.9771,1.2371,1.6229],[5.4051,4.9771,1.2371,1.6229],[1.081,7.6421,1.2371,1.6229],[3.243,7.6421,1.2371,1.6229],[5.4051,7.6421,1.2371,1.6229],[1.081,10.3071,1.2371,1.6229],[3.243,10.3071,1.2371,1.6229],[5.4051,10.3071,1.2371,1.6229]]],
[539.0,-103.19643,96.37892,-16.32262,-1.24507,7.09465,8.7775,11.81811,2.0,20.0,0.0,4.03379,[[1.7737,1.585,1.96,1.93],[2.6605,5.1232,1.3338,1.6618],[4.4342,5.1232,1.3338,1.6618],[6.2078,5.1232,1.3338,1.6618],[0.8868,7.8959,1.3338,1.6618],[2.6605,7.8959,1.3338,1.6618],[4.4342,7.8959,1.3338,1.6618],[6.2078,7.8959,1.3338,1.6618],[0.8868,10.6686,1.3338,1.6618],[2.6605,10.6686,1.3338,1.6618],[4.4342,10.6686,1.3338,1.6618],[6.2078,10.6686,1.3338,1.6618]]],
[541.0,-96.68676,90.32514,-6.66682,-1.2098,4.54132,5.07536,5.33876,13.0,22.0,0.0,2.05428,[[1.1353,1.4497,1.3803,1.6906],[3.406,1.4497,1.3803,1.6906],[1.1353,4.1191,1.3803,1.6906],[3.406,4.1191,1.3803,1.6906]]],
[540.0,-99.41045,90.17048,-15.50558,-1.2098,6.60157,7.67812,8.83876,13.0,22.0,0.0,7.39304,[[1.6504,1.585,1.96,1.93],[1.1003,4.9497,1.3803,1.6906],[3.3008,4.9497,1.3803,1.6906],[5.5013,4.9497,1.3803,1.6906],[1.1003,7.6191,1.3803,1.6906],[3.3008,7.6191,1.3803,1.6906],[5.5013,7.6191,1.3803,1.6906]]],
[542.0,-97.63312,83.76373,-14.70722,-1.27383,9.79522,8.48776,14.30462,5.0,21.0,1.0,2.92653,[[1.6325,1.585,1.96,1.93],[4.8976,1.585,1.96,1.93],[0.9795,5.0877,1.2607,1.5938],[2.9386,5.0877,1.2607,1.5938],[4.8976,5.0877,1.2607,1.5938],[6.8567,5.0877,1.2607,1.5938],[8.8157,5.0877,1.2607,1.5938],[0.9795,7.7888,1.2607,1.5938],[2.9386,7.7888,1.2607,1.5938],[4.8976,7.7888,1.2607,1.5938],[6.8567,7.7888,1.2607,1.5938],[8.8157,7.7888,1.2607,1.5938],[0.9795,10.49,1.2607,1.5938],[2.9386,10.49,1.2607,1.5938],[4.8976,10.49,1.2607,1.5938],[6.8567,10.49,1.2607,1.5938],[8.8157,10.49,1.2607,1.5938],[2.9386,13.1911,1.2607,1.5938],[4.8976,13.1911,1.2607,1.5938],[6.8567,13.1911,1.2607,1.5938],[8.8157,13.1911,1.2607,1.5938]]],
[544.0,-91.54833,74.29745,0.75658,-1.44008,5.90776,4.61577,2.66943,13.0,20.0,0.0,1.78878,[[0.9846,1.4672,1.2607,1.6063],[2.9539,1.4672,1.2607,1.6063],[4.9231,1.4672,1.2607,1.6063]]],
[543.0,-95.75407,74.24735,-13.42115,-1.44008,8.97257,8.79216,14.17773,13.0,20.0,0.0,4.45821,[[4.4863,1.585,1.96,1.93],[7.4771,1.585,1.96,1.93],[0.8973,4.9672,1.2607,1.6063],[2.6918,4.9672,1.2607,1.6063],[4.4863,4.9672,1.2607,1.6063],[6.2808,4.9672,1.2607,1.6063],[8.0753,4.9672,1.2607,1.6063],[0.8973,7.6366,1.2607,1.6063],[2.6918,7.6366,1.2607,1.6063],[4.4863,7.6366,1.2607,1.6063],[6.2808,7.6366,1.2607,1.6063],[8.0753,7.6366,1.2607,1.6063],[0.8973,10.3061,1.2607,1.6063],[2.6918,10.3061,1.2607,1.6063],[4.4863,10.3061,1.2607,1.6063],[6.2808,10.3061,1.2607,1.6063],[8.0753,10.3061,1.2607,1.6063],[0.8973,12.9755,1.2607,1.6063],[2.6918,12.9755,1.2607,1.6063],[4.4863,12.9755,1.2607,1.6063],[6.2808,12.9755,1.2607,1.6063],[8.0753,12.9755,1.2607,1.6063]]],
[545.0,-92.99214,65.47823,-12.18537,-1.54328,7.24503,7.94175,17.78997,9.0,20.0,0.0,1.0,[[5.4338,1.585,1.96,1.93],[0.9056,5.1115,1.2898,1.7143],[2.7169,5.1115,1.2898,1.7143],[4.5281,5.1115,1.2898,1.7143],[6.3394,5.1115,1.2898,1.7143],[0.9056,7.9695,1.2898,1.7143],[2.7169,7.9695,1.2898,1.7143],[4.5281,7.9695,1.2898,1.7143],[6.3394,7.9695,1.2898,1.7143],[0.9056,10.8275,1.2898,1.7143],[2.7169,10.8275,1.2898,1.7143],[4.5281,10.8275,1.2898,1.7143],[6.3394,10.8275,1.2898,1.7143],[0.9056,13.6855,1.2898,1.7143],[2.7169,13.6855,1.2898,1.7143],[4.5281,13.6855,1.2898,1.7143],[6.3394,13.6855,1.2898,1.7143],[0.9056,16.5435,1.2898,1.7143],[2.7169,16.5435,1.2898,1.7143],[4.5281,16.5435,1.2898,1.7143],[6.3394,16.5435,1.2898,1.7143]]],
[547.0,-90.99469,57.69135,2.82964,-1.5278,4.61592,6.57695,5.27587,2.0,20.0,1.0,3.10666,[[1.154,1.5106,1.2354,1.6046],[3.4619,1.5106,1.2354,1.6046],[1.154,4.1485,1.2354,1.6046],[3.4619,4.1485,1.2354,1.6046]]],
[546.0,-94.39131,58.15645,-11.22211,-1.5278,8.17315,9.95044,14.05175,2.0,20.0,1.0,8.38254,[[1.3622,1.585,1.96,1.93],[4.0866,1.585,1.96,1.93],[1.0216,5.0106,1.2354,1.6046],[3.0649,5.0106,1.2354,1.6046],[5.1082,5.0106,1.2354,1.6046],[7.1515,5.0106,1.2354,1.6046],[3.0649,7.6485,1.2354,1.6046],[5.1082,7.6485,1.2354,1.6046],[7.1515,7.6485,1.2354,1.6046],[1.0216,10.2865,1.2354,1.6046],[3.0649,10.2865,1.2354,1.6046],[5.1082,10.2865,1.2354,1.6046],[7.1515,10.2865,1.2354,1.6046],[1.0216,12.9244,1.2354,1.6046],[3.0649,12.9244,1.2354,1.6046],[5.1082,12.9244,1.2354,1.6046],[7.1515,12.9244,1.2354,1.6046]]],
[549.0,-89.89414,48.98469,4.59268,-1.42007,4.20723,4.72499,5.64174,10.0,22.0,0.0,2.25679,[[1.0518,1.5624,1.2791,1.7447],[3.1554,1.5624,1.2791,1.7447],[1.0518,4.3832,1.2791,1.7447],[3.1554,4.3832,1.2791,1.7447]]],
[548.0,-92.44595,50.104,-10.1908,-1.42007,6.45249,7.0798,14.78347,10.0,22.0,0.0,7.89853,[[4.8394,1.585,1.96,1.93],[1.0754,5.0624,1.2791,1.7447],[3.2262,5.0624,1.2791,1.7447],[5.3771,5.0624,1.2791,1.7447],[1.0754,7.8832,1.2791,1.7447],[5.3771,7.8832,1.2791,1.7447],[1.0754,10.7041,1.2791,1.7447],[3.2262,10.7041,1.2791,1.7447],[5.3771,10.7041,1.2791,1.7447],[1.0754,13.525,1.2791,1.7447],[3.2262,13.525,1.2791,1.7447],[5.3771,13.525,1.2791,1.7447]]],
[550.0,-92.59776,41.64598,-9.21084,-1.17283,9.46622,8.66287,13.9458,1.0,21.0,0.0,3.51431,[[1.5777,1.585,1.96,1.93],[4.7331,1.585,1.96,1.93],[0.9466,4.9205,1.3251,1.6486],[2.8399,4.9205,1.3251,1.6486],[4.7331,4.9205,1.3251,1.6486],[6.6264,4.9205,1.3251,1.6486],[8.5196,4.9205,1.3251,1.6486],[0.9466,7.532,1.3251,1.6486],[2.8399,7.532,1.3251,1.6486],[4.7331,7.532,1.3251,1.6486],[6.6264,7.532,1.3251,1.6486],[8.5196,7.532,1.3251,1.6486],[0.9466,10.1434,1.3251,1.6486],[2.8399,10.1434,1.3251,1.6486],[4.7331,10.1434,1.3251,1.6486],[6.6264,10.1434,1.3251,1.6486],[8.5196,10.1434,1.3251,1.6486],[0.9466,12.7549,1.3251,1.6486],[2.8399,12.7549,1.3251,1.6486],[4.7331,12.7549,1.3251,1.6486],[8.5196,12.7549,1.3251,1.6486]]],
[551.0,-87.72407,31.03332,-7.88361,-0.87139,6.38181,8.7642,14.60195,10.0,20.0,0.0,3.11982,[[1.5955,1.585,1.96,1.93],[1.0636,5.0909,1.2753,1.5951],[3.1909,5.0909,1.2753,1.5951],[5.3182,5.0909,1.2753,1.5951],[3.1909,7.8664,1.2753,1.5951],[5.3182,7.8664,1.2753,1.5951],[1.0636,10.6419,1.2753,1.5951],[3.1909,10.6419,1.2753,1.5951],[5.3182,10.6419,1.2753,1.5951],[3.1909,13.4174,1.2753,1.5951],[5.3182,13.4174,1.2753,1.5951]]],
[552.0,-82.83619,26.77956,-7.17723,-0.65537,8.88143,8.05442,12.02108,11.0,22.0,0.0,1.0,[[1.4802,1.585,1.96,1.93],[7.4012,1.585,1.96,1.93],[0.8881,5.123,1.1898,1.7538],[2.6644,5.123,1.1898,1.7538],[4.4407,5.123,1.1898,1.7538],[6.217,5.123,1.1898,1.7538],[7.9933,5.123,1.1898,1.7538],[0.8881,7.9633,1.1898,1.7538],[2.6644,7.9633,1.1898,1.7538],[4.4407,7.9633,1.1898,1.7538],[6.217,7.9633,1.1898,1.7538],[7.9933,7.9633,1.1898,1.7538],[0.8881,10.8037,1.1898,1.7538],[2.6644,10.8037,1.1898,1.7538],[6.217,10.8037,1.1898,1.7538],[7.9933,10.8037,1.1898,1.7538]]],
[553.0,-76.18973,20.44528,-6.24805,-0.42473,11.4612,9.1465,11.89306,7.0,21.0,0.0,6.38681,[[1.1461,5.1392,1.2922,1.6643],[3.4384,5.1392,1.2922,1.6643],[5.7306,5.1392,1.2922,1.6643],[8.0228,5.1392,1.2922,1.6643],[10.3151,5.1392,1.2922,1.6643],[1.1461,7.9369,1.2922,1.6643],[3.4384,7.9369,1.2922,1.6643],[5.7306,7.9369,1.2922,1.6643],[8.0228,7.9369,1.2922,1.6643],[10.3151,7.9369,1.2922,1.6643],[1.1461,10.7346,1.2922,1.6643],[3.4384,10.7346,1.2922,1.6643],[5.7306,10.7346,1.2922,1.6643],[8.0228,10.7346,1.2922,1.6643],[10.3151,10.7346,1.2922,1.6643]]],
[554.0,-65.3158,16.62727,-5.12593,-0.25431,8.99082,7.83101,11.91728,14.0,21.0,0.0,1.0,[[1.4985,1.585,1.96,1.93],[7.4923,1.585,1.96,1.93],[0.8991,5.0853,1.3078,1.7141],[4.4954,5.0853,1.3078,1.7141],[6.2936,5.0853,1.3078,1.7141],[8.0917,5.0853,1.3078,1.7141],[0.8991,7.8911,1.3078,1.7141],[2.6972,7.8911,1.3078,1.7141],[4.4954,7.8911,1.3078,1.7141],[6.2936,7.8911,1.3078,1.7141],[8.0917,7.8911,1.3078,1.7141],[0.8991,10.6968,1.3078,1.7141],[2.6972,10.6968,1.3078,1.7141],[4.4954,10.6968,1.3078,1.7141],[6.2936,10.6968,1.3078,1.7141],[8.0917,10.6968,1.3078,1.7141]]],
[555.0,-44.23828,11.61127,-3.08791,-0.11989,8.04278,8.94038,11.63906,6.0,20.0,0.0,3.83167,[[4.0214,1.585,1.96,1.93],[6.7023,1.585,1.96,1.93],[1.0053,5.0597,1.3579,1.6929],[3.016,5.0597,1.3579,1.6929],[5.0267,5.0597,1.3579,1.6929],[7.0374,5.0597,1.3579,1.6929],[1.0053,7.7727,1.3579,1.6929],[3.016,7.7727,1.3579,1.6929],[5.0267,7.7727,1.3579,1.6929],[7.0374,7.7727,1.3579,1.6929],[1.0053,10.4857,1.3579,1.6929],[3.016,10.4857,1.3579,1.6929],[5.0267,10.4857,1.3579,1.6929],[7.0374,10.4857,1.3579,1.6929]]],
[557.0,-16.04436,13.70381,14.26892,0.30664,7.12276,5.447,2.71654,1.0,20.0,1.0,1.0,[[0.8903,1.5876,1.184,1.5898],[2.671,1.5876,1.184,1.5898],[4.4517,1.5876,1.184,1.5898],[6.2324,1.5876,1.184,1.5898]]],
[556.0,-15.10198,9.52556,-0.09725,0.30664,9.78651,9.71481,14.36617,1.0,20.0,1.0,3.71654,[[0.8155,5.0876,1.184,1.5898],[2.4466,5.0876,1.184,1.5898],[4.0777,5.0876,1.184,1.5898],[5.7088,5.0876,1.184,1.5898],[7.3399,5.0876,1.184,1.5898],[8.971,5.0876,1.184,1.5898],[0.8155,7.8042,1.184,1.5898],[2.4466,7.8042,1.184,1.5898],[4.0777,7.8042,1.184,1.5898],[5.7088,7.8042,1.184,1.5898],[7.3399,7.8042,1.184,1.5898],[8.971,7.8042,1.184,1.5898],[0.8155,10.5207,1.184,1.5898],[2.4466,10.5207,1.184,1.5898],[4.0777,10.5207,1.184,1.5898],[5.7088,10.5207,1.184,1.5898],[7.3399,10.5207,1.184,1.5898],[8.971,10.5207,1.184,1.5898],[0.8155,13.2373,1.184,1.5898],[2.4466,13.2373,1.184,1.5898],[4.0777,13.2373,1.184,1.5898],[5.7088,13.2373,1.184,1.5898],[7.3399,13.2373,1.184,1.5898],[8.971,13.2373,1.184,1.5898]]],
[558.0,-6.09163,14.03498,0.89597,0.06265,11.39821,7.30793,17.59594,7.0,22.0,0.0,1.0,[[4.2743,1.585,1.96,1.93],[7.1239,1.585,1.96,1.93],[9.9734,1.585,1.96,1.93],[0.9499,5.1599,1.2734,1.6884],[2.8496,5.1599,1.2734,1.6884],[4.7493,5.1599,1.2734,1.6884],[6.649,5.1599,1.2734,1.6884],[8.5487,5.1599,1.2734,1.6884],[10.4484,5.1599,1.2734,1.6884],[2.8496,7.9791,1.2734,1.6884],[4.7493,7.9791,1.2734,1.6884],[6.649,7.9791,1.2734,1.6884],[8.5487,7.9791,1.2734,1.6884],[10.4484,7.9791,1.2734,1.6884],[0.9499,10.7982,1.2734,1.6884],[2.8496,10.7982,1.2734,1.6884],[6.649,10.7982,1.2734,1.6884],[8.5487,10.7982,1.2734,1.6884],[10.4484,10.7982,1.2734,1.6884],[0.9499,13.6174,1.2734,1.6884],[2.8496,13.6174,1.2734,1.6884],[4.7493,13.6174,1.2734,1.6884],[6.649,13.6174,1.2734,1.6884],[8.5487,13.6174,1.2734,1.6884],[10.4484,13.6174,1.2734,1.6884],[0.9499,16.4366,1.2734,1.6884],[2.8496,16.4366,1.2734,1.6884],[4.7493,16.4366,1.2734,1.6884],[6.649,16.4366,1.2734,1.6884],[8.5487,16.4366,1.2734,1.6884],[10.4484,16.4366,1.2734,1.6884]]],
[560.0,8.31297,17.97719,16.78804,-0.20908,5.31596,4.42422,5.52437,13.0,21.0,0.0,2.01353,[[0.886,1.5659,1.305,1.6866],[2.658,1.5659,1.305,1.6866],[4.43,1.5659,1.305,1.6866],[0.886,4.3281,1.305,1.6866],[2.658,4.3281,1.305,1.6866],[4.43,4.3281,1.305,1.6866]]],
[559.0,5.34177,14.15021,2.2393,-0.20908,10.04637,8.78457,14.54874,13.0,21.0,0.0,7.53791,[[5.0232,1.585,1.96,1.93],[8.372,1.585,1.96,1.93],[1.0046,5.0659,1.305,1.6866],[3.0139,5.0659,1.305,1.6866],[5.0232,5.0659,1.305,1.6866],[7.0325,5.0659,1.305,1.6866],[9.0417,5.0659,1.305,1.6866],[1.0046,7.8281,1.305,1.6866],[3.0139,7.8281,1.305,1.6866],[5.0232,7.8281,1.305,1.6866],[9.0417,7.8281,1.305,1.6866],[1.0046,10.5903,1.305,1.6866],[3.0139,10.5903,1.305,1.6866],[5.0232,10.5903,1.305,1.6866],[7.0325,10.5903,1.305,1.6866],[9.0417,10.5903,1.305,1.6866],[1.0046,13.3525,1.305,1.6866],[3.0139,13.3525,1.305,1.6866],[5.0232,13.3525,1.305,1.6866],[7.0325,13.3525,1.305,1.6866],[9.0417,13.3525,1.305,1.6866]]],
[562.0,16.09041,15.28898,14.80478,-0.21535,6.64658,5.35276,5.30208,7.0,21.0,0.0,3.87906,[[1.1078,1.4729,1.3949,1.5899],[3.3233,1.4729,1.3949,1.5899],[5.5388,1.4729,1.3949,1.5899],[1.1078,4.1239,1.3949,1.5899],[3.3233,4.1239,1.3949,1.5899],[5.5388,4.1239,1.3949,1.5899]]],
[561.0,15.18775,12.05712,3.35166,-0.21535,10.03424,8.70286,11.45312,7.0,21.0,0.0,9.18114,[[5.0171,1.585,1.96,1.93],[8.3619,1.585,1.96,1.93],[1.2543,4.9729,1.3949,1.5899],[3.7628,4.9729,1.3949,1.5899],[8.78,4.9729,1.3949,1.5899],[1.2543,7.6239,1.3949,1.5899],[3.7628,7.6239,1.3949,1.5899],[6.2714,7.6239,1.3949,1.5899],[8.78,7.6239,1.3949,1.5899],[1.2543,10.2749,1.3949,1.5899],[3.7628,10.2749,1.3949,1.5899],[6.2714,10.2749,1.3949,1.5899],[8.78,10.2749,1.3949,1.5899]]],
[563.0,25.01021,9.91379,4.36276,0.09447,5.12716,8.92857,14.47909,13.0,21.0,1.0,1.0,[[3.8454,1.585,1.8436,1.93],[2.5636,5.1038,1.2867,1.6257],[4.2726,5.1038,1.2867,1.6257],[0.8545,7.8486,1.2867,1.6257],[2.5636,7.8486,1.2867,1.6257],[4.2726,7.8486,1.2867,1.6257],[0.8545,10.5933,1.2867,1.6257],[2.5636,10.5933,1.2867,1.6257],[4.2726,10.5933,1.2867,1.6257],[0.8545,13.3381,1.2867,1.6257],[2.5636,13.3381,1.2867,1.6257],[4.2726,13.3381,1.2867,1.6257]]],
[565.0,43.46358,16.96776,18.16636,0.52017,8.27851,5.09965,2.77363,2.0,20.0,0.0,3.35032,[[0.8279,1.616,1.2957,1.5617],[2.4836,1.616,1.2957,1.5617],[4.1393,1.616,1.2957,1.5617],[5.795,1.616,1.2957,1.5617],[7.4507,1.616,1.2957,1.5617]]],
[564.0,42.79302,13.56069,6.34547,0.52017,10.72092,7.72281,11.82089,2.0,20.0,0.0,6.12395,[[4.0203,1.585,1.96,1.93],[6.7006,1.585,1.96,1.93],[9.3808,1.585,1.96,1.93],[0.8934,5.116,1.3634,1.5617],[2.6802,5.116,1.3634,1.5617],[4.467,5.116,1.3634,1.5617],[6.2539,5.116,1.3634,1.5617],[8.0407,5.116,1.3634,1.5617],[9.8275,5.116,1.3634,1.5617],[0.8934,7.8897,1.3634,1.5617],[2.6802,7.8897,1.3634,1.5617],[4.467,7.8897,1.3634,1.5617],[6.2539,7.8897,1.3634,1.5617],[8.0407,7.8897,1.3634,1.5617],[9.8275,7.8897,1.3634,1.5617],[0.8934,10.6633,1.3634,1.5617],[2.6802,10.6633,1.3634,1.5617],[4.467,10.6633,1.3634,1.5617],[6.2539,10.6633,1.3634,1.5617],[8.0407,10.6633,1.3634,1.5617],[9.8275,10.6633,1.3634,1.5617]]],
[567.0,51.33665,21.72351,18.98128,0.6994,4.21316,5.92287,5.26043,5.0,21.0,0.0,2.85101,[[1.0533,1.4079,1.302,1.6659],[3.1599,1.4079,1.302,1.6659],[1.0533,4.0381,1.302,1.6659],[3.1599,4.0381,1.302,1.6659]]],
[566.0,52.11194,18.90127,7.59064,0.6994,5.94794,8.58164,11.39065,5.0,21.0,0.0,8.11144,[[0.9913,4.9079,1.302,1.6659],[2.974,4.9079,1.302,1.6659],[4.9566,4.9079,1.302,1.6659],[0.9913,7.5381,1.302,1.6659],[2.974,7.5381,1.302,1.6659],[4.9566,7.5381,1.302,1.6659],[0.9913,10.1683,1.302,1.6659],[2.974,10.1683,1.302,1.6659],[4.9566,10.1683,1.302,1.6659]]],
[568.0,58.21618,23.53107,8.51746,0.81156,4.00554,8.29197,11.62443,1.0,20.0,0.0,1.0,[[1.0014,4.9831,1.2629,1.6835],[3.0042,4.9831,1.2629,1.6835],[1.0014,7.6912,1.2629,1.6835],[3.0042,7.6912,1.2629,1.6835],[1.0014,10.3994,1.2629,1.6835],[3.0042,10.3994,1.2629,1.6835]]],
[569.0,64.72348,31.81175,9.87419,0.96507,8.10704,8.83494,11.65667,10.0,22.0,0.0,2.7,[[1.3512,5.0283,1.2658,1.6976],[4.0535,5.0283,1.2658,1.6976],[6.7559,5.0283,1.2658,1.6976],[1.3512,7.7472,1.2658,1.6976],[4.0535,7.7472,1.2658,1.6976],[1.3512,10.4661,1.2658,1.6976],[4.0535,10.4661,1.2658,1.6976],[6.7559,10.4661,1.2658,1.6976]]],
[570.0,69.77677,38.23267,10.99046,1.02245,6.41899,9.40927,11.72257,7.0,20.0,0.0,2.87098,[[4.8142,1.585,1.96,1.93],[0.8024,5.0424,1.2447,1.6885],[2.4071,5.0424,1.2447,1.6885],[4.0119,5.0424,1.2447,1.6885],[0.8024,7.7833,1.2447,1.6885],[2.4071,7.7833,1.2447,1.6885],[4.0119,7.7833,1.2447,1.6885],[5.6166,7.7833,1.2447,1.6885],[0.8024,10.5241,1.2447,1.6885],[2.4071,10.5241,1.2447,1.6885],[4.0119,10.5241,1.2447,1.6885],[5.6166,10.5241,1.2447,1.6885]]],
[572.0,70.9843,45.11193,26.78152,1.07869,6.66556,6.57268,5.6835,9.0,20.0,0.0,4.06176,[[1.1109,1.7494,1.3692,1.5829],[3.3328,1.7494,1.3692,1.5829],[5.5546,1.7494,1.3692,1.5829],[1.1109,4.5912,1.3692,1.5829],[3.3328,4.5912,1.3692,1.5829],[5.5546,4.5912,1.3692,1.5829]]],
[571.0,73.58753,43.51601,11.91452,1.07869,9.04519,9.62106,14.867,9.0,20.0,0.0,9.74526,[[1.5075,1.585,1.96,1.93],[7.5377,1.585,1.96,1.93],[1.1306,5.2494,1.3692,1.5829],[3.3919,5.2494,1.3692,1.5829],[5.6532,5.2494,1.3692,1.5829],[7.9145,5.2494,1.3692,1.5829],[1.1306,8.0912,1.3692,1.5829],[3.3919,8.0912,1.3692,1.5829],[5.6532,8.0912,1.3692,1.5829],[7.9145,8.0912,1.3692,1.5829],[1.1306,10.9329,1.3692,1.5829],[3.3919,10.9329,1.3692,1.5829],[5.6532,10.9329,1.3692,1.5829],[7.9145,10.9329,1.3692,1.5829],[1.1306,13.7747,1.3692,1.5829],[3.3919,13.7747,1.3692,1.5829],[5.6532,13.7747,1.3692,1.5829],[7.9145,13.7747,1.3692,1.5829]]],
[574.0,75.14454,55.35647,35.75042,1.17509,4.73674,5.3584,5.38584,5.0,21.0,0.0,2.21826,[[1.1842,1.4883,1.284,1.6403],[3.5526,1.4883,1.284,1.6403],[1.1842,4.1813,1.284,1.6403],[3.5526,4.1813,1.284,1.6403]]],
[573.0,77.37749,52.79211,13.39997,1.17509,6.52678,8.40725,22.35045,5.0,21.0,0.0,7.6041,[[1.6317,1.585,1.96,1.93],[1.0878,4.9883,1.284,1.6403],[5.439,4.9883,1.284,1.6403],[1.0878,7.6813,1.284,1.6403],[3.2634,7.6813,1.284,1.6403],[5.439,7.6813,1.284,1.6403],[1.0878,10.3742,1.284,1.6403],[3.2634,10.3742,1.284,1.6403],[5.439,10.3742,1.284,1.6403],[1.0878,13.0671,1.284,1.6403],[3.2634,13.0671,1.284,1.6403],[5.439,13.0671,1.284,1.6403],[3.2634,15.76,1.284,1.6403],[5.439,15.76,1.284,1.6403],[1.0878,18.4529,1.284,1.6403],[3.2634,18.4529,1.284,1.6403],[5.439,18.4529,1.284,1.6403],[1.0878,21.1459,1.284,1.6403],[3.2634,21.1459,1.284,1.6403],[5.439,21.1459,1.284,1.6403]]],
[575.0,79.90002,58.83337,14.40392,1.29897,6.93669,7.8706,16.69359,2.0,20.0,1.0,1.0,[[1.7342,1.585,1.96,1.93],[0.8671,4.9266,1.373,1.7325],[2.6013,4.9266,1.373,1.7325],[4.3354,4.9266,1.373,1.7325],[6.0696,4.9266,1.373,1.7325],[0.8671,7.5654,1.373,1.7325],[2.6013,7.5654,1.373,1.7325],[4.3354,7.5654,1.373,1.7325],[6.0696,7.5654,1.373,1.7325],[0.8671,10.2041,1.373,1.7325],[2.6013,10.2041,1.373,1.7325],[6.0696,10.2041,1.373,1.7325],[0.8671,12.8428,1.373,1.7325],[2.6013,12.8428,1.373,1.7325],[4.3354,12.8428,1.373,1.7325],[6.0696,12.8428,1.373,1.7325],[2.6013,15.4815,1.373,1.7325],[4.3354,15.4815,1.373,1.7325],[6.0696,15.4815,1.373,1.7325]]],
[576.0,82.26322,65.47968,15.49183,1.45993,6.08168,8.26959,14.90943,5.0,21.0,0.0,1.0,[[1.5204,1.585,1.96,1.93],[1.0136,5.1939,1.1998,1.5913],[3.0408,5.1939,1.1998,1.5913],[5.0681,5.1939,1.1998,1.5913],[1.0136,8.0463,1.1998,1.5913],[3.0408,8.0463,1.1998,1.5913],[5.0681,8.0463,1.1998,1.5913],[1.0136,10.8986,1.1998,1.5913],[3.0408,10.8986,1.1998,1.5913],[5.0681,10.8986,1.1998,1.5913],[1.0136,13.751,1.1998,1.5913],[3.0408,13.751,1.1998,1.5913],[5.0681,13.751,1.1998,1.5913]]],
[577.0,83.43675,71.67579,16.45874,1.64733,7.10481,8.74562,12.04431,6.0,20.0,1.0,3.64703,[[1.7762,1.585,1.96,1.93],[0.8881,5.1735,1.1847,1.6596],[2.6643,5.1735,1.1847,1.6596],[4.4405,5.1735,1.1847,1.6596],[6.2167,5.1735,1.1847,1.6596],[0.8881,8.0216,1.1847,1.6596],[2.6643,8.0216,1.1847,1.6596],[4.4405,8.0216,1.1847,1.6596],[6.2167,8.0216,1.1847,1.6596],[0.8881,10.8697,1.1847,1.6596],[2.6643,10.8697,1.1847,1.6596],[4.4405,10.8697,1.1847,1.6596],[6.2167,10.8697,1.1847,1.6596]]],
[578.0,81.89289,78.70303,17.59102,1.86341,8.90997,8.33802,9.20317,5.0,22.0,0.0,1.0,[[1.485,1.585,1.96,1.93],[7.425,1.585,1.96,1.93],[1.1137,5.1729,1.3398,1.6321],[3.3412,5.1729,1.3398,1.6321],[5.5687,5.1729,1.3398,1.6321],[7.7962,5.1729,1.3398,1.6321],[1.1137,8.0244,1.3398,1.6321],[3.3412,8.0244,1.3398,1.6321],[5.5687,8.0244,1.3398,1.6321],[7.7962,8.0244,1.3398,1.6321]]],
[579.0,80.19943,87.71936,18.99664,2.05631,10.20849,9.79715,8.8649,1.0,21.0,1.0,5.12245,[[3.8282,1.585,1.8321,1.93],[6.3803,1.585,1.8321,1.93],[8.9324,1.585,1.8321,1.93],[1.0208,5.0118,1.3217,1.6444],[3.0625,5.0118,1.3217,1.6444],[5.1042,5.0118,1.3217,1.6444],[7.1459,5.0118,1.3217,1.6444],[9.1876,5.0118,1.3217,1.6444],[1.0208,7.6942,1.3217,1.6444],[3.0625,7.6942,1.3217,1.6444],[5.1042,7.6942,1.3217,1.6444],[7.1459,7.6942,1.3217,1.6444],[9.1876,7.6942,1.3217,1.6444]]],
[580.0,74.54051,96.29843,20.59052,2.16459,7.16487,8.08538,11.75204,7.0,21.0,0.0,3.06265,[[1.7912,1.585,1.96,1.93],[0.8956,5.0055,1.2037,1.7437],[2.6868,5.0055,1.2037,1.7437],[4.478,5.0055,1.2037,1.7437],[6.2693,5.0055,1.2037,1.7437],[0.8956,7.7561,1.2037,1.7437],[2.6868,7.7561,1.2037,1.7437],[4.478,7.7561,1.2037,1.7437],[6.2693,7.7561,1.2037,1.7437],[0.8956,10.5068,1.2037,1.7437],[2.6868,10.5068,1.2037,1.7437],[4.478,10.5068,1.2037,1.7437],[6.2693,10.5068,1.2037,1.7437]]],
[639.0,-78.02603,40.05927,8.17222,-0.98074,5.8,5.8,24.71788,1.0,22.0,1.0,0.0,[[4.35,1.585,1.96,1.93],[0.9667,4.9562,1.2169,1.6335],[2.9,4.9562,1.2169,1.6335],[4.8333,4.9562,1.2169,1.6335],[0.9667,7.6084,1.2169,1.6335],[2.9,7.6084,1.2169,1.6335],[4.8333,7.6084,1.2169,1.6335],[0.9667,10.2607,1.2169,1.6335],[2.9,10.2607,1.2169,1.6335],[4.8333,10.2607,1.2169,1.6335],[2.9,12.9129,1.2169,1.6335],[4.8333,12.9129,1.2169,1.6335],[0.9667,15.5651,1.2169,1.6335],[2.9,15.5651,1.2169,1.6335],[4.8333,15.5651,1.2169,1.6335],[0.9667,18.2174,1.2169,1.6335],[2.9,18.2174,1.2169,1.6335],[4.8333,18.2174,1.2169,1.6335],[0.9667,20.8696,1.2169,1.6335],[2.9,20.8696,1.2169,1.6335],[0.9667,23.5218,1.2169,1.6335],[2.9,23.5218,1.2169,1.6335],[4.8333,23.5218,1.2169,1.6335]]],
[643.0,-87.65609,107.09318,9.93812,-1.56483,3.57203,4.89947,2.84975,7.0,20.0,0.0,1.0,[[0.893,1.7156,1.3675,1.6557],[2.679,1.7156,1.3675,1.6557]]],
[642.0,-91.94788,108.68749,-2.11111,-1.56483,6.52488,9.18168,12.04924,7.0,20.0,0.0,3.84975,[[4.8937,1.585,1.96,1.93],[0.8156,5.2156,1.2712,1.6557],[2.4468,5.2156,1.2712,1.6557],[4.0781,5.2156,1.2712,1.6557],[5.7093,5.2156,1.2712,1.6557],[0.8156,8.0654,1.2712,1.6557],[2.4468,8.0654,1.2712,1.6557],[4.0781,8.0654,1.2712,1.6557],[5.7093,8.0654,1.2712,1.6557],[0.8156,10.9151,1.2712,1.6557],[2.4468,10.9151,1.2712,1.6557],[4.0781,10.9151,1.2712,1.6557],[5.7093,10.9151,1.2712,1.6557]]],
[645.0,-87.46184,102.44061,13.10873,-1.35778,6.65101,4.1103,2.72185,5.0,22.0,0.0,2.47245,[[1.1085,1.4719,1.3,1.7387],[3.3255,1.4719,1.3,1.7387],[5.5425,1.4719,1.3,1.7387]]],
[644.0,-90.90689,102.1488,-1.27869,-1.35778,9.63056,7.53917,14.38741,5.0,22.0,0.0,5.1943,[[4.8153,1.585,1.96,1.93],[8.0255,1.585,1.96,1.93],[1.2038,4.9719,1.3,1.7387],[3.6115,4.9719,1.3,1.7387],[8.4267,4.9719,1.3,1.7387],[1.2038,7.6937,1.3,1.7387],[3.6115,7.6937,1.3,1.7387],[6.0191,7.6937,1.3,1.7387],[8.4267,7.6937,1.3,1.7387],[1.2038,10.4156,1.3,1.7387],[3.6115,10.4156,1.3,1.7387],[6.0191,10.4156,1.3,1.7387],[8.4267,10.4156,1.3,1.7387],[1.2038,13.1375,1.3,1.7387],[3.6115,13.1375,1.3,1.7387],[6.0191,13.1375,1.3,1.7387],[8.4267,13.1375,1.3,1.7387]]],
[647.0,-85.83443,92.50631,14.22629,-1.24497,5.14039,5.16344,2.69217,5.0,20.0,0.0,2.24503,[[0.8567,1.554,1.3139,1.6017],[4.2837,1.554,1.3139,1.6017]]],
[646.0,-88.8651,92.71678,-0.04239,-1.24497,7.35501,7.96729,14.26867,5.0,20.0,0.0,4.9372,[[1.2258,1.585,1.7317,1.93],[6.1292,1.585,1.7317,1.93],[0.9194,5.054,1.3139,1.6017],[2.7581,5.054,1.3139,1.6017],[4.5969,5.054,1.3139,1.6017],[6.4356,5.054,1.3139,1.6017],[0.9194,7.7462,1.3139,1.6017],[2.7581,7.7462,1.3139,1.6017],[4.5969,7.7462,1.3139,1.6017],[6.4356,7.7462,1.3139,1.6017],[0.9194,10.4383,1.3139,1.6017],[2.7581,10.4383,1.3139,1.6017],[4.5969,10.4383,1.3139,1.6017],[6.4356,10.4383,1.3139,1.6017],[0.9194,13.1305,1.3139,1.6017],[2.7581,13.1305,1.3139,1.6017],[4.5969,13.1305,1.3139,1.6017],[6.4356,13.1305,1.3139,1.6017]]],
[649.0,-82.29636,86.19089,23.40047,-1.24687,4.21273,4.29344,5.417,14.0,20.0,0.0,1.82418,[[1.0532,1.549,1.1972,1.5647],[3.1595,1.549,1.1972,1.5647],[1.0532,4.2575,1.1972,1.5647],[3.1595,4.2575,1.1972,1.5647]]],
[648.0,-86.50417,85.72989,0.94096,-1.24687,6.28704,8.42914,22.4595,14.0,20.0,0.0,7.24118,[[1.5718,1.585,1.96,1.93],[1.0478,5.049,1.1972,1.5647],[3.1435,5.049,1.1972,1.5647],[5.2392,5.049,1.1972,1.5647],[1.0478,7.7575,1.1972,1.5647],[3.1435,7.7575,1.1972,1.5647],[5.2392,7.7575,1.1972,1.5647],[1.0478,10.466,1.1972,1.5647],[3.1435,10.466,1.1972,1.5647],[5.2392,10.466,1.1972,1.5647],[1.0478,13.1745,1.1972,1.5647],[3.1435,13.1745,1.1972,1.5647],[1.0478,15.883,1.1972,1.5647],[3.1435,15.883,1.1972,1.5647],[1.0478,18.5915,1.1972,1.5647],[3.1435,18.5915,1.1972,1.5647],[5.2392,18.5915,1.1972,1.5647],[1.0478,21.3,1.1972,1.5647],[5.2392,21.3,1.1972,1.5647]]],
[650.0,-84.49722,79.75068,1.83831,-1.33963,7.79143,8.08067,14.68538,7.0,20.0,1.0,1.0,[[0.9739,5.0973,1.3894,1.6483],[2.9218,5.0973,1.3894,1.6483],[4.8696,5.0973,1.3894,1.6483],[6.8175,5.0973,1.3894,1.6483],[0.9739,7.8937,1.3894,1.6483],[2.9218,7.8937,1.3894,1.6483],[4.8696,7.8937,1.3894,1.6483],[6.8175,7.8937,1.3894,1.6483],[0.9739,10.69,1.3894,1.6483],[2.9218,10.69,1.3894,1.6483],[4.8696,10.69,1.3894,1.6483],[6.8175,10.69,1.3894,1.6483],[0.9739,13.4864,1.3894,1.6483],[2.9218,13.4864,1.3894,1.6483],[4.8696,13.4864,1.3894,1.6483],[6.8175,13.4864,1.3894,1.6483]]],
[652.0,-80.00078,70.42483,17.39293,-1.48609,7.13779,5.51033,2.71696,8.0,20.0,0.0,3.60309,[[0.8922,1.4988,1.2048,1.7075],[2.6767,1.4988,1.2048,1.7075],[4.4611,1.4988,1.2048,1.7075],[6.2456,1.4988,1.2048,1.7075]]],
[651.0,-82.70896,72.14676,3.0251,-1.48609,9.65934,8.06312,14.36783,8.0,20.0,0.0,6.32005,[[0.9659,4.9988,1.2048,1.7075],[2.8978,4.9988,1.2048,1.7075],[4.8297,4.9988,1.2048,1.7075],[6.7615,4.9988,1.2048,1.7075],[8.6934,4.9988,1.2048,1.7075],[0.9659,7.7158,1.2048,1.7075],[2.8978,7.7158,1.2048,1.7075],[4.8297,7.7158,1.2048,1.7075],[8.6934,7.7158,1.2048,1.7075],[0.9659,10.4327,1.2048,1.7075],[2.8978,10.4327,1.2048,1.7075],[4.8297,10.4327,1.2048,1.7075],[6.7615,10.4327,1.2048,1.7075],[8.6934,10.4327,1.2048,1.7075],[0.9659,13.1497,1.2048,1.7075],[4.8297,13.1497,1.2048,1.7075],[6.7615,13.1497,1.2048,1.7075],[8.6934,13.1497,1.2048,1.7075]]],
[653.0,-81.2923,62.54247,4.50097,-1.50339,9.67925,7.53175,14.38606,5.0,21.0,0.0,1.0,[[0.9679,5.0359,1.3997,1.5823],[2.9038,5.0359,1.3997,1.5823],[4.8396,5.0359,1.3997,1.5823],[6.7755,5.0359,1.3997,1.5823],[8.7113,5.0359,1.3997,1.5823],[0.9679,7.7574,1.3997,1.5823],[2.9038,7.7574,1.3997,1.5823],[4.8396,7.7574,1.3997,1.5823],[6.7755,7.7574,1.3997,1.5823],[8.7113,7.7574,1.3997,1.5823],[0.9679,10.4789,1.3997,1.5823],[2.9038,10.4789,1.3997,1.5823],[4.8396,10.4789,1.3997,1.5823],[6.7755,10.4789,1.3997,1.5823],[8.7113,10.4789,1.3997,1.5823],[0.9679,13.2004,1.3997,1.5823],[2.9038,13.2004,1.3997,1.5823],[4.8396,13.2004,1.3997,1.5823],[6.7755,13.2004,1.3997,1.5823],[8.7113,13.2004,1.3997,1.5823]]],
[654.0,-81.23647,52.82494,5.88942,-1.35846,7.37207,7.60542,14.92419,7.0,20.0,0.0,3.88562,[[0.9215,5.1603,1.3308,1.6469],[2.7645,5.1603,1.3308,1.6469],[4.6075,5.1603,1.3308,1.6469],[6.4506,5.1603,1.3308,1.6469],[0.9215,8.0163,1.3308,1.6469],[2.7645,8.0163,1.3308,1.6469],[4.6075,8.0163,1.3308,1.6469],[6.4506,8.0163,1.3308,1.6469],[0.9215,10.8724,1.3308,1.6469],[2.7645,10.8724,1.3308,1.6469],[4.6075,10.8724,1.3308,1.6469],[6.4506,10.8724,1.3308,1.6469],[0.9215,13.7284,1.3308,1.6469],[2.7645,13.7284,1.3308,1.6469],[4.6075,13.7284,1.3308,1.6469],[6.4506,13.7284,1.3308,1.6469]]],
[656.0,-75.64556,46.05227,18.96037,-1.17566,3.13196,3.99,2.85344,7.0,21.0,0.0,2.12933,[[1.566,1.6164,1.2825,1.6809]]],
[655.0,-79.67677,45.59939,6.90005,-1.17566,5.37973,7.88492,12.06032,7.0,21.0,0.0,4.98277,[[1.3449,1.585,1.96,1.93],[1.3449,5.1164,1.2825,1.6809],[4.0348,5.1164,1.2825,1.6809],[1.3449,7.9698,1.2825,1.6809],[4.0348,7.9698,1.2825,1.6809],[1.3449,10.8233,1.2825,1.6809]]],
[657.0,-74.45983,35.05373,8.42174,-0.78061,5.77002,9.20123,8.78071,14.0,20.0,0.0,3.92305,[[0.9617,4.941,1.2356,1.6432],[2.885,4.941,1.2356,1.6432],[4.8084,4.941,1.2356,1.6432],[0.9617,7.5814,1.2356,1.6432],[2.885,7.5814,1.2356,1.6432],[4.8084,7.5814,1.2356,1.6432]]],
[658.0,-69.99302,31.33582,9.13264,-0.53843,11.17481,7.76103,11.57905,5.0,20.0,0.0,2.98085,[[1.3969,1.585,1.96,1.93],[6.9843,1.585,1.96,1.93],[9.778,1.585,1.96,1.93],[1.1175,4.9646,1.2382,1.7142],[3.3524,4.9646,1.2382,1.7142],[5.5874,4.9646,1.2382,1.7142],[7.8224,4.9646,1.2382,1.7142],[10.0573,4.9646,1.2382,1.7142],[1.1175,7.6576,1.2382,1.7142],[3.3524,7.6576,1.2382,1.7142],[5.5874,7.6576,1.2382,1.7142],[7.8224,7.6576,1.2382,1.7142],[10.0573,7.6576,1.2382,1.7142],[1.1175,10.3506,1.2382,1.7142],[3.3524,10.3506,1.2382,1.7142],[5.5874,10.3506,1.2382,1.7142],[7.8224,10.3506,1.2382,1.7142],[10.0573,10.3506,1.2382,1.7142]]],
[659.0,-60.19628,26.1685,10.42388,-0.31277,9.62508,6.8237,11.95804,5.0,20.0,0.0,1.0,[[0.9625,5.1487,1.2381,1.6646],[2.8875,5.1487,1.2381,1.6646],[4.8125,5.1487,1.2381,1.6646],[6.7376,5.1487,1.2381,1.6646],[8.6626,5.1487,1.2381,1.6646],[0.9625,7.968,1.2381,1.6646],[2.8875,7.968,1.2381,1.6646],[4.8125,7.968,1.2381,1.6646],[6.7376,7.968,1.2381,1.6646],[8.6626,7.968,1.2381,1.6646],[0.9625,10.7874,1.2381,1.6646],[2.8875,10.7874,1.2381,1.6646],[4.8125,10.7874,1.2381,1.6646],[6.7376,10.7874,1.2381,1.6646],[8.6626,10.7874,1.2381,1.6646]]],
[660.0,-51.10599,23.22345,11.47331,-0.16294,11.28935,8.12136,14.01896,7.0,21.0,0.0,5.69994,[[1.4112,1.585,1.96,1.93],[4.2335,1.585,1.96,1.93],[9.8782,1.585,1.96,1.93],[1.1289,4.9228,1.3324,1.6226],[3.3868,4.9228,1.3324,1.6226],[5.6447,4.9228,1.3324,1.6226],[10.1604,4.9228,1.3324,1.6226],[1.1289,7.5526,1.3324,1.6226],[3.3868,7.5526,1.3324,1.6226],[5.6447,7.5526,1.3324,1.6226],[7.9025,7.5526,1.3324,1.6226],[10.1604,7.5526,1.3324,1.6226],[1.1289,10.1823,1.3324,1.6226],[3.3868,10.1823,1.3324,1.6226],[5.6447,10.1823,1.3324,1.6226],[7.9025,10.1823,1.3324,1.6226],[10.1604,10.1823,1.3324,1.6226],[1.1289,12.812,1.3324,1.6226],[3.3868,12.812,1.3324,1.6226],[5.6447,12.812,1.3324,1.6226],[7.9025,12.812,1.3324,1.6226],[10.1604,12.812,1.3324,1.6226]]],
[662.0,-39.40312,24.55479,29.32319,-0.12345,6.53108,3.98074,2.62608,11.0,21.0,0.0,3.74237,[[1.0885,1.4876,1.1942,1.5808],[3.2655,1.4876,1.1942,1.5808],[5.4426,1.4876,1.1942,1.5808]]],
[661.0,-40.04362,20.79791,12.69279,-0.12345,9.3677,7.78789,16.63041,11.0,21.0,0.0,6.36845,[[4.6838,1.585,1.96,1.93],[7.8064,1.585,1.96,1.93],[0.9368,4.9876,1.1942,1.5808],[2.8103,4.9876,1.1942,1.5808],[4.6838,4.9876,1.1942,1.5808],[6.5574,4.9876,1.1942,1.5808],[0.9368,7.6136,1.1942,1.5808],[2.8103,7.6136,1.1942,1.5808],[4.6838,7.6136,1.1942,1.5808],[6.5574,7.6136,1.1942,1.5808],[0.9368,10.2397,1.1942,1.5808],[2.8103,10.2397,1.1942,1.5808],[4.6838,10.2397,1.1942,1.5808],[8.4309,10.2397,1.1942,1.5808],[0.9368,12.8658,1.1942,1.5808],[2.8103,12.8658,1.1942,1.5808],[4.6838,12.8658,1.1942,1.5808],[6.5574,12.8658,1.1942,1.5808],[8.4309,12.8658,1.1942,1.5808],[0.9368,15.4919,1.1942,1.5808],[2.8103,15.4919,1.1942,1.5808],[4.6838,15.4919,1.1942,1.5808],[6.5574,15.4919,1.1942,1.5808],[8.4309,15.4919,1.1942,1.5808]]],
[664.0,-28.87415,22.93509,27.9278,-0.12058,3.50056,5.1756,2.63445,7.0,21.0,1.0,1.42777,[[0.8751,1.4295,1.3363,1.733],[2.6254,1.4295,1.3363,1.733]]],
[663.0,-29.78614,18.51971,13.89001,-0.12058,6.62159,9.66862,14.03779,7.0,21.0,1.0,4.06222,[[1.1036,4.9295,1.3363,1.733],[3.3108,4.9295,1.3363,1.733],[5.518,4.9295,1.3363,1.733],[1.1036,7.5639,1.3363,1.733],[3.3108,7.5639,1.3363,1.733],[5.518,7.5639,1.3363,1.733],[1.1036,10.1984,1.3363,1.733],[3.3108,10.1984,1.3363,1.733],[5.518,10.1984,1.3363,1.733],[1.1036,12.8328,1.3363,1.733],[3.3108,12.8328,1.3363,1.733],[5.518,12.8328,1.3363,1.733]]],
[666.0,-18.55816,20.39281,28.8236,-0.10272,6.00532,6.26101,2.65861,14.0,21.0,0.0,3.19958,[[1.0009,1.3903,1.3499,1.7563],[3.0027,1.3903,1.3499,1.7563],[5.0044,1.3903,1.3499,1.7563]]],
[665.0,-23.12375,18.21621,14.68917,-0.10272,10.39316,8.89431,14.13443,14.0,21.0,0.0,5.85819,[[3.8974,1.585,1.8783,1.93],[6.4957,1.585,1.8783,1.93],[9.094,1.585,1.8783,1.93],[1.0393,4.8903,1.3499,1.7563],[3.1179,4.8903,1.3499,1.7563],[5.1966,4.8903,1.3499,1.7563],[7.2752,4.8903,1.3499,1.7563],[9.3538,4.8903,1.3499,1.7563],[1.0393,7.5489,1.3499,1.7563],[3.1179,7.5489,1.3499,1.7563],[5.1966,7.5489,1.3499,1.7563],[7.2752,7.5489,1.3499,1.7563],[9.3538,7.5489,1.3499,1.7563],[1.0393,10.2075,1.3499,1.7563],[3.1179,10.2075,1.3499,1.7563],[5.1966,10.2075,1.3499,1.7563],[7.2752,10.2075,1.3499,1.7563],[9.3538,10.2075,1.3499,1.7563],[1.0393,12.8661,1.3499,1.7563],[3.1179,12.8661,1.3499,1.7563],[7.2752,12.8661,1.3499,1.7563],[9.3538,12.8661,1.3499,1.7563]]],
[667.0,-12.71417,17.64628,15.9798,-0.04042,8.8755,7.54962,14.64719,14.0,20.0,0.0,2.68474,[[1.4793,1.585,1.96,1.93],[4.4378,1.585,1.96,1.93],[0.8876,5.0967,1.2354,1.7127],[2.6627,5.0967,1.2354,1.7127],[4.4378,5.0967,1.2354,1.7127],[6.2129,5.0967,1.2354,1.7127],[7.988,5.0967,1.2354,1.7127],[0.8876,7.8835,1.2354,1.7127],[2.6627,7.8835,1.2354,1.7127],[4.4378,7.8835,1.2354,1.7127],[6.2129,7.8835,1.2354,1.7127],[7.988,7.8835,1.2354,1.7127],[0.8876,10.6703,1.2354,1.7127],[2.6627,10.6703,1.2354,1.7127],[4.4378,10.6703,1.2354,1.7127],[6.2129,10.6703,1.2354,1.7127],[7.988,10.6703,1.2354,1.7127],[0.8876,13.4571,1.2354,1.7127],[2.6627,13.4571,1.2354,1.7127],[4.4378,13.4571,1.2354,1.7127],[6.2129,13.4571,1.2354,1.7127],[7.988,13.4571,1.2354,1.7127]]],
[669.0,-1.11899,19.50824,28.75324,0.04884,4.77185,6.11041,2.66137,13.0,20.0,0.0,2.32637,[[1.193,1.531,1.2837,1.6126],[3.5789,1.531,1.2837,1.6126]]],
[668.0,-2.45735,16.3024,17.26914,0.04884,6.9843,9.24709,11.4841,13.0,20.0,0.0,4.98774,[[5.2382,1.585,1.96,1.93],[0.873,5.031,1.2837,1.6126],[2.6191,5.031,1.2837,1.6126],[4.3652,5.031,1.2837,1.6126],[6.1113,5.031,1.2837,1.6126],[0.873,7.6923,1.2837,1.6126],[2.6191,7.6923,1.2837,1.6126],[4.3652,7.6923,1.2837,1.6126],[6.1113,7.6923,1.2837,1.6126],[2.6191,10.3537,1.2837,1.6126],[4.3652,10.3537,1.2837,1.6126],[6.1113,10.3537,1.2837,1.6126]]],
[670.0,4.48978,17.64321,18.16589,0.04291,5.79676,8.57706,14.12653,9.0,21.0,0.0,3.23621,[[1.4492,4.9753,1.3669,1.6021],[4.3476,4.9753,1.3669,1.6021],[1.4492,7.6319,1.3669,1.6021],[4.3476,7.6319,1.3669,1.6021],[1.4492,10.2886,1.3669,1.6021],[4.3476,10.2886,1.3669,1.6021],[1.4492,12.9452,1.3669,1.6021],[4.3476,12.9452,1.3669,1.6021]]],
[672.0,10.17446,21.63697,27.96492,0.05047,7.1397,4.66953,5.54709,5.0,22.0,0.0,3.85696,[[1.1899,1.5564,1.3684,1.6717],[3.5698,1.5564,1.3684,1.6717],[5.9497,1.5564,1.3684,1.6717],[1.1899,4.33,1.3684,1.6717],[3.5698,4.33,1.3684,1.6717],[5.9497,4.33,1.3684,1.6717]]],
[671.0,10.27091,18.49184,18.91783,0.05047,10.59013,7.81552,9.04709,5.0,22.0,0.0,9.40405,[[3.9713,1.585,1.9275,1.93],[6.6188,1.585,1.9275,1.93],[9.2664,1.585,1.9275,1.93],[1.059,5.0564,1.3684,1.6717],[3.177,5.0564,1.3684,1.6717],[5.2951,5.0564,1.3684,1.6717],[7.4131,5.0564,1.3684,1.6717],[9.5311,5.0564,1.3684,1.6717],[1.059,7.83,1.3684,1.6717],[3.177,7.83,1.3684,1.6717],[5.2951,7.83,1.3684,1.6717],[7.4131,7.83,1.3684,1.6717],[9.5311,7.83,1.3684,1.6717]]],
[673.0,20.89776,18.42862,20.28049,0.10927,3.88449,8.55116,11.81825,9.0,21.0,0.0,1.0,[[2.9134,5.0456,1.2765,1.6916],[0.9711,7.8183,1.2765,1.6916],[2.9134,7.8183,1.2765,1.6916],[0.9711,10.5911,1.2765,1.6916],[2.9134,10.5911,1.2765,1.6916]]],
[675.0,36.82654,24.90419,34.2051,0.60554,8.49543,5.89252,5.47689,13.0,20.0,0.0,4.25776,[[0.8495,1.5371,1.2956,1.76],[2.5486,1.5371,1.2956,1.76],[4.2477,1.5371,1.2956,1.76],[5.9468,1.5371,1.2956,1.76],[7.6459,1.5371,1.2956,1.76],[2.5486,4.2755,1.2956,1.76],[4.2477,4.2755,1.2956,1.76],[5.9468,4.2755,1.2956,1.76],[7.6459,4.2755,1.2956,1.76]]],
[674.0,37.62262,21.91803,22.48977,0.60554,10.8878,8.80085,11.71533,13.0,20.0,0.0,9.73465,[[0.9073,5.0371,1.2956,1.76],[2.722,5.0371,1.2956,1.76],[4.5366,5.0371,1.2956,1.76],[8.1659,5.0371,1.2956,1.76],[9.9805,5.0371,1.2956,1.76],[0.9073,7.7755,1.2956,1.76],[2.722,7.7755,1.2956,1.76],[4.5366,7.7755,1.2956,1.76],[6.3512,7.7755,1.2956,1.76],[8.1659,7.7755,1.2956,1.76],[9.9805,7.7755,1.2956,1.76],[0.9073,10.5139,1.2956,1.76],[2.722,10.5139,1.2956,1.76],[4.5366,10.5139,1.2956,1.76],[6.3512,10.5139,1.2956,1.76],[8.1659,10.5139,1.2956,1.76],[9.9805,10.5139,1.2956,1.76]]],
[677.0,44.58782,31.2627,38.74628,0.81563,5.24013,4.28533,2.80658,1.0,21.0,1.0,2.66144,[[0.8734,1.6234,1.204,1.6922],[4.3668,1.6234,1.204,1.6922]]],
[676.0,46.66868,28.19739,24.01994,0.81563,6.94811,7.90153,14.72634,1.0,21.0,1.0,5.46803,[[5.2111,1.585,1.96,1.93],[0.8685,5.1234,1.204,1.6922],[2.6055,5.1234,1.204,1.6922],[4.3426,5.1234,1.204,1.6922],[6.0796,5.1234,1.204,1.6922],[0.8685,7.93,1.204,1.6922],[2.6055,7.93,1.204,1.6922],[4.3426,7.93,1.204,1.6922],[6.0796,7.93,1.204,1.6922],[0.8685,10.7366,1.204,1.6922],[2.6055,10.7366,1.204,1.6922],[4.3426,10.7366,1.204,1.6922],[6.0796,10.7366,1.204,1.6922],[0.8685,13.5432,1.204,1.6922],[2.6055,13.5432,1.204,1.6922],[4.3426,13.5432,1.204,1.6922],[6.0796,13.5432,1.204,1.6922]]],
[678.0,51.0796,33.61487,25.0541,0.94427,7.5795,8.44448,14.65573,1.0,20.0,0.0,1.0,[[3.7897,1.585,1.8065,1.93],[6.3162,1.585,1.8065,1.93],[0.9474,5.0834,1.2508,1.6759],[2.8423,5.0834,1.2508,1.6759],[4.7372,5.0834,1.2508,1.6759],[6.6321,5.0834,1.2508,1.6759],[0.9474,7.8724,1.2508,1.6759],[2.8423,7.8724,1.2508,1.6759],[4.7372,7.8724,1.2508,1.6759],[6.6321,7.8724,1.2508,1.6759],[0.9474,10.6613,1.2508,1.6759],[2.8423,10.6613,1.2508,1.6759],[4.7372,10.6613,1.2508,1.6759],[0.9474,13.4502,1.2508,1.6759],[2.8423,13.4502,1.2508,1.6759],[4.7372,13.4502,1.2508,1.6759],[6.6321,13.4502,1.2508,1.6759]]],
[679.0,55.9686,39.52338,26.24261,1.05132,10.08295,8.95377,14.92263,1.0,20.0,1.0,4.12667,[[1.0083,5.2131,1.3665,1.5855],[3.0249,5.2131,1.3665,1.5855],[5.0415,5.2131,1.3665,1.5855],[7.0581,5.2131,1.3665,1.5855],[9.0747,5.2131,1.3665,1.5855],[1.0083,8.0688,1.3665,1.5855],[5.0415,8.0688,1.3665,1.5855],[7.0581,8.0688,1.3665,1.5855],[9.0747,8.0688,1.3665,1.5855],[1.0083,10.9244,1.3665,1.5855],[3.0249,10.9244,1.3665,1.5855],[5.0415,10.9244,1.3665,1.5855],[7.0581,10.9244,1.3665,1.5855],[9.0747,10.9244,1.3665,1.5855],[3.0249,13.7801,1.3665,1.5855],[5.0415,13.7801,1.3665,1.5855],[9.0747,13.7801,1.3665,1.5855]]],
[680.0,66.0517,58.66246,29.91627,1.30598,7.05831,8.58809,11.76059,2.0,20.0,1.0,5.26558,[[5.2937,1.585,1.96,1.93],[0.8823,5.0799,1.1984,1.708],[2.6469,5.0799,1.1984,1.708],[4.4114,5.0799,1.1984,1.708],[6.176,5.0799,1.1984,1.708],[0.8823,7.8334,1.1984,1.708],[2.6469,7.8334,1.1984,1.708],[4.4114,7.8334,1.1984,1.708],[6.176,7.8334,1.1984,1.708],[0.8823,10.5869,1.1984,1.708],[2.6469,10.5869,1.1984,1.708],[4.4114,10.5869,1.1984,1.708],[6.176,10.5869,1.1984,1.708]]],
[681.0,67.43685,65.7282,31.1937,1.51494,9.22958,8.41932,14.70565,8.0,21.0,0.0,1.0,[[0.923,5.0564,1.3448,1.7219],[2.7689,5.0564,1.3448,1.7219],[4.6148,5.0564,1.3448,1.7219],[6.4607,5.0564,1.3448,1.7219],[0.923,7.8578,1.3448,1.7219],[2.7689,7.8578,1.3448,1.7219],[4.6148,7.8578,1.3448,1.7219],[6.4607,7.8578,1.3448,1.7219],[8.3066,7.8578,1.3448,1.7219],[0.923,10.6592,1.3448,1.7219],[2.7689,10.6592,1.3448,1.7219],[4.6148,10.6592,1.3448,1.7219],[6.4607,10.6592,1.3448,1.7219],[8.3066,10.6592,1.3448,1.7219],[0.923,13.4606,1.3448,1.7219],[2.7689,13.4606,1.3448,1.7219],[4.6148,13.4606,1.3448,1.7219],[6.4607,13.4606,1.3448,1.7219],[8.3066,13.4606,1.3448,1.7219]]],
[682.0,67.45129,74.99123,32.88064,1.75063,6.89211,8.02471,9.13694,5.0,21.0,0.0,3.96183,[[1.723,1.585,1.96,1.93],[0.8615,5.1396,1.2354,1.567],[2.5845,5.1396,1.2354,1.567],[4.3076,5.1396,1.2354,1.567],[6.0306,5.1396,1.2354,1.567],[0.8615,7.958,1.2354,1.567],[2.5845,7.958,1.2354,1.567],[4.3076,7.958,1.2354,1.567],[6.0306,7.958,1.2354,1.567]]],
[683.0,66.21306,81.79144,34.13379,1.92379,6.31248,8.71238,11.9921,5.0,22.0,0.0,3.14732,[[1.5781,1.585,1.96,1.93],[1.0521,5.1447,1.3105,1.5755],[3.1562,5.1447,1.3105,1.5755],[5.2604,5.1447,1.3105,1.5755],[1.0521,7.9754,1.3105,1.5755],[3.1562,7.9754,1.3105,1.5755],[5.2604,7.9754,1.3105,1.5755],[1.0521,10.8061,1.3105,1.5755],[3.1562,10.8061,1.3105,1.5755],[5.2604,10.8061,1.3105,1.5755]]],
[684.0,64.45901,87.97692,35.27295,2.08055,10.57218,8.20351,14.78174,8.0,20.0,0.0,5.39178,[[1.3215,1.585,1.923,1.93],[6.6076,1.585,1.923,1.93],[9.2507,1.585,1.923,1.93],[1.0572,5.0965,1.3713,1.6636],[3.1717,5.0965,1.3713,1.6636],[5.2861,5.0965,1.3713,1.6636],[7.4005,5.0965,1.3713,1.6636],[9.515,5.0965,1.3713,1.6636],[1.0572,7.917,1.3713,1.6636],[3.1717,7.917,1.3713,1.6636],[5.2861,7.917,1.3713,1.6636],[7.4005,7.917,1.3713,1.6636],[9.515,7.917,1.3713,1.6636],[1.0572,10.7374,1.3713,1.6636],[3.1717,10.7374,1.3713,1.6636],[5.2861,10.7374,1.3713,1.6636],[7.4005,10.7374,1.3713,1.6636],[9.515,10.7374,1.3713,1.6636],[1.0572,13.5578,1.3713,1.6636],[3.1717,13.5578,1.3713,1.6636],[5.2861,13.5578,1.3713,1.6636],[7.4005,13.5578,1.3713,1.6636],[9.515,13.5578,1.3713,1.6636]]],
[743.0,34.18659,31.96203,39.81667,0.73055,5.4,5.4,19.23737,1.0,20.0,1.0,0.0,[[1.35,1.585,1.96,1.93],[0.9,4.9448,1.2827,1.6788],[2.7,4.9448,1.2827,1.6788],[4.5,4.9448,1.2827,1.6788],[0.9,7.5677,1.2827,1.6788],[2.7,7.5677,1.2827,1.6788],[4.5,7.5677,1.2827,1.6788],[0.9,10.1906,1.2827,1.6788],[2.7,10.1906,1.2827,1.6788],[4.5,10.1906,1.2827,1.6788],[0.9,12.8135,1.2827,1.6788],[2.7,12.8135,1.2827,1.6788],[0.9,15.4364,1.2827,1.6788],[2.7,15.4364,1.2827,1.6788],[4.5,15.4364,1.2827,1.6788],[0.9,18.0593,1.2827,1.6788],[4.5,18.0593,1.2827,1.6788]]],
[745.0,-75.34738,104.58383,30.80084,-1.54083,4.93293,4.61807,5.36478,11.0,20.0,0.0,3.36214,[[1.2332,1.5831,1.3074,1.5709],[1.2332,4.2655,1.3074,1.5709],[3.6997,4.2655,1.3074,1.5709]]],
[744.0,-78.52698,105.27152,13.88889,-1.54083,6.54829,7.77563,16.91195,11.0,20.0,0.0,8.72692,[[4.9112,1.585,1.96,1.93],[1.0914,5.0831,1.3074,1.5709],[3.2741,5.0831,1.3074,1.5709],[5.4569,5.0831,1.3074,1.5709],[1.0914,7.7655,1.3074,1.5709],[3.2741,7.7655,1.3074,1.5709],[5.4569,7.7655,1.3074,1.5709],[1.0914,10.4479,1.3074,1.5709],[3.2741,10.4479,1.3074,1.5709],[5.4569,10.4479,1.3074,1.5709],[1.0914,13.1303,1.3074,1.5709],[3.2741,13.1303,1.3074,1.5709],[5.4569,13.1303,1.3074,1.5709],[1.0914,15.8127,1.3074,1.5709],[3.2741,15.8127,1.3074,1.5709],[5.4569,15.8127,1.3074,1.5709]]],
[746.0,-79.29614,98.45575,14.83904,-1.31749,10.78435,8.98138,14.26668,14.0,21.0,0.0,3.29921,[[1.348,1.585,1.96,1.93],[6.7402,1.585,1.96,1.93],[9.4363,1.585,1.96,1.93],[1.0784,5.0976,1.3386,1.5646],[3.2353,5.0976,1.3386,1.5646],[5.3922,5.0976,1.3386,1.5646],[7.549,5.0976,1.3386,1.5646],[9.7059,5.0976,1.3386,1.5646],[1.0784,7.7893,1.3386,1.5646],[3.2353,7.7893,1.3386,1.5646],[5.3922,7.7893,1.3386,1.5646],[7.549,7.7893,1.3386,1.5646],[9.7059,7.7893,1.3386,1.5646],[1.0784,10.481,1.3386,1.5646],[3.2353,10.481,1.3386,1.5646],[5.3922,10.481,1.3386,1.5646],[9.7059,10.481,1.3386,1.5646],[1.0784,13.1726,1.3386,1.5646],[3.2353,13.1726,1.3386,1.5646],[5.3922,13.1726,1.3386,1.5646],[7.549,13.1726,1.3386,1.5646],[9.7059,13.1726,1.3386,1.5646]]],
[747.0,-76.09177,88.08464,16.42353,-1.2396,10.61045,9.13063,14.84229,10.0,20.0,0.0,1.0,[[1.3263,1.585,1.9326,1.93],[3.9789,1.585,1.9326,1.93],[9.2841,1.585,1.9326,1.93],[0.8842,5.1073,1.26,1.6766],[2.6526,5.1073,1.26,1.6766],[4.421,5.1073,1.26,1.6766],[6.1894,5.1073,1.26,1.6766],[7.9578,5.1073,1.26,1.6766],[9.7262,5.1073,1.26,1.6766],[0.8842,7.9429,1.26,1.6766],[2.6526,7.9429,1.26,1.6766],[6.1894,7.9429,1.26,1.6766],[7.9578,7.9429,1.26,1.6766],[9.7262,7.9429,1.26,1.6766],[0.8842,10.7785,1.26,1.6766],[2.6526,10.7785,1.26,1.6766],[4.421,10.7785,1.26,1.6766],[6.1894,10.7785,1.26,1.6766],[7.9578,10.7785,1.26,1.6766],[9.7262,10.7785,1.26,1.6766],[0.8842,13.614,1.26,1.6766],[2.6526,13.614,1.26,1.6766],[4.421,13.614,1.26,1.6766],[6.1894,13.614,1.26,1.6766],[7.9578,13.614,1.26,1.6766],[9.7262,13.614,1.26,1.6766]]],
[749.0,-68.43995,78.59234,29.62327,-1.3329,4.72208,3.82445,2.66918,5.0,21.0,0.0,1.51747,[[1.1805,1.4921,1.3302,1.6765],[3.5416,1.4921,1.3302,1.6765]]],
[748.0,-72.16302,78.19423,18.11574,-1.3329,6.0199,7.53648,11.50753,5.0,21.0,0.0,4.18664,[[1.0033,4.9921,1.3302,1.6765],[3.01,4.9921,1.3302,1.6765],[5.0166,4.9921,1.3302,1.6765],[5.0166,7.6613,1.3302,1.6765],[1.0033,10.3305,1.3302,1.6765],[3.01,10.3305,1.3302,1.6765],[5.0166,10.3305,1.3302,1.6765]]],
[751.0,-67.50203,72.12292,31.11519,-1.44758,8.13593,5.31336,5.63933,5.0,20.0,0.0,3.63092,[[1.017,1.5965,1.2125,1.6586],[3.051,1.5965,1.2125,1.6586],[5.085,1.5965,1.2125,1.6586],[7.1189,1.5965,1.2125,1.6586],[1.017,4.4162,1.2125,1.6586],[3.051,4.4162,1.2125,1.6586],[5.085,4.4162,1.2125,1.6586],[7.1189,4.4162,1.2125,1.6586]]],
[750.0,-70.74071,72.32421,19.1562,-1.44758,11.05931,8.50274,11.95899,5.0,20.0,0.0,9.27025,[[1.3824,1.585,1.96,1.93],[6.9121,1.585,1.96,1.93],[9.6769,1.585,1.96,1.93],[0.9216,5.0965,1.2125,1.6586],[2.7648,5.0965,1.2125,1.6586],[4.608,5.0965,1.2125,1.6586],[6.4513,5.0965,1.2125,1.6586],[8.2945,5.0965,1.2125,1.6586],[10.1377,5.0965,1.2125,1.6586],[0.9216,7.9162,1.2125,1.6586],[2.7648,7.9162,1.2125,1.6586],[4.608,7.9162,1.2125,1.6586],[6.4513,7.9162,1.2125,1.6586],[8.2945,7.9162,1.2125,1.6586],[10.1377,7.9162,1.2125,1.6586],[0.9216,10.7359,1.2125,1.6586],[2.7648,10.7359,1.2125,1.6586],[4.608,10.7359,1.2125,1.6586],[6.4513,10.7359,1.2125,1.6586],[8.2945,10.7359,1.2125,1.6586],[10.1377,10.7359,1.2125,1.6586]]],
[753.0,-65.15171,60.63441,32.64384,-1.39891,4.64128,4.56079,2.6996,8.0,20.0,0.0,2.42856,[[1.1603,1.5096,1.3678,1.6714],[3.481,1.5096,1.3678,1.6714]]],
[752.0,-69.37922,61.32887,21.04506,-1.39891,8.10621,8.60721,11.59879,8.0,20.0,0.0,5.12815,[[1.351,5.0096,1.3678,1.6714],[4.0531,5.0096,1.3678,1.6714],[6.7552,5.0096,1.3678,1.6714],[1.351,7.7092,1.3678,1.6714],[4.0531,7.7092,1.3678,1.6714],[6.7552,7.7092,1.3678,1.6714],[1.351,10.4088,1.3678,1.6714],[4.0531,10.4088,1.3678,1.6714],[6.7552,10.4088,1.3678,1.6714]]],
[754.0,-68.90007,52.91356,22.34396,-1.14921,10.71449,8.47369,14.04439,12.0,20.0,0.0,2.7,[[1.0714,4.9884,1.3029,1.6442],[3.2143,4.9884,1.3029,1.6442],[5.3572,4.9884,1.3029,1.6442],[7.5001,4.9884,1.3029,1.6442],[9.643,4.9884,1.3029,1.6442],[1.0714,7.6245,1.3029,1.6442],[3.2143,7.6245,1.3029,1.6442],[7.5001,7.6245,1.3029,1.6442],[9.643,7.6245,1.3029,1.6442],[1.0714,10.2606,1.3029,1.6442],[3.2143,10.2606,1.3029,1.6442],[5.3572,10.2606,1.3029,1.6442],[7.5001,10.2606,1.3029,1.6442],[9.643,10.2606,1.3029,1.6442],[1.0714,12.8967,1.3029,1.6442],[3.2143,12.8967,1.3029,1.6442],[5.3572,12.8967,1.3029,1.6442],[7.5001,12.8967,1.3029,1.6442],[9.643,12.8967,1.3029,1.6442]]],
[756.0,-59.21364,44.33605,38.72099,-0.81027,5.45195,4.95953,5.62334,14.0,22.0,0.0,2.18869,[[0.9087,1.5933,1.2065,1.6375],[2.726,1.5933,1.2065,1.6375],[4.5433,1.5933,1.2065,1.6375],[0.9087,4.4049,1.2065,1.6375],[2.726,4.4049,1.2065,1.6375],[4.5433,4.4049,1.2065,1.6375]]],
[755.0,-63.59178,43.52999,23.97431,-0.81027,8.83845,8.687,14.74668,14.0,22.0,0.0,7.81203,[[1.4731,1.585,1.96,1.93],[4.4192,1.585,1.96,1.93],[0.8838,5.0933,1.2065,1.6375],[2.6515,5.0933,1.2065,1.6375],[4.4192,5.0933,1.2065,1.6375],[6.1869,5.0933,1.2065,1.6375],[7.9546,5.0933,1.2065,1.6375],[0.8838,7.9049,1.2065,1.6375],[2.6515,7.9049,1.2065,1.6375],[4.4192,7.9049,1.2065,1.6375],[6.1869,7.9049,1.2065,1.6375],[7.9546,7.9049,1.2065,1.6375],[0.8838,10.7166,1.2065,1.6375],[2.6515,10.7166,1.2065,1.6375],[4.4192,10.7166,1.2065,1.6375],[6.1869,10.7166,1.2065,1.6375],[7.9546,10.7166,1.2065,1.6375],[0.8838,13.5283,1.2065,1.6375],[2.6515,13.5283,1.2065,1.6375],[4.4192,13.5283,1.2065,1.6375],[6.1869,13.5283,1.2065,1.6375],[7.9546,13.5283,1.2065,1.6375]]],
[758.0,-55.54707,40.03817,39.60321,-0.5462,4.67532,4.67999,5.43495,12.0,20.0,0.0,1.0,[[1.1688,1.564,1.3214,1.6783],[3.5065,1.564,1.3214,1.6783],[1.1688,4.2814,1.3214,1.6783]]],
[757.0,-57.17197,37.62717,25.23331,-0.5462,7.8009,7.58424,14.3699,12.0,20.0,0.0,6.43495,[[1.3002,1.585,1.8803,1.93],[6.5008,1.585,1.8803,1.93],[0.9751,5.064,1.3214,1.6783],[2.9253,5.064,1.3214,1.6783],[4.8756,5.064,1.3214,1.6783],[6.8258,5.064,1.3214,1.6783],[0.9751,7.7814,1.3214,1.6783],[2.9253,7.7814,1.3214,1.6783],[4.8756,7.7814,1.3214,1.6783],[6.8258,7.7814,1.3214,1.6783],[0.9751,10.4989,1.3214,1.6783],[4.8756,10.4989,1.3214,1.6783],[6.8258,10.4989,1.3214,1.6783],[0.9751,13.2164,1.3214,1.6783],[2.9253,13.2164,1.3214,1.6783],[6.8258,13.2164,1.3214,1.6783]]],
[759.0,-49.41604,32.43345,26.47639,-0.30747,9.16698,8.83357,22.19347,14.0,21.0,0.0,4.20986,[[0.9167,4.9824,1.2747,1.6232],[2.7501,4.9824,1.2747,1.6232],[4.5835,4.9824,1.2747,1.6232],[6.4169,4.9824,1.2747,1.6232],[8.2503,4.9824,1.2747,1.6232],[0.9167,7.6529,1.2747,1.6232],[2.7501,7.6529,1.2747,1.6232],[4.5835,7.6529,1.2747,1.6232],[6.4169,7.6529,1.2747,1.6232],[8.2503,7.6529,1.2747,1.6232],[0.9167,10.3234,1.2747,1.6232],[2.7501,10.3234,1.2747,1.6232],[4.5835,10.3234,1.2747,1.6232],[6.4169,10.3234,1.2747,1.6232],[8.2503,10.3234,1.2747,1.6232],[0.9167,12.9939,1.2747,1.6232],[2.7501,12.9939,1.2747,1.6232],[4.5835,12.9939,1.2747,1.6232],[6.4169,12.9939,1.2747,1.6232],[8.2503,12.9939,1.2747,1.6232],[0.9167,15.6644,1.2747,1.6232],[2.7501,15.6644,1.2747,1.6232],[4.5835,15.6644,1.2747,1.6232],[6.4169,15.6644,1.2747,1.6232],[0.9167,18.3349,1.2747,1.6232],[2.7501,18.3349,1.2747,1.6232],[4.5835,18.3349,1.2747,1.6232],[6.4169,18.3349,1.2747,1.6232],[8.2503,18.3349,1.2747,1.6232],[0.9167,21.0054,1.2747,1.6232],[2.7501,21.0054,1.2747,1.6232],[4.5835,21.0054,1.2747,1.6232],[6.4169,21.0054,1.2747,1.6232],[8.2503,21.0054,1.2747,1.6232]]],
[760.0,-40.65947,29.65466,27.65532,-0.16574,8.15889,7.64287,14.03802,8.0,20.0,0.0,3.69952,[[1.3598,1.585,1.96,1.93],[6.7991,1.585,1.96,1.93],[1.0199,4.9964,1.287,1.6671],[3.0596,4.9964,1.287,1.6671],[5.0993,4.9964,1.287,1.6671],[7.139,4.9964,1.287,1.6671],[1.0199,7.6309,1.287,1.6671],[3.0596,7.6309,1.287,1.6671],[5.0993,7.6309,1.287,1.6671],[7.139,7.6309,1.287,1.6671],[1.0199,10.2654,1.287,1.6671],[3.0596,10.2654,1.287,1.6671],[5.0993,10.2654,1.287,1.6671],[7.139,10.2654,1.287,1.6671],[1.0199,12.9,1.287,1.6671],[3.0596,12.9,1.287,1.6671],[5.0993,12.9,1.287,1.6671],[7.139,12.9,1.287,1.6671]]],
[761.0,-32.59258,28.30579,28.71138,-0.13501,7.10405,7.93801,14.76124,14.0,20.0,0.0,3.61141,[[5.328,1.585,1.96,1.93],[0.888,5.2112,1.3831,1.6063],[2.664,5.2112,1.3831,1.6063],[4.44,5.2112,1.3831,1.6063],[6.216,5.2112,1.3831,1.6063],[0.888,8.0265,1.3831,1.6063],[2.664,8.0265,1.3831,1.6063],[4.44,8.0265,1.3831,1.6063],[6.216,8.0265,1.3831,1.6063],[0.888,10.8418,1.3831,1.6063],[2.664,10.8418,1.3831,1.6063],[4.44,10.8418,1.3831,1.6063],[6.216,10.8418,1.3831,1.6063],[0.888,13.6571,1.3831,1.6063],[2.664,13.6571,1.3831,1.6063],[4.44,13.6571,1.3831,1.6063],[6.216,13.6571,1.3831,1.6063]]],
[762.0,-25.59505,26.85077,29.68621,-0.12373,11.25766,8.98773,14.35726,5.0,21.0,0.0,1.0,[[1.4072,1.585,1.96,1.93],[4.2216,1.585,1.96,1.93],[9.8505,1.585,1.96,1.93],[0.9381,5.0683,1.2689,1.6308],[2.8144,5.0683,1.2689,1.6308],[4.6907,5.0683,1.2689,1.6308],[6.567,5.0683,1.2689,1.6308],[8.4432,5.0683,1.2689,1.6308],[10.3195,5.0683,1.2689,1.6308],[0.9381,7.7826,1.2689,1.6308],[2.8144,7.7826,1.2689,1.6308],[6.567,7.7826,1.2689,1.6308],[8.4432,7.7826,1.2689,1.6308],[10.3195,7.7826,1.2689,1.6308],[0.9381,10.4969,1.2689,1.6308],[2.8144,10.4969,1.2689,1.6308],[4.6907,10.4969,1.2689,1.6308],[6.567,10.4969,1.2689,1.6308],[8.4432,10.4969,1.2689,1.6308],[10.3195,10.4969,1.2689,1.6308],[0.9381,13.2112,1.2689,1.6308],[4.6907,13.2112,1.2689,1.6308],[6.567,13.2112,1.2689,1.6308],[8.4432,13.2112,1.2689,1.6308],[10.3195,13.2112,1.2689,1.6308]]],
[763.0,-13.22603,25.83871,31.50298,-0.07233,6.92043,7.74967,11.45034,14.0,20.0,0.0,2.6935,[[5.1903,1.585,1.96,1.93],[1.1534,5.0423,1.1834,1.596],[3.4602,5.0423,1.1834,1.596],[5.767,5.0423,1.1834,1.596],[1.1534,7.6924,1.1834,1.596],[3.4602,7.6924,1.1834,1.596],[5.767,7.6924,1.1834,1.596],[1.1534,10.3426,1.1834,1.596],[3.4602,10.3426,1.1834,1.596],[5.767,10.3426,1.1834,1.596]]],
[764.0,-6.30371,25.33784,32.56159,0.02268,8.77661,8.94556,12.05033,5.0,21.0,1.0,2.7,[[0.8777,5.1605,1.2063,1.643],[2.633,5.1605,1.2063,1.643],[4.3883,5.1605,1.2063,1.643],[6.1436,5.1605,1.2063,1.643],[7.8989,5.1605,1.2063,1.643],[0.8777,8.0106,1.2063,1.643],[2.633,8.0106,1.2063,1.643],[4.3883,8.0106,1.2063,1.643],[6.1436,8.0106,1.2063,1.643],[7.8989,8.0106,1.2063,1.643],[0.8777,10.8608,1.2063,1.643],[2.633,10.8608,1.2063,1.643],[4.3883,10.8608,1.2063,1.643],[6.1436,10.8608,1.2063,1.643],[7.8989,10.8608,1.2063,1.643]]],
[766.0,2.91845,29.20418,45.80736,0.05958,4.56253,3.97696,2.79148,10.0,22.0,0.0,1.50058,[[1.1406,1.639,1.3312,1.5648],[3.4219,1.639,1.3312,1.5648]]],
[765.0,2.49059,25.53833,33.93293,0.05958,7.53847,7.61082,11.87443,10.0,22.0,0.0,4.29206,[[1.2564,1.585,1.7928,1.93],[6.2821,1.585,1.7928,1.93],[1.2564,5.139,1.3312,1.5648],[3.7692,5.139,1.3312,1.5648],[6.2821,5.139,1.3312,1.5648],[1.2564,7.9305,1.3312,1.5648],[3.7692,7.9305,1.3312,1.5648],[6.2821,7.9305,1.3312,1.5648],[1.2564,10.7219,1.3312,1.5648],[3.7692,10.7219,1.3312,1.5648],[6.2821,10.7219,1.3312,1.5648]]],
[767.0,9.98373,26.5861,35.13771,0.08664,8.95636,7.85438,13.98728,12.0,20.0,0.0,1.0,[[1.1195,5.0153,1.3816,1.5777],[3.3586,5.0153,1.3816,1.5777],[5.5977,5.0153,1.3816,1.5777],[7.8368,5.0153,1.3816,1.5777],[1.1195,7.6371,1.3816,1.5777],[3.3586,7.6371,1.3816,1.5777],[5.5977,7.6371,1.3816,1.5777],[7.8368,7.6371,1.3816,1.5777],[1.1195,10.259,1.3816,1.5777],[3.3586,10.259,1.3816,1.5777],[5.5977,10.259,1.3816,1.5777],[7.8368,10.259,1.3816,1.5777],[3.3586,12.8808,1.3816,1.5777],[5.5977,12.8808,1.3816,1.5777],[7.8368,12.8808,1.3816,1.5777]]],
[768.0,37.51231,36.56389,40.18139,0.89665,7.68032,8.25536,14.46796,5.0,21.0,1.0,2.7,[[1.2801,1.585,1.8401,1.93],[6.4003,1.585,1.8401,1.93],[0.96,5.0887,1.3512,1.6694],[2.8801,5.0887,1.3512,1.6694],[4.8002,5.0887,1.3512,1.6694],[6.7203,5.0887,1.3512,1.6694],[0.96,7.8306,1.3512,1.6694],[2.8801,7.8306,1.3512,1.6694],[4.8002,7.8306,1.3512,1.6694],[6.7203,7.8306,1.3512,1.6694],[0.96,10.5726,1.3512,1.6694],[2.8801,10.5726,1.3512,1.6694],[4.8002,10.5726,1.3512,1.6694],[6.7203,10.5726,1.3512,1.6694],[0.96,13.3146,1.3512,1.6694],[2.8801,13.3146,1.3512,1.6694],[4.8002,13.3146,1.3512,1.6694],[6.7203,13.3146,1.3512,1.6694]]],
[770.0,42.13088,46.3135,53.09231,1.05478,7.64516,6.30953,5.34611,6.0,20.0,0.0,3.54328,[[3.8226,1.4492,1.2244,1.6777],[6.371,1.4492,1.2244,1.6777],[1.2742,4.1223,1.2244,1.6777],[3.8226,4.1223,1.2244,1.6777],[6.371,4.1223,1.2244,1.6777]]],
[769.0,42.78657,42.20608,41.57316,1.05478,11.00325,8.90653,11.51916,6.0,20.0,0.0,8.88939,[[1.1003,4.9492,1.2244,1.6777],[3.301,4.9492,1.2244,1.6777],[5.5016,4.9492,1.2244,1.6777],[7.7023,4.9492,1.2244,1.6777],[9.9029,4.9492,1.2244,1.6777],[1.1003,7.6223,1.2244,1.6777],[3.301,7.6223,1.2244,1.6777],[5.5016,7.6223,1.2244,1.6777],[7.7023,7.6223,1.2244,1.6777],[9.9029,7.6223,1.2244,1.6777],[1.1003,10.2953,1.2244,1.6777],[3.301,10.2953,1.2244,1.6777],[5.5016,10.2953,1.2244,1.6777],[7.7023,10.2953,1.2244,1.6777],[9.9029,10.2953,1.2244,1.6777]]],
[772.0,45.64715,54.10188,55.68105,1.15336,3.84455,4.36166,2.82667,6.0,22.0,0.0,1.7712,[[0.9611,1.6247,1.2961,1.7585],[2.8834,1.6247,1.2961,1.7585]]],
[771.0,48.22454,51.7946,43.70104,1.15336,6.1498,7.65314,11.98,6.0,22.0,0.0,4.59787,[[0.7687,5.1247,1.1775,1.7585],[2.3062,5.1247,1.1775,1.7585],[3.8436,5.1247,1.1775,1.7585],[5.3811,5.1247,1.1775,1.7585],[0.7687,7.9514,1.1775,1.7585],[2.3062,7.9514,1.1775,1.7585],[3.8436,7.9514,1.1775,1.7585],[5.3811,7.9514,1.1775,1.7585],[0.7687,10.778,1.1775,1.7585],[2.3062,10.778,1.1775,1.7585],[3.8436,10.778,1.1775,1.7585],[5.3811,10.778,1.1775,1.7585]]],
[774.0,47.83206,59.73794,56.5007,1.28007,7.8135,5.52847,2.68203,12.0,20.0,0.0,2.0111,[[0.9767,1.4531,1.3727,1.691],[2.9301,1.4531,1.3727,1.691],[4.8834,1.4531,1.3727,1.691],[6.8368,1.4531,1.3727,1.691]]],
[773.0,50.15037,57.6069,44.95461,1.28007,10.49159,8.36035,11.54609,12.0,20.0,0.0,4.69313,[[1.3114,1.585,1.9029,1.93],[6.5572,1.585,1.9029,1.93],[9.1801,1.585,1.9029,1.93],[0.8743,4.9531,1.3727,1.691],[2.6229,4.9531,1.3727,1.691],[4.3715,4.9531,1.3727,1.691],[6.1201,4.9531,1.3727,1.691],[7.8687,4.9531,1.3727,1.691],[9.6173,4.9531,1.3727,1.691],[0.8743,7.6351,1.3727,1.691],[2.6229,7.6351,1.3727,1.691],[4.3715,7.6351,1.3727,1.691],[6.1201,7.6351,1.3727,1.691],[7.8687,7.6351,1.3727,1.691],[9.6173,7.6351,1.3727,1.691],[0.8743,10.3171,1.3727,1.691],[2.6229,10.3171,1.3727,1.691],[4.3715,10.3171,1.3727,1.691],[6.1201,10.3171,1.3727,1.691],[7.8687,10.3171,1.3727,1.691],[9.6173,10.3171,1.3727,1.691]]],
[775.0,53.7361,67.50592,47.14933,1.51533,8.58133,7.68394,14.85971,8.0,20.0,0.0,3.18408,[[1.4302,1.585,1.96,1.93],[7.1511,1.585,1.96,1.93],[3.218,5.1537,1.2008,1.6336],[5.3633,5.1537,1.2008,1.6336],[7.5087,5.1537,1.2008,1.6336],[1.0727,7.9936,1.2008,1.6336],[3.218,7.9936,1.2008,1.6336],[5.3633,7.9936,1.2008,1.6336],[7.5087,7.9936,1.2008,1.6336],[1.0727,10.8336,1.2008,1.6336],[3.218,10.8336,1.2008,1.6336],[5.3633,10.8336,1.2008,1.6336],[7.5087,10.8336,1.2008,1.6336],[1.0727,13.6735,1.2008,1.6336],[3.218,13.6735,1.2008,1.6336],[5.3633,13.6735,1.2008,1.6336],[7.5087,13.6735,1.2008,1.6336]]],
[776.0,55.19277,76.28086,48.96746,1.75877,7.82186,8.89317,14.38435,2.0,20.0,1.0,3.98668,[[3.9109,1.585,1.8873,1.93],[6.5182,1.585,1.8873,1.93],[0.9777,5.0629,1.2318,1.7031],[2.9332,5.0629,1.2318,1.7031],[4.8887,5.0629,1.2318,1.7031],[6.8441,5.0629,1.2318,1.7031],[0.9777,7.784,1.2318,1.7031],[2.9332,7.784,1.2318,1.7031],[4.8887,7.784,1.2318,1.7031],[6.8441,7.784,1.2318,1.7031],[0.9777,10.505,1.2318,1.7031],[2.9332,10.505,1.2318,1.7031],[4.8887,10.505,1.2318,1.7031],[6.8441,10.505,1.2318,1.7031],[0.9777,13.2261,1.2318,1.7031],[2.9332,13.2261,1.2318,1.7031],[4.8887,13.2261,1.2318,1.7031],[6.8441,13.2261,1.2318,1.7031]]],
[777.0,52.74292,83.79721,50.62784,1.97438,10.05005,8.82001,14.63381,1.0,21.0,1.0,1.0,[[1.675,1.585,1.96,1.93],[8.375,1.585,1.96,1.93],[0.8375,5.0744,1.2962,1.751],[2.5125,5.0744,1.2962,1.751],[4.1875,5.0744,1.2962,1.751],[5.8625,5.0744,1.2962,1.751],[7.5375,5.0744,1.2962,1.751],[9.2125,5.0744,1.2962,1.751],[0.8375,7.8578,1.2962,1.751],[2.5125,7.8578,1.2962,1.751],[4.1875,7.8578,1.2962,1.751],[5.8625,7.8578,1.2962,1.751],[7.5375,7.8578,1.2962,1.751],[9.2125,7.8578,1.2962,1.751],[0.8375,10.6413,1.2962,1.751],[2.5125,10.6413,1.2962,1.751],[4.1875,10.6413,1.2962,1.751],[5.8625,10.6413,1.2962,1.751],[7.5375,10.6413,1.2962,1.751],[9.2125,10.6413,1.2962,1.751],[2.5125,13.4247,1.2962,1.751],[4.1875,13.4247,1.2962,1.751],[5.8625,13.4247,1.2962,1.751],[7.5375,13.4247,1.2962,1.751],[9.2125,13.4247,1.2962,1.751]]],
[827.0,-61.06333,101.78493,46.91267,-1.49168,4.12024,5.78513,5.40951,8.0,21.0,0.0,2.43322,[[1.0301,1.5787,1.1954,1.5728],[3.0902,1.5787,1.1954,1.5728],[1.0301,4.2834,1.1954,1.5728],[3.0902,4.2834,1.1954,1.5728]]],
[826.0,-64.15448,102.0299,29.88889,-1.49168,7.74573,8.84724,17.02378,8.0,21.0,0.0,7.84273,[[3.8729,1.585,1.8619,1.93],[6.4548,1.585,1.8619,1.93],[1.291,5.0787,1.1954,1.5728],[3.8729,5.0787,1.1954,1.5728],[6.4548,5.0787,1.1954,1.5728],[3.8729,7.7834,1.1954,1.5728],[6.4548,7.7834,1.1954,1.5728],[1.291,10.4882,1.1954,1.5728],[3.8729,10.4882,1.1954,1.5728],[6.4548,10.4882,1.1954,1.5728],[1.291,13.1929,1.1954,1.5728],[3.8729,13.1929,1.1954,1.5728],[6.4548,13.1929,1.1954,1.5728],[1.291,15.8977,1.1954,1.5728],[3.8729,15.8977,1.1954,1.5728],[6.4548,15.8977,1.1954,1.5728]]],
[829.0,-59.62602,92.99167,45.84878,-1.27226,7.23969,4.39714,2.75256,10.0,20.0,1.0,1.78622,[[0.905,1.5642,1.2548,1.6505],[2.7149,1.5642,1.2548,1.6505],[4.5248,1.5642,1.2548,1.6505],[6.3347,1.5642,1.2548,1.6505]]],
[828.0,-63.34242,93.36867,31.33854,-1.27226,10.37667,7.83828,14.51024,10.0,20.0,1.0,4.53878,[[3.8913,1.585,1.8742,1.93],[6.4854,1.585,1.8742,1.93],[9.0796,1.585,1.8742,1.93],[0.8647,5.0642,1.2548,1.6505],[2.5942,5.0642,1.2548,1.6505],[4.3236,5.0642,1.2548,1.6505],[6.0531,5.0642,1.2548,1.6505],[7.7825,5.0642,1.2548,1.6505],[9.512,5.0642,1.2548,1.6505],[0.8647,7.8167,1.2548,1.6505],[2.5942,7.8167,1.2548,1.6505],[4.3236,7.8167,1.2548,1.6505],[6.0531,7.8167,1.2548,1.6505],[7.7825,7.8167,1.2548,1.6505],[0.8647,10.5693,1.2548,1.6505],[2.5942,10.5693,1.2548,1.6505],[4.3236,10.5693,1.2548,1.6505],[6.0531,10.5693,1.2548,1.6505],[7.7825,10.5693,1.2548,1.6505],[0.8647,13.3218,1.2548,1.6505],[2.5942,13.3218,1.2548,1.6505],[4.3236,13.3218,1.2548,1.6505],[6.0531,13.3218,1.2548,1.6505],[7.7825,13.3218,1.2548,1.6505],[9.512,13.3218,1.2548,1.6505]]],
[830.0,-59.79081,81.99967,33.40709,-1.30016,9.80945,7.90545,11.59382,13.0,21.0,0.0,5.68494,[[0.9809,5.0021,1.3678,1.6892],[2.9428,5.0021,1.3678,1.6892],[4.9047,5.0021,1.3678,1.6892],[6.8666,5.0021,1.3678,1.6892],[8.8285,5.0021,1.3678,1.6892],[0.9809,7.7,1.3678,1.6892],[2.9428,7.7,1.3678,1.6892],[4.9047,7.7,1.3678,1.6892],[6.8666,7.7,1.3678,1.6892],[8.8285,7.7,1.3678,1.6892],[0.9809,10.398,1.3678,1.6892],[2.9428,10.398,1.3678,1.6892],[4.9047,10.398,1.3678,1.6892],[6.8666,10.398,1.3678,1.6892],[8.8285,10.398,1.3678,1.6892]]],
[831.0,-57.65803,72.44784,35.30863,-1.41047,11.28397,9.40369,14.56116,14.0,20.0,0.0,2.7,[[1.4105,1.585,1.96,1.93],[7.0525,1.585,1.96,1.93],[9.8735,1.585,1.96,1.93],[0.9403,5.1396,1.3441,1.6369],[2.821,5.1396,1.3441,1.6369],[4.7017,5.1396,1.3441,1.6369],[6.5823,5.1396,1.3441,1.6369],[8.463,5.1396,1.3441,1.6369],[10.3436,5.1396,1.3441,1.6369],[0.9403,7.9049,1.3441,1.6369],[2.821,7.9049,1.3441,1.6369],[4.7017,7.9049,1.3441,1.6369],[6.5823,7.9049,1.3441,1.6369],[8.463,7.9049,1.3441,1.6369],[10.3436,7.9049,1.3441,1.6369],[0.9403,10.6702,1.3441,1.6369],[2.821,10.6702,1.3441,1.6369],[4.7017,10.6702,1.3441,1.6369],[6.5823,10.6702,1.3441,1.6369],[8.463,10.6702,1.3441,1.6369],[10.3436,10.6702,1.3441,1.6369],[0.9403,13.4355,1.3441,1.6369],[2.821,13.4355,1.3441,1.6369],[4.7017,13.4355,1.3441,1.6369],[6.5823,13.4355,1.3441,1.6369],[8.463,13.4355,1.3441,1.6369],[10.3436,13.4355,1.3441,1.6369]]],
[832.0,-55.35939,61.36874,37.49487,-1.29474,8.0321,7.81332,16.97878,6.0,22.0,0.0,5.68819,[[4.0161,1.585,1.9574,1.93],[6.6934,1.585,1.9574,1.93],[1.004,5.0125,1.3362,1.7283],[3.012,5.0125,1.3362,1.7283],[5.0201,5.0125,1.3362,1.7283],[7.0281,5.0125,1.3362,1.7283],[1.004,7.7083,1.3362,1.7283],[3.012,7.7083,1.3362,1.7283],[5.0201,7.7083,1.3362,1.7283],[7.0281,7.7083,1.3362,1.7283],[1.004,10.404,1.3362,1.7283],[3.012,10.404,1.3362,1.7283],[5.0201,10.404,1.3362,1.7283],[1.004,13.0998,1.3362,1.7283],[3.012,13.0998,1.3362,1.7283],[5.0201,13.0998,1.3362,1.7283],[7.0281,13.0998,1.3362,1.7283],[1.004,15.7955,1.3362,1.7283],[3.012,15.7955,1.3362,1.7283],[5.0201,15.7955,1.3362,1.7283]]],
[834.0,-49.0761,51.86964,56.55093,-0.98505,3.74204,6.01466,2.7508,10.0,20.0,0.0,1.90075,[[0.9355,1.5978,1.3351,1.6027]]],
[833.0,-53.21233,51.32725,39.29692,-0.98505,6.91053,9.76122,17.25402,10.0,20.0,0.0,4.65155,[[1.7276,1.585,1.96,1.93],[1.1518,5.0978,1.3351,1.6027],[5.7588,5.0978,1.3351,1.6027],[1.1518,7.8486,1.3351,1.6027],[3.4553,7.8486,1.3351,1.6027],[5.7588,7.8486,1.3351,1.6027],[1.1518,10.5994,1.3351,1.6027],[5.7588,10.5994,1.3351,1.6027],[1.1518,13.3502,1.3351,1.6027],[3.4553,13.3502,1.3351,1.6027],[5.7588,13.3502,1.3351,1.6027],[1.1518,16.101,1.3351,1.6027],[3.4553,16.101,1.3351,1.6027],[5.7588,16.101,1.3351,1.6027]]],
[836.0,-37.22366,42.79911,55.86585,-0.3993,5.42611,4.91044,2.60453,1.0,20.0,1.0,1.0,[[0.9044,1.4931,1.247,1.5786],[2.7131,1.4931,1.247,1.5786],[4.5218,1.4931,1.247,1.5786]]],
[835.0,-41.83711,40.59199,41.94773,-0.3993,9.16909,8.73753,13.91813,1.0,20.0,1.0,3.60453,[[1.5282,1.585,1.96,1.93],[7.6409,1.585,1.96,1.93],[0.9169,4.9931,1.247,1.5786],[2.7507,4.9931,1.247,1.5786],[4.5845,4.9931,1.247,1.5786],[6.4184,4.9931,1.247,1.5786],[8.2522,4.9931,1.247,1.5786],[0.9169,7.5976,1.247,1.5786],[2.7507,7.5976,1.247,1.5786],[4.5845,7.5976,1.247,1.5786],[6.4184,7.5976,1.247,1.5786],[8.2522,7.5976,1.247,1.5786],[0.9169,10.2022,1.247,1.5786],[2.7507,10.2022,1.247,1.5786],[6.4184,10.2022,1.247,1.5786],[8.2522,10.2022,1.247,1.5786],[0.9169,12.8067,1.247,1.5786],[2.7507,12.8067,1.247,1.5786],[4.5845,12.8067,1.247,1.5786],[6.4184,12.8067,1.247,1.5786],[8.2522,12.8067,1.247,1.5786]]],
[837.0,-33.55924,36.03981,43.42834,-0.19027,11.02344,8.42479,11.71322,1.0,21.0,0.0,4.85525,[[1.3779,1.585,1.96,1.93],[6.8897,1.585,1.96,1.93],[9.6455,1.585,1.96,1.93],[1.1023,5.0896,1.2063,1.6701],[3.307,5.0896,1.2063,1.6701],[5.5117,5.0896,1.2063,1.6701],[7.7164,5.0896,1.2063,1.6701],[9.9211,5.0896,1.2063,1.6701],[3.307,7.8274,1.2063,1.6701],[5.5117,7.8274,1.2063,1.6701],[7.7164,7.8274,1.2063,1.6701],[9.9211,7.8274,1.2063,1.6701],[1.1023,10.5651,1.2063,1.6701],[3.307,10.5651,1.2063,1.6701],[5.5117,10.5651,1.2063,1.6701],[7.7164,10.5651,1.2063,1.6701],[9.9211,10.5651,1.2063,1.6701]]],
[838.0,-22.44114,35.52787,45.2463,-0.14164,9.80697,8.20537,11.93412,14.0,20.0,0.0,3.10281,[[1.6345,1.585,1.96,1.93],[4.9035,1.585,1.96,1.93],[0.9807,5.0767,1.216,1.752],[2.9421,5.0767,1.216,1.752],[4.9035,5.0767,1.216,1.752],[6.8649,5.0767,1.216,1.752],[8.8263,5.0767,1.216,1.752],[0.9807,7.888,1.216,1.752],[2.9421,7.888,1.216,1.752],[4.9035,7.888,1.216,1.752],[6.8649,7.888,1.216,1.752],[8.8263,7.888,1.216,1.752],[0.9807,10.6994,1.216,1.752],[2.9421,10.6994,1.216,1.752],[4.9035,10.6994,1.216,1.752],[6.8649,10.6994,1.216,1.752],[8.8263,10.6994,1.216,1.752]]],
[839.0,-12.75384,34.14541,47.01886,-0.07239,10.30827,6.89728,11.43797,7.0,20.0,0.0,2.84608,[[1.2885,1.585,1.8571,1.93],[6.4427,1.585,1.8571,1.93],[9.0197,1.585,1.8571,1.93],[1.2885,4.9887,1.3072,1.659],[3.8656,4.9887,1.3072,1.659],[6.4427,4.9887,1.3072,1.659],[9.0197,4.9887,1.3072,1.659],[1.2885,7.6347,1.3072,1.659],[3.8656,7.6347,1.3072,1.659],[6.4427,7.6347,1.3072,1.659],[9.0197,7.6347,1.3072,1.659],[1.2885,10.2807,1.3072,1.659],[3.8656,10.2807,1.3072,1.659],[6.4427,10.2807,1.3072,1.659],[9.0197,10.2807,1.3072,1.659]]],
[840.0,-2.49596,32.80144,48.98994,0.06141,10.78196,8.79822,13.90635,9.0,20.0,0.0,1.0,[[1.3477,1.585,1.96,1.93],[4.0432,1.585,1.96,1.93],[6.7387,1.585,1.96,1.93],[1.0782,4.9554,1.378,1.6442],[5.391,4.9554,1.378,1.6442],[7.5474,4.9554,1.378,1.6442],[9.7038,4.9554,1.378,1.6442],[1.0782,7.557,1.378,1.6442],[3.2346,7.557,1.378,1.6442],[5.391,7.557,1.378,1.6442],[7.5474,7.557,1.378,1.6442],[1.0782,10.1586,1.378,1.6442],[5.391,10.1586,1.378,1.6442],[7.5474,10.1586,1.378,1.6442],[9.7038,10.1586,1.378,1.6442],[1.0782,12.7602,1.378,1.6442],[3.2346,12.7602,1.378,1.6442],[5.391,12.7602,1.378,1.6442],[7.5474,12.7602,1.378,1.6442],[9.7038,12.7602,1.378,1.6442]]],
[841.0,8.28562,33.46453,51.11989,0.09669,6.06606,8.22056,16.56792,13.0,20.0,0.0,3.64403,[[1.5165,1.585,1.96,1.93],[1.011,5.011,1.3888,1.58],[3.033,5.011,1.3888,1.58],[5.055,5.011,1.3888,1.58],[1.011,7.6246,1.3888,1.58],[3.033,7.6246,1.3888,1.58],[5.055,7.6246,1.3888,1.58],[1.011,10.2382,1.3888,1.58],[3.033,10.2382,1.3888,1.58],[5.055,10.2382,1.3888,1.58],[1.011,12.8518,1.3888,1.58],[3.033,12.8518,1.3888,1.58],[5.055,12.8518,1.3888,1.58],[1.011,15.4654,1.3888,1.58],[3.033,15.4654,1.3888,1.58],[5.055,15.4654,1.3888,1.58]]],
[842.0,27.2638,37.61249,54.93923,0.75786,9.22015,9.90078,11.69594,5.0,20.0,0.0,2.7,[[1.5367,1.585,1.96,1.93],[4.6101,1.585,1.96,1.93],[0.922,5.0795,1.2757,1.6369],[2.766,5.0795,1.2757,1.6369],[4.6101,5.0795,1.2757,1.6369],[6.4541,5.0795,1.2757,1.6369],[8.2981,5.0795,1.2757,1.6369],[0.922,7.8115,1.2757,1.6369],[2.766,7.8115,1.2757,1.6369],[4.6101,7.8115,1.2757,1.6369],[6.4541,7.8115,1.2757,1.6369],[8.2981,7.8115,1.2757,1.6369],[2.766,10.5434,1.2757,1.6369],[4.6101,10.5434,1.2757,1.6369],[6.4541,10.5434,1.2757,1.6369],[8.2981,10.5434,1.2757,1.6369]]],
[876.0,-50.12842,99.01316,45.88889,-1.48972,8.77829,6.99031,11.55642,14.0,20.0,1.0,1.0,[[1.463,1.585,1.96,1.93],[4.3891,1.585,1.96,1.93],[0.8778,4.9937,1.2784,1.5846],[2.6335,4.9937,1.2784,1.5846],[4.3891,4.9937,1.2784,1.5846],[6.1448,4.9937,1.2784,1.5846],[7.9005,4.9937,1.2784,1.5846],[0.8778,7.6791,1.2784,1.5846],[2.6335,7.6791,1.2784,1.5846],[4.3891,7.6791,1.2784,1.5846],[6.1448,7.6791,1.2784,1.5846],[7.9005,7.6791,1.2784,1.5846],[0.8778,10.3646,1.2784,1.5846],[4.3891,10.3646,1.2784,1.5846],[6.1448,10.3646,1.2784,1.5846],[7.9005,10.3646,1.2784,1.5846]]],
[878.0,-46.65393,90.27179,56.53348,-1.32231,3.13432,5.17836,2.71315,13.0,21.0,1.0,1.0,[[0.7836,1.4712,1.2072,1.742],[2.3507,1.4712,1.2072,1.742]]],
[877.0,-50.01143,90.19553,47.60718,-1.32231,5.9458,8.4515,8.9263,13.0,21.0,1.0,3.71315,[[1.4865,1.585,1.96,1.93],[0.991,4.9712,1.3729,1.742],[4.9548,4.9712,1.3729,1.742],[0.991,7.6844,1.3729,1.742],[2.9729,7.6844,1.3729,1.742],[4.9548,7.6844,1.3729,1.742]]],
[880.0,-45.99438,84.70423,63.52909,-1.31864,6.57648,6.16651,2.80343,12.0,21.0,0.0,2.92163,[[1.0961,1.6144,1.3068,1.7439],[3.2882,1.6144,1.3068,1.7439],[5.4804,1.6144,1.3068,1.7439]]],
[879.0,-49.0279,84.28835,48.81536,-1.31864,9.46305,9.20786,14.71373,12.0,21.0,0.0,5.72506,[[1.5772,1.585,1.96,1.93],[4.7315,1.585,1.96,1.93],[0.9463,5.1144,1.3068,1.7439],[2.8389,5.1144,1.3068,1.7439],[4.7315,5.1144,1.3068,1.7439],[6.6241,5.1144,1.3068,1.7439],[8.5167,5.1144,1.3068,1.7439],[0.9463,7.9179,1.3068,1.7439],[2.8389,7.9179,1.3068,1.7439],[4.7315,7.9179,1.3068,1.7439],[6.6241,7.9179,1.3068,1.7439],[8.5167,7.9179,1.3068,1.7439],[0.9463,10.7213,1.3068,1.7439],[2.8389,10.7213,1.3068,1.7439],[4.7315,10.7213,1.3068,1.7439],[0.9463,13.5247,1.3068,1.7439],[2.8389,13.5247,1.3068,1.7439],[4.7315,13.5247,1.3068,1.7439],[6.6241,13.5247,1.3068,1.7439],[8.5167,13.5247,1.3068,1.7439]]],
[882.0,-41.83438,72.085,74.53547,-1.41986,8.30622,4.88323,5.62661,1.0,20.0,0.0,1.86776,[[3.1148,1.6537,1.2071,1.5903],[5.1914,1.6537,1.2071,1.5903],[7.2679,1.6537,1.2071,1.5903],[1.0383,4.467,1.2071,1.5903],[3.1148,4.467,1.2071,1.5903],[5.1914,4.467,1.2071,1.5903],[7.2679,4.467,1.2071,1.5903]]],
[881.0,-46.82569,73.22328,51.34235,-1.41986,10.44334,9.64664,23.19312,1.0,20.0,0.0,7.49437,[[1.3054,1.585,1.8908,1.93],[3.9163,1.585,1.8908,1.93],[6.5271,1.585,1.8908,1.93],[1.0443,5.1537,1.2071,1.5903],[3.133,5.1537,1.2071,1.5903],[5.2217,5.1537,1.2071,1.5903],[7.3103,5.1537,1.2071,1.5903],[9.399,5.1537,1.2071,1.5903],[1.0443,7.967,1.2071,1.5903],[3.133,7.967,1.2071,1.5903],[5.2217,7.967,1.2071,1.5903],[7.3103,7.967,1.2071,1.5903],[9.399,7.967,1.2071,1.5903],[1.0443,10.7803,1.2071,1.5903],[3.133,10.7803,1.2071,1.5903],[7.3103,10.7803,1.2071,1.5903],[9.399,10.7803,1.2071,1.5903],[1.0443,13.5936,1.2071,1.5903],[3.133,13.5936,1.2071,1.5903],[5.2217,13.5936,1.2071,1.5903],[7.3103,13.5936,1.2071,1.5903],[9.399,13.5936,1.2071,1.5903],[1.0443,16.4069,1.2071,1.5903],[3.133,16.4069,1.2071,1.5903],[5.2217,16.4069,1.2071,1.5903],[7.3103,16.4069,1.2071,1.5903],[9.399,16.4069,1.2071,1.5903],[1.0443,19.2202,1.2071,1.5903],[3.133,19.2202,1.2071,1.5903],[5.2217,19.2202,1.2071,1.5903],[7.3103,19.2202,1.2071,1.5903],[9.399,19.2202,1.2071,1.5903],[1.0443,22.0335,1.2071,1.5903],[3.133,22.0335,1.2071,1.5903],[5.2217,22.0335,1.2071,1.5903],[7.3103,22.0335,1.2071,1.5903],[9.399,22.0335,1.2071,1.5903]]],
[884.0,-41.79147,63.44472,71.01969,-1.25758,5.79305,6.32686,5.53198,5.0,22.0,0.0,3.55388,[[1.4483,1.5846,1.321,1.584],[4.3448,1.5846,1.321,1.584],[1.4483,4.3506,1.321,1.584],[4.3448,4.3506,1.321,1.584]]],
[883.0,-44.26292,63.02941,53.68974,-1.25758,8.46167,8.80603,17.32995,5.0,22.0,0.0,9.08586,[[1.4103,1.585,1.96,1.93],[7.0514,1.585,1.96,1.93],[1.0577,5.0846,1.321,1.584],[3.1731,5.0846,1.321,1.584],[5.2885,5.0846,1.321,1.584],[7.404,5.0846,1.321,1.584],[1.0577,7.8506,1.321,1.584],[3.1731,7.8506,1.321,1.584],[5.2885,7.8506,1.321,1.584],[7.404,7.8506,1.321,1.584],[1.0577,10.6166,1.321,1.584],[3.1731,10.6166,1.321,1.584],[5.2885,10.6166,1.321,1.584],[7.404,10.6166,1.321,1.584],[1.0577,13.3826,1.321,1.584],[3.1731,13.3826,1.321,1.584],[5.2885,13.3826,1.321,1.584],[7.404,13.3826,1.321,1.584],[1.0577,16.1486,1.321,1.584],[3.1731,16.1486,1.321,1.584],[5.2885,16.1486,1.321,1.584],[7.404,16.1486,1.321,1.584]]],
[896.0,-5.26477,76.75549,78.1,-0.9,6.4,5.0,6.4,1.0,21.0,1.0,1.0,[[1.0667,1.7,1.15,1.8],[3.2,1.7,1.15,1.8],[5.3333,1.7,1.15,1.8],[1.0667,4.9,1.15,1.8],[3.2,4.9,1.15,1.8],[5.3333,4.9,1.15,1.8]]],
[897.0,-1.07822,71.77541,78.1,-0.2,6.4,5.0,9.6,1.0,21.0,1.0,1.0,[[1.0667,1.7,1.15,1.8],[3.2,1.7,1.15,1.8],[5.3333,1.7,1.15,1.8],[1.0667,4.9,1.15,1.8],[3.2,4.9,1.15,1.8],[5.3333,4.9,1.15,1.8],[1.0667,8.1,1.15,1.8],[3.2,8.1,1.15,1.8],[5.3333,8.1,1.15,1.8]]],
[898.0,6.25578,70.87805,78.1,0.6,6.4,5.0,3.2,1.0,21.0,1.0,1.0,[[1.0667,1.7,1.15,1.8],[3.2,1.7,1.15,1.8]]],
[899.0,11.51953,74.70184,78.1,1.3,6.4,5.0,6.4,1.0,21.0,1.0,1.0,[[1.0667,1.7,1.15,1.8],[3.2,1.7,1.15,1.8],[5.3333,1.7,1.15,1.8],[1.0667,4.9,1.15,1.8],[3.2,4.9,1.15,1.8],[5.3333,4.9,1.15,1.8]]],
[900.0,-152.73582,110.21864,-58.9,-1.85365,7.31304,9.0,9.19811,14.0,22.0,0.0,2.7,[[1.2188,1.585,1.7177,1.93],[3.6565,1.585,1.7177,1.93],[0.9141,5.1605,1.225,1.6232],[2.7424,5.1605,1.225,1.6232],[4.5707,5.1605,1.225,1.6232],[6.3989,5.1605,1.225,1.6232],[0.9141,8.0096,1.225,1.6232],[2.7424,8.0096,1.225,1.6232],[4.5707,8.0096,1.225,1.6232],[6.3989,8.0096,1.225,1.6232]]],
[902.0,-148.74342,103.54939,-47.11984,-1.79647,5.06954,5.86802,2.76005,1.0,20.0,1.0,2.84825,[[1.2674,1.5619,1.1973,1.75],[3.8022,1.5619,1.1973,1.75]]],
[901.0,-151.68855,104.71812,-58.9,-1.79647,7.70165,9.0,11.78016,1.0,20.0,1.0,5.60831,[[0.9627,5.0619,1.1973,1.75],[2.8881,5.0619,1.1973,1.75],[4.8135,5.0619,1.1973,1.75],[6.7389,5.0619,1.1973,1.75],[0.9627,7.8219,1.1973,1.75],[2.8881,7.8219,1.1973,1.75],[4.8135,7.8219,1.1973,1.75],[6.7389,7.8219,1.1973,1.75],[0.9627,10.582,1.1973,1.75],[2.8881,10.582,1.1973,1.75],[4.8135,10.582,1.1973,1.75],[6.7389,10.582,1.1973,1.75]]],
[903.0,-151.84499,98.08765,-58.9,-1.71289,9.62896,9.0,14.10851,1.0,20.0,0.0,2.7,[[4.8145,1.585,1.96,1.93],[8.0241,1.585,1.96,1.93],[0.9629,4.9853,1.3861,1.6671],[2.8887,4.9853,1.3861,1.6671],[4.8145,4.9853,1.3861,1.6671],[6.7403,4.9853,1.3861,1.6671],[0.9629,7.6374,1.3861,1.6671],[2.8887,7.6374,1.3861,1.6671],[4.8145,7.6374,1.3861,1.6671],[6.7403,7.6374,1.3861,1.6671],[8.6661,7.6374,1.3861,1.6671],[0.9629,10.2896,1.3861,1.6671],[2.8887,10.2896,1.3861,1.6671],[4.8145,10.2896,1.3861,1.6671],[6.7403,10.2896,1.3861,1.6671],[8.6661,10.2896,1.3861,1.6671],[0.9629,12.9417,1.3861,1.6671],[2.8887,12.9417,1.3861,1.6671],[4.8145,12.9417,1.3861,1.6671],[6.7403,12.9417,1.3861,1.6671],[8.6661,12.9417,1.3861,1.6671]]],
[905.0,-147.84262,90.56215,-50.14497,-1.63709,5.92825,5.3235,5.25503,5.0,20.0,0.0,1.0,[[0.988,1.4557,1.381,1.6531],[2.9641,1.4557,1.381,1.6531],[4.9402,1.4557,1.381,1.6531],[0.988,4.0832,1.381,1.6531],[4.9402,4.0832,1.381,1.6531]]],
[904.0,-151.45124,91.70642,-58.9,-1.63709,10.50351,9.0,8.75503,5.0,20.0,0.0,6.25503,[[1.0504,4.9557,1.381,1.6531],[3.1511,4.9557,1.381,1.6531],[5.2518,4.9557,1.381,1.6531],[7.3525,4.9557,1.381,1.6531],[1.0504,7.5832,1.381,1.6531],[3.1511,7.5832,1.381,1.6531],[5.2518,7.5832,1.381,1.6531],[7.3525,7.5832,1.381,1.6531],[9.4532,7.5832,1.381,1.6531]]],
[906.0,-150.4842,86.94349,-58.9,-1.5868,9.93361,9.0,14.53402,1.0,21.0,1.0,1.0,[[4.9668,1.585,1.96,1.93],[8.278,1.585,1.96,1.93],[0.9934,5.0781,1.2578,1.6376],[2.9801,5.0781,1.2578,1.6376],[4.9668,5.0781,1.2578,1.6376],[6.9535,5.0781,1.2578,1.6376],[8.9403,5.0781,1.2578,1.6376],[0.9934,7.8366,1.2578,1.6376],[2.9801,7.8366,1.2578,1.6376],[4.9668,7.8366,1.2578,1.6376],[6.9535,7.8366,1.2578,1.6376],[8.9403,7.8366,1.2578,1.6376],[0.9934,10.5951,1.2578,1.6376],[2.9801,10.5951,1.2578,1.6376],[4.9668,10.5951,1.2578,1.6376],[6.9535,10.5951,1.2578,1.6376],[8.9403,10.5951,1.2578,1.6376],[0.9934,13.3536,1.2578,1.6376],[2.9801,13.3536,1.2578,1.6376],[4.9668,13.3536,1.2578,1.6376],[6.9535,13.3536,1.2578,1.6376],[8.9403,13.3536,1.2578,1.6376]]],
[908.0,-145.76072,75.5995,-44.06928,-1.49273,4.86319,6.19721,5.66536,10.0,21.0,0.0,1.0,[[0.8105,1.714,1.2611,1.6251],[2.4316,1.714,1.2611,1.6251],[4.0527,1.714,1.2611,1.6251],[4.0527,4.5467,1.2611,1.6251]]],
[907.0,-148.72416,77.54364,-58.9,-1.49273,7.4301,9.0,14.83072,10.0,21.0,0.0,6.66536,[[1.2384,1.585,1.7567,1.93],[3.7151,1.585,1.7567,1.93],[0.9288,5.214,1.3101,1.6251],[2.7863,5.214,1.3101,1.6251],[4.6438,5.214,1.3101,1.6251],[6.5013,5.214,1.3101,1.6251],[2.7863,8.0467,1.3101,1.6251],[4.6438,8.0467,1.3101,1.6251],[6.5013,8.0467,1.3101,1.6251],[0.9288,10.8794,1.3101,1.6251],[2.7863,10.8794,1.3101,1.6251],[4.6438,10.8794,1.3101,1.6251],[6.5013,10.8794,1.3101,1.6251],[0.9288,13.7121,1.3101,1.6251],[2.7863,13.7121,1.3101,1.6251],[4.6438,13.7121,1.3101,1.6251],[6.5013,13.7121,1.3101,1.6251]]],
[909.0,-148.95967,71.12166,-58.9,-1.41414,8.43106,9.0,14.39477,7.0,21.0,1.0,2.7,[[4.2155,1.585,1.96,1.93],[7.0259,1.585,1.96,1.93],[1.0539,5.0317,1.3221,1.6869],[3.1616,5.0317,1.3221,1.6869],[5.2694,5.0317,1.3221,1.6869],[7.3772,5.0317,1.3221,1.6869],[1.0539,7.7554,1.3221,1.6869],[3.1616,7.7554,1.3221,1.6869],[1.0539,10.4791,1.3221,1.6869],[3.1616,10.4791,1.3221,1.6869],[1.0539,13.2028,1.3221,1.6869],[5.2694,13.2028,1.3221,1.6869],[7.3772,13.2028,1.3221,1.6869]]],
[910.0,-148.62833,61.49341,-58.9,-1.31814,6.41991,9.0,8.90607,13.0,20.0,0.0,1.0,[[1.07,5.0591,1.3415,1.6157],[3.21,5.0591,1.3415,1.6157],[5.3499,5.0591,1.3415,1.6157],[1.07,7.7622,1.3415,1.6157],[3.21,7.7622,1.3415,1.6157],[5.3499,7.7622,1.3415,1.6157]]],
[911.0,-148.74972,53.88658,-58.9,-1.23514,6.92635,9.0,11.75339,9.0,20.0,1.0,1.0,[[5.1948,1.585,1.96,1.93],[1.1544,5.1076,1.243,1.6414],[3.4632,5.1076,1.243,1.6414],[5.772,5.1076,1.243,1.6414],[1.1544,7.8587,1.243,1.6414],[3.4632,7.8587,1.243,1.6414],[5.772,7.8587,1.243,1.6414],[1.1544,10.6098,1.243,1.6414],[3.4632,10.6098,1.243,1.6414],[5.772,10.6098,1.243,1.6414]]],
[912.0,-147.62643,45.88051,-58.9,-1.15088,6.83266,9.0,14.87813,8.0,20.0,0.0,1.0,[[1.7082,1.585,1.96,1.93],[0.8541,5.1675,1.3482,1.6499],[2.5622,5.1675,1.3482,1.6499],[4.2704,5.1675,1.3482,1.6499],[5.9786,5.1675,1.3482,1.6499],[0.8541,8.012,1.3482,1.6499],[2.5622,8.012,1.3482,1.6499],[4.2704,8.012,1.3482,1.6499],[5.9786,8.012,1.3482,1.6499],[0.8541,10.8566,1.3482,1.6499],[2.5622,10.8566,1.3482,1.6499],[4.2704,10.8566,1.3482,1.6499],[5.9786,10.8566,1.3482,1.6499],[0.8541,13.7011,1.3482,1.6499],[2.5622,13.7011,1.3482,1.6499],[5.9786,13.7011,1.3482,1.6499]]],
[913.0,-148.4956,40.9473,-58.9,-1.09143,10.11639,9.0,11.85768,9.0,21.0,0.0,1.0,[[1.6861,1.585,1.96,1.93],[8.4303,1.585,1.96,1.93],[1.2645,5.1323,1.289,1.6178],[3.7936,5.1323,1.289,1.6178],[6.3227,5.1323,1.289,1.6178],[8.8518,5.1323,1.289,1.6178],[1.2645,7.9182,1.289,1.6178],[3.7936,7.9182,1.289,1.6178],[6.3227,7.9182,1.289,1.6178],[8.8518,7.9182,1.289,1.6178],[1.2645,10.7041,1.289,1.6178],[3.7936,10.7041,1.289,1.6178],[8.8518,10.7041,1.289,1.6178]]],
[915.0,-144.54702,36.07246,-44.40057,-1.05594,4.99753,5.88675,5.49972,6.0,20.0,0.0,2.27738,[[1.2494,1.5846,1.3577,1.564],[3.7481,1.5846,1.3577,1.564],[1.2494,4.3345,1.3577,1.564],[3.7481,4.3345,1.3577,1.564]]],
[914.0,-147.85904,35.60417,-58.9,-1.05594,7.18207,9.0,14.49943,6.0,20.0,0.0,7.77709,[[0.8978,5.0846,1.3577,1.564],[2.6933,5.0846,1.3577,1.564],[4.4888,5.0846,1.3577,1.564],[6.2843,5.0846,1.3577,1.564],[0.8978,7.8345,1.3577,1.564],[2.6933,7.8345,1.3577,1.564],[4.4888,7.8345,1.3577,1.564],[6.2843,7.8345,1.3577,1.564],[0.8978,10.5844,1.3577,1.564],[2.6933,10.5844,1.3577,1.564],[4.4888,10.5844,1.3577,1.564],[6.2843,10.5844,1.3577,1.564],[0.8978,13.3342,1.3577,1.564],[2.6933,13.3342,1.3577,1.564],[4.4888,13.3342,1.3577,1.564],[6.2843,13.3342,1.3577,1.564]]],
[917.0,-142.30005,30.96546,-49.83388,-1.00671,6.06676,5.35966,5.56612,11.0,20.0,0.0,2.18051,[[1.0111,1.58,1.1909,1.6296],[3.0334,1.58,1.1909,1.6296],[5.0556,1.58,1.1909,1.6296],[1.0111,4.363,1.1909,1.6296],[3.0334,4.363,1.1909,1.6296],[5.0556,4.363,1.1909,1.6296]]],
[916.0,-147.05329,31.66971,-58.9,-1.00671,9.72045,9.0,9.06612,11.0,20.0,0.0,7.74663,[[1.6201,1.585,1.96,1.93],[4.8602,1.585,1.96,1.93],[1.2151,5.08,1.1909,1.6296],[3.6452,5.08,1.1909,1.6296],[6.0753,5.08,1.1909,1.6296],[8.5054,5.08,1.1909,1.6296],[1.2151,7.863,1.1909,1.6296],[3.6452,7.863,1.1909,1.6296],[6.0753,7.863,1.1909,1.6296],[8.5054,7.863,1.1909,1.6296]]],
[918.0,-145.07234,24.0786,-58.9,-0.93795,9.781,9.0,11.5717,11.0,20.0,0.0,1.0,[[0.9781,5.021,1.3646,1.6604],[2.9343,5.021,1.3646,1.6604],[4.8905,5.021,1.3646,1.6604],[6.8467,5.021,1.3646,1.6604],[8.8029,5.021,1.3646,1.6604],[0.9781,7.7116,1.3646,1.6604],[2.9343,7.7116,1.3646,1.6604],[4.8905,7.7116,1.3646,1.6604],[6.8467,7.7116,1.3646,1.6604],[8.8029,7.7116,1.3646,1.6604],[0.9781,10.4022,1.3646,1.6604],[2.9343,10.4022,1.3646,1.6604],[4.8905,10.4022,1.3646,1.6604],[6.8467,10.4022,1.3646,1.6604],[8.8029,10.4022,1.3646,1.6604]]],
[919.0,-141.9019,14.77668,-58.9,-0.87226,6.4807,9.0,8.91582,9.0,21.0,0.0,2.73665,[[1.6202,1.585,1.96,1.93],[1.0801,5.0339,1.2617,1.704],[3.2403,5.0339,1.2617,1.704],[5.4006,5.0339,1.2617,1.704],[1.0801,7.7418,1.2617,1.704],[3.2403,7.7418,1.2617,1.704],[5.4006,7.7418,1.2617,1.704]]],
[921.0,-134.43073,9.43229,-44.56727,-0.80895,6.07732,4.69341,2.70818,10.0,21.0,0.0,2.67627,[[1.0129,1.486,1.3317,1.6616],[3.0387,1.486,1.3317,1.6616],[5.0644,1.486,1.3317,1.6616]]],
[920.0,-138.86178,7.83803,-58.9,-0.80895,8.00736,9.0,14.33273,10.0,21.0,0.0,5.38445,[[1.3346,1.585,1.9491,1.93],[6.6728,1.585,1.9491,1.93],[1.3346,4.986,1.3317,1.6616],[4.0037,4.986,1.3317,1.6616],[6.6728,4.986,1.3317,1.6616],[1.3346,7.6942,1.3317,1.6616],[4.0037,7.6942,1.3317,1.6616],[6.6728,7.6942,1.3317,1.6616],[1.3346,10.4024,1.3317,1.6616],[4.0037,10.4024,1.3317,1.6616],[6.6728,10.4024,1.3317,1.6616],[1.3346,13.1106,1.3317,1.6616],[4.0037,13.1106,1.3317,1.6616],[6.6728,13.1106,1.3317,1.6616]]],
[922.0,-136.04305,4.41296,-58.9,-0.78159,6.44412,9.0,9.14273,14.0,20.0,1.0,2.7,[[1.074,5.1647,1.3864,1.6645],[3.2221,5.1647,1.3864,1.6645],[5.3701,5.1647,1.3864,1.6645],[1.074,7.9861,1.3864,1.6645],[3.2221,7.9861,1.3864,1.6645],[5.3701,7.9861,1.3864,1.6645]]],
[923.0,-132.91199,1.30118,-58.9,-0.738,9.68856,9.0,11.55292,2.0,21.0,1.0,1.0,[[1.6148,1.585,1.96,1.93],[4.8443,1.585,1.96,1.93],[0.9689,5.008,1.301,1.5791],[2.9066,5.008,1.301,1.5791],[4.8443,5.008,1.301,1.5791],[6.782,5.008,1.301,1.5791],[8.7197,5.008,1.301,1.5791],[0.9689,7.6923,1.301,1.5791],[2.9066,7.6923,1.301,1.5791],[4.8443,7.6923,1.301,1.5791],[0.9689,10.3766,1.301,1.5791],[2.9066,10.3766,1.301,1.5791],[4.8443,10.3766,1.301,1.5791],[6.782,10.3766,1.301,1.5791],[8.7197,10.3766,1.301,1.5791]]],
[925.0,-125.76555,1.24951,-49.85653,-0.71152,4.86488,4.61682,5.54347,1.0,21.0,1.0,1.0,[[0.8108,1.6616,1.2277,1.5715],[2.4324,1.6616,1.2277,1.5715],[4.0541,1.6616,1.2277,1.5715],[0.8108,4.4334,1.2277,1.5715],[2.4324,4.4334,1.2277,1.5715],[4.0541,4.4334,1.2277,1.5715]]],
[924.0,-129.26154,-1.52371,-58.9,-0.71152,8.09608,9.0,9.04347,1.0,21.0,1.0,6.54347,[[4.048,1.585,1.96,1.93],[6.7467,1.585,1.96,1.93],[1.012,5.1616,1.2277,1.5715],[3.036,5.1616,1.2277,1.5715],[5.06,5.1616,1.2277,1.5715],[7.0841,5.1616,1.2277,1.5715],[1.012,7.9334,1.2277,1.5715],[3.036,7.9334,1.2277,1.5715],[5.06,7.9334,1.2277,1.5715],[7.0841,7.9334,1.2277,1.5715]]],
[926.0,-123.99557,-8.2719,-58.9,-0.65347,9.03478,9.0,14.8997,9.0,20.0,0.0,1.0,[[1.5058,1.585,1.96,1.93],[7.529,1.585,1.96,1.93],[1.1293,5.1648,1.2305,1.6831],[3.388,5.1648,1.2305,1.6831],[5.6467,5.1648,1.2305,1.6831],[1.1293,8.0147,1.2305,1.6831],[3.388,8.0147,1.2305,1.6831],[5.6467,8.0147,1.2305,1.6831],[7.9054,8.0147,1.2305,1.6831],[1.1293,10.8647,1.2305,1.6831],[5.6467,10.8647,1.2305,1.6831],[7.9054,10.8647,1.2305,1.6831],[1.1293,13.7146,1.2305,1.6831],[3.388,13.7146,1.2305,1.6831],[5.6467,13.7146,1.2305,1.6831],[7.9054,13.7146,1.2305,1.6831]]],
[927.0,-116.00967,-12.92013,-58.9,-0.59049,11.16754,9.0,14.55661,14.0,20.0,0.0,1.0,[[1.3959,1.585,1.96,1.93],[4.1878,1.585,1.96,1.93],[6.9797,1.585,1.96,1.93],[0.9306,5.1451,1.2608,1.6235],[2.7919,5.1451,1.2608,1.6235],[6.5144,5.1451,1.2608,1.6235],[8.3757,5.1451,1.2608,1.6235],[10.2369,5.1451,1.2608,1.6235],[0.9306,7.9093,1.2608,1.6235],[2.7919,7.9093,1.2608,1.6235],[4.6531,7.9093,1.2608,1.6235],[6.5144,7.9093,1.2608,1.6235],[8.3757,7.9093,1.2608,1.6235],[10.2369,7.9093,1.2608,1.6235],[0.9306,10.6734,1.2608,1.6235],[2.7919,10.6734,1.2608,1.6235],[4.6531,10.6734,1.2608,1.6235],[6.5144,10.6734,1.2608,1.6235],[8.3757,10.6734,1.2608,1.6235],[10.2369,10.6734,1.2608,1.6235],[0.9306,13.4376,1.2608,1.6235],[2.7919,13.4376,1.2608,1.6235],[4.6531,13.4376,1.2608,1.6235],[6.5144,13.4376,1.2608,1.6235],[10.2369,13.4376,1.2608,1.6235]]],
[928.0,-106.3912,-17.94754,-58.9,-0.52801,11.14584,9.0,8.87579,1.0,20.0,1.0,1.0,[[1.3932,1.585,1.96,1.93],[6.9662,1.585,1.96,1.93],[9.7526,1.585,1.96,1.93],[0.9288,4.9811,1.3584,1.731],[2.7865,4.9811,1.3584,1.731],[4.6441,4.9811,1.3584,1.731],[6.5017,4.9811,1.3584,1.731],[8.3594,4.9811,1.3584,1.731],[10.217,4.9811,1.3584,1.731],[0.9288,7.669,1.3584,1.731],[2.7865,7.669,1.3584,1.731],[4.6441,7.669,1.3584,1.731],[6.5017,7.669,1.3584,1.731],[8.3594,7.669,1.3584,1.731],[10.217,7.669,1.3584,1.731]]],
[929.0,-95.93295,-22.74344,-58.9,-0.47699,6.70079,9.0,11.63061,14.0,20.0,0.0,1.0,[[1.1168,4.9946,1.2282,1.7074],[3.3504,4.9946,1.2282,1.7074],[5.584,4.9946,1.2282,1.7074],[1.1168,7.7048,1.2282,1.7074],[3.3504,7.7048,1.2282,1.7074],[5.584,7.7048,1.2282,1.7074],[1.1168,10.415,1.2282,1.7074],[3.3504,10.415,1.2282,1.7074],[5.584,10.415,1.2282,1.7074]]],
[930.0,-87.44203,-24.44913,-58.9,-0.42409,9.7356,9.0,9.1875,14.0,21.0,0.0,1.0,[[0.9736,5.16,1.2068,1.7312],[2.9207,5.16,1.2068,1.7312],[4.8678,5.16,1.2068,1.7312],[6.8149,5.16,1.2068,1.7312],[8.762,5.16,1.2068,1.7312],[0.9736,8.0038,1.2068,1.7312],[2.9207,8.0038,1.2068,1.7312],[6.8149,8.0038,1.2068,1.7312],[8.762,8.0038,1.2068,1.7312]]],
[931.0,-78.7334,-26.7216,-58.9,-0.38401,7.23324,9.0,11.39697,1.0,21.0,1.0,3.84572,[[5.4249,1.585,1.96,1.93],[2.7125,4.978,1.3285,1.6779],[4.5208,4.978,1.3285,1.6779],[6.3291,4.978,1.3285,1.6779],[0.9042,7.6104,1.3285,1.6779],[2.7125,7.6104,1.3285,1.6779],[4.5208,7.6104,1.3285,1.6779],[6.3291,7.6104,1.3285,1.6779],[0.9042,10.2427,1.3285,1.6779],[2.7125,10.2427,1.3285,1.6779],[4.5208,10.2427,1.3285,1.6779],[6.3291,10.2427,1.3285,1.6779]]],
[932.0,-74.14425,-27.71489,-58.9,-0.35935,7.41839,9.0,8.83704,2.0,20.0,1.0,1.0,[[3.7092,1.585,1.7528,1.93],[6.182,1.585,1.7528,1.93],[0.9273,5.0129,1.3459,1.6861],[2.7819,5.0129,1.3459,1.6861],[4.6365,5.0129,1.3459,1.6861],[6.4911,5.0129,1.3459,1.6861],[0.9273,7.6814,1.3459,1.6861],[2.7819,7.6814,1.3459,1.6861],[4.6365,7.6814,1.3459,1.6861],[6.4911,7.6814,1.3459,1.6861]]],
[933.0,-69.61964,-30.29896,-58.9,-0.32881,8.98806,9.0,14.57601,7.0,22.0,0.0,4.20319,[[0.8988,5.0922,1.355,1.6271],[2.6964,5.0922,1.355,1.6271],[4.494,5.0922,1.355,1.6271],[6.2916,5.0922,1.355,1.6271],[8.0893,5.0922,1.355,1.6271],[0.8988,7.8612,1.355,1.6271],[2.6964,7.8612,1.355,1.6271],[4.494,7.8612,1.355,1.6271],[6.2916,7.8612,1.355,1.6271],[8.0893,7.8612,1.355,1.6271],[0.8988,10.6302,1.355,1.6271],[2.6964,10.6302,1.355,1.6271],[4.494,10.6302,1.355,1.6271],[6.2916,10.6302,1.355,1.6271],[8.0893,10.6302,1.355,1.6271],[0.8988,13.3992,1.355,1.6271],[2.6964,13.3992,1.355,1.6271],[4.494,13.3992,1.355,1.6271],[6.2916,13.3992,1.355,1.6271],[8.0893,13.3992,1.355,1.6271]]],
[934.0,-61.03114,-31.99046,-58.9,-0.28238,9.80174,9.0,14.21987,7.0,21.0,0.0,5.01523,[[4.9009,1.585,1.96,1.93],[8.1681,1.585,1.96,1.93],[0.9802,5.031,1.2456,1.5988],[2.9405,5.031,1.2456,1.5988],[4.9009,5.031,1.2456,1.5988],[6.8612,5.031,1.2456,1.5988],[8.8216,5.031,1.2456,1.5988],[0.9802,7.7109,1.2456,1.5988],[2.9405,7.7109,1.2456,1.5988],[4.9009,7.7109,1.2456,1.5988],[6.8612,7.7109,1.2456,1.5988],[8.8216,7.7109,1.2456,1.5988],[0.9802,10.3909,1.2456,1.5988],[2.9405,10.3909,1.2456,1.5988],[4.9009,10.3909,1.2456,1.5988],[6.8612,10.3909,1.2456,1.5988],[8.8216,10.3909,1.2456,1.5988],[0.9802,13.0709,1.2456,1.5988],[2.9405,13.0709,1.2456,1.5988],[4.9009,13.0709,1.2456,1.5988],[6.8612,13.0709,1.2456,1.5988],[8.8216,13.0709,1.2456,1.5988]]],
[935.0,-54.29382,-33.8585,-58.9,-0.24442,10.86593,9.0,8.92913,1.0,21.0,0.0,1.0,[[1.0866,5.0473,1.3358,1.6298],[3.2598,5.0473,1.3358,1.6298],[5.433,5.0473,1.3358,1.6298],[7.6062,5.0473,1.3358,1.6298],[9.7793,5.0473,1.3358,1.6298],[1.0866,7.7618,1.3358,1.6298],[5.433,7.7618,1.3358,1.6298],[7.6062,7.7618,1.3358,1.6298],[9.7793,7.7618,1.3358,1.6298]]],
[936.0,-20.14043,-38.98882,-58.9,-0.0821,7.82766,9.0,14.15829,5.0,20.0,0.0,3.64034,[[3.9138,1.585,1.8892,1.93],[6.5231,1.585,1.8892,1.93],[0.9785,5.075,1.2263,1.5687],[2.9354,5.075,1.2263,1.5687],[4.8923,5.075,1.2263,1.5687],[6.8492,5.075,1.2263,1.5687],[0.9785,7.7396,1.2263,1.5687],[2.9354,7.7396,1.2263,1.5687],[4.8923,7.7396,1.2263,1.5687],[6.8492,7.7396,1.2263,1.5687],[0.9785,10.4042,1.2263,1.5687],[4.8923,10.4042,1.2263,1.5687],[6.8492,10.4042,1.2263,1.5687],[0.9785,13.0688,1.2263,1.5687],[2.9354,13.0688,1.2263,1.5687],[4.8923,13.0688,1.2263,1.5687],[6.8492,13.0688,1.2263,1.5687]]],
[937.0,-12.74978,-39.55003,-58.9,-0.04686,7.6595,9.0,14.75388,5.0,21.0,0.0,3.78803,[[3.8298,1.585,1.8332,1.93],[6.3829,1.585,1.8332,1.93],[0.9574,5.1672,1.3151,1.6073],[2.8723,5.1672,1.3151,1.6073],[4.7872,5.1672,1.3151,1.6073],[6.7021,5.1672,1.3151,1.6073],[0.9574,7.9806,1.3151,1.6073],[2.8723,7.9806,1.3151,1.6073],[4.7872,7.9806,1.3151,1.6073],[6.7021,7.9806,1.3151,1.6073],[0.9574,10.7941,1.3151,1.6073],[4.7872,10.7941,1.3151,1.6073],[6.7021,10.7941,1.3151,1.6073],[0.9574,13.6076,1.3151,1.6073],[4.7872,13.6076,1.3151,1.6073]]],
[938.0,-2.71642,-40.48555,-58.9,-0.00134,6.58614,9.0,11.77804,6.0,21.0,0.0,2.7,[[1.0977,5.0614,1.2254,1.6997],[3.2931,5.0614,1.2254,1.6997],[1.0977,7.8207,1.2254,1.6997],[3.2931,7.8207,1.2254,1.6997],[5.4885,7.8207,1.2254,1.6997],[1.0977,10.5801,1.2254,1.6997],[3.2931,10.5801,1.2254,1.6997],[5.4885,10.5801,1.2254,1.6997]]],
[939.0,3.67498,-39.95158,-58.9,0.03286,8.1003,9.0,8.8082,7.0,20.0,1.0,3.59086,[[1.3501,1.585,1.96,1.93],[6.7503,1.585,1.96,1.93],[2.4301,4.9228,1.2208,1.6994],[4.0502,4.9228,1.2208,1.6994],[5.6702,4.9228,1.2208,1.6994],[7.2903,4.9228,1.2208,1.6994],[0.81,7.5769,1.2208,1.6994],[2.4301,7.5769,1.2208,1.6994],[4.0502,7.5769,1.2208,1.6994],[5.6702,7.5769,1.2208,1.6994],[7.2903,7.5769,1.2208,1.6994]]],
[941.0,12.7343,-38.01257,-49.76972,0.077,5.5916,5.93141,5.63028,7.0,21.0,0.0,1.0,[[1.3979,1.6566,1.2076,1.5866],[4.1937,1.6566,1.2076,1.5866],[1.3979,4.4718,1.2076,1.5866],[4.1937,4.4718,1.2076,1.5866]]],
[940.0,11.6849,-41.17125,-58.9,0.077,10.74378,9.0,9.13028,7.0,21.0,0.0,6.63028,[[1.343,1.585,1.96,1.93],[4.0289,1.585,1.96,1.93],[6.7149,1.585,1.96,1.93],[1.0744,5.1566,1.2076,1.5866],[3.2231,5.1566,1.2076,1.5866],[5.3719,5.1566,1.2076,1.5866],[7.5206,5.1566,1.2076,1.5866],[9.6694,5.1566,1.2076,1.5866],[1.0744,7.9718,1.2076,1.5866],[3.2231,7.9718,1.2076,1.5866],[5.3719,7.9718,1.2076,1.5866],[7.5206,7.9718,1.2076,1.5866],[9.6694,7.9718,1.2076,1.5866]]],
[942.0,22.40668,-41.13111,-58.9,0.12765,10.72425,9.0,9.17067,11.0,20.0,0.0,1.0,[[0.8937,5.1038,1.2294,1.7205],[2.6811,5.1038,1.2294,1.7205],[4.4684,5.1038,1.2294,1.7205],[6.2558,5.1038,1.2294,1.7205],[8.0432,5.1038,1.2294,1.7205],[9.8306,5.1038,1.2294,1.7205],[0.8937,7.9392,1.2294,1.7205],[2.6811,7.9392,1.2294,1.7205],[4.4684,7.9392,1.2294,1.7205],[6.2558,7.9392,1.2294,1.7205],[8.0432,7.9392,1.2294,1.7205],[9.8306,7.9392,1.2294,1.7205]]],
[944.0,33.7652,-38.16096,-49.9763,0.16937,6.85794,6.06576,2.71185,10.0,20.0,0.0,3.34825,[[1.143,1.4787,1.3738,1.7149],[3.429,1.4787,1.3738,1.7149],[5.715,1.4787,1.3738,1.7149]]],
[943.0,32.21679,-41.4026,-58.9,0.16937,8.99893,9.0,8.9237,10.0,20.0,0.0,6.0601,[[1.4998,1.585,1.96,1.93],[4.4995,1.585,1.96,1.93],[1.1249,4.9787,1.3738,1.7149],[3.3746,4.9787,1.3738,1.7149],[5.6243,4.9787,1.3738,1.7149],[7.8741,4.9787,1.3738,1.7149],[1.1249,7.6906,1.3738,1.7149],[3.3746,7.6906,1.3738,1.7149],[5.6243,7.6906,1.3738,1.7149],[7.8741,7.6906,1.3738,1.7149]]],
[945.0,43.24163,-39.49759,-58.9,0.21731,6.76227,9.0,14.04224,14.0,21.0,0.0,1.0,[[1.127,4.8993,1.2283,1.6871],[3.3811,4.8993,1.2283,1.6871],[5.6352,4.8993,1.2283,1.6871],[3.3811,7.5348,1.2283,1.6871],[5.6352,7.5348,1.2283,1.6871],[1.127,10.1704,1.2283,1.6871],[5.6352,10.1704,1.2283,1.6871],[1.127,12.806,1.2283,1.6871],[3.3811,12.806,1.2283,1.6871],[5.6352,12.806,1.2283,1.6871]]],
[947.0,52.26807,-34.32801,-46.92109,0.25097,3.99884,4.58443,2.8263,10.0,21.0,0.0,1.0,[[0.9997,1.6352,1.2878,1.6596],[2.9991,1.6352,1.2878,1.6596]]],
[946.0,49.93379,-39.48485,-58.9,0.25097,7.74831,9.0,11.97891,10.0,21.0,0.0,3.8263,[[3.8742,5.1352,1.2878,1.6596],[6.4569,5.1352,1.2878,1.6596],[1.2914,7.9615,1.2878,1.6596],[3.8742,7.9615,1.2878,1.6596],[6.4569,7.9615,1.2878,1.6596],[1.2914,10.7878,1.2878,1.6596],[3.8742,10.7878,1.2878,1.6596],[6.4569,10.7878,1.2878,1.6596]]],
[948.0,57.01933,-38.35081,-58.9,0.29096,9.9273,9.0,8.90364,13.0,20.0,0.0,5.58914,[[4.9636,1.585,1.96,1.93],[8.2727,1.585,1.96,1.93],[0.9927,5.0577,1.2506,1.635],[2.9782,5.0577,1.2506,1.635],[4.9636,5.0577,1.2506,1.635],[6.9491,5.0577,1.2506,1.635],[8.9346,5.0577,1.2506,1.635],[0.9927,7.7596,1.2506,1.635],[2.9782,7.7596,1.2506,1.635],[4.9636,7.7596,1.2506,1.635],[8.9346,7.7596,1.2506,1.635]]],
[949.0,65.67478,-36.16442,-58.9,0.32764,6.8714,9.0,14.34882,7.0,20.0,0.0,1.0,[[1.1452,4.9962,1.3276,1.6775],[3.4357,4.9962,1.3276,1.6775],[5.7262,4.9962,1.3276,1.6775],[1.1452,7.7084,1.3276,1.6775],[3.4357,7.7084,1.3276,1.6775],[5.7262,7.7084,1.3276,1.6775],[1.1452,10.4206,1.3276,1.6775],[3.4357,10.4206,1.3276,1.6775],[5.7262,10.4206,1.3276,1.6775],[1.1452,13.1328,1.3276,1.6775],[3.4357,13.1328,1.3276,1.6775],[5.7262,13.1328,1.3276,1.6775]]],
[951.0,71.62191,-31.08816,-47.20147,0.36048,4.86212,5.30513,2.73284,11.0,21.0,0.0,2.77197,[[0.8104,1.6149,1.2607,1.5629],[4.0518,1.6149,1.2607,1.5629]]],
[950.0,72.33793,-34.7669,-58.9,0.36048,6.29191,9.0,11.69853,11.0,21.0,0.0,5.50482,[[4.7189,1.585,1.96,1.93],[1.0487,5.1149,1.3553,1.5629],[3.146,5.1149,1.3553,1.5629],[5.2433,5.1149,1.3553,1.5629],[1.0487,7.8477,1.3553,1.5629],[3.146,7.8477,1.3553,1.5629],[5.2433,7.8477,1.3553,1.5629],[1.0487,10.5806,1.3553,1.5629],[3.146,10.5806,1.3553,1.5629],[5.2433,10.5806,1.3553,1.5629]]],
[952.0,78.14273,-32.978,-58.9,0.39856,8.72782,9.0,11.39667,12.0,21.0,0.0,1.0,[[1.4546,1.585,1.96,1.93],[7.2732,1.585,1.96,1.93],[1.091,4.9753,1.241,1.6848],[5.4549,4.9753,1.241,1.6848],[7.6368,4.9753,1.241,1.6848],[1.091,7.6076,1.241,1.6848],[3.2729,7.6076,1.241,1.6848],[5.4549,7.6076,1.241,1.6848],[7.6368,7.6076,1.241,1.6848],[1.091,10.2398,1.241,1.6848],[3.2729,10.2398,1.241,1.6848],[5.4549,10.2398,1.241,1.6848],[7.6368,10.2398,1.241,1.6848]]],
[953.0,83.75717,-29.06252,-58.9,0.43843,9.85002,9.0,12.02904,7.0,20.0,0.0,2.7,[[1.6417,1.585,1.96,1.93],[8.2084,1.585,1.96,1.93],[1.2313,5.1864,1.3247,1.5651],[3.6938,5.1864,1.3247,1.5651],[6.1563,5.1864,1.3247,1.5651],[8.6188,5.1864,1.3247,1.5651],[1.2313,8.0294,1.3247,1.5651],[3.6938,8.0294,1.3247,1.5651],[6.1563,8.0294,1.3247,1.5651],[8.6188,8.0294,1.3247,1.5651],[1.2313,10.8724,1.3247,1.5651],[3.6938,10.8724,1.3247,1.5651],[6.1563,10.8724,1.3247,1.5651],[8.6188,10.8724,1.3247,1.5651]]],
[954.0,90.77666,-25.23572,-58.9,0.482,9.08703,9.0,14.81717,6.0,21.0,0.0,1.0,[[1.5145,1.585,1.96,1.93],[7.5725,1.585,1.96,1.93],[0.9087,5.2052,1.1949,1.6152],[2.7261,5.2052,1.1949,1.6152],[4.5435,5.2052,1.1949,1.6152],[6.3609,5.2052,1.1949,1.6152],[8.1783,5.2052,1.1949,1.6152],[0.9087,8.0345,1.1949,1.6152],[2.7261,8.0345,1.1949,1.6152],[4.5435,8.0345,1.1949,1.6152],[6.3609,8.0345,1.1949,1.6152],[8.1783,8.0345,1.1949,1.6152],[0.9087,10.8638,1.1949,1.6152],[2.7261,10.8638,1.1949,1.6152],[4.5435,10.8638,1.1949,1.6152],[6.3609,10.8638,1.1949,1.6152],[8.1783,10.8638,1.1949,1.6152],[0.9087,13.6931,1.1949,1.6152],[2.7261,13.6931,1.1949,1.6152],[4.5435,13.6931,1.1949,1.6152],[6.3609,13.6931,1.1949,1.6152],[8.1783,13.6931,1.1949,1.6152]]],
[955.0,98.00029,-22.18225,-58.9,0.52977,9.4646,9.0,11.62769,14.0,21.0,1.0,2.7,[[1.5774,1.585,1.96,1.93],[4.7323,1.585,1.96,1.93],[0.9465,5.0234,1.3846,1.6703],[2.8394,5.0234,1.3846,1.6703],[4.7323,5.0234,1.3846,1.6703],[6.6252,5.0234,1.3846,1.6703],[8.5181,5.0234,1.3846,1.6703],[0.9465,7.7326,1.3846,1.6703],[2.8394,7.7326,1.3846,1.6703],[4.7323,7.7326,1.3846,1.6703],[6.6252,7.7326,1.3846,1.6703],[8.5181,7.7326,1.3846,1.6703],[0.9465,10.4419,1.3846,1.6703],[2.8394,10.4419,1.3846,1.6703],[4.7323,10.4419,1.3846,1.6703],[6.6252,10.4419,1.3846,1.6703],[8.5181,10.4419,1.3846,1.6703]]],
[956.0,105.15294,-16.95252,-58.9,0.58228,8.53355,9.0,14.74898,10.0,21.0,0.0,4.79126,[[4.2668,1.585,1.96,1.93],[7.1113,1.585,1.96,1.93],[1.0667,5.1499,1.3774,1.6566],[3.2001,5.1499,1.3774,1.6566],[5.3335,5.1499,1.3774,1.6566],[7.4669,5.1499,1.3774,1.6566],[1.0667,7.9622,1.3774,1.6566],[3.2001,7.9622,1.3774,1.6566],[5.3335,7.9622,1.3774,1.6566],[7.4669,7.9622,1.3774,1.6566],[3.2001,10.7744,1.3774,1.6566],[5.3335,10.7744,1.3774,1.6566],[7.4669,10.7744,1.3774,1.6566],[1.0667,13.5867,1.3774,1.6566],[5.3335,13.5867,1.3774,1.6566],[7.4669,13.5867,1.3774,1.6566]]],
[957.0,112.74584,-9.37525,-58.9,0.65088,7.90839,9.0,14.23456,10.0,21.0,0.0,1.0,[[0.9885,4.9922,1.3745,1.6023],[2.9656,4.9922,1.3745,1.6023],[4.9427,4.9922,1.3745,1.6023],[6.9198,4.9922,1.3745,1.6023],[0.9885,7.6758,1.3745,1.6023],[4.9427,7.6758,1.3745,1.6023],[6.9198,7.6758,1.3745,1.6023],[0.9885,10.3595,1.3745,1.6023],[2.9656,10.3595,1.3745,1.6023],[4.9427,10.3595,1.3745,1.6023],[6.9198,10.3595,1.3745,1.6023],[0.9885,13.0431,1.3745,1.6023],[2.9656,13.0431,1.3745,1.6023],[4.9427,13.0431,1.3745,1.6023],[6.9198,13.0431,1.3745,1.6023]]],
[958.0,118.46721,-4.2592,-58.9,0.70208,7.02713,9.0,11.48321,6.0,20.0,0.0,1.0,[[1.7568,1.585,1.96,1.93],[0.8784,5.0261,1.1892,1.5647],[2.6352,5.0261,1.1892,1.5647],[4.392,5.0261,1.1892,1.5647],[6.1487,5.0261,1.1892,1.5647],[0.8784,7.6871,1.1892,1.5647],[2.6352,7.6871,1.1892,1.5647],[4.392,7.6871,1.1892,1.5647],[6.1487,7.6871,1.1892,1.5647],[0.8784,10.3482,1.1892,1.5647],[2.6352,10.3482,1.1892,1.5647],[4.392,10.3482,1.1892,1.5647],[6.1487,10.3482,1.1892,1.5647]]],
[959.0,122.95889,0.56869,-58.9,0.7476,6.21238,9.0,9.14102,6.0,21.0,0.0,2.7,[[1.0354,5.1492,1.315,1.6147],[3.1062,5.1492,1.315,1.6147],[5.177,5.1492,1.315,1.6147],[1.0354,7.9697,1.315,1.6147],[3.1062,7.9697,1.315,1.6147],[5.177,7.9697,1.315,1.6147]]],
[960.0,126.77459,3.43222,-58.9,0.79181,8.31112,9.0,11.74489,8.0,21.0,0.0,1.0,[[4.1556,1.585,1.96,1.93],[6.9259,1.585,1.96,1.93],[1.0389,4.9845,1.2197,1.7291],[3.1167,4.9845,1.2197,1.7291],[5.1945,4.9845,1.2197,1.7291],[7.2722,4.9845,1.2197,1.7291],[1.0389,7.7328,1.2197,1.7291],[3.1167,7.7328,1.2197,1.7291],[5.1945,7.7328,1.2197,1.7291],[7.2722,7.7328,1.2197,1.7291],[1.0389,10.4811,1.2197,1.7291],[5.1945,10.4811,1.2197,1.7291],[7.2722,10.4811,1.2197,1.7291]]],
[961.0,129.63716,6.34974,-58.9,0.82376,8.2888,9.0,11.55793,13.0,21.0,1.0,4.04275,[[1.3815,1.585,1.96,1.93],[4.1444,1.585,1.96,1.93],[1.0361,4.9793,1.1924,1.7237],[3.1083,4.9793,1.1924,1.7237],[5.1805,4.9793,1.1924,1.7237],[7.2527,4.9793,1.1924,1.7237],[1.0361,7.6652,1.1924,1.7237],[3.1083,7.6652,1.1924,1.7237],[7.2527,7.6652,1.1924,1.7237],[1.0361,10.3512,1.1924,1.7237],[3.1083,10.3512,1.1924,1.7237],[5.1805,10.3512,1.1924,1.7237],[7.2527,10.3512,1.1924,1.7237]]],
[963.0,131.45527,16.16074,-47.52766,0.89307,4.44504,4.65926,2.62411,9.0,21.0,0.0,1.79535,[[1.1113,1.411,1.2044,1.6776],[3.3338,1.411,1.2044,1.6776]]],
[962.0,134.49468,13.01407,-58.9,0.89307,8.88761,9.0,11.37234,9.0,21.0,0.0,4.41947,[[1.111,4.911,1.2044,1.6776],[3.3329,4.911,1.2044,1.6776],[5.5548,4.911,1.2044,1.6776],[7.7767,4.911,1.2044,1.6776],[1.111,7.5351,1.2044,1.6776],[3.3329,7.5351,1.2044,1.6776],[5.5548,7.5351,1.2044,1.6776],[7.7767,7.5351,1.2044,1.6776],[1.111,10.1593,1.2044,1.6776],[3.3329,10.1593,1.2044,1.6776],[5.5548,10.1593,1.2044,1.6776]]],
[964.0,137.89642,16.88918,-58.9,0.92461,6.07584,9.0,13.94655,2.0,22.0,0.0,1.0,[[1.519,1.585,1.96,1.93],[1.0126,4.9231,1.3161,1.7098],[3.0379,4.9231,1.3161,1.7098],[5.0632,4.9231,1.3161,1.7098],[1.0126,7.5347,1.3161,1.7098],[3.0379,7.5347,1.3161,1.7098],[5.0632,7.5347,1.3161,1.7098],[1.0126,10.1464,1.3161,1.7098],[3.0379,10.1464,1.3161,1.7098],[5.0632,10.1464,1.3161,1.7098],[1.0126,12.758,1.3161,1.7098],[3.0379,12.758,1.3161,1.7098],[5.0632,12.758,1.3161,1.7098]]],
[965.0,140.41186,19.48232,-58.9,0.97736,11.15546,9.0,9.11002,2.0,21.0,0.0,1.0,[[0.9296,5.2163,1.279,1.5685],[2.7889,5.2163,1.279,1.5685],[4.6481,5.2163,1.279,1.5685],[6.5074,5.2163,1.279,1.5685],[8.3666,5.2163,1.279,1.5685],[10.2258,5.2163,1.279,1.5685],[0.9296,8.0213,1.279,1.5685],[2.7889,8.0213,1.279,1.5685],[4.6481,8.0213,1.279,1.5685],[6.5074,8.0213,1.279,1.5685],[8.3666,8.0213,1.279,1.5685],[10.2258,8.0213,1.279,1.5685]]],
[967.0,141.46994,29.4866,-47.27677,1.04079,6.60722,4.77231,2.70774,7.0,21.0,0.0,3.96652,[[0.8259,1.5242,1.2513,1.7076],[4.1295,1.5242,1.2513,1.7076],[5.7813,1.5242,1.2513,1.7076]]],
[966.0,144.7593,26.73782,-58.9,1.04079,8.41941,9.0,11.62323,7.0,21.0,0.0,6.67426,[[0.8419,5.0242,1.2513,1.7076],[2.5258,5.0242,1.2513,1.7076],[4.2097,5.0242,1.2513,1.7076],[5.8936,5.0242,1.2513,1.7076],[7.5775,5.0242,1.2513,1.7076],[0.8419,7.732,1.2513,1.7076],[2.5258,7.732,1.2513,1.7076],[4.2097,7.732,1.2513,1.7076],[5.8936,7.732,1.2513,1.7076],[7.5775,7.732,1.2513,1.7076],[0.8419,10.4397,1.2513,1.7076],[2.5258,10.4397,1.2513,1.7076],[4.2097,10.4397,1.2513,1.7076],[5.8936,10.4397,1.2513,1.7076],[7.5775,10.4397,1.2513,1.7076]]],
[968.0,148.18419,34.02745,-58.9,1.11706,8.60518,9.0,11.97238,1.0,20.0,0.0,1.0,[[1.4342,1.585,1.96,1.93],[7.171,1.585,1.96,1.93],[1.0756,5.1858,1.268,1.6697],[3.2269,5.1858,1.268,1.6697],[5.3782,5.1858,1.268,1.6697],[7.5295,5.1858,1.268,1.6697],[1.0756,8.0099,1.268,1.6697],[3.2269,8.0099,1.268,1.6697],[5.3782,8.0099,1.268,1.6697],[1.0756,10.834,1.268,1.6697],[3.2269,10.834,1.268,1.6697],[5.3782,10.834,1.268,1.6697],[7.5295,10.834,1.268,1.6697]]],
[970.0,150.50208,43.06942,-49.88607,1.19765,5.73265,6.09299,2.75696,1.0,21.0,0.0,1.0,[[0.9554,1.52,1.3622,1.7596],[2.8663,1.52,1.3622,1.7596],[4.7772,1.52,1.3622,1.7596]]],
[969.0,152.91264,41.25255,-58.9,1.19765,8.06088,9.0,9.01393,1.0,21.0,0.0,3.75696,[[4.0304,1.585,1.96,1.93],[6.7174,1.585,1.96,1.93],[3.0228,5.02,1.3622,1.7596],[5.038,5.02,1.3622,1.7596],[7.0533,5.02,1.3622,1.7596],[1.0076,7.7769,1.3622,1.7596],[3.0228,7.7769,1.3622,1.7596],[7.0533,7.7769,1.3622,1.7596]]],
[971.0,155.7632,48.5475,-58.9,1.28944,10.50115,9.0,12.07325,7.0,20.0,1.0,1.0,[[1.3126,1.585,1.9053,1.93],[3.9379,1.585,1.9053,1.93],[6.5632,1.585,1.9053,1.93],[0.8751,5.2358,1.3262,1.5851],[2.6253,5.2358,1.3262,1.5851],[4.3755,5.2358,1.3262,1.5851],[6.1257,5.2358,1.3262,1.5851],[7.8759,5.2358,1.3262,1.5851],[9.6261,5.2358,1.3262,1.5851],[0.8751,8.0936,1.3262,1.5851],[2.6253,8.0936,1.3262,1.5851],[4.3755,8.0936,1.3262,1.5851],[6.1257,8.0936,1.3262,1.5851],[7.8759,8.0936,1.3262,1.5851],[9.6261,8.0936,1.3262,1.5851],[0.8751,10.9513,1.3262,1.5851],[2.6253,10.9513,1.3262,1.5851],[4.3755,10.9513,1.3262,1.5851],[6.1257,10.9513,1.3262,1.5851],[7.8759,10.9513,1.3262,1.5851],[9.6261,10.9513,1.3262,1.5851]]],
[972.0,159.76622,59.78039,-58.9,1.41036,9.77017,9.0,14.18334,10.0,21.0,0.0,1.0,[[1.6284,1.585,1.96,1.93],[8.1418,1.585,1.96,1.93],[1.2213,4.9976,1.219,1.5741],[3.6638,4.9976,1.219,1.5741],[6.1064,4.9976,1.219,1.5741],[8.5489,4.9976,1.219,1.5741],[1.2213,7.6684,1.219,1.5741],[3.6638,7.6684,1.219,1.5741],[6.1064,7.6684,1.219,1.5741],[8.5489,7.6684,1.219,1.5741],[1.2213,10.3393,1.219,1.5741],[3.6638,10.3393,1.219,1.5741],[6.1064,10.3393,1.219,1.5741],[1.2213,13.0101,1.219,1.5741],[3.6638,13.0101,1.219,1.5741],[6.1064,13.0101,1.219,1.5741],[8.5489,13.0101,1.219,1.5741]]],
[974.0,159.0724,71.33017,-47.04552,1.5197,5.86607,5.92855,2.78483,14.0,21.0,0.0,3.55102,[[0.9777,1.6597,1.3076,1.5922],[2.933,1.6597,1.3076,1.5922],[4.8884,1.6597,1.3076,1.5922]]],
[973.0,162.04901,69.39692,-58.9,1.5197,10.52424,9.0,11.85448,14.0,21.0,0.0,6.33584,[[0.877,5.1597,1.3076,1.5922],[2.6311,5.1597,1.3076,1.5922],[4.3851,5.1597,1.3076,1.5922],[7.8932,5.1597,1.3076,1.5922],[9.6472,5.1597,1.3076,1.5922],[0.877,7.9445,1.3076,1.5922],[2.6311,7.9445,1.3076,1.5922],[4.3851,7.9445,1.3076,1.5922],[6.1391,7.9445,1.3076,1.5922],[7.8932,7.9445,1.3076,1.5922],[9.6472,7.9445,1.3076,1.5922],[0.877,10.7294,1.3076,1.5922],[2.6311,10.7294,1.3076,1.5922],[4.3851,10.7294,1.3076,1.5922],[6.1391,10.7294,1.3076,1.5922],[9.6472,10.7294,1.3076,1.5922]]],
[975.0,161.16537,78.63396,-58.9,1.60663,8.09735,9.0,11.60542,2.0,21.0,0.0,3.46584,[[1.3496,1.585,1.96,1.93],[6.7478,1.585,1.96,1.93],[1.0122,4.9666,1.2004,1.7387],[3.0365,4.9666,1.2004,1.7387],[5.0608,4.9666,1.2004,1.7387],[7.0852,4.9666,1.2004,1.7387],[1.0122,7.6684,1.2004,1.7387],[3.0365,7.6684,1.2004,1.7387],[5.0608,7.6684,1.2004,1.7387],[7.0852,7.6684,1.2004,1.7387],[1.0122,10.3702,1.2004,1.7387],[3.0365,10.3702,1.2004,1.7387],[7.0852,10.3702,1.2004,1.7387]]],
[976.0,160.23026,85.16806,-58.9,1.69174,10.56314,9.0,11.88332,2.0,21.0,0.0,5.51952,[[1.3204,1.585,1.9208,1.93],[3.9612,1.585,1.9208,1.93],[9.2427,1.585,1.9208,1.93],[0.8803,5.1409,1.3538,1.5842],[2.6408,5.1409,1.3538,1.5842],[4.4013,5.1409,1.3538,1.5842],[6.1618,5.1409,1.3538,1.5842],[9.6829,5.1409,1.3538,1.5842],[0.8803,7.9354,1.3538,1.5842],[2.6408,7.9354,1.3538,1.5842],[4.4013,7.9354,1.3538,1.5842],[6.1618,7.9354,1.3538,1.5842],[7.9224,7.9354,1.3538,1.5842],[9.6829,7.9354,1.3538,1.5842],[0.8803,10.7298,1.3538,1.5842],[2.6408,10.7298,1.3538,1.5842],[4.4013,10.7298,1.3538,1.5842],[6.1618,10.7298,1.3538,1.5842],[7.9224,10.7298,1.3538,1.5842],[9.6829,10.7298,1.3538,1.5842]]],
[977.0,158.87626,93.98143,-58.9,1.78241,9.61176,9.0,14.28197,14.0,20.0,0.0,1.0,[[1.602,1.585,1.96,1.93],[8.0098,1.585,1.96,1.93],[0.801,4.9696,1.2124,1.6886],[2.4029,4.9696,1.2124,1.6886],[4.0049,4.9696,1.2124,1.6886],[5.6069,4.9696,1.2124,1.6886],[7.2088,4.9696,1.2124,1.6886],[8.8108,4.9696,1.2124,1.6886],[0.801,7.6651,1.2124,1.6886],[2.4029,7.6651,1.2124,1.6886],[4.0049,7.6651,1.2124,1.6886],[5.6069,7.6651,1.2124,1.6886],[7.2088,7.6651,1.2124,1.6886],[8.8108,7.6651,1.2124,1.6886],[0.801,10.3606,1.2124,1.6886],[2.4029,10.3606,1.2124,1.6886],[4.0049,10.3606,1.2124,1.6886],[5.6069,10.3606,1.2124,1.6886],[7.2088,10.3606,1.2124,1.6886],[8.8108,10.3606,1.2124,1.6886],[0.801,13.0561,1.2124,1.6886],[2.4029,13.0561,1.2124,1.6886],[4.0049,13.0561,1.2124,1.6886],[5.6069,13.0561,1.2124,1.6886],[7.2088,13.0561,1.2124,1.6886],[8.8108,13.0561,1.2124,1.6886]]],
[979.0,152.41088,103.25919,-44.20452,1.86549,5.02169,4.68746,5.59774,6.0,21.0,0.0,2.554,[[1.2554,1.659,1.3629,1.5908],[3.7663,1.659,1.3629,1.5908],[1.2554,4.4579,1.3629,1.5908],[3.7663,4.4579,1.3629,1.5908]]],
[978.0,156.99308,103.01085,-58.9,1.86549,7.06951,9.0,14.69548,6.0,21.0,0.0,8.15174,[[5.3021,1.585,1.96,1.93],[1.1783,5.159,1.3629,1.5908],[3.5348,5.159,1.3629,1.5908],[5.8913,5.159,1.3629,1.5908],[1.1783,7.9579,1.3629,1.5908],[3.5348,7.9579,1.3629,1.5908],[1.1783,10.7568,1.3629,1.5908],[3.5348,10.7568,1.3629,1.5908],[5.8913,10.7568,1.3629,1.5908],[1.1783,13.5556,1.3629,1.5908],[3.5348,13.5556,1.3629,1.5908],[5.8913,13.5556,1.3629,1.5908]]],
[981.0,-42.5661,-39.92263,-48.1,-0.18151,15.0,8.5,5.51744,1.0,20.0,0.0,2.99189,[[1.0714,1.5934,1.3378,1.6489],[3.2143,1.5934,1.3378,1.6489],[5.3571,1.5934,1.3378,1.6489],[7.5,1.5934,1.3378,1.6489],[9.6429,1.5934,1.3378,1.6489],[11.7857,1.5934,1.3378,1.6489],[13.9286,1.5934,1.3378,1.6489],[1.0714,4.3521,1.3378,1.6489],[3.2143,4.3521,1.3378,1.6489],[5.3571,4.3521,1.3378,1.6489],[7.5,4.3521,1.3378,1.6489],[11.7857,4.3521,1.3378,1.6489],[13.9286,4.3521,1.3378,1.6489]]],
[983.0,-89.16751,-135.11998,-53.0,1.02882,8.5,5.2,11.37197,6.0,20.0,0.0,3.58736,[[1.0625,4.9456,1.3785,1.6785],[3.1875,4.9456,1.3785,1.6785],[5.3125,4.9456,1.3785,1.6785],[7.4375,4.9456,1.3785,1.6785],[1.0625,7.5696,1.3785,1.6785],[3.1875,7.5696,1.3785,1.6785],[5.3125,7.5696,1.3785,1.6785],[1.0625,10.1936,1.3785,1.6785],[3.1875,10.1936,1.3785,1.6785],[5.3125,10.1936,1.3785,1.6785],[7.4375,10.1936,1.3785,1.6785]]],
[984.0,-61.55276,-89.2571,-53.0,1.02882,7.5,5.2,8.73793,12.0,20.0,0.0,2.59927,[[0.9375,4.9627,1.2965,1.6849],[2.8125,4.9627,1.2965,1.6849],[4.6875,4.9627,1.2965,1.6849],[6.5625,4.9627,1.2965,1.6849],[0.9375,7.5817,1.2965,1.6849],[2.8125,7.5817,1.2965,1.6849],[4.6875,7.5817,1.2965,1.6849],[6.5625,7.5817,1.2965,1.6849]]],
[989.0,147.499,20.40918,-45.282,-0.22283,3.38721,4.57268,2.81533,10.0,21.0,0.0,2.08917,[]],
[988.0,145.24606,18.9435,-57.228,-0.22283,6.21993,6.5,11.946,10.0,21.0,0.0,4.90451,[[4.6649,1.585,1.96,1.93],[1.0367,5.0979,1.2924,1.6362],[3.11,5.0979,1.2924,1.6362],[5.1833,5.0979,1.2924,1.6362],[1.0367,7.9133,1.2924,1.6362],[3.11,7.9133,1.2924,1.6362],[5.1833,7.9133,1.2924,1.6362],[1.0367,10.7286,1.2924,1.6362],[3.11,10.7286,1.2924,1.6362],[5.1833,10.7286,1.2924,1.6362]]],
[990.0,149.52671,16.8449,-56.96404,0.00541,5.10254,6.5,11.45549,9.0,21.0,0.0,2.7,[[1.2756,1.585,1.8313,1.93],[1.2756,4.8896,1.215,1.7352],[3.8269,4.8896,1.215,1.7352],[1.2756,7.5414,1.215,1.7352],[3.8269,7.5414,1.215,1.7352],[1.2756,10.1933,1.215,1.7352],[3.8269,10.1933,1.215,1.7352]]],
[992.0,155.70237,19.92339,-48.84898,0.02162,4.2837,4.02492,2.64424,2.0,22.0,0.0,1.6493,[[1.0709,1.5402,1.2619,1.6026],[3.2128,1.5402,1.2619,1.6026]]],
[991.0,154.6424,17.42482,-57.63747,0.02162,6.14567,6.5,8.78849,2.0,22.0,0.0,4.29354,[[4.6092,1.585,1.96,1.93],[1.0243,5.0402,1.2619,1.6026],[3.0728,5.0402,1.2619,1.6026],[5.1214,5.0402,1.2619,1.6026],[1.0243,7.6844,1.2619,1.6026],[3.0728,7.6844,1.2619,1.6026],[5.1214,7.6844,1.2619,1.6026]]],
[994.0,162.11154,22.71541,-45.25203,0.17899,3.79493,3.5295,5.29115,2.0,21.0,0.0,2.16309,[[0.9487,1.5119,1.3579,1.5648],[2.8462,1.5119,1.3579,1.5648],[2.8462,4.1575,1.3579,1.5648]]],
[993.0,160.43248,19.39289,-56.68876,0.17899,6.48232,6.5,11.43673,2.0,21.0,0.0,7.45425,[[1.6206,1.585,1.96,1.93],[0.8103,5.0119,1.2606,1.5648],[2.4309,5.0119,1.2606,1.5648],[4.0514,5.0119,1.2606,1.5648],[5.672,5.0119,1.2606,1.5648],[0.8103,7.6575,1.2606,1.5648],[2.4309,7.6575,1.2606,1.5648],[4.0514,7.6575,1.2606,1.5648],[5.672,7.6575,1.2606,1.5648],[0.8103,10.3031,1.2606,1.5648],[2.4309,10.3031,1.2606,1.5648],[4.0514,10.3031,1.2606,1.5648],[5.672,10.3031,1.2606,1.5648]]],
[996.0,163.73102,19.3357,-47.56608,0.04916,4.43565,4.57397,2.75944,11.0,20.0,0.0,1.0,[[1.1089,1.544,1.2871,1.6495],[3.3267,1.544,1.2871,1.6495]]],
[995.0,163.1305,17.37779,-56.58495,0.04916,7.09181,6.5,9.01887,11.0,20.0,0.0,3.75944,[[5.3189,1.585,1.96,1.93],[0.8865,5.044,1.2871,1.6495],[2.6594,5.044,1.2871,1.6495],[4.4324,5.044,1.2871,1.6495],[0.8865,7.8034,1.2871,1.6495],[2.6594,7.8034,1.2871,1.6495],[4.4324,7.8034,1.2871,1.6495],[6.2053,7.8034,1.2871,1.6495]]],
[997.0,156.0,26.0,-56.5,0.1,5.2,5.2,31.46585,2.0,21.0,1.0,0.0,[[1.3,1.585,1.88,1.93],[0.8667,5.181,1.3524,1.5775],[2.6,5.181,1.3524,1.5775],[4.3333,5.181,1.3524,1.5775],[0.8667,7.9776,1.3524,1.5775],[2.6,7.9776,1.3524,1.5775],[4.3333,7.9776,1.3524,1.5775],[0.8667,10.7742,1.3524,1.5775],[2.6,10.7742,1.3524,1.5775],[4.3333,10.7742,1.3524,1.5775],[0.8667,13.5708,1.3524,1.5775],[2.6,13.5708,1.3524,1.5775],[4.3333,13.5708,1.3524,1.5775],[0.8667,16.3673,1.3524,1.5775],[2.6,16.3673,1.3524,1.5775],[4.3333,16.3673,1.3524,1.5775],[0.8667,19.1639,1.3524,1.5775],[2.6,19.1639,1.3524,1.5775],[4.3333,19.1639,1.3524,1.5775],[0.8667,21.9605,1.3524,1.5775],[2.6,21.9605,1.3524,1.5775],[4.3333,21.9605,1.3524,1.5775],[0.8667,24.7571,1.3524,1.5775],[4.3333,24.7571,1.3524,1.5775],[2.6,27.5537,1.3524,1.5775],[0.8667,30.3503,1.3524,1.5775],[2.6,30.3503,1.3524,1.5775],[4.3333,30.3503,1.3524,1.5775]]],
[998.0,129.15412,-55.8272,-57.60445,0.20964,6.92227,6.5,11.50587,7.0,22.0,0.0,1.0,[[5.1917,1.585,1.96,1.93],[0.8653,4.9525,1.2871,1.7086],[4.3264,4.9525,1.2871,1.7086],[6.057,4.9525,1.2871,1.7086],[0.8653,7.6211,1.2871,1.7086],[2.5959,7.6211,1.2871,1.7086],[4.3264,7.6211,1.2871,1.7086],[6.057,7.6211,1.2871,1.7086],[0.8653,10.2897,1.2871,1.7086],[2.5959,10.2897,1.2871,1.7086],[4.3264,10.2897,1.2871,1.7086],[6.057,10.2897,1.2871,1.7086]]],
[999.0,134.30242,-55.81523,-57.69712,0.12627,6.19693,6.5,9.19148,2.0,21.0,1.0,1.0,[[4.6477,1.585,1.96,1.93],[1.0328,5.1288,1.3206,1.715],[3.0985,5.1288,1.3206,1.715],[5.1641,5.1288,1.3206,1.715],[1.0328,7.9745,1.3206,1.715],[3.0985,7.9745,1.3206,1.715],[5.1641,7.9745,1.3206,1.715]]],
[1000.0,138.48759,-56.71661,-58.37371,-0.11636,7.28336,6.5,12.04972,10.0,20.0,1.0,1.0,[[3.6417,1.585,1.7078,1.93],[6.0695,1.585,1.7078,1.93],[0.9104,5.1995,1.3512,1.6233],[2.7313,5.1995,1.3512,1.6233],[4.5521,5.1995,1.3512,1.6233],[6.3729,5.1995,1.3512,1.6233],[0.9104,8.0494,1.3512,1.6233],[2.7313,8.0494,1.3512,1.6233],[4.5521,8.0494,1.3512,1.6233],[6.3729,8.0494,1.3512,1.6233],[0.9104,10.8993,1.3512,1.6233],[2.7313,10.8993,1.3512,1.6233],[4.5521,10.8993,1.3512,1.6233],[6.3729,10.8993,1.3512,1.6233]]]
];
const ROUTE=[
[2.500164,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.500429,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.500922,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.501701,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.502804,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.504255,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.506072,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.508274,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.510878,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.513905,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.517372,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.521298,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.525705,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.53061,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.536035,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.542001,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.548529,0.16,0.12,0.06,1.2,-0.02,40.0],
[2.555642,0.160001,0.12,0.060001,1.2,-0.02,40.000003],
[2.563378,0.160011,0.12,0.060018,1.199997,-0.02,40.000057],
[2.571879,0.160095,0.120004,0.060162,1.199977,-0.019996,40.000517],
[2.581747,0.160572,0.120022,0.060968,1.199863,-0.019973,40.003108],
[2.594899,0.162458,0.120094,0.064153,1.199411,-0.019887,40.013396],
[2.61552,0.167915,0.120307,0.073357,1.198106,-0.019643,40.043352],
[2.650062,0.180056,0.120795,0.0938,1.195205,-0.019118,40.110853],
[2.707031,0.202499,0.121756,0.131514,1.189841,-0.018209,40.23872],
[2.799785,0.240298,0.123549,0.194873,1.180792,-0.016833,40.462741],
[2.951329,0.301364,0.12679,0.296771,1.166181,-0.014881,40.841753],
[3.19188,0.393506,0.132152,0.449099,1.144334,-0.012281,41.438066],
[3.543704,0.516433,0.139842,0.648755,1.115862,-0.009182,42.2639],
[4.002538,0.657167,0.14927,0.870319,1.084707,-0.006054,43.248767],
[4.532176,0.795573,0.15934,1.07713,1.05639,-0.00349,44.271211],
[5.082098,0.915547,0.169094,1.242236,1.03479,-0.001862,45.227178],
[5.616892,1.012061,0.178118,1.360373,1.020396,-0.001147,46.075147],
[6.128752,1.089207,0.186467,1.441995,1.011384,-0.001103,46.828654],
[6.624569,1.153588,0.194319,1.499574,1.005811,-0.001655,47.519483],
[7.109669,1.210068,0.201762,1.540847,1.002542,-0.003198,48.171449],
[7.584417,1.261264,0.208809,1.570207,1.000896,-0.006586,48.796095],
[8.050819,1.308323,0.215531,1.591214,1.000242,-0.0127,49.399456],
[8.520473,1.351623,0.222167,1.607096,1.000048,-0.021927,49.989691],
[9.016958,1.391341,0.229117,1.620378,1.000007,-0.034119,50.580365],
[9.570915,1.427917,0.236831,1.632734,1.000001,-0.049117,51.18835],
[10.210954,1.462102,0.245667,1.645033,1.0,-0.067233,51.827287],
[10.955183,1.494381,0.255792,1.657462,1.000001,-0.08912,52.498807],
[11.807344,1.524193,0.267163,1.669812,1.00001,-0.115222,53.187116],
[12.758214,1.549689,0.279611,1.681762,1.000074,-0.145502,53.862095],
[13.790469,1.567979,0.292973,1.693038,1.000378,-0.179768,54.489657],
[14.886302,1.575449,0.307227,1.703467,1.001418,-0.218249,55.044632],
[16.035925,1.56829,0.322518,1.713008,1.004077,-0.261805,55.520225],
[17.24045,1.543605,0.33897,1.721746,1.009376,-0.311303,55.927085],
[18.505953,1.500509,0.356419,1.729832,1.018062,-0.366647,56.282785],
[19.835653,1.440131,0.374327,1.737417,1.030474,-0.426439,56.602368],
[21.227321,1.364333,0.391936,1.74463,1.047006,-0.48852,56.896268],
[22.674959,1.273392,0.408532,1.751551,1.069353,-0.550917,57.172041],
[24.171543,1.163188,0.423723,1.75818,1.102282,-0.6128,57.435355],
[25.71176,1.024548,0.437576,1.764445,1.153988,-0.674746,57.689626],
[27.294034,0.847795,0.45041,1.770298,1.23286,-0.73756,57.935686],
[28.920867,0.629684,0.462359,1.775851,1.342626,-0.800419,58.172347],
[30.597865,0.37603,0.473112,1.781415,1.48058,-0.860166,58.397459],
[32.332567,0.09874,0.481877,1.787446,1.639696,-0.912231,58.608863],
[34.133126,-0.188792,0.487171,1.794505,1.811873,-0.952355,58.805364],
[36.006184,-0.475669,0.486325,1.803258,1.99069,-0.978542,58.987914],
[37.954861,-0.756454,0.475436,1.814451,2.173492,-0.99233,59.159829],
[39.979388,-1.031913,0.450651,1.828765,2.361966,-0.997915,59.324524],
[42.080646,-1.307018,0.41002,1.846633,2.560852,-0.999584,59.482154],
[44.263169,-1.588252,0.354124,1.868217,2.776123,-0.999908,59.628402],
[46.535478,-1.882239,0.285183,1.893619,3.014229,-0.999681,59.756042],
[48.90907,-2.195774,0.205576,1.923438,3.28302,-0.998127,59.857594],
[51.397432,-2.536378,0.116211,1.959771,3.59431,-0.992022,59.928422],
[54.014448,-2.912256,0.015116,2.006813,3.965749,-0.9747,59.969774],
[56.771011,-3.330314,-0.102252,2.069172,4.417099,-0.937819,59.989131],
[59.670731,-3.792826,-0.240391,2.147911,4.960605,-0.876336,59.996265],
[62.707683,-4.295731,-0.401165,2.237854,5.594054,-0.792304,59.998472],
[65.867498,-4.830195,-0.583638,2.328652,6.302897,-0.694101,59.99922],
[69.130834,-5.385913,-0.785864,2.408178,7.068066,-0.592891,59.999588],
[72.478972,-5.954659,-1.007253,2.466439,7.874577,-0.498995,59.999806],
[75.900949,-6.533184,-1.25032,2.499135,8.718194,-0.418894,59.999925],
[79.397028,-7.123182,-1.520059,2.508762,9.605289,-0.353709,59.999977],
[82.973399,-7.727286,-1.820514,2.501606,10.543865,-0.300325,59.999995],
[86.632864,-8.34472,-2.151676,2.483398,11.533956,-0.254021,59.999999],
[90.370559,-8.970463,-2.509452,2.457462,12.565945,-0.21021,60.0],
[94.175748,-9.597133,-2.887645,2.425289,13.624849,-0.164604,60.0],
[98.03573,-10.217199,-3.280021,2.387074,14.695161,-0.112392,60.0],
[101.940643,-10.825093,-3.682305,2.341042,15.765261,-0.046885,60.0],
[105.888493,-11.419156,-4.093946,2.28239,16.831301,0.041185,60.0],
[109.885542,-12.00164,-4.517802,2.204178,17.897164,0.161253,60.0],
[113.938747,-12.575784,-4.956906,2.100772,18.968525,0.317562,60.0],
[118.046594,-13.142528,-5.411162,1.970823,20.046292,0.505623,60.0],
[122.196591,-13.699787,-5.876891,1.817188,21.125192,0.713566,60.0],
[126.368468,-14.243676,-6.348364,1.644997,22.196291,0.92581,60.0],
[130.53796,-14.769783,-6.819249,1.460047,23.249556,1.125888,60.0],
[134.680328,-15.274072,-7.283561,1.267846,24.275585,1.298635,60.0],
[138.776192,-15.754032,-7.736827,1.072534,25.267695,1.433562,60.0],
[142.819245,-16.21,-8.177465,0.875613,26.224383,1.529069,60.0],
[146.818439,-16.645219,-8.607057,0.67568,27.149689,1.593225,60.0],
[150.789052,-17.063825,-9.028575,0.469994,28.049878,1.638299,60.0],
[154.740471,-17.468518,-9.444138,0.256513,28.929346,1.673825,60.0],
[158.672012,-17.859976,-9.854254,0.034598,29.789364,1.70432,60.0],
[162.576227,-18.237644,-10.258391,-0.195468,30.629222,1.731069,60.0],
[166.442863,-18.600527,-10.655639,-0.433069,31.447494,1.754178,60.0],
[170.2607,-18.947542,-11.045004,-0.677514,32.242606,1.773481,60.0],
[174.018231,-19.277635,-11.425512,-0.928132,33.01304,1.788725,60.0],
[177.704598,-19.589958,-11.79633,-1.184374,33.75764,1.799432,60.0],
[181.31187,-19.884287,-12.157042,-1.446061,34.476321,1.80452,60.0],
[184.838224,-20.16154,-12.508001,-1.713654,35.170877,1.80197,60.0],
[188.289014,-20.423806,-12.850319,-1.988166,35.844818,1.789258,60.0],
[191.673387,-20.673528,-13.1853,-2.270578,36.501744,1.76465,60.0],
[194.999469,-20.912577,-13.513803,-2.561255,37.143682,1.728233,60.0],
[198.272531,-21.14201,-13.8361,-2.859896,37.77086,1.681759,60.0],
[201.496061,-21.362389,-14.152111,-3.165815,38.382469,1.627865,60.0],
[204.673163,-21.574099,-14.46163,-3.478198,38.977343,1.569481,60.0],
[207.807194,-21.777487,-14.764425,-3.796204,39.554235,1.509597,60.0],
[210.90192,-21.972894,-15.060259,-4.118987,40.11189,1.451212,60.0],
[213.961567,-22.160664,-15.348904,-4.445716,40.64907,1.397319,60.0],
[216.990994,-22.341156,-15.630181,-4.775663,41.16465,1.350848,60.0],
[219.996387,-22.514809,-15.904137,-5.10856,41.658029,1.314451,60.0],
[222.986772,-22.682268,-16.171447,-5.44542,42.130096,1.289924,60.0],
[225.974935,-22.844496,-16.433796,-5.789303,42.584229,1.277446,60.0],
[228.974478,-23.002619,-16.69352,-6.144584,43.025732,1.27542,60.0],
[231.992893,-23.157453,-16.95236,-6.51439,43.459184,1.281436,60.0],
[235.026534,-23.309157,-17.210416,-6.898475,43.886041,1.29353,60.0],
[238.061724,-23.45729,-17.466231,-7.293393,44.304596,1.310608,60.0],
[241.07903,-23.601094,-17.717508,-7.693981,44.711401,1.332144,60.0],
[244.056428,-23.739707,-17.961671,-8.094501,45.102418,1.35782,60.0],
[246.970557,-23.872245,-18.196084,-8.489094,45.473481,1.387368,60.0],
[249.797058,-23.997824,-18.418103,-8.871885,45.82041,1.420526,60.0],
[252.510865,-24.115564,-18.625101,-9.23703,46.139049,1.457067,60.0],
[255.087406,-24.22464,-18.814564,-9.578899,46.425428,1.496996,60.0],
[257.507313,-24.324469,-18.984496,-9.892847,46.67643,1.541335,60.0],
[259.767549,-24.415162,-19.134406,-10.177073,46.891426,1.593896,60.0],
[261.893159,-24.497991,-19.266433,-10.434716,47.074196,1.662775,60.0],
[263.93096,-24.57514,-19.385053,-10.673205,47.232576,1.758279,60.0],
[265.918855,-24.648486,-19.494709,-10.89969,47.374696,1.886822,60.0],
[267.857518,-24.71849,-19.597461,-11.116566,47.505131,2.046186,60.0],
[269.709235,-24.784166,-19.69271,-11.321033,47.62432,2.226274,60.0],
[271.414288,-24.843732,-19.778346,-11.507356,47.730324,2.412849,60.0],
[272.905393,-24.895164,-19.851778,-11.668879,47.820425,2.590434,60.0],
[274.117614,-24.936541,-19.910525,-11.799249,47.89199,2.744038,60.0],
[275.003738,-24.966542,-19.952932,-11.894017,47.943353,2.861543,60.0],
[275.560234,-24.985272,-19.979319,-11.953298,47.975171,2.937815,60.0],
[275.845241,-24.994827,-19.992746,-11.983583,47.991308,2.977817,60.0],
[275.958431,-24.998612,-19.998056,-11.995593,47.997674,2.993978,60.0],
[275.99182,-24.999727,-19.999618,-11.999133,47.999544,2.998805,60.0],
[275.99888,-24.999963,-19.999948,-11.999881,47.999938,2.999835,60.0],
[275.999908,-24.999997,-19.999996,-11.99999,47.999995,2.999986,60.0],
[275.999998,-25.0,-20.0,-12.0,48.0,3.0,60.0]
];
const PALETTE=[
[0.0,0.0,0.0],
[0.34,0.31,0.27],
[0.27,0.25,0.23],
[0.1,0.095,0.09],
[0.003,0.006,0.01],
[0.46,0.33,0.18],
[0.42,0.24,0.18],
[0.52,0.46,0.36],
[0.27,0.31,0.26],
[0.24,0.27,0.31],
[0.4,0.2,0.12],
[0.33,0.32,0.31],
[0.55,0.51,0.44],
[0.34,0.17,0.11],
[0.25,0.15,0.12],
[0.5,0.46,0.39],
[0.3,0.28,0.26],
[0.52,0.49,0.43],
[0.1,0.08,0.06],
[0.07,0.15,0.13],
[0.33,0.14,0.08],
[0.12,0.13,0.155],
[0.17,0.3,0.26],
[0.13,0.125,0.12],
[0.3,0.31,0.32],
[0.035,0.035,0.038],
[0.24,0.14,0.07],
[0.42,0.19,0.1],
[0.045,0.085,0.035],
[0.07,0.16,0.13],
[0.1,0.17,0.24],
[0.27,0.09,0.06],
[0.42,0.1,0.07],
[0.55,0.38,0.12],
[0.1,0.17,0.27],
[0.55,0.52,0.46],
[0.16,0.15,0.145],
[0.05,0.055,0.07]
];
