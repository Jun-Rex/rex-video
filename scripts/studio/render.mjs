#!/usr/bin/env node
// Offline frame capture. Scene text goes to an ephemeral browser, never to Node's module loader.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

const ORIGIN = 'https://rex-video.invalid';
const POLICY = [
  "default-src 'none'", "sandbox allow-scripts", "base-uri 'none'", "form-action 'none'",
  "frame-ancestors 'none'", "worker-src 'none'", "connect-src 'none'", "object-src 'none'",
  "style-src 'unsafe-inline'", "img-src data: blob:", "font-src data:",
  "script-src 'unsafe-inline' " + ORIGIN,
].join('; ');
const RESET = '<meta charset="utf-8"><style>:where(html,body,#root){width:100%;height:100%;overflow:hidden;margin:0}</style>';
const modules = process.env.BRUSH ? path.resolve(process.env.BRUSH, 'node_modules') : null;
const require = createRequire(import.meta.url);

function loadChromium() {
  for (const name of [process.env.PLAYWRIGHT_PATH, modules && path.join(modules, 'playwright-core'), 'playwright-core', 'playwright']) {
    if (!name) continue;
    try { return require(name).chromium; }
    catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
  }
  throw Error('找不到 playwright-core。请设置 BRUSH 或 PLAYWRIGHT_PATH。');
}

function readSpec(filename) {
  const s = JSON.parse(fs.readFileSync(filename, 'utf8'));
  if (!['html','svg','canvas','three','jsx'].includes(s.kind) ||
      typeof s.source !== 'string' || !s.source.trim()) throw Error('需要 kind 与场景源码 source');
  const count = Math.round(s.seconds * s.fps);
  if (![s.width,s.height].every(v => Number.isSafeInteger(v) && v > 0 && v <= 8192) ||
      !Number.isFinite(s.seconds) || !Number.isFinite(s.fps) || s.fps <= 0 || count < 1 ||
      !Array.isArray(s.frames) || !s.frames.length ||
      !s.frames.every(i => Number.isSafeInteger(i) && i >= 0 && i < count && i < 1000000)) {
    throw Error('帧号、分辨率、秒数或帧率无效');
  }
  return s;
}

async function filesFor({kind, source, width, height}) {
  const files = new Map();
  let doc;
  if (kind === 'html') {
    // Keep scene scripts inline in the virtual document. The CSP is set in the response.
    doc = /^\s*<!doctype\b/i.test(source) ? source : '<!doctype html>' + source;
  } else if (kind === 'svg') {
    doc = '<!doctype html>' + RESET + '<style>body>svg{width:100%;height:100%;display:block}</style><body>' + source;
  } else {
    const root = kind === 'jsx' ? '<div id="root"></div>' :
      '<canvas id="scene" width="' + width + '" height="' + height + '"></canvas>';
    doc = '<!doctype html>' + RESET + '<body>' + root + '<script src="/user.js"></script>';
    const code = kind === 'jsx' ? await (await import('./react.mjs')).buildJSX(source)
      : source + '\n;if(typeof render==="function") window.render=render;';
    files.set(ORIGIN + '/user.js', code);
    if (kind === 'three') {
      const base = modules ? path.join(modules, 'three', 'build') : path.dirname(require.resolve('three'));
      for (const file of ['three.module.js', 'three.core.js']) {
        files.set(ORIGIN + '/' + file, fs.readFileSync(path.join(base, file)));
      }
    }
  }
  files.set(ORIGIN + '/', doc);
  return files;
}

// Browser-side setup. Only pass scene time, scene controls and the authorized cue list.
async function initialize({kind,width,height,fps,seconds: duration,props={},cues=[]}) {
  if (kind === 'html') {
    const style = document.createElement('style');
    style.textContent = ':where(html,body){margin:0;height:100%;width:100%;overflow:hidden}';
    document.head.prepend(style);
  }
  const canvas = (kind === 'canvas' || kind === 'three') ? document.querySelector('#scene') : null;
  const g = kind === 'canvas' ? canvas.getContext('2d') : null;
  const THREE = kind === 'three' ? await import('/three.module.js') : null;
  const draw = window.render;
  if (typeof draw !== 'function' && !['html','svg'].includes(kind)) throw Error('场景需要定义 function render(ctx)');
  const total = Math.round(fps * duration);
  return async frame => {
    const time = frame / fps;
    const progress = frame / Math.max(1, total - 1);
    let pulse = 0;
    for (const cue of cues) {
      const dt = (frame - Math.round(cue.t * fps)) / fps;
      if (dt >= 0 && dt < 1) pulse = Math.max(pulse, Math.min(1, cue.weight ?? 1) * Math.exp(-dt * 10));
    }
    if (g) g.reset();
    if (typeof draw === 'function') await draw({frame,time,progress,duration,width,height,fps,props,cues,pulse,spring:window.__rexSpring,canvas,g,THREE});
    for (const svg of document.querySelectorAll('svg')) {
      svg.pauseAnimations();
      svg.setCurrentTime(time);
    }
    for (const animation of document.getAnimations()) {
      animation.pause();
      animation.currentTime = time * 1000;
    }
    await document.fonts.ready;
  };
}

