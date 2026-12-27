// Adapted from Bingo and Vibe Motion contributors (2026), MIT.
// The full permission notice travels with this library in LICENSE.vibe-motion.
import React from 'react'
import {AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig} from 'remotion'

const ink = '#131620'
const paper = '#f7f4ea'
const muted = '#abb0bc'
const clamp = {extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const}
const ease = Easing.bezier(0.16,1,0.3,1)
const smooth = Easing.bezier(0.65,0,0.35,1)
const p = (x,a=0,b=1,curve=ease) => interpolate(x,[a,b],[0,1],{...clamp,easing:curve})
const lift = (u,dy=50) => ({opacity:u,translate:'0 '+(1-u)*dy+'px'})
const center = {display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center'} as const
const fit = (s,n,w) => Math.min(n, w/Math.max(.5,Array.from(s).reduce((t,c)=>t+(/^[\x20-\x7E]$/.test(c)? .65:1.05),0)))
const text = (s,n,w) => ({fontSize:fit(s,n,w),fontWeight:780,lineHeight:1.25,whiteSpace:'pre'} as const)
const contrast = (c) => {
  const [r,g,b]=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16))
  return r*.3+g*.59+b*.11>148 ? ink : '#fff'
}
const Stage = ({children,dark=true,transparent,tone,accent,w,h}) => (
  <AbsoluteFill style={{background:transparent?'transparent':tone??(dark?ink:paper),color:dark?paper:ink,
      fontFamily:'-apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans CJK SC",sans-serif',overflow:'hidden'}}>
    <div style={{position:'absolute',left:'50%',top:'50%',width:w,height:h,transform:'translate(-50%,-50%) scale(var(--rex-scale))',
        transformOrigin:'center',...center}}>{children}</div>
  </AbsoluteFill>
)
function Frame({ctx,children,accent,transparent,dark=true,tone}) {
 const {width,height,durationInFrames,fps}=useVideoConfig()
 const f=useCurrentFrame(), frame=f/Math.max(1,durationInFrames-1)*100
 const scale=Math.min(width,height)/1000
 const w=width/scale,h=height/scale
 return <AbsoluteFill style={{'--rex-scale':String(scale)} as React.CSSProperties}>
   <Stage {...{w,h,accent,transparent,dark,tone}}>
    {children({w,h,accent,tall:h>w*1.08,t:frame,sec:f/fps,beat:ctx.pulse||0})}
   </Stage>
 </AbsoluteFill>
}
