// Validate controls outside the renderer. Each scene file must be reviewed before inclusion.
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const [route,prompt,seconds,source]=process.argv.slice(2);
if(!/^[a-z][a-z0-9_]*$/.test(route)) throw Error('Bad route');
try{
  const scene=await import(pathToFileURL(path.resolve(import.meta.dirname,route,'scene.mjs')));
  if(source && (route==='data'||typeof scene.checkSource==='function')){
    if(typeof scene.checkSource==='function')scene.checkSource(source,prompt);
    else throw Error('缺少原始数据校验器');
  }
  const controls=scene.describe?.(prompt,Number(seconds))??{};
  if(controls.error) throw Error(controls.error);
  const events=scene.events?.(prompt,Number(seconds))??controls.events??[];
  process.stdout.write(JSON.stringify({controls,events}));
}catch(e){
  process.stderr.write(e.message);process.exitCode=2;
}
