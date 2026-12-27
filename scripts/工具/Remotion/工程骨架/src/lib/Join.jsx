import {AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {SceneJoin} from './SceneJoin';

// MiniMax M4 两种过场，叠在既有切点两侧。纹样在块面和纸条的局部坐标中裁切。
const ease = (x, a, b) => {
  const v = Math.min(1, Math.max(0, (x-a)/(b-a)));
  return v*v*(3-2*v);
};
const rect = (left, top, width, height, background) => ({
  position:'absolute', left, top, width, height, background,
});
const Pattern = ({src, size, x, y}) => {
  if (!src || Math.abs(x) > size/2+122 || Math.abs(y) > size/2+122) return null;
  return <Img src={staticFile(src)} style={{
    ...rect(x-size/2, y-size/2, size, size), objectFit:'contain', maxWidth:'none',
  }}/>;
};

function Cubes({f, reverse, accent='#f8bc45', src, size, y}) {
  const blocks = [];
  const s = 120;
  for (let i=0; i<16; i++) for (let j=0; j<9; j++) {
    const x = reverse ? 15-i : i;
    const delay = x*.26 + j*.32 + Math.sin(i*13+j*57)*.57;
    const v = f<0 ? ease(f,-13+delay,-8+delay) : 1-ease(f,delay-.8,delay+5.1);
    if (v<=.001) continue;
    const color = (i+j)%7===0 ? accent : (i+2*j)%5===0 ? '#9ee3cf' : (i+j)%3===0 ? '#19675f' : '#0d8172';
    const move = 'perspective(570px) translateY('+((1-v)*(f<0?57:-65))+'px) rotateY('+
      (f<0?1:-1)*(1-v)*87+'deg) scale('+(v*1.025)+')';
    blocks.push(<div key={j*16+i} style={{
      ...rect(i*s,j*s,s+2,s+2,color), transform:move, transformStyle:'preserve-3d',
      boxShadow:'inset 0 4px 0 #fff4,inset 0 -6px 0 #07362b44',
    }}>
      <div style={{...rect(0,0,s,s,'#164941'),transform:'translateZ(-60px) translateX('+((f<0?-1:1)*60)+'px) rotateY(90deg)'}}/>
      <div style={{...rect(0,0,s,s,'#bfe8c6'),transform:'translateZ(-60px) translateY(-60px) rotateX(90deg)'}}/>
      {src && <AbsoluteFill style={{overflow:'hidden'}}>
        <Pattern src={src} size={size} x={960-i*s} y={540+y-j*s}/>
      </AbsoluteFill>}
    </div>);
  }
  return blocks;
}

function Page({f, src, size, y}) {
  const t = ease(f/(f<0?11:12),-1,1);
  const wave = Math.sin(t*Math.PI);
  // 图案随纸面弯曲。居中时相邻条带截取同一张画的连续部分。
  const zoom = 1.65*wave;
  if (zoom<.001) return null;
  return Array.from({length:36}, (_, i) => {
    const m = i/35, d = 2*m-1, offset = (m-.5)*2090;
    const x = (t-.5)*2820+960+offset;
    const rotation = -(d*16+10)*wave*(src ? 1-wave : 1);
    const brightness = .75+.25*Math.max(.05,1-d*d*.85)+.14*Math.sin(t*Math.PI+5*m);
    return <div key={i} style={{
      ...rect(x,-260,66,1650,'#fff4ce'), overflow:'hidden',
      backgroundImage:'repeating-linear-gradient(0deg,#c1c8a44a 0 3px,transparent 3px 68px)',
      transform:'translate(-50%,0) skewY('+rotation+'deg) scaleX('+zoom+')',
      filter:'brightness('+brightness+')', opacity:ease(f,-11,-6)*(1-ease(f,7,12)),
    }}>
      {src && Math.abs(offset)<size/2+64 && <div style={{
        ...rect(33,800+y,0,0), transformOrigin:'0 0', transform:'scaleX('+(1/1.65)+')',
      }}><Pattern src={src} size={size} x={-offset} y={0}/></div>}
    </div>;
  });
}

// 拼齐时从主角两侧弹出的强调线，跟随接触时机，不延长时间线。
function Impact({time, hold, page, size}) {
  const t = time+hold/2;
  if (t<-.08 || time>hold/2+.09) return null;
  const leave = ease(time,hold/2-.04,hold/2+.09);
  const pulse = ease(t,-.08,.07) - .12*ease(t,.07,.17);
  const radius = size*.42;
  return <svg viewBox="0 0 1920 1080" style={{position:'absolute',inset:0}}>
    {[-1,1].map(side=><g key={side} transform={'translate(960 540) scale('+side+' 1)'}>
      {[-30,-5,18].map((a,i)=>{
        const u = ease(t,-.08+i*.014,.075+i*.012);
        const r = radius + 58*pulse + 65*leave;
        const k = u*(1-leave);
        const len = [202,290,166][i];
        const color = page ? ['#0d8172','#ffad24','#ec553d'][i] : ['#fddb49','#fffdf2','#ffce28'][i];
        return <g key={a} transform={'rotate('+(a+side*5)+') translate('+r+' 0) scale('+k+')'}>
          {page ? <path d="M0 0 Q70 -9 83 -90 Q92 -9 168 0 Q92 9 83 90 Q70 9 0 0Z"
              fill={color} stroke="#20305a" strokeWidth="8" strokeLinejoin="round"
              transform={'scale('+(len/235)+') rotate('+(12*side)+' 83 0)'}/>
            : <path d={'M0 0 L'+len+' -31 L'+(len-22)+' 30Z'} fill={color}
                    stroke="#152754" strokeWidth="9" strokeLinejoin="round"/>}
        </g>;
      })}
    </g>)}
  </svg>;
}

// size 按 1080 高的设计画布指定。hold 为额外的停留秒数，不增加片长。
function PatternJoin({at, kind, src, hold=src ? .33 : 0, impact=false, size, y=0, ...props}) {
  const frame = useCurrentFrame();
  const {fps,width,height} = useVideoConfig();
  const time = (frame-Math.round(at*fps))/fps;
  const f = Math.sign(time)*Math.max(0,Math.abs(time)-hold/2)*24
            - (kind==='cube' && src ? 1 : 0);
  if (Math.abs(f)>14) return null;
  const Layer = {cube:Cubes, page:Page}[kind];
  if (!Layer) throw new Error('转场类型应为 cube 或 page');
  const scale = Math.max(width/1920,height/1080);
  const edge = size ?? Math.min(1060, width/scale*.96);
  return <AbsoluteFill style={{overflow:'hidden'}}>
    <div style={{...rect((width-1920)/2,(height-1080)/2,1920,1080),transform:'scale('+scale+')'}}>
      <Layer {...props} f={f} src={src} size={edge} y={y}/>
      {src && impact && <Impact time={time} hold={hold} page={kind==='page'} size={edge}/>}
    </div>
  </AbsoluteFill>;
}

// NAS 方块拼图和小剧场都使用 24 fps、000–052 的透明序列，026 对齐切点。
function BlockJoin({at, src}) {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const n = 26 + Math.round((frame - Math.round(at * fps)) * 24 / fps);
  if (n < 0 || n > 52) return null;
  if (!src || width * 9 !== height * 16) throw new Error('方块转场需要透明序列目录和 16:9 画面');
  const png = String(n).padStart(3, '0') + '.png';
  return <AbsoluteFill><Img src={staticFile(src + '/' + png)} style={{width: '100%', height: '100%'}}/></AbsoluteFill>;
}

export function Join({layout = 'pattern', ...props}) {
  if (layout === 'blocks') return <BlockJoin {...props}/>;
  if (layout === 'scene') return <SceneJoin {...props}/>;
  return <PatternJoin {...props}/>;
}
