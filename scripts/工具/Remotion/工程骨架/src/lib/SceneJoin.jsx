import {AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

// 16:9 整幅画印在积木正面和折页上，切点前后各占用一半，实录时间线不重排。
const W=1920, H=1080;
const ease=x=>{const t=Math.min(1,Math.max(0,x));return t*t*(3-2*t)};
const surface=(left,top,width,height,background)=>({position:'absolute',left,top,width,height,background});
function Face({url,x=0,y=0}){
  return <Img src={url} style={{...surface(-x,-y,W,H),objectFit:'cover',imageRendering:'pixelated'}}/>;
}

function BlockWave({url,progress,going}){
  const blocks=[];
  const s=120;
  for(let j=0;j<9;++j)for(let i=0;i<16;++i){
    const delay=.4*(i/15)+.16*j/8+.04*Math.sin(i*7+j*3);
    const v=ease((progress-(going ? .6-delay : delay))/.4);
    if(v<=0)continue;
    const x=i*s,y=j*s;
    const direction=going?-1:1;
    const slab=(1-v)*direction;
    const c=(i+j)%7===0?'#ffc341':(i+2*j)%5===0?'#76dabc':'#108777';
    blocks.push(<div key={j*16+i} style={{
      ...surface(x,y,s+0.75,s+0.75,'#12524d'),
      transformStyle:'preserve-3d',transformOrigin:'50% 50% -60px',
      transform:'perspective(620px) translateY('+(slab*42)+'px) scale('+v+') rotateY('+(90*slab)+'deg) rotateX('+(-11*slab)+'deg)',
    }}>
      <div style={{...surface(0,0,s,s,c),transform:'translateZ(-60px) translateX('+(-direction*60)+'px) rotateY(90deg)',boxShadow:'inset 0 0 0 4px #1437423f'}}/>
      <div style={{...surface(0,0,s,s,'#a2f2cc'),transform:'translateZ(-60px) translateY('+(direction*60)+'px) rotateX(90deg)'}}/>
      <AbsoluteFill style={{overflow:'hidden'}}><Face url={url} x={x} y={y}/>
        <AbsoluteFill style={{background:'#082f40',opacity:(1-v)*.52}}/>
      </AbsoluteFill>
    </div>);
  }
  return blocks;
}

function Leaf({url,progress,going}){
  // 折扇式纸页，每条围绕自身竖轴旋转，完全展平后保留原图色彩。
  const s=60;
  return Array.from({length:32},(_,i)=>{
    const x=i*s;
    const wave=going?1-i/31:i/31;
    const v=ease((progress-wave*.51)/.49);
    if(v<=0)return null;
    const tilt=(1-v)*(going?-1:1);
    const front=tilt*(i%2===0?1:-1);
    return <div key={i} style={{
      ...surface(x,-1,s+.8,H+2,'#ffebaf'),transformStyle:'preserve-3d',
      transform:'perspective(900px) translateX('+(-52*tilt)+'px) rotateY('+(front*89.8)+'deg)',
      opacity:Math.min(1,v*5),
    }}>
      <div style={{...surface(0,0,4,H+2,'#deac62'),transform:'translateZ(-2px) rotateY(90deg)'}}/>
      <AbsoluteFill style={{overflow:'hidden'}}><Face url={url} x={x} y={-1}/>
        <AbsoluteFill style={{background:front>0?'#fff4cb':'#33182b',opacity:Math.abs(front)*.72}}/>
      </AbsoluteFill>
    </div>;
  });
}

export function SceneJoin({at,kind,src,hold=1.08}) {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const offset=frame-Math.round(at*fps), half=Math.round(hold*fps/2);
  // 24 fps 时每侧展开 13 帧。调整帧率时保留原来的动作时长。
  const frames = Math.max(1, Math.round(fps * 13 / 24));
  const progress = 1 - (Math.abs(offset) - half) / frames;
  if(progress<=0)return null;
  if (!src) throw new Error('场景转场需要指定 public 下的整幅插画');
  if (width * H !== height * W) throw new Error('场景转场当前使用 16:9 横屏构图');
  const Effect = {cube: BlockWave, page: Leaf}[kind];
  if (!Effect) throw new Error('场景转场请用 cube 或 page');
  const url = staticFile(src);
  return <AbsoluteFill style={{overflow:'hidden'}}>
    <div style={{...surface(0,0,W,H), transformOrigin:'top left', transform:'scale('+(width/W)+')'}}>
      {progress >= 1 ? <Face url={url}/> : <Effect url={url} progress={progress} going={offset>0}/>}
    </div>
  </AbsoluteFill>;
}
