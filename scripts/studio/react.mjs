// User source is transformed as isolated text. Only this fixed player is bundled.
// Never pass user paths to Node's module loader or execute a scene in Node.
import {createRequire} from 'node:module'
import {existsSync} from 'node:fs'
import {isAbsolute,join} from 'node:path'

const deps=['esbuild','@babel/parser','react','react-dom','remotion','@remotion/player']
function runtime() {
  const {REX_VIDEO_REMOTION_MODULES,KA_REMOTION_MODULES,BRUSH}=process.env
  const roots=[process.env.REX_VIDEO_STUDIO_MODULES,REX_VIDEO_REMOTION_MODULES||KA_REMOTION_MODULES,BRUSH&&join(BRUSH,'node_modules')]
  for(const root of roots) {
    if(!root||!isAbsolute(root)||!deps.every(n=>existsSync(join(root,n,'package.json')))) continue
    const load=createRequire(join(root,'rex-video.cjs'))
    const version=n=>load(join(root,n,'package.json')).version
    if(version('remotion')!==version('@remotion/player')) throw Error('remotion 与 @remotion/player 版本必须一致')
    return {root,esbuild:load(join(root,'esbuild')),parser:load(join(root,'@babel/parser'))}
  }
  throw Error('JSX 需要在 REX_VIDEO_STUDIO_MODULES、REX_VIDEO_REMOTION_MODULES 或 BRUSH 下的 node_modules 配齐 '+deps.join('、'))
}

const allowed=new Set(['react','remotion','react/jsx-runtime'])
function validate(source,parser) {
  const parsed=parser.parse(source,{sourceType:'module',plugins:['typescript','jsx']})
  let component=false
  function visit(node) {
    if(!node || typeof node!=='object') return
    switch(node.type) {
      case 'ImportDeclaration':
      case 'ExportAllDeclaration':
      case 'ExportNamedDeclaration':
        if(node.source && !allowed.has(node.source.value)) throw Error('JSX 仅支持静态导入 react、remotion')
        if(node.type==='ExportNamedDeclaration' && (node.declaration?.id?.name==='Scene' ||
          node.declaration?.declarations?.some(d=>d.id.name==='Scene') ||
          node.specifiers.some(s=>['default','Scene'].includes(s.exported?.name)))) component=true
        break
      case 'ExportDefaultDeclaration': component=true; break
      case 'Import':
      case 'ImportExpression':
      case 'TSImportEqualsDeclaration':
      case 'TSImportType':
        throw Error('JSX 不支持动态导入或外部文件')
      case 'Identifier':
        if(node.name==='require') throw Error('请使用静态 import')
        break
    }
    for(const value of Object.values(node)) if(value&&typeof value==='object') visit(value)
  }
  visit(parsed.program)
  if(!component) throw Error('JSX 请导出 default 或名为 Scene 的 React 组件')
}

// Thumbnail supplies Remotion's real frame, sequence, composition and size contexts.
// The browser never resolves module names. The only source of imports is this map.
const player=`
import React from 'react'
import {createRoot} from 'react-dom/client'
import {flushSync} from 'react-dom'
import {Thumbnail} from '@remotion/player'
import * as jsx from 'react/jsx-runtime'
import * as remotion from 'remotion'
const modules=new Map([['react',React],['react/jsx-runtime',jsx],['remotion',remotion]])
function loadScene(factory){
  const mod={exports:{}}
  factory(mod,mod.exports,name=>{
    if(!modules.has(name)) throw Error('Unknown JSX dependency')
    return modules.get(name)
  },React)
  const Scene=mod.exports.default??mod.exports.Scene
  if(!Scene) throw Error('Missing React component')
  const root=createRoot(document.getElementById('root'))
  let error
  const onError=({error:e})=>{error=e||new Error('React rendering failed');return null}
  window.render=async ctx=>{
    const {width,height,fps,duration,frame}=ctx
    const inputProps={...ctx.props,ctx}
    const element=React.createElement(Thumbnail,{
      component:Scene, inputProps, frameToDisplay:frame, compositionWidth:width,
      compositionHeight:height, durationInFrames:Math.max(1,Math.round(duration*fps)),
      fps,style:{width,height},errorFallback:onError,noSuspense:true,
    })
    flushSync(()=>root.render(element))
    if(error) throw error
  }
}
export {loadScene}
`

export async function buildJSX(source) {
  if(typeof source!=='string'||!source.trim()) throw Error('缺少 JSX 源码')
  const {root,esbuild,parser}=runtime()
  validate(source,parser)
  const component=await esbuild.transform(source,{
    sourcefile:'scene.tsx',loader:'tsx',format:'cjs',target:'chrome110',
    jsx:'automatic',legalComments:'inline',tsconfigRaw:{},logLevel:'silent',
  })
  const result=await esbuild.build({
    stdin:{contents:player,sourcefile:'player.js',resolveDir:root},
    bundle:true,write:false,format:'iife',globalName:'RexJSX',minify:true,
    define:{'process.env.NODE_ENV':'"production"'},platform:'browser',target:'chrome110',
    tsconfigRaw:{},logLevel:'silent',legalComments:'inline',
  })
  return `(() => {\n${result.outputFiles[0].text}\nRexJSX.loadScene(function(module,exports,require,React){\n${component.code}\n})\n})()`
}
