// Port of Bingo & Vibe Motion’s AeProjectReferenceShots.tsx, MIT (see LICENSE.vibe-motion).
// Frame-independent 2D canvas, normalized timing, measured text and responsive layouts.
const {glassDashboard,organicGradient,kineticType,websiteShowcase} = (()=>{
  const limit=x=>Math.max(0,Math.min(1,x));
  const smooth=x=>{x=limit(x);return x*x*(3-2*x)};
  const ease=x=>1-(1-limit(x))**4;
  function scene(draw){
    return ({g,width,height,progress,props,pulse,brand})=>{
      const scale=Math.min(width,height)/1000;
      g.save();g.scale(scale,scale);
      draw(g,width/scale,height/scale,limit(progress),props,limit(Number(pulse)||0),presetTheme(brand));
      g.restore();
    }
  }
  function box(g,x,y,w,h,r,fill,line){
    g.beginPath();g.roundRect(x,y,w,h,r);
    if(fill){g.fillStyle=fill;g.fill()}
    if(line){g.lineWidth=1.7;g.strokeStyle=line;g.stroke()}
  }
  function ramp(g,x,y,a,b,colors){
    const grad=g.createLinearGradient(x,y,a,b);
    colors.forEach((c,i)=>grad.addColorStop(i/(colors.length-1),c));
    return grad;
  }
  function glow(g,x,y,rx,ry,color,opacity=1){
    g.save();g.translate(x,y);g.scale(rx,ry);
    const b=g.createRadialGradient(0,0,0,0,0,1);
    b.addColorStop(0,color);b.addColorStop(1,color+'00');
    g.globalAlpha*=opacity;g.fillStyle=b;g.fillRect(-1,-1,2,2);g.restore();
  }
  function ribbon(g,w,h,t,phase,color,beat,pale){
    const theta=t*7.5+phase;
    g.save();g.translate(w*.5,h*(.32+phase*.155+.05*Math.sin(theta)));
    g.rotate(-.16+.08*Math.cos(theta));g.globalCompositeOperation=pale?'multiply':'screen';
    g.scale(w/1800,1);
    const y=95+29*Math.sin(theta*.83)+beat*15;
    for(let i=0;i<2;i++){
      const a=72+i*120;
      g.lineWidth=2*a;g.strokeStyle=ramp(g,0,-y-a,0,-y+a,[color+'00',color+(i?'17':'68'),color+'00']);
      g.beginPath();g.ellipse(0,0,1450,y,0,Math.PI,Math.PI*2);g.stroke();
    }
    glow(g,Math.sin(theta)*880,-y,680,145,color,.36);g.restore();
  }
  const glassDashboard=scene((g,w,h,t,p,beat,theme)=>{
    const {c,bg,pale,blend:mix,ink,label}=theme;
    const card=c?mix(bg,c.primary,.07):'#141324';
    const white=c?ink(c.foreground,card):theme.text;
    const sub=c?ink(c.muted,card):theme.subtle;
    const portrait=h>w*1.16, accent=p.accent;
    if(!p.transparent){
      g.fillStyle=bg||'#060611';g.fillRect(0,0,w,h);
      ribbon(g,w,h,t,0,accent,beat,pale);
      ribbon(g,w,h,t,2.1,c?.secondary||'#286fff',beat,pale);
    }
    const enter=ease(.11+t/.27);
    const cw=Math.min(w*(w>1450?.77:.9),1940),ch=Math.min(h*(portrait?.77:.80),1480);
    const side=cw*.068,body=cw-side*2;
    const zoom=.895+.105*enter;
    g.translate(w*.5,h*.5+55*(1-enter));g.scale(zoom,zoom);g.translate(-cw*.5,-ch*.5);
    g.globalAlpha=enter;
    g.save();g.shadowBlur=70*w/1700;g.shadowColor=accent+'61';
    const glaze=c?[mix(bg,c.primary,.1)+'f4',card+'f0',mix(bg,accent,.1)+'f7']:
      ['#363343ea','#141324ed','#211f39ee'];
    box(g,0,0,cw,ch,47,ramp(g,0,0,cw,ch,glaze),c?white+'58':'#eae7ff6d');g.restore();
    g.save();g.clip();
    glow(g,cw*(.2+.6*t),ch*.52,1.05*cw,125,accent,.16+.12*beat);
    glow(g,cw*.25,0,cw*.6,180,'#ffffff',.06);g.restore();
    const a=side, headerW=body*(portrait?1:.64);
    if(p.metric) {
      const heading=p.aggregation==='latest' ? p.title+' · '+p.items.at(-1).name : p.title;
      label(g,heading,a,ch*(portrait?.106:.124),portrait?53:39,headerW,sub,'left',500,false);
    } else {
      label(g,p.title,a,ch*(portrait?.166:.19),portrait?90:74,headerW,white,'left',680);
    }
    label(g,p.metric,a,ch*(portrait?.214:.263),portrait?130:111,headerW,white,'left',680);
    const high=Math.max(...p.items.map(v=>v.value)),pop=smooth((t-.59)/.17);
    const ix=p.winners;
    if(ix.length){
      const name=ix.map(i=>p.items[i].name).join(' / '),value=p.items[ix[0]].raw+p.unit;
      const valueInk=ink(p.highlight,card);
      g.save();g.globalAlpha*=pop;g.translate(0,9*(1-pop));
      if(portrait){
        label(g,p.peakLabel,side,ch*.336,32,body*.24,sub,'left',480);
        label(g,name+'   '+value,cw-side,ch*.336,40,body*.73,valueInk,'right');
      }else{
        label(g,p.peakLabel,cw-side,ch*.132,29,body*.32,sub,'right',480);
        label(g,name+'   '+value,cw-side,ch*.239,47,body*.32,valueInk,'right');
      }
      g.restore();
    }
    const count=p.items.length,baseline=ch*(portrait?.876:.854);
    const barH=ch*(portrait?.40:.357),distance=body/count;
    for(let j=0;j<=4;j++){
      g.fillStyle=white+(j?'29':'8a');
      g.fillRect(side,baseline-j*barH/4,body,j?1.5:2);
    }
    p.items.forEach(({name,value,raw},i)=>{
      const growth=smooth((t-.125-.183*i/Math.max(1,count-1))/.34);
      const height=high?(value/high)*growth*barH:0;
      const x=side+distance*(i+.5),y=baseline-height;
      const fill=mix(mix('#ffffff',accent,.61),p.highlight,ix.includes(i)?pop:0);
      const barW=Math.min(distance*.70,255);
      if(height){
        g.save();g.shadowBlur=12+(ix.includes(i)?12*pop+14*beat:0);g.shadowColor=fill+'71';
        box(g,x-barW*.5,y,barW,height,[13,13,0,0],ramp(g,0,y,0,baseline,[pale?mix(fill,card,.14):'#fafbff',fill,mix(accent,c?.primary||'#2b2c64',.23)]));g.restore();
      }
      label(g,name,x,baseline+(portrait?63:47),portrait?42:32,distance*.90,sub,'center',500);
      g.save();g.globalAlpha*=growth;
      label(g,raw+p.unit,x,y-(portrait?46:34),portrait?49:38,distance*.94,white,'center',670);g.restore();
    });
  });
  const organicGradient=scene((g,w,h,t,p,beat,theme)=>{
    const {c,bg,label,text:white,pale}=theme;
    if(!p.transparent){g.fillStyle=bg||'#070919';g.fillRect(0,0,w,h)}
    const threshold=ease(t/.25+.2);
    g.save();g.globalCompositeOperation=pale?'multiply':'screen';
    [[.32,.43,.5],[.66,.38,.44],[.55,.7,.38]].forEach(([x,y,r],i)=>{
      g.save();g.translate(w*(x+.135*Math.sin(7*t+i*2)),h*(y+.19*Math.cos(6*t+i*2)));
      g.rotate(3.4*t+i*2);
      const size=Math.sqrt(w*h)*r*(1+.18*Math.sin(8*t+i)+beat*.075);
      glow(g,0,0,size*1.26,size*.86,p.colors[i],threshold*.92);
      g.restore();
    });g.restore();
    if(!p.transparent){
      glow(g,w/2,h*.49,w*.73,h*.53,bg||'#020315',.82);
      box(g,53,53,w-106,h-106,40,null,white+'47');
    }
    g.translate(w*.5,h*.5+42*(1-threshold));
    g.globalAlpha=threshold;g.shadowColor=c?bg+'98':'#00073a76';g.shadowBlur=22;
    label(g,p.title,0,p.subtitle?-47:0,Math.min(190,w*.145),w*.805,white,'center',720);
    label(g,p.subtitle,0,97,44,w*.77,c?white:'#f0f3ff','center',510);
  });
  const kineticType=scene((g,w,h,t,p,beat,theme)=>{
    const {c,bg,label,font,ink,text:white,subtle:sub}=theme;
    const n=p.phrases.length,index=Math.min(Math.floor(t*n),n-1),local=t*n-index;
    const enter=ease(local/.37+(index===0?.15:0));
    const leave=index===n-1?0:smooth((local-.8)/.20);
    if(!p.transparent){
      g.fillStyle=bg||'#080519';g.fillRect(0,0,w,h);
      glow(g,w*(.63+.23*Math.sin(t*6)),h*1.07,w*.63,h*.67,p.accent,.85);
      glow(g,w*.06,h*.1,640+beat*70,h*.62,c?.secondary||'#6245fb',c ? .38 : .6);
      for(const r of [.18,.28,.38]){
        g.beginPath();g.arc(0,h*.5,w*r,0,Math.PI*2);g.strokeStyle=white+'33';g.lineWidth=1.2;g.stroke();
      }
    }
    const parts=Array.from(new Intl.Segmenter().segment(p.phrases[index]),s=>s.segment);
    const split=Math.max(1,Math.floor(parts.length*.52));
    const a=parts.slice(0,split).join(''), b=parts.slice(split).join('');
    const size=Math.min(244,w*.194)*(1+.024*beat);
    font(g,size,760);
    const scale=Math.min(1,w*.79/(g.measureText(a).width+g.measureText(b).width));
    font(g,size*scale,760);
    const dx=g.measureText(a).width;
    g.save();g.globalAlpha=(.18+.82*enter)*(1-leave);
    g.translate(w*.104,h*.472-55*leave);g.textBaseline='middle';
    g.fillStyle=white;g.fillText(a,-108*(1-enter),0);
    g.fillStyle=ink(p.accent,bg||'#080519');g.fillText(b,dx+108*(1-enter),0);g.restore();
    label(g,p.kicker,w*.105,h*.727,37,w*.79,sub,'left',530);
    const gap=Math.min(45,432/n);
    for(let i=0;i<n;i++)box(g,w*.105+i*gap,h*.786,gap-8,7,3,i<=index?p.accent:white+'35');
  });
  // Project the browser surface with perspective on a transparent canvas layer.
  const websiteShowcase=scene((g,w,h,t,p,beat,theme)=>{
    const {c,bg,blend,ink,label}=theme;
    const panel=c?blend(bg,c.primary,.065):'#141421';
    const white=c?ink(c.foreground,panel):theme.text;
    const portrait=h>w*1.15,enter=ease(.08+t/.25),zoom=smooth((t-.19)/.69);
    const accent=p.accent;
    if(!p.transparent){
      g.fillStyle=bg||'#0b0c16';g.fillRect(0,0,w,h);
      glow(g,w*.62,h*.5,w*.64,h*.61,accent,.46);
    }
    const cw=Math.min(w*.76,1840),ch=Math.min(h*.73,1460);
    let plate=document.getElementById('page');
    if(!plate){
      plate=document.createElement('canvas');plate.id='page';
      document.body.appendChild(plate);
    }
    const ratio=Math.min(g.canvas.width,g.canvas.height)/1000;
    plate.width=Math.ceil(cw*ratio);plate.height=Math.ceil(ch*ratio);
    const ctx=plate.getContext('2d');ctx.scale(plate.width/cw,plate.height/ch);
    box(ctx,0,0,cw,ch,38,panel,white+'73');ctx.clip();
    for(let i=0;i<3;i++)box(ctx,40+27*i,42,14,14,7,i===0?accent:blend(panel,white,.27));
    label(ctx,p.brand,145,48,30,cw-188,white,'left',600);
    ctx.fillStyle=white+'35';ctx.fillRect(0,96,cw,2);
    const left=cw*.07, room=cw*.86;
    label(ctx,p.headline,left,ch*.31,portrait?82:92,room,white,'left',700);
    const active=Math.min(p.features.length-1,Math.floor(zoom*p.features.length));
    const step=room/p.features.length;
    p.features.forEach((v,i)=>{
      const current=active===i;
      label(ctx,v,left+step*(i+.5),ch*.495,portrait?38:33,step*.90,current?white:c?ink(c.muted,panel):'#9c9ab8','center',current?680:480);
      box(ctx,left+step*i+3,ch*.495+39,step-6,5,2,current?accent:blend(panel,white,.14));
    });
    ctx.save();box(ctx,left,ch*.617,room,ch*.296,18,c?blend(panel,c.secondary,.16):'#20213a');ctx.clip();
    const hh=ch*.296;
    ctx.translate(left,ch*.617);
    glow(ctx,room*(.26+zoom*.5),hh*.7,room*.44,hh*1.35,accent,.93);
    for(let j=0;j<34;j++){
      ctx.beginPath();ctx.strokeStyle=j===16?white:white+'74';ctx.lineWidth=j===16?2.9:1.1;
      for(let l=0;l<=175;l++){
        const x=l/175,y=.51+Math.sin(x*6.28-zoom*4+j*.048)*(1+beat*.2)*.28+.010*(j-16);
        ctx.lineTo(room*x,hh*y);
      }
      ctx.stroke();
    }
    ctx.restore();
    // Reproject the crisp plate as one surface. Its perspective scales with the frame.
    const z=(.76+.24*enter)*(1+zoom*.084);
    Object.assign(plate.style,{
      position:'absolute',left:'50%',top:'50%',
      transform:'translate(-50%,-50%) perspective('+ratio*2250+'px) '+
                'rotateX('+(24-21*enter)+'deg) rotateY('+(-12+21*zoom)+'deg) '+
                'rotateZ('+(-2+3.5*zoom)+'deg) scale('+z+')'
    });
  });
  return {glassDashboard,organicGradient,kineticType,websiteShowcase};
})();
