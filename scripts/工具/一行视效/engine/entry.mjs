import {dominoSource} from './resources.mjs';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {duration} from './parse.js';

const {values:flags,positionals}=parseArgs({allowPositionals:true, options:{
 wide:{type:'boolean'},out:{type:'string'},frames:{type:'string'},mode:{type:'string'},
 '24':{type:'boolean'},silent:{type:'boolean'},plan:{type:'boolean'}
}});
const prompt=positionals[0]?.trim();
if(!prompt||positionals.length!==1){
 console.error("用法  ./make '一行中文' [--plan] [--out 新目录] [--24] [--silent] [--frames 0,30,60]");
 process.exit(2);
}
const route=/扇窗|扇亮窗|窗户|亮窗|夜城/.test(prompt)?'city':/汉字|UTF-?8|钻进[「『“]/i.test(prompt)?'word':/萤火|流萤/.test(prompt)&&/花苞|花蕾|花朵|开花|绽放|盛开/.test(prompt)?'flower':
 /弹珠|玻璃球|玻璃珠|滚珠/.test(prompt)&&/骨牌|多米诺/.test(prompt)?'domino':'mechanical';
if(route==='mechanical') {
 await import('./cli.mjs');
}else{
 const start=performance.now();
 const dest=path.resolve(flags.out||'renders/'+Date.now());
 fs.mkdirSync(path.dirname(dest),{recursive:true});fs.mkdirSync(dest);
 const file=s=>path.join(dest,s);
 const log=x=>{const line=JSON.stringify({elapsed:+((performance.now()-start)/1000).toFixed(3),...x});
   fs.appendFileSync(file('run.jsonl'),line+'\n');console.log(line)};
 let scene=path.resolve('recipes',route,'scene.mjs');
 const fps=flags['24']?24:30;
 const cfg={prompt,route,seconds:duration(prompt),fps,sound:!flags.silent};
 const job=file('plan.json');
 const planOnly=()=>fs.writeFileSync(job,JSON.stringify(cfg,null,2));
 log({started:new Date().toISOString(),prompt,route});
 try{
  if(flags.mode&&flags.mode!=='film')throw Error('对照模式只用于机械变形');
  const variable=['word','city'].includes(route);
  if(variable&&(!Number.isInteger(cfg.seconds)||cfg.seconds<5||cfg.seconds>12))throw Error('当前场景支持 5 至 12 整秒');
  if(!variable&&cfg.seconds!==9)throw Error('当前场景仅支持 9 秒，其他时长请由 Agent 重排动作');
  if(route==='flower'||route==='domino'){
   // These presets bypass plan(). Check explicit exclusions and invalid counts before describe().
   const text=prompt.normalize('NFKC').replace(/\s+/g,'').replace(/(?:无|不要|不加|不用)(?:字幕?|文字)|不透明|分别|特别/g,'');
   const flower=route==='flower',domino=route==='domino';
   if(flower&&/弹珠|玻璃球|玻璃珠|滚珠/.test(text)&&/骨牌|多米诺/.test(text))throw Error('萤火虫和骨牌是两个独立场景，请一次选一个');
   if(/别|不|没有|无|禁止|勿|避免|取消/.test(text))throw Error('固定场景不支持否定动作或排除条件，请直接描述要保留的内容');
   if(/[\d零一二两三四五六七八九十][.点到至~\-][\d零一二两三四五六七八九十]|[负\-][\d一二两三四五六七八九十]/.test(text))
    throw Error('请指定一个正整数，场景不支持小数、负数或数量区间');
   if(domino&&/(?:最后|倒数|第)[^,。;]{1,8}(?:改成|改为|换成|变为|设为)/.test(text))
    throw Error('骨牌只支持整排同色，不能单独更改单张颜色');
   const amounts=text.replace(/(?:最后|倒数|第|头|首)[\d一二两三四五六七八九十]+[枚张块片颗个]/g,'').match(flower?
    /[\d零一二两三四五六七八九十百]+(?:粒|颗|枚|个)(?=[^,。;]{0,8}花粉)/g:
    /[\d零一二两三四五六七八九十百]+(?:张|块|片|枚|个)(?=[^,。;]{0,8}(?:骨牌|多米诺))/g);
   if(amounts?.length>1)throw Error('场景只支持一组数量，请保留一个总数');
  }
  if(route==='domino'){
   scene=file('scene.mjs');
   fs.writeFileSync(scene,dominoSource(),{flag:'wx'});
  }
  const {describe}=await import(pathToFileURL(scene));
  cfg.controls=describe(prompt);
  cfg.scope='使用预先编写的场景，只调整 controls 中的字段';
 }catch(e){cfg.error=e.message;cfg.next='studio/README.md';process.exitCode=2}
 planOnly();log({plan:cfg});
 if(!flags.plan&&!cfg.error){
  function run(command,args){
   const result=spawnSync(command,args,{stdio:'inherit'});
   if(result.error||result.status!==0)throw Error(command+' failed, '+(result.error||result.status));
  }
  try{
   const render=['studio/render.mjs',scene,'--prompt',prompt,'--out',file('capture'),'--fps',String(fps),'--seconds',String(cfg.seconds)];
   if(flags.wide||/横版|横屏/.test(prompt))render.push('--wide');
   if(flags.frames)render.push('--frames',flags.frames);
   else if(cfg.sound){
     const wav=file('fx.wav');
     if(route==='word')run('python3',['-B','recipes/word/sound.py',job,wav]);
     else if(route==='city')run('python3',['-B','recipes/sound/city.py',job,wav]);
     else{
     const script=route==='flower'?'greenhouse':'rigid';
     const input=route==='flower'?job:path.resolve('recipes/domino','events-'+cfg.controls.count+'.json');
     run('python3',['-B','recipes/sound/'+script+'.py',input,wav,job]);}render.push('--audio',wav);
   }
   run(process.execPath,render);
   if(!flags.frames)fs.renameSync(file('capture/film.mp4'),file(cfg.sound?'film.mp4':'picture.mp4'));
   log({complete:true,dir:dest});
  }catch(e){log({error:e.message});process.exitCode=1}
 }
}
