#!/usr/bin/env node
import {resource} from '../resources.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {parseArgs} from 'node:util';
import {createHash} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {once} from 'node:events';

const start=performance.now();
const {positionals,values:args}=parseArgs({
  allowPositionals:true,
  options:{wide:{type:'boolean'},...Object.fromEntries(['prompt','out','seconds','frames','seed','audio','fps'].map(k=>[k,{type:'string'}]))}
});
if(positionals.length!==1 || !args.prompt?.trim() || !args.out)
  throw Error("node studio/render.mjs scene.mjs --prompt '原句' --out 新目录 [--seconds 9] [--frames 0,135,269] [--audio fx.wav]");
const dir=path.resolve(args.out);
fs.mkdirSync(path.dirname(dir), {recursive:true});
fs.mkdirSync(dir); // Never resume into or overwrite an existing job.
const dest=name=>path.join(dir,name);
const sha=buf=>createHash('sha256').update(buf).digest('hex');
function log(data){
  const row=JSON.stringify({elapsed:+((performance.now()-start)/1000).toFixed(3), ...data});
  fs.appendFileSync(dest('run.jsonl'),row+'\n');
  console.log(row);
}
function inputFile(name,ext){
  if(!name.endsWith(ext) || !fs.lstatSync(name).isFile()) throw Error('Expected regular '+ext+' file');
  return fs.readFileSync(name);
}
const html=`<!doctype html><meta charset="utf-8">
<script type="importmap" nonce="studio-local">{"imports":{"three":"/vendor/three/three.module.js"}}</script><body>`;
const origin='http://localhost';
// Serve only these exact scripts and the explicitly supplied scene. Never resolve a URL against disk.
function scripts(scene) {
  const map=new Map([['/scene.mjs',scene]]);
  for(const file of ['kit.js','vendor/three/three.module.js','vendor/three/three.core.js',
    'vendor/three/RoomEnvironment.js','vendor/three/RoundedBoxGeometry.js',
    'vendor/motlab/lookdev3d.js','vendor/motion-pack/cam3d.js','vendor/motion-pack/ease.js']){
    map.set('/'+file,fs.readFileSync(resource(file==='kit.js'?'studio/kit.js':file)));
  }
  return map;
}
async function run(){
  const spec={prompt:args.prompt,seconds:Number(args.seconds??9),seed:Number(args.seed??73),width:args.wide?1920:1080,height:args.wide?1080:1920,fps:Number(args.fps||30)};
  log({started:new Date().toISOString(),node:process.version,kind:'authored-scene',...spec});
  if(![24,30].includes(spec.fps))throw Error('fps must be 24 or 30');
  const count=Math.round(spec.seconds*spec.fps);
  if(!Number.isSafeInteger(count)||count<1||Math.abs(count-spec.seconds*spec.fps)>1e-6)throw Error('Duration must be a positive whole number of frames');
  if(!Number.isSafeInteger(spec.seed)) throw Error('Seed must be an integer');
  const sample=args.frames?.split(',').map(n=>n.trim()?Number(n):NaN);
  if(sample?.some(n=>!Number.isInteger(n)||n<0||n>=count))throw Error('Frame outside [0,'+(count-1)+']');
  const code=inputFile(positionals[0],'.mjs');
  fs.writeFileSync(dest('scene.mjs'),code);
  const files=scripts(code);
  const hashes=Object.fromEntries([...files].map(([k,v])=>[k,sha(v)]));
  hashes['render.mjs']=sha(fs.readFileSync(import.meta.filename));
  if(args.audio){
    const wav=inputFile(args.audio,'.wav');
    if(wav.toString('ascii',0,4)!=='RIFF'||wav.toString('ascii',8,12)!=='WAVE')throw Error('Expected WAV input');
    hashes.audio=sha(wav);
  }
  fs.writeFileSync(dest('job.json'),JSON.stringify({...spec,sample,hashes},null,2));
  const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
  process.env.TMPDIR=process.env.TMPDIR_VFX||dir;
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,
    args:['--enable-webgl','--enable-gpu','--ignore-gpu-blocklist','--disable-background-networking',
      '--host-resolver-rules=MAP * ~NOTFOUND',...(process.platform==='darwin'?['--use-angle=metal']:[])]});
  let timer;
  try{
    const context=await browser.newContext({offline:true,serviceWorkers:'block',viewport:{width:spec.width,height:spec.height}});
    let failure;
    await context.route('**/*',route=>{
      const request=route.request(), url=new URL(request.url());
      if(url.origin===origin && request.method()==='GET' && !url.search){
        if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:html,headers:{
          'Content-Security-Policy':"default-src 'none'; script-src 'self' 'nonce-studio-local'; img-src data: blob:; base-uri 'none'; form-action 'none'"
        }});
        if(files.has(url.pathname))return route.fulfill({contentType:'text/javascript',body:files.get(url.pathname)});
      }
      failure='Blocked unlisted scene resource';
      log({blocked:request.resourceType()});
      return route.abort();
    });
    const page=await context.newPage();
    page.on('console',msg=>{
      if(msg.type()==='error')failure=msg.text();
      if(msg.type()==='warning')log({warning:msg.text()});
    });
    page.on('pageerror',err=>{failure=err.message});
    timer=setTimeout(()=>{log({error:'10 minute capture limit'});browser.close()},600000);
    await page.goto(origin+'/');
    const hardware=await page.evaluate(async job=>(await import('/kit.js')).boot(job),spec);
    const audit=await page.evaluate(()=>window.__cityAudit);
    if(audit)fs.writeFileSync(dest('city.json'),JSON.stringify(audit,null,2));
    log({browser:browser.version(),...hardware});
    const checks=new Map();
    async function* frames(){
      for(let j=0;j<(sample?.length??count);j++){
        const f=sample?sample[j]:j;
        const {jpg,calls,triangles}=await page.evaluate(i=>window.frame(i),f).catch(e=>{
          log({failedFrame:f}); throw e;
        });
        if(failure)throw Error(failure);
        const data=Buffer.from(jpg,'base64');
        if(sample || f%spec.fps===0 || f===count-1)log({f,calls,triangles,bytes:data.length,sha256:sha(data)});
        if(sample){
          if(checks.has(f)&&checks.get(f)!==sha(data))throw Error('Non-repeatable frame '+f);
          if(!checks.has(f))fs.writeFileSync(dest(f+'.jpg'),data);
          checks.set(f,sha(data));
        }else yield data;
      }
    }
    if(sample){
      for await (const _ of frames()){} // Saves requested frames without an encoder.
    }else{
      const audioInput=args.audio?['-protocol_whitelist','file','-f','wav','-i',path.resolve(args.audio)]:[];
      const audioOutput=args.audio?['-af','apad','-t',String(spec.seconds),'-ar','48000','-c:a','aac','-b:a','256k']:['-an'];
      const encoder=spawn('ffmpeg',['-hide_banner','-v','error','-n','-f','image2pipe','-framerate',String(spec.fps),
        '-vcodec','mjpeg','-i','pipe:0',...audioInput,...audioOutput,'-vf',
        'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
        '-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-c:v','libx264','-threads','4',
        '-preset','fast','-crf','15','-movflags','+faststart',dest('incomplete.mp4')],{stdio:['pipe','ignore','pipe']});
      encoder.stderr.on('data',msg=>log({ffmpeg:String(msg)}));
      const [, [status]]=await Promise.all([pipeline(Readable.from(frames()),encoder.stdin),once(encoder,'close')]);
      if(status!==0)throw Error('Encoder failed with status '+status);
      const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries',
        'stream=codec_name,codec_type,width,height,nb_frames,duration,r_frame_rate','-of','json',dest('incomplete.mp4')]));
      log(probe);
      const video=probe.streams.find(track=>track.codec_type==='video');
      if(Number(video?.nb_frames)!==count||video.width!==spec.width||video.height!==spec.height||
        Boolean(args.audio)!==probe.streams.some(track=>track.codec_type==='audio'))throw Error('Unexpected output streams');
      fs.renameSync(dest('incomplete.mp4'),dest('film.mp4'));
    }
  }finally{
    clearTimeout(timer);
    await browser.close();
  }
  log({complete:true,captured:sample?.length??count});
}
await run().catch(e=>{log({error:String(e.stack||e)});process.exitCode=1});
