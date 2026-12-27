// 主仓只保留源码。浏览器看到的模块路径稳定，物理位置交给现有画笔和 Rex Video 资源库。
import path from 'node:path';
import fs from 'node:fs';
const root=import.meta.dirname;
const threeFiles={
 'three.module.js':'build/three.module.js','three.core.js':'build/three.core.js',
 'RoomEnvironment.js':'examples/jsm/environments/RoomEnvironment.js',
 'RoundedBoxGeometry.js':'examples/jsm/geometries/RoundedBoxGeometry.js'
};
export function resource(file){
 if(file.startsWith('vendor/three/')){
  const local=threeFiles[path.basename(file)];
  if(!local||!process.env.BRUSH)throw Error('缺少 BRUSH 或未知 Three.js 模块 '+file);
  return path.resolve(process.env.BRUSH,'node_modules/three',local);
 }
 if(file.startsWith('assets/')||file==='recipes/domino/scene.mjs'){
  if(!process.env.KA_ASSETS)throw Error('请将 KA_ASSETS 指向 Rex Video 资源库');
  return path.resolve(process.env.KA_ASSETS,file);
 }
 return path.join(root,file);
}
// 只读取烘焙数据，实际镜头代码永远用仓库中的模板。
export function dominoSource(){
 const raw=fs.readFileSync(resource('recipes/domino/scene.mjs'),'utf8').trimEnd();
 const data=JSON.parse(raw.slice(raw.lastIndexOf('\nconst bank=')+12,-1));
 return fs.readFileSync(path.join(root,'recipes/domino/template.mjs.in'),'utf8').replace('/* DATA */',JSON.stringify(data));
}
