import {resource} from './resources.mjs';
import {createRequire} from 'node:module';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import {plan} from './parse.js';
const started=performance.now(), [prompt,...argv]=process.argv.slice(2);
const option=(s,d)=>argv.includes('--'+s)?argv[argv.indexOf('--'+s)+1]:d;
const spec={...plan(prompt||''),mode:option('mode','film')};
if(argv.includes('--24')) spec.fps=24;
if(!['rex','layers','film'].includes(spec.mode))spec.error='支持 --mode film、rex、layers';
if(spec.mode!=='film'&&(spec.from!=='laptop'||spec.seconds!==9))spec.error='对照模式只适用于 9 秒笔记本起始场景';
if(spec.mode!=='film')spec.control=spec.mode==='rex'?'固定火箭轨迹 0–333 帧，未运行原相机及烟雾':'固定分层，不执行变形、飞行';
spec.sound=spec.mode==='film'&&!argv.includes('--silent');
const dir=path.resolve(option('out','renders/'+Date.now()));
fs.mkdirSync(path.dirname(dir),{recursive:true});fs.mkdirSync(dir);
const dest=s=>path.join(dir,s);
function log(x){const row=JSON.stringify({elapsed:+((performance.now()-started)/1000).toFixed(3),...x});fs.appendFileSync(dest('run.jsonl'),row+'\n');console.log(row)}
fs.writeFileSync(dest('plan.json'),JSON.stringify(spec,null,2));log({date:new Date().toISOString(),spec});
if(spec.error){process.exitCode=2}else if(!argv.includes('--plan'))await main().catch(e=>{log({error:e.stack});process.exitCode=1});
async function main(){
 const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
 const frames=Math.round(spec.seconds*spec.fps);
 const sample=option('frames','');
 const ids=sample?sample.split(',').map(Number):Array.from({length:frames},(_,i)=>i);
 if(ids.some(i=>!Number.isInteger(i)||i<0||i>=frames))throw Error('Frame outside [0, '+(frames-1)+']');
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:[...(process.platform==='darwin'?['--use-angle=metal']:[]),'--disable-background-networking','--enable-webgl','--enable-gpu','--ignore-gpu-blocklist']});
 let ff,exit,failure;
 try{
  const page=await browser.newPage({serviceWorkers:'block',offline:true,viewport:{width:1080,height:1920}});
  page.on('pageerror',e=>{log({error:e.stack});failure=e});page.on('console',m=>{if(['error','warning'].includes(m.type())) log({warning:m.text()})});
  await page.route('**/*',route=>{
   const u=new URL(route.request().url()),s=u.pathname.slice(1);
   if(u.origin!=='http://localhost'||!s.match(/^(?:index[.]html|[a-z]+[.]js|vendor\/[A-Za-z0-9.-]+\/[A-Za-z0-9.-]+[.]js|assets\/(?:rex[.]json|poses[.]bin))$/))return route.abort();
   if(s==='index.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:"<!doctype html><meta charset=\"utf-8\"><style>body {margin:0;background:#000}</style>\n<script type=\"importmap\">{\"imports\":{\"three\":\"./vendor/three/three.module.js\"}}</script>\n<script type=\"module\">import {init} from './film.js'; window.boot=init;</script>\n"});
   if(!fs.existsSync(resource(s)))return route.abort();
   return route.fulfill({path:resource(s)});
  });
  await page.goto('http://localhost/index.html');
  const info=await page.evaluate(c=>window.boot(c),spec);log({browser:browser.version(),...info});
  if(!sample){
    ff=spawn('ffmpeg',['-v','error','-n','-f','image2pipe','-framerate',String(spec.fps),'-vcodec','mjpeg','-i','-','-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709:in_color_matrix=bt601,format=yuv420p','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-c:v','libx264','-threads','4','-preset','fast','-crf','15','-movflags','+faststart',dest('picture.mp4')],{stdio:['pipe','ignore','inherit']});
    exit=once(ff,'exit');
  }
  let size=0;
  for(const f of ids){
   if(performance.now()-started>600000)throw Error('10 minute render cap');
   const shot=await page.evaluate(i=>window.draw(i),f);
   if(failure)throw failure;
   const buf=Buffer.from(shot.data,'base64'); size+=buf.length;
   if(sample)fs.writeFileSync(dest(f+'.jpg'),buf);
   else if(!ff.stdin.write(buf))await once(ff.stdin,'drain');
   if(sample||f%30===0||f===frames-1)log({f,bytes:buf.length,...shot.stats});
  }
  if(ff){ff.stdin.end();const [code]=await exit;if(code)throw Error('ffmpeg '+code)}
  log({frames:ids.length,bytes:size});
 }finally{
  if(ff?.stdin.writable)ff.stdin.end();
  await browser.close();
 }
 if(!sample&&spec.sound){
  execFileSync('python3',['-B','foley.py',dest('fx.wav'),spec.foley,String(spec.seconds)],{stdio:'inherit'});
  execFileSync('ffmpeg',['-v','error','-n','-i',dest('picture.mp4'),'-i',dest('fx.wav'),'-c:v','copy','-af','volume='+({wing:1.0,dock:1.4,launch:-.6,orbit:1.0}[spec.foley])+'dB','-c:a','aac','-b:a','256k','-movflags','+faststart',dest('film.mp4')]);
 }
 if(!sample){
   const file=dest(spec.sound?'film.mp4':'picture.mp4');
   const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_type,width,height,nb_frames,avg_frame_rate,duration','-of','json',file]));
   const video=probe.streams.find(s=>s.codec_type==='video');
   if(Number(video?.nb_frames)!==frames||video.width!==1080||video.height!==1920||spec.sound!==probe.streams.some(s=>s.codec_type==='audio'))throw Error('Output stream mismatch');
   log({streams:probe.streams});
 }
 log({complete:true,dir});
}
