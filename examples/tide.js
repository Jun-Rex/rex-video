// 栖潮 · 从房间向海看。所有层都用同一个钟，离线绘制。
let paper
function render({g,width:w,height:h,time,duration,brand}){
 const t=duration===7?time:time*7/duration
 if(!brand?.colors)throw new Error("Use --brand examples/tide.json or supply your own identity")
 const {sin,cos,PI,pow,exp,abs,min,max,floor}=Math
 const c=brand.colors,tall=h>w,s=min(w,h)/720
 const clamp=x=>max(0,min(1,x)), mix=(a,b,q)=>a+(b-a)*q
 function ease(a,b,t){let u=clamp((t-a)/(b-a));return u*u*(3-2*u)}
 let seed=1133
 function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 function grad(x,y,X,Y,stops){let z=g.createLinearGradient(x,y,X,Y);for(let [p,k] of stops)z.addColorStop(p,k);return z}
 function rect(x,y,W,H,col,a=1){g.globalAlpha=a;g.fillStyle=col;g.fillRect(x,y,W,H);g.globalAlpha=1}
 function shape(col,a=1){g.globalAlpha=a;g.fillStyle=col;g.fill();g.globalAlpha=1}
 function line(col,width,a=1){g.globalAlpha=a;g.strokeStyle=col;g.lineWidth=width;g.stroke();g.globalAlpha=1}
 function oval(x,y,rx,ry,col,a=1){g.beginPath();g.ellipse(x,y,rx,ry,0,0,2*PI);shape(col,a)}
 function halo(x,y,r,k,a){let z=g.createRadialGradient(x,y,0,x,y,r);z.addColorStop(0,k);z.addColorStop(1,k+'00');rect(x-r,y-r,r*2,r*2,z,a)}
 let airy=ease(.16,4.95,t),lift=ease(.1,6.9,t)
 const hor=h*((tall?.574:.542)+.018*lift),sx=w*(tall?.718:.7),sy=hor-(tall?115:102)*s
 rect(0,0,w,hor+1,grad(0,0,0,hor,[[0,'#74b4b8'],[.48,'#c3dbce'],[.89,c.background],[1,'#ffd9aa']]))
 halo(sx,sy,s*330,'#ffe3ac',.82);halo(sx,sy,s*125,'#fff5c6',.85)
 oval(sx,sy,s*37,s*37,'#fff9d9')
 for(let i=0;i<28;i++){
  let x=w*rnd()+t*2,y=hor*(.35+.55*rnd()),r=s*(15+100*rnd())
  oval(x,y,r,s*(.35+rnd()**2*3),'#fffde5',.14*rnd())
 }
 // Layers of hazy capes.
 function ridge(x,len,ht,base,k,phase,q){
  g.beginPath();g.moveTo(x,base+1)
  for(let j=0;j<=440;j++){
   let u=j/440
   let y=(1-ease(.66,1,u))*(.82-.54*u+.12*sin(11*u+phase)+.06*sin(24*u)+.012*cos(91*u+phase)+.008*sin(181*u)+.004*cos(373*u))
   g.lineTo(x+len*u,base-ht*y)
  }
  g.lineTo(x+len,base+1);g.closePath();shape(k,q)
 }
 ridge(0,.596*w,102*s,hor,'#789f9c',t*.012,.47)
 ridge(w,-.248*w,64*s,hor,'#6b9795',3,.45)
 ridge(0,.423*w,81*s,hor,'#508582',1,.64)
 // Wide glint on a wind-ruffled sea, long strokes near the viewer.
 rect(0,hor,w,h-hor,grad(0,hor,0,h,[[0,'#8ab7ac'],[.2,'#58a7a4'],[.54,c.primary],[1,c.secondary]]))
 let z=grad(sx-w*.29,0,sx+w*.29,0,[[0,'#fff0c200'],[.5,'#fff0c2'],[1,'#fff0c200']])
 rect(0,hor,w,h-hor,z,.18)
 for(let i=0;i<3700;i++){
  let p=rnd()**1.6,x=rnd()*w,phase=rnd()*6.28,omega=1.3+1.8*rnd(),wave=sin(t*omega+phase+sin(x*.03+t)),y=hor+1+p*(h-hor)+p*wave*s*2.5,
  r=(1+(1+cos(phase+t))*rnd()*33)*s*(.15+1.5*p),k=(.35+3*p*rnd())*s,b=rnd()
  oval(x+p*s*t*2,y,r,k,b>.52?'#bce4d4':'#104c58',(.024+.101*rnd())*(.7+.3*wave))
 }
 for(let i=0;i<680;i++){
  let p=rnd()**1.7,x=sx+(rnd()+rnd()+rnd()-1.5)*s*(49+206*p),ph=rnd()*6.28,
  pulse=sin(t*(1.2+rnd()*1.7)+ph),y=hor+1+(h-hor)*p+2*s*p*pulse,light=clamp(.59+.67*pulse-p*.66)
  oval(x,y,s*(.75+6*rnd()*(1+p))*light,s*(.48+1.9*p*rnd()),'#fff3c4',light*(.36+.6*rnd()))
 }
 // A single small boat, behind the window.
 g.save();g.translate(w*(.515-.014*t),hor+s*(tall?71:52)+s*1.1*sin(t*2.3));g.rotate(.028*sin(t*2.7))
 g.beginPath();g.moveTo(-24*s,-4*s);g.lineTo(24*s,-4*s);g.lineTo(17*s,0);g.lineTo(-16*s,0);g.closePath();shape('#8b6141')
 rect(-1*s,-58*s,1*s,55*s,c.foreground)
 g.beginPath();g.moveTo(-3*s,-55*s);g.quadraticCurveTo(-12*s,-25*s,-21*s,-8*s);g.lineTo(-3*s,-8*s);g.closePath();shape('#fff8dc')
 g.beginPath();g.moveTo(1*s,-48*s);g.quadraticCurveTo(15*s,-29*s,17*s,-8*s);g.lineTo(1*s,-8*s);g.closePath();shape('#efd399')
 g.restore()
 for(let i=0;i<18;i++){
  let x=w*(.515-.014*t)+s*(rnd()-.5)*28,y=hor+s*((tall?73:54)+i*1.7)
  oval(x,y,(2+sin(i+t*2))*s*3,s*.68,'#ffe8bf',.1+.14*rnd())
 }
 // Backlit linen. Fold positions vary down the hanging cloth. The window light crosses diagonally.
 function curtain(right){
  const movement=right?ease(.6,4.8,t):airy
  g.save();if(right){g.translate(w,0);g.scale(-1,1)}
  let edge=w*mix(right?(tall?.16:.238):.537,right?.042:(tall?.11:.16),movement)
  let sway=(u)=>s*(21*sin(u*4.19-1.5*t+(right?2:0))+9*cos(u*8-1.1*t)+29*sin(u*3.1+.45))*u
  function at(u,k){return edge+sway(u)+k*s*.93+s*min(1,-k/90)*(18*sin(5*u+t+k*.021)+5*cos(10*u-t))}
  function strip(k,d){
   g.beginPath()
   for(let j=0;j<=36;j++){let u=j/36;g.lineTo(at(u,k),h*u)}
   for(let j=36;j>=0;j--){let u=j/36;g.lineTo(at(u,d),h*u)}
   g.closePath()
  }
  strip(0,-2*w/s);g.clip()
  rect(0,0,w,h,'#f9e7c6',.68)
  for(let i=0;i<ceilx;i++){
   let a=-i*1.68,f=sin(-a*.065+.23*sin(a*.16)+.16*sin(t*1.6+a*.045))+.28*sin(a*.13+1.5)
   strip(a,a-2.8)
   shape(f>0?'#fff8df':'#755d4d',.065+(.13+.12*min(1,-a*.003))*abs(f))
  }
  let pos=mix(-.58,1.09,ease(-.3,4.4,t))*h,spread=h*.48
  const b=grad(right?w:0,pos,(right?w:0)+spread*(right?-.31:.31),pos+spread,[[0,'#153a4b44'],[.075,'#233e3e36'],[.095,'#ffdf9382'],[.37,'#fff9db85'],[.52,'#fff2cc73'],[.542,'#0734391d'],[.59,'#07343925'],[.615,'#ffedbc7a'],[.935,'#ffe8b46b'],[.98,'#10465438'],[1,'#193e473e']])
  rect(0,0,w,h,b)
  strip(-2,-7);shape('#fffad9',.41)
  strip(-11,-12);shape('#765234',.3)
  g.restore()
 }
 const ceilx=Math.ceil(w*.67/s/1.68)
 curtain(true);curtain(false)
 // Sun on the sill and an earthenware vase with bent autumn stems.
 const sill=h*mix(tall?.802:.829,tall?.902:.914,lift)
 rect(0,sill,w,h-sill,grad(0,sill,w,sill,[[0,'#aa8669'],[.27,c.background],[.77,'#ffe7ba'],[1,'#ccab86']]))
 rect(0,sill,w,1.4*s,'#fff3ce')
 rect(0,sill+.049*h,w,.4*h,grad(0,sill+.05*h,w,sill+.05*h,[[0,'#574739'],[.47,'#be9062'],[1,'#a98259']]))
 g.save()
 let vx=w*mix(tall?.238:.278,tall?.16:.139,lift)
 g.translate(vx,sill+.027*h);g.scale(s,s)
 oval(-100,-2,143,9,'#54372b',.39);oval(-9,-3,58,8,'#57372d',.6)
 for(let i=0;i<8;i++){
  const x=(i-3)*30+9*sin(i*16)+sin(t*1.5+i*.43)*10,y=-201-rnd()*138
  const X=u=>x*(.22*u+.78*u*u),Y=u=>-92+(y+92)*u
  g.beginPath();g.moveTo(0,-92);for(let m=0;m<=50;m++)g.lineTo(X(m/50),Y(m/50))
  line('#88562d',1.15,.89)
  for(let m=0;m<90;m++){
   let u=.71+.29*rnd(),v=.06+rnd()*.13,d=(rnd()-.5)*(4+36*(1.1-u))
   g.beginPath();g.moveTo(X(u-v),Y(u-v));g.quadraticCurveTo(X(u-v/3)+d,Y(u-v/3),X(u)+d*1.48,Y(u)+rnd()*3)
   line(m%3?'#bf823f':'#f8d88e',.42+.9*rnd(),.35+.55*rnd())
  }
 }
 g.beginPath();g.moveTo(-16,-113);g.lineTo(-17,-91);g.bezierCurveTo(-17,-74,-52,-79,-49,-41);g.quadraticCurveTo(-49,-15,-34,-3);g.quadraticCurveTo(0,3,34,-3);g.quadraticCurveTo(49,-15,49,-41);g.bezierCurveTo(52,-79,17,-74,17,-91);g.lineTo(16,-113);g.closePath()
 shape(grad(-49,0,49,0,[[0,'#915736'],[.23,'#81412d'],[.6,'#b4603c'],[.9,'#e6a05d'],[1,'#ffcd78']]))
 oval(0,-113,16.7,2.2,'#713c2d');rect(-16.5,-112,33,1.2,'#e3ae65',.87)
 g.restore()
 if(!paper){
  let tile=document.createElement('canvas');tile.width=tile.height=311
  let p=tile.getContext('2d'),im=p.createImageData(311,311)
  for(let j=0;j<im.data.length;j+=4){let v=rnd()<.5?0:255;im.data[j]=im.data[j+1]=im.data[j+2]=v;im.data[j+3]=rnd()*15}
  p.putImageData(im,0,0);paper=g.createPattern(tile,'repeat')
 }
 rect(0,0,w,h,paper)
 // First character settles a breath before the second. No subtitle, no bounce.
 const name=[...brand.name]
 const size=min((tall?114:103)*s,w*.8/max(1,(name.length-1)*1.371+1))
 g.textAlign="center";g.textBaseline="middle";g.font='500 '+size+'px '+brand.fonts.heading;g.fillStyle=c.foreground
 ;name.forEach((ch,i)=>{
   let p=clamp((t-4.25-i*min(.23,1/max(1,name.length-1)))/1.27)
   g.globalAlpha=ease(.03,.76,p)
   g.fillText(ch,w*.5+(i-(name.length-1)*.5)*size*1.371,h*(tall?.32:.286)-size*.88*(1-p)**3)
 })
 g.globalAlpha=1
}
