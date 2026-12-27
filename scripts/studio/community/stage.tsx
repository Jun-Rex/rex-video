// Adapted from Bingo and Vibe Motion contributors (2026), MIT.
// The full permission notice travels with this library in LICENSE.vibe-motion.
import React from 'react'
import {AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig} from 'remotion'

const clamp = {extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const}
const ease = Easing.bezier(0.16,1,0.3,1)
const smooth = Easing.bezier(0.65,0,0.35,1)
const p = (x,a=0,b=1,curve=ease) => interpolate(x,[a,b],[0,1],{...clamp,easing:curve})
const lift = (u,dy=50) => ({opacity:u,translate:'0 '+(1-u)*dy+'px'})
const center = {display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center'} as const
const fit = (s,n,w) => Math.min(n, w/Math.max(.5,Array.from(s).reduce((t,c)=>t+(/^[\x20-\x7E]$/.test(c)? .65:1.05),0)))
const fallback = '-apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans CJK SC",sans-serif'
const measure = document.createElement('canvas').getContext('2d')
function lettering(fonts) {
 const body=fonts?.body||fallback
 const heading=fonts?.heading||body
 // Measure the actual installed family. Wrap long titles before shrinking to a label size.
 const type=(s,n,w,fontFamily,lines=false)=>{
   measure.font='780 100px '+fontFamily
   const em=measure.measureText(s).width/100
   const single=Math.min(n,w/Math.max(.5,em*1.03))
   const wrap=lines && single<Math.min(32,n)
   return {fontFamily,fontSize:wrap?Math.min(32,n):single,fontWeight:780,lineHeight:1.25,
      ...(wrap?{maxWidth:w,whiteSpace:'pre-wrap',overflowWrap:'anywhere',textWrap:'balance'}:{whiteSpace:'pre'})}
 }
 return {body,heading,text:(s,n,w)=>type(s,n,w,body),
   title:(s,n,w)=>type(s,n,w,heading,true),copy:(s,n,w)=>type(s,n,w,body,true)}
}
const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16))
function mix(a,b,k) {
 const other=rgb(b)
 return '#'+rgb(a).map((x,i)=>Math.round(x*(1-k)+other[i]*k).toString(16).padStart(2,'0')).join('')
}
function luminance(c) {
 const [r,g,b]=rgb(c).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
 return .2126*r+.7152*g+.0722*b
}
function ratio(a,b) {
 const x=luminance(a)+.05,y=luminance(b)+.05
 return Math.max(x,y)/Math.min(x,y)
}
function palette(colors,dark,override) {
 const bg=colors?.background||(dark?'#131620':'#f7f4ea')
 const fg=colors?.foreground||(dark?'#f7f4ea':'#131620')
 const ink=dark?bg:fg,paper=dark?fg:bg
 const accent=override||colors?.accent||'#c9f36a'
 const contrast=c=>{
    if(!colors) {
      const [r,g,b]=rgb(c)
      return r*.3+g*.59+b*.11>148 ? ink : '#fff'
    }
    const pick=ratio(fg,c)>ratio(bg,c)?fg:bg
    return ratio(pick,c)>=4.5?pick:ratio('#ffffff',c)>ratio('#000000',c)?'#ffffff':'#000000'
 }
 const surface=colors?mix(bg,fg,.095):null
 const line=colors?mix(bg,fg,.25):null
 const muted=colors?.muted||'#abb0bc'
 // Accent stays exact on fills. Text falls back to brand foreground on low contrast.
 const accentText=colors && ratio(accent,surface)<3?fg:accent
 return {bg,fg,ink,paper,accent,accentText,contrast,surface,line,colors,
   muted:colors&&ratio(muted,surface)<3?fg:muted}
}

function Frame({ctx,children,accent,transparent,dark=true,tone}) {
 const {width,height,durationInFrames,fps}=useVideoConfig()
 const f=useCurrentFrame(), frame=f/Math.max(1,durationInFrames-1)*100
 const scale=Math.min(width,height)/1000
 const w=width/scale,h=height/scale
 const theme=palette(ctx.brand?.colors,dark,accent)
 const fonts=lettering(ctx.brand?.fonts)
 // Reset browser layers at each seek. Rounded corners otherwise inherit stale edge pixels.
 return <AbsoluteFill key={f} style={{background:transparent?'transparent':tone??theme.bg,color:theme.fg,
     fontFamily:fonts.body,overflow:'hidden'}}>
   <div style={{position:'absolute',left:'50%',top:'50%',width:w,height:h,
        transform:'translate(-50%,-50%) scale('+scale+')',transformOrigin:'center',...center}}>
     {children({w,h,...theme,...fonts,tall:h>w*1.08,t:frame,sec:f/fps,beat:ctx.pulse||0})}
   </div>
 </AbsoluteFill>
}