async function run() {
  const [, , filename, destination] = process.argv;
  if (!filename || !destination) throw Error('node render.mjs SPEC.json OUTDIR');
  const spec = readSpec(filename);
  const {width,height,kind,frames} = spec;
  const files = await filesFor(spec);
  const browser = await loadChromium().launch({
    executablePath: process.env.CHROME_PATH || undefined, headless:true, chromiumSandbox:true,
    args: ['--disable-background-networking','--disable-sync','--no-first-run','--disable-extensions',
      '--host-resolver-rules=MAP * ~NOTFOUND','--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
      // GPU raster tiles can round a moving SVG shadow differently on a second seek.
      // Keep WebGL acceleration and the exact PNG equality check.
      ...(kind === 'jsx' ? ['--disable-gpu-rasterization'] : []),
      '--enable-webgl','--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
  }).catch(error => {
    if (process.platform === 'linux') throw Error('无法启用 Chromium 沙箱，请检查浏览器路径、非 root 用户和用户命名空间。' + error.message.split('\n')[0]);
    throw error;
  });
  try {
    const context = await browser.newContext({
      viewport:{width,height}, deviceScaleFactor:1, offline:true, acceptDownloads:false,
      // A unique sandbox origin + worker-src 'none' blocks service workers at the browser level.
      // Playwright's optional block shim reads navigator.serviceWorker, forbidden here.
      permissions:[], javaScriptEnabled:true, timezoneId:'UTC',
    });
    let failure;
    const fail = message => { failure ??= Error(message); };
    const check = () => { if (failure) throw failure; };
    const page = await context.newPage();
    context.on('page', popup => { fail('禁止弹窗'); popup.close().catch(()=>{}); });
    page.on('frameattached', () => fail('禁止嵌套文档'));
    page.on('framenavigated', frame => {
      if (frame !== page.mainFrame() || frame.url() !== ORIGIN + '/') fail('禁止导航到其他页面');
    });
    page.on('pageerror', e => fail(e.message.slice(0,450)));
    page.on('crash', () => fail('浏览器渲染进程崩溃'));
    page.on('console', msg => { if (msg.type() === 'error') fail(msg.text().slice(0,380)); });
    page.on('download', item => { fail('禁止下载'); item.cancel().catch(()=>{}); });
    page.on('dialog', item => { fail('禁止浏览器对话框'); item.dismiss().catch(()=>{}); });
    let served = false;
    await context.route('**/*', route => {
      const request = route.request();
      const url = request.url();
      const document = url === ORIGIN + '/';
      if (request.method() !== 'GET' || !files.has(url) ||
          (document ? served || request.resourceType() !== 'document' : request.resourceType() !== 'script')) {
        fail('禁止外部资源和导航');
        return route.abort();
      }
      if (document) served = true;
      return route.fulfill({
        contentType: (document ? 'text/html' : 'text/javascript') + '; charset=utf-8',
        body:files.get(url),
        headers:document ? {'Content-Security-Policy':POLICY,'X-DNS-Prefetch-Control':'off'} : {'Access-Control-Allow-Origin':'*'},
      });
    });
    if (context.routeWebSocket) await context.routeWebSocket('**/*', ws => { fail('禁止 WebSocket'); ws.close(); });
    const springSource = fs.readFileSync(new URL('./motion/spring.js', import.meta.url), 'utf8');
    await page.addInitScript({content:'(()=>{'+springSource+'\nObject.defineProperty(window,"__rexSpring",{value:spring})})()'});
    await page.addInitScript(() => {
      for (const name of ['RTCPeerConnection','webkitRTCPeerConnection','WebTransport']) {
        Object.defineProperty(window, name, {value:undefined, configurable:false});
      }
      document.addEventListener('securitypolicyviolation', e => console.error('CSP blocked ' + e.violatedDirective));
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setDefaultBackgroundColorOverride', {color:{r:0,g:0,b:0,a:0}});
    const bounded = async (action, note) => {
      let timer;
      try {
        return await Promise.race([action, new Promise((_,reject) => {
          timer = setTimeout(() => reject(Error(note+'超时')), 15000);
        })]);
      } finally { clearTimeout(timer); }
    };
    await page.goto(ORIGIN+'/',{timeout:15000});
    check();
    const cb = await bounded(page.evaluateHandle(initialize, {
      kind,width,height,seconds:spec.seconds,fps:spec.fps,props:spec.props,cues:spec.cues,
    }),'加载场景');
    check();
    const written = new Set();
    for (const frame of frames) {
      await bounded(cb.evaluate((fn,n)=>fn(n),frame), '帧 '+frame);
      check();
      const {data} = await bounded(cdp.send('Page.captureScreenshot', {format:'png',fromSurface:true,captureBeyondViewport:false}), '截图 '+frame);
      check();
      const filename = path.join(destination,String(frame).padStart(6,'0')+'.png');
      const png = Buffer.from(data,'base64');
      if (written.has(frame)) {
        if (!fs.readFileSync(filename).equals(png)) throw Error('同帧复查不一致，帧号 '+frame);
      } else {
        const disk=fs.statfsSync(destination);
        if (disk.bavail * disk.bsize < png.length + 64*1024*1024) throw Error('作业磁盘空间不足，已停止写入帧');
        fs.writeFileSync(filename,png,{flag:'wx'});
        written.add(frame);
      }
    }
    console.log(JSON.stringify({kind,width,height,frames:frames.length,chromium:browser.version()}));
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error.message.slice(0,800));process.exitCode=1; });
