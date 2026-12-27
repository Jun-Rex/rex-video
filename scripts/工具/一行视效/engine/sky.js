import * as T from 'three';
export const sat=x=>Math.min(1,Math.max(x,0));
export const smooth=(a,b,x)=>{const u=sat((x-a)/(b-a));return u*u*(3-2*u)};
export const rand=n=>T.MathUtils.euclideanModulo(Math.sin(n*197.279+43.5)*58723.548,1);
export function canvasTex(w,h,paint){
 const c=document.createElement('canvas');c.width=w;c.height=h;
 paint(c.getContext('2d'),w,h);
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
}
export function wallpaper(color){
 return canvasTex(1536,1024,(g,w,h)=>{
  const accent='#'+new T.Color(color).getHexString();
  const sky=g.createLinearGradient(0,0,0,h);
  ['#011123','#05203e','#0e5989','#9feafa',accent,'#08152b'].forEach((c,i)=>sky.addColorStop([0,.22,.41,.53,.57,1][i],c));
  g.fillStyle=sky;g.fillRect(0,0,w,h);
  for(let j=0;j<450;j++){g.fillStyle='rgba(251,251,255,'+rand(j)+')';g.fillRect(w*rand(j+40),h*.44*rand(j+708),2,2)}
  g.fillStyle='#ffffe4';g.shadowColor=accent;g.shadowBlur=72;g.beginPath();g.arc(w*.51,h*.50,128,0,7);g.fill();g.shadowBlur=0;
  for(let i=0;i<9;i++){
   g.beginPath();g.moveTo(0,h);
   for(let x=0;x<w+2;x+=2){let y=595+54*i+56*Math.sin(x*.008+i*11)+19*Math.sin(x*.026+i*7)+8*Math.sin(x*.11+i*33)+4*rand(x+i*21)-Math.abs(x-w/2)*.22;g.lineTo(x,y)}
   g.lineTo(w,h);g.fillStyle=['#ad8b89','#81637a','#514f71','#2c4161','#183855','#132f4a','#092035','#081428','#030a19'][i];g.fill();
  }
 });
}
export function sky(scene,cfg){
 const u={stage:{value:['night','space','ocean','snow','studio'].indexOf(cfg.sky)},time:{value:0},sun:{value:cfg.sky==='sunset'?1:cfg.sky==='violet'?2:0},moon:{value:+cfg.moon},travel:{value:0},pulse:{value:0}};
 const mat=new T.ShaderMaterial({uniforms:u,depthWrite:false,depthTest:false,
 vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}',
 fragmentShader:`
 varying vec2 v;uniform float time,sun,moon,travel,pulse,stage;
 float hash(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
 float n(vec2 p){vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),mix(hash(a+vec2(0,1)),hash(a+1.),b.x),b.y);}
 float fb(vec2 p){float s=0.,a=.52;for(int i=0;i<7;i++){s+=a*n(p);p=mat2(1.62,1.28,-1.28,1.62)*p+42.;a*=.5;}return s;}
 void main(){
 vec2 q=(v-.5)*vec2(1.,1.77778),p=q/(1.+.19*travel)+vec2(.007*time,.013*time);
 bool warm=sun==1.;
 vec3 fog=warm?vec3(1.,.37,.10):sun==2.?vec3(.51,.2,.86):vec3(.09,.45,.72);
 vec3 base=warm?vec3(.13,.032,.14):vec3(.006,.021,.065);
 float cloud=fb(p*3.5+5.);
 float layers=fb(p*vec2(3.,5.)+2.*cloud);
 float s=abs(p.y-.28*p.x+.24+cloud*.86-.51);
 float haze=pow(layers,2.)*exp(-1.55*s)+.19*exp(-pow(length(p)*2.25,2.));
 vec3 c=base+fog*(haze*1.55+.05)+vec3(.046,.035,.09)*cloud;
 c+=vec3(.17,.38,.52)*pow(max(0.,layers-.43)*2.2,2.)*exp(-4.*s);
 if(stage==1.){
   float halo=exp(-3.*dot(q,q));
   c=c*.22+vec3(.038,.059,.095)*halo+.019;
 }
 if(stage==4.)c=vec3(.019,.028,.041)+vec3(.15,.163,.21)*exp(-5.*dot(q,q));
 if(stage==3.)c=mix(vec3(.52,.69,.84),vec3(.18,.35,.6),smoothstep(-.38,.76,q.y))+.35*cloud;
 if(stage==2.)c=mix(vec3(.77,.858,.89),vec3(.04,.21,.48),smoothstep(-.28,.75,q.y))+.22*cloud;
 c*=1.-.52*smoothstep(.24,1.,length(q));
 for(int j=0;j<3;j++){
   float z=float(j);vec2 b=(p+.005*time*z)*(55.+z*68.);vec2 ij=floor(b);float h=hash(ij);vec2 r=fract(b)-.5;
   if(h>.95)c+=vec3(.68,.85,1.)*exp(-dot(r,r)*(920.-z*170.))*(.25+.75*pow(h,30.))*(.78+.22*sin(h*1520.+time*2.));
 }
 float approach=smoothstep(5.95,9.,time);
 vec2 mp=vec2(.19-.19*approach,.59-.25*approach);
 float R=.094+.208*approach;vec2 l=(q-mp)/R;float d=length(l);
 vec3 halo=warm?vec3(1.,.59,.32):vec3(.52,.8,1.);
 c+=moon*halo*(.44*exp(-abs(d-1.)*1.85)+.27*exp(-.45*d));
 if(d<1.01 && moon>0.){
  vec3 N=vec3(l,sqrt(max(0.,1.-d*d)));float a=dot(N,normalize(vec3(-.42,.32,.83)));
  float basalt=fb(l*4.+80.);float valleys=fb(l*22.+basalt*2.);
  vec3 m=mix(vec3(.29,.52,.75),vec3(1.,1.,.94),smoothstep(.26,.75,basalt*.76+valleys*.24));
  float crater=0.;
  for(int j=0;j<3;j++){
   vec2 uv=l*vec2(8.+float(j)*11.)+13.; vec2 id=floor(uv);
   float h=hash(id);
   float r=length(fract(uv)-.5)/(.16+.19*hash(id-12.));
   crater+=step(.69,h)*(.12*exp(-50.*(r-1.)*(r-1.))-.1*(1.-smoothstep(.55,.95,r)));
  }
  m=mix(m,vec3(.65,.77,.84),.43);
  m*=.39+.76*max(0.,a);m+=.14*pow(d,6.)+.09*(n(l*250.)-.5)+crater;
  c=mix(c,warm?vec3(1.,.955,.8):m,1.-smoothstep(.989,1.006,d));
 }
 float mist=fb(p*vec2(3.,9.)+vec2(-time*.012,7.));
 c=mix(c,base+fog*.44,mist*smoothstep(.4,.95,-q.y+mist*.43));
 c+=vec3(.95,.63,.33)*pulse*(exp(-21.*dot(q,q))+.6*exp(-100.*abs(q.y)-2.*abs(q.x)));
 if(stage>=2.){
   float h=-.26-q.y;
   vec2 shore=vec2(q.x,.7)/max(h+.03,.01);
   float sea=fb(shore*vec2(2.5,5.4)+time*.71);
   if(stage==2.&&h>0.)c=mix(vec3(.026,.19,.29),vec3(1.,.88,.73),pow(sea,3.)*1.45)+vec3(.18,.45,.52)*sea;
   if(stage==3.&&h+cloud*.28>0.)c=vec3(.69,.85,.98)*(.69+.41*fb(q*vec2(6.,30.)+time*.34));
   if(stage==4.&&h>0.)c=vec3(.11,.13,.19)*(.45+exp(-6.*h))+.016*sea;
 }
 c+=(hash(gl_FragCoord.xy+time)-.5)*.016;
 gl_FragColor=vec4(c,1.);
 }`});
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat);quad.frustumCulled=false;quad.renderOrder=-1000;scene.add(quad);
 return (t,travel)=>{u.time.value=t;u.travel.value=travel;u.pulse.value=.83*Math.exp(-((t-1)**2)*180)+.55*Math.exp(-((t-5.55)**2)*210)};
}
export function dust(scene,cfg){
 const count=1650,geo=new T.BufferGeometry(),a=new Float32Array(count*3),b=new Float32Array(count);
 for(let i=0;i<count;i++){a.set([(rand(i+800)-.5)*135,(rand(i*3)-.5)*200,(rand(i*8)-.7)*148],3*i);b[i]=rand(i*5+3)}
 geo.setAttribute('position',new T.BufferAttribute(a,3));geo.setAttribute('seed',new T.BufferAttribute(b,1));
 const u={time:{value:0},accent:{value:new T.Color(cfg.end)}};
 const mat=new T.ShaderMaterial({uniforms:u,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
 vertexShader:`attribute float seed;uniform float time;varying float a;varying float h;
 void main(){vec3 p=position; p.y+=time*(seed*1.6+.3);p.x+=2.*sin(time*.78+seed*50.);
 vec4 q=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*q;float z=-q.z;
 gl_PointSize=clamp((1.+seed*4.)*90./max(z,1.),1.,46.);
 a=(.14+.52*seed)*smoothstep(4.,25.,z)*(.67+.33*sin(time*3.+seed*82.));h=seed;}`,
 fragmentShader:`varying float a;varying float h;uniform vec3 accent;void main(){vec2 p=gl_PointCoord-.5;float r=dot(p,p);
 gl_FragColor=vec4(mix(vec3(.4,.74,1.),accent,step(.48,h)),(exp(-r*19.)*.39+exp(-r*125.)*.98)*a);}`});
 const pts=new T.Points(geo,mat);pts.frustumCulled=false;scene.add(pts);return t=>u.time.value=t;
}
