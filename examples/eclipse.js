/* Original solar eclipse study, UI-free observer view. Coordinates in solar radii where indicated. */
const TAU = Math.PI*2, SUN=190, MOON=SUN*1.062, ANGLE=-0.46, IMPACT=2.6;
const {sin,cos,abs,pow,sqrt,exp,min,max,hypot,atan2}=Math;
const clamp = x=>min(1,max(0,x));
const step=(a,b,x)=>{let u=clamp((x-a)/(b-a));return u*u*(3-2*u)};
const mix=(a,b,u)=>a+(b-a)*u;
const gauss = x=>exp(-x*x);
let state=22435214;
const rand = ()=>{state=(Math.imul(1664525,state)+1013904223)>>>0; return state/4294967296};
const lattice=Float32Array.from({length:65536},()=>rand()-.5);
function noise(x,y) {
  const i=Math.floor(x), j=Math.floor(y);
  let u=x-i,v=y-j; u=u*u*(3-2*u);v=v*v*(3-2*v);
  const a=i&255,b=(i+1)&255,c=(j&255)<<8,d=((j+1)&255)<<8;
  return mix(mix(lattice[a+c],lattice[b+c],u),mix(lattice[a+d],lattice[b+d],u),v);
}
function texture(size,fn){
  const c=document.createElement('canvas'); c.width=c.height=size;
  const g=c.getContext('2d'),m=g.createImageData(size,size),p=m.data;
  for(let j=0,k=0;j<size;j++)for(let i=0;i<size;i++,k+=4)fn(p,k,i+.5-size/2,j+.5-size/2);
  g.putImageData(m,0,0);return c;
}
function starSurface(){
  return texture(808,(p,k,x,y)=>{
    x/=400;y/=400;
    const r=Math.sqrt(x*x+y*y); if(r>1.01)return;
    const z=sqrt(max(0,1-r*r)),sx=1.45*x/(1+.46*z),sy=1.45*y/(1+.46*z);
    const a=noise(7*sx,7*sy),b=noise(6*sx+77,6*sy+55);
    const u=sx+.043*a, v=sy+.042*b;
    const rough=noise(38*u,38*v)*.45+noise(108*u,108*v)*.38+noise(217*u,217*v)*.31;
    const mid=noise(14*u+3,14*v)*.32+.46*a;
    const light=clamp(.56*z+.29+mid*.26+.33*rough);
    let spot=0;
    for(const [X,Y,w] of [[-.32,-.29,.035],[-.355,-.28,.018],[-.27,-.246,.009],[.604,.11,.019],[.675,.068,.024],[.64,.078,.01],[.16,.47,.012]]){
      if(abs(x-X)>.1 || abs(y-Y)>.1)continue;
      const d=hypot((x-X)/1.4,y-Y)/w+rough*.95;
      spot=max(spot,gauss(d)*.46+.40*gauss(d/.53));
    }
    const temp=light*(1-spot);
    p[k]=(255+22*light+rough*19)*(1-.9*spot);
    p[k+1]=(83+159*temp+rough*38)*(1-.76*spot);
    p[k+2]=(20+156*temp*temp+rough*28)*(1-.71*spot);
    p[k+3]=255*step(1.002,.998,r);
  })
}
function darkSide(){
  return texture(808,(p,k,x,y)=>{
    x/=400;y/=400;const r=hypot(x,y);if(r>1.002)return;
    let z=sqrt(max(0,1-r*r)),u=x*1.5/(1+.5*z),v=y*1.5/(1+.5*z);
    const n=noise(4*u+63,4*v)*.65+noise(16*u,16*v)*.38+noise(60*u,60*v)*.16+noise(220*u,220*v)*.12;
    const s=.15+.62*z+.22*x-.2*y+n*.8;
    p[k]=3+s*6;p[k+1]=5+s*8;p[k+2]=11+s*12;
    p[k+3]=255*step(1.002,.998,r);
  })
}
function solarWind() {
  return texture(1120,(p,k,x,y)=>{
    const r=hypot(x,y)/SUN,d=r-1;
    if(d<-.02 || r>2.93)return;
    const a=atan2(y,x), h=max(0,d), f=sin(2*a-.11);
    // Warp the angular field as radius increases. Broad helmet streamers, narrow polar rays.
    const u0=cos(a),v0=sin(a),m=noise(4*u0+8,4*v0-3);
    const k1=.32*f+.105*sin(4*a+1.35)+.074*m;
    const b=a+k1*(1-exp(-2.4*h))+.025*h*sin(7*a)+.014*h*noise(21*u0+3*h,12*v0+h);
    const u=cos(b),v=sin(b);
    const fine=noise(135*u-.2*h,135*v+.37*h)*.38+noise(300*u,300*v+.3*h)*.24;
    const beams=noise(7*u+21,7*v)+noise(16*u-.14*h,16*v+.51*h)*.68+noise(42*u+.3*h,42*v+.23*h)*.53+fine;
    const polar=.7+.32*cos(2*a-.27), col=clamp(.47+.73*beams);
    const plume=exp(-h*5.9/(.24+polar+.75*col))*(.55+col*.8+.26*m);
    const haze=exp(-h*2.9)*.27, rim=exp(-h*29)*2.35;
    const w=(rim+.7*plume+haze)*step(2.87,2.45,r);
    p[k]=193*w+rim*58;p[k+1]=225*w+rim*18;p[k+2]=263*w;p[k+3]=255;
  })
}
function gradient(g,r0,r1,stops) {
  let rad=g.createRadialGradient(0,0,r0,0,0,r1);
  for(const [n,c] of stops) rad.addColorStop(n,c);
  g.fillStyle=rad;g.fillRect(-r1,-r1,2*r1,2*r1)
}
function bloom(g,x,y,r,color,opacity,aspect=1,rot=0){
  if(opacity<.002)return;
  g.save();g.translate(x,y);g.rotate(rot);g.scale(1,aspect);g.globalAlpha*=min(1,opacity);
  gradient(g,0,r,[[0,'rgba('+color+',1)'],[.14,'rgba('+color+',.55)'],[.5,'rgba('+color+',.1)'],[1,'rgba('+color+',0)']]);g.restore();
}
function flares() {
  const c=document.createElement('canvas'); c.width=c.height=1040;
  const g=c.getContext('2d');g.translate(520,520);g.scale(2,2);g.globalCompositeOperation='lighter';
  for(const [angle,size] of [[-.98,12],[.48,23],[.53,8],[1.77,10],[2.12,16],[-2.45,26],[-2.5,11],[-1.88,8]]){
    g.save();g.rotate(angle);g.translate(SUN,0);
    bloom(g,4,0,size*2.1,'255,55,25',.68);
    for(let i=0;i<82;i++){
      const w=size*(.5+rand()*.48),h=size*(.16+.85*rand()),j=(rand()-.5)*5;
      g.beginPath();g.moveTo(-2,-w*.6+j);
      g.bezierCurveTo(h,-w*.38+j,h*1.53,j+.38*w,-2,w*.36+j);
      g.strokeStyle='rgba(255,66,42,'+(.1+rand()*.27)+')';g.lineWidth=.15+rand()*.42;g.stroke();
    }
    g.restore()
  }
  for(let i=0;i<5100;i++){
    const a=TAU*rand(),r=SUN+rand()*rand()*4;
    g.fillStyle='rgba(255,72,25,'+(.28+.65*rand())+')';g.fillRect(r*cos(a),r*sin(a),.54,.76)
  }
  return c;
}
let cached, shutter;
function assets() {
  if(cached)return cached;
  const stars=Array.from({length:650},()=>[(rand()-.5)*814,(rand()-.5)*1100,.24+rand()**5*1.12,rand()*.9+.1]);
  return cached={stars,sun:starSurface(),moon:darkSide(),wind:solarWind(),fire:flares()};
}
function render(ctx) {
  const {g,width,height,progress}=ctx,{stars,sun,moon,wind,fire}=assets();
  const t=(progress-.5)*6;
  // Time magnification around the short total phase. Tangent motion always continues.
  const soft=x=>.18*Math.log1p(exp(x/.18));
  const travel=15*t+305*(soft(t-.94)-soft(-t-.94));
  const mx=travel*cos(ANGLE)-IMPACT*sin(ANGLE),my=travel*sin(ANGLE)+IMPACT*cos(ANGLE);
  const distance=hypot(mx,my), contact=distance-(MOON-SUN);
  const total=1-step(-1.5,38,contact), exposed=step(0,335,contact);
  const zoom=.992+.083*gauss(t/1.66)+.015*progress;
  g.save();g.fillStyle='#02040b';g.fillRect(0,0,width,height);
  g.translate(width/2,height/2);g.scale(width/720*zoom,width/720*zoom);
  g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
  g.globalCompositeOperation='lighter';
  bloom(g,0,0,630,'30,58,96',.7);
  bloom(g,-214,310,390,'26,36,71',.63);
  for(let i=0;i<stars.length;i++){
    let [x,y,r,a]=stars[i];g.globalAlpha=a*(.45+.45*total)*(.94+.06*sin(t*2+i));
    g.fillStyle=i%5?'#dbe8ff':'#ffe0ba';g.beginPath();g.arc(x,y,r,0,TAU);g.fill();
    if(r>1.2)bloom(g,x,y,r*5,'143,182,255',.64);
  }
  g.globalAlpha=(.66+.34*exposed)*(1-.965*total);
  gradient(g,SUN*.93,608,[[0,'#e4550b'],[.07,'#853307'],[.22,'#421709'],[.58,'#170b0a'],[1,'#000000']]);
  g.globalAlpha=.051+.919*total;
  g.drawImage(wind,-560,-560);
  g.globalAlpha=.92;
  g.save();
  const surge=1+.0008*sin(2.55*t)+.025*total;
  g.rotate(.007*sin(t*.8));
  g.scale(surge,surge);
  g.drawImage(fire,-260,-260,520,520);
  g.restore();
  g.globalCompositeOperation='source-over';g.globalAlpha=1;
  g.drawImage(sun,-SUN*1.01,-SUN*1.01,SUN*2.02,SUN*2.02);
  // Half-frame shutter on the lunar edge. Add weighted premultiplied samples, then composite once.
  const velocity=15+305*(1/(1+exp((.94-t)/.18))+1/(1+exp((.94+t)/.18)));
  const sweep=velocity*3/179;
  // Average coverage only. Drawing low-luminance colors five times would posterize the dark face.
  if(!shutter){shutter=document.createElement('canvas');shutter.width=shutter.height=428;}
  const tmp=shutter.getContext('2d');
  tmp.clearRect(0,0,428,428);tmp.globalCompositeOperation='lighter';tmp.globalAlpha=.2;tmp.fillStyle='#fff';
  for(let i=-2;i<=2;i++){
    const offset=sweep*i/5;
    tmp.beginPath();tmp.arc(214+offset*cos(ANGLE),214+offset*sin(ANGLE),MOON,0,TAU);tmp.fill();
  }
  tmp.globalCompositeOperation='source-in';tmp.globalAlpha=1;
  const padded=(MOON+4)*1.01;
  tmp.drawImage(moon,214-padded,214-padded,padded*2,padded*2);
  g.drawImage(shutter,mx-214,my-214);
  g.globalCompositeOperation='lighter';
  // Diffraction star at contact.
  const diamond=gauss((contact-2.1)/4.1);
  let ax=-mx/distance*SUN,ay=-my/distance*SUN;
  // The last visible beads sit along the unobscured side of the photosphere.
  const ref=atan2(ay,ax);
  for(let i=-8;i<=8;i++){
    const an=ref+i*.047+.007*sin(i*8.4),x=SUN*cos(an),y=SUN*sin(an);
    const opening=hypot(x-mx,y-my)-MOON+.46*cos(i*29);
    const w=gauss((opening-.8)/1.16)*(.67+.33*cos(i*1.44))*step(.03,.22,diamond);
    bloom(g,x,y,13,'255,140,36',w);
    bloom(g,x,y,5,'255,255,234',w*1.7);
  }
  bloom(g,ax,ay,270,'255,129,37',diamond*.86);
  bloom(g,ax,ay,102,'255,220,142',diamond*1.65);
  bloom(g,ax,ay,40,'255,255,243',diamond*2.1);
  bloom(g,ax,ay,285,'255,242,197',diamond,.023,.04);
  bloom(g,ax,ay,123,'255,226,163',diamond,.038,1.61);
  bloom(g,ax,ay,15,'255,255,255',diamond*2.2);
  g.restore();
}
