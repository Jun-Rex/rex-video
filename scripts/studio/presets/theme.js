// Shared by the seven built-in 2D scenes. The driver resolves per-shot
// overrides before rendering. Colours and fonts remain data, not scripts.
const presetTheme = (() => {
  const channels = color => [1,3,5].map(i => parseInt(color.slice(i,i+2),16));
  function blend(a,b,t) {
    const x=channels(a), y=channels(b);
    return '#'+x.map((v,i)=>Math.round(v*(1-t)+y[i]*t).toString(16).padStart(2,'0')).join('');
  }
  function lightness(color) {
    const [r,g,b]=channels(color).map(v=>{
      const x=v/255;
      return x<=.04045 ? x/12.92 : ((x+.055)/1.055)**2.4;
    });
    return .2126*r+.7152*g+.0722*b;
  }
  // Keep the requested colour for graphics. When it doubles as text, adjust
  // just the ink towards an accessible extreme on the nominal surface.
  function ink(color,bg) {
    const y=lightness(bg)+.05;
    const contrast=v=>Math.max(v,y)/Math.min(v,y);
    if(contrast(lightness(color)+.05)>=4.5)return color;
    const end=contrast(.05)>contrast(1.05)?'#000000':'#ffffff';
    for(let i=1;i<16;i++) {
      const sample=blend(color,end,i/16);
      if(contrast(lightness(sample)+.05)>=4.5)return sample;
    }
    return end;
  }
  const fallback='system-ui,"PingFang SC","Noto Sans CJK SC",sans-serif';
  return (brand={})=>{
    const c=brand.colors, fonts=brand.fonts;
    function font(g,size,weight,heading=true) {
      const family=fonts?.[heading?'heading':'body'];
      g.font=weight+' '+size+'px '+(family?family+', ':'')+fallback;
    }
    function label(g,text,x,y,size,max,fill,align='left',weight=600,heading=size>50) {
      if(!text)return;
      font(g,size,weight,heading);
      font(g,size*Math.min(1,max/Math.max(1,g.measureText(text).width)),weight,heading);
      g.textBaseline='middle'; g.textAlign=align; g.fillStyle=fill;
      g.fillText(text,x,y);
    }
    const bg=c?.background;
    return {
      c, bg, blend, font, label, ink,
      text:c?ink(c.foreground,bg):'#f8f9ff',
      subtle:c?ink(c.muted,bg):'#d8d8f0',
      pale:c&&lightness(bg)>.5,
    };
  };
})();
