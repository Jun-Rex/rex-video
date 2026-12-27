/* Easy Scene. Adapted from https://github.com/Saladin2020/easyscene/tree/047af1358109e3af648562b7f136d5a52c8f9aec/src
MIT License

Copyright (c) 2026 Salahuddin Benno

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
function createImage(width, height) {
    return {
        width,
        height,
        data: new Uint8Array(width * height * 4)
    };
}
function hexToRgb(hex) {
    const h = hex.replace("#", "").trim();
    const full = h.length === 3 ? h.split("").map((c)=>c + c).join("") : h;
    const n = Number.parseInt(full, 16);
    return [
        n >> 16 & 255,
        n >> 8 & 255,
        n & 255
    ];
}
const W = 480;
const H = 270;
function hash(x, y, seed) {
    let h = x * 374761393 + y * 668265263 + seed * 2147483647 | 0;
    h = Math.imul(h ^ h >>> 13, 1274126177);
    return ((h ^ h >>> 16) >>> 0) / 4294967296;
}
function rng(seed) {
    let s = seed >>> 0;
    return ()=>{
        s = s + 0x6d2b79f5 >>> 0;
        let t = s;
        t = Math.imul(t ^ t >>> 15, t | 1);
        t ^= t + Math.imul(t ^ t >>> 7, t | 61);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
const clamp01 = (v)=>Math.min(1, Math.max(0, v));
const smooth = (t)=>t * t * (3 - 2 * t);
const wrapX = (x, p = W)=>(x % p + p) % p;
function vnoise(x, y, cell, seed, period = W) {
    const n = Math.max(1, Math.round(period / cell));
    const gx = x / cell;
    const gy = y / cell;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = smooth(gx - x0);
    const fy = smooth(gy - y0);
    const h = (i, j)=>hash(wrapX(i, n), j, seed);
    const a = h(x0, y0) + (h(x0 + 1, y0) - h(x0, y0)) * fx;
    const b = h(x0, y0 + 1) + (h(x0 + 1, y0 + 1) - h(x0, y0 + 1)) * fx;
    return a + (b - a) * fy;
}
const rgb = (hex)=>hexToRgb(hex);
const ramp = (...hexes)=>hexes.map(rgb);
const mix = (a, b, t)=>[
        Math.round(a[0] + (b[0] - a[0]) * t),
        Math.round(a[1] + (b[1] - a[1]) * t),
        Math.round(a[2] + (b[2] - a[2]) * t)
    ];
const BAYER = [
    0,
    8,
    2,
    10,
    12,
    4,
    14,
    6,
    3,
    11,
    1,
    9,
    15,
    7,
    13,
    5
];
const bayer = (x, y)=>(BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
function pick(r, t, x, y, soft = 0.5) {
    const f = clamp01(t) * (r.length - 1);
    const i = Math.min(r.length - 2, Math.floor(f));
    const fr = f - i;
    const u = soft <= 0 ? fr < 0.5 ? 0 : 1 : clamp01((fr - (0.5 - soft / 2)) / soft);
    return r[u > bayer(x, y) ? i + 1 : i];
}
function setPx(img, x, y, c, a = 255) {
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
    const i = (y * img.width + x) * 4;
    img.data[i] = c[0];
    img.data[i + 1] = c[1];
    img.data[i + 2] = c[2];
    img.data[i + 3] = a;
}
function setWrap(img, x, y, c, a = 255) {
    setPx(img, wrapX(x, img.width), y, c, a);
}
function getPx(img, x, y) {
    const i = (y * img.width + x) * 4;
    return [
        img.data[i],
        img.data[i + 1],
        img.data[i + 2]
    ];
}
function alphaAt(img, x, y) {
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) return 0;
    return img.data[(y * img.width + x) * 4 + 3];
}
function rect(img, x0, y0, w, h, c) {
    for(let y = y0; y < y0 + h; y++)for(let x = x0; x < x0 + w; x++)setPx(img, x, y, c);
}
function stamp(dst, src) {
    for(let p = 0; p < src.width * src.height; p++)if (src.data[p * 4 + 3]) dst.data.set(src.data.subarray(p * 4, p * 4 + 4), p * 4);
}
function selOutline(img, amount = 0.42, skipBottom = true) {
    const marks = [];
    for(let y = 0; y < img.height; y++){
        for(let x = 0; x < img.width; x++){
            if (alphaAt(img, x, y) !== 0) continue;
            const n = [
                [
                    x,
                    y + 1
                ],
                [
                    x + 1,
                    y
                ],
                [
                    x - 1,
                    y
                ],
                [
                    x,
                    y - 1
                ]
            ];
            const hit = n.find(([nx, ny])=>alphaAt(img, nx, ny) === 255);
            if (!hit) continue;
            const c = getPx(img, hit[0], hit[1]);
            marks.push([
                x,
                y,
                [
                    Math.round(c[0] * amount * 0.85),
                    Math.round(c[1] * amount * 0.9),
                    Math.round(c[2] * amount + 10)
                ]
            ]);
        }
    }
    for (const [x, y, c] of marks)if (!(skipBottom && y === img.height - 1)) setPx(img, x, y, c);
}
function sphereLight(dx, dy, r) {
    const nx = dx / r;
    const ny = dy / r;
    const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    return clamp01(0.5 + (-0.55 * nx - 0.65 * ny + 0.52 * nz) * 0.62);
}
function cloud(img, cx, cy, w, pal, seed, h = 1) {
    const r = rng(seed);
    const puffs = [];
    const n = 3 + Math.floor(w / 26);
    for(let i = 0; i < n; i++){
        const t = (i + 0.5) / n;
        const pr = w / n * (0.55 + 0.45 * Math.sin(Math.PI * t)) * h + 2 + r() * 3;
        puffs.push([
            cx - w / 2 + w * t + (r() - 0.5) * 4,
            cy - pr * 0.45,
            pr
        ]);
    }
    const tops = 1 + Math.floor(r() * 2 + w / 60);
    for(let i = 0; i < tops; i++){
        const t = 0.3 + r() * 0.4;
        const pr = w * (0.16 + r() * 0.08) * h;
        puffs.push([
            cx - w / 2 + w * t,
            cy - pr - w * 0.12 * h,
            pr
        ]);
    }
    const ramp4 = [
        pal.deep,
        pal.shade,
        pal.base,
        pal.hi
    ];
    const tmp = createImage(img.width, img.height);
    const x0 = Math.floor(cx - w / 2 - w * 0.4);
    const x1 = Math.ceil(cx + w / 2 + w * 0.4);
    const y0 = Math.floor(cy - w * 0.8);
    for(let y = y0; y <= cy; y++){
        for(let x = x0; x <= x1; x++){
            let owner = -1;
            for(let i = 0; i < puffs.length; i++){
                const [px, py, pr] = puffs[i];
                if ((x - px) ** 2 + (y - py) ** 2 <= pr * pr) owner = i;
            }
            if (owner < 0) continue;
            const [px, py, pr] = puffs[owner];
            const s = sphereLight(x - px, y - py, pr);
            let t = 0.6 + (s > 0.66 ? 0.32 : s < 0.38 ? -0.22 : 0);
            for(let j = owner + 1; j < puffs.length; j++){
                const [jx, jy, jr] = puffs[j];
                if (Math.hypot(x - (jx + 2), y - (jy + 2)) < jr) t -= 0.25;
            }
            t -= clamp01((y - (cy - 6)) / 6) * 0.5;
            setWrap(tmp, x, y, pick(ramp4, t, wrapX(x, img.width), y, 0.35));
        }
    }
    stamp(img, tmp);
}
function ridge(x, base, terms, noise = 0, seed = 1) {
    let y = base;
    for (const [k, amp, phase] of terms)y -= amp * Math.sin(2 * Math.PI * k * x / W + phase);
    if (noise) y -= (vnoise(x, 0, 12, seed) - 0.5) * noise + (vnoise(x, 0, 4, seed + 1) - 0.5) * noise * 0.3;
    return Math.round(y);
}
function mountainRange(img, top, rock, snow, snowLine, haze, hazeFrom, seed) {
    for(let x = 0; x < W; x++){
        const t0 = top(x);
        for(let y = t0; y < H; y++){
            const d = y - t0;
            const sx = x + Math.round(d * 0.5);
            const slope = top(sx + 4) - top(sx - 4);
            const face = slope < -1.5 ? 0.78 : slope > 1.5 ? 0.22 : 0.5;
            let light = face + (vnoise(x + d * 0.5, y, 8, seed) - 0.5) * 0.22 - d * 0.003;
            if (d === 0) light += 0.3;
            const snowDepth = (snowLine - t0) * 0.7 + (vnoise(x, 0, 6, seed + 3) - 0.5) * 6;
            let c = d < snowDepth ? pick(snow, light + 0.1, x, y, 0.5) : pick(rock, light, x, y, 0.5);
            const hz = clamp01((y - hazeFrom) / 40);
            if (hz > 0 && bayer(x, y) < hz) c = mix(c, haze, 0.35 + hz * 0.3);
            setPx(img, x, y, c);
        }
    }
}
function fir(img, cx, base, h, pal, seed, wrap = true) {
    const tiers = Math.max(3, Math.round(h / 12));
    const w = Math.max(7, h * 0.46);
    const put = wrap ? setWrap : setPx;
    const owner = new Map();
    for(let k = tiers - 1; k >= 0; k--){
        const yt = base - h + Math.round(k / tiers * h * 0.82);
        const yb = base - h + Math.round((k + 1) / tiers * h * 0.82) + Math.round(h * 0.18 / tiers) + 3;
        const hw = w / 2 * (0.38 + 0.62 * ((k + 1) / tiers));
        for(let y = yt; y <= yb; y++){
            const f = (y - yt) / Math.max(1, yb - yt);
            const half = Math.max(0.5, hw * Math.pow(f, 0.85));
            for(let dx = Math.floor(-half); dx <= Math.ceil(half); dx++){
                const edge = Math.abs(dx) / half;
                if (edge > 1) continue;
                if (edge > 0.72 && hash(cx + dx, y, seed) > 0.62) continue;
                if (y === yb && (dx + 64) % 3 !== 0) continue;
                const t = 0.62 - dx / half * 0.38 - f * 0.25 + (hash(cx + dx, y, seed + 1) - 0.5) * 0.18;
                owner.set(`${cx + dx},${y}`, k);
                put(img, cx + dx, y, pick(pal, t, wrapX(cx + dx), y, 0.5));
            }
        }
    }
    for (const [key, k] of owner){
        const [x, y] = key.split(",").map(Number);
        const above = owner.get(`${x},${y - 2}`);
        if (above !== undefined && above < k && owner.get(`${x},${y - 1}`) === k) put(img, x, y, pal[0]);
    }
    const trunk = ramp("#2a1a14", "#3e2618");
    for(let y = base - 3; y < base + 2; y++){
        put(img, cx, y, trunk[1]);
        put(img, cx + 1, y, trunk[0]);
    }
}
const STEEL = ramp("#252a36", "#3e4554", "#5e6878", "#87919f", "#b4bcc6", "#e4e9ee");
const CLOTH = ramp("#9a8e98", "#c4bab8", "#e6ded6", "#fbf6ec");
const YELLOW = ramp("#8a4a14", "#b8701a", "#e0a224", "#f6c840", "#fde488", "#fff6c8");
const GLASS = ramp("#162438", "#22384e", "#345470", "#4f7896", "#7aa4be", "#b2d4e2");
const WARM = ramp("#9a5a20", "#d4902e", "#f6c45a", "#ffe69a", "#fff8dc");
const hline = (img, x0, x1, y, c)=>{
    for(let x = x0; x <= x1; x++)setPx(img, x, y, c);
};
const vline = (img, x, y0, y1, c)=>{
    for(let y = y0; y <= y1; y++)setPx(img, x, y, c);
};
function ball(img, cx, cy, r, pal) {
    for(let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)for(let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++){
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy > r * r + 0.3) continue;
        setPx(img, x, y, pick(pal, sphereLight(dx, dy, r + 0.5) * 1.25 - 0.18, x, y, 0.3));
    }
}
function trainLoco(body) {
    const w = 128;
    const h = 56;
    const img = createImage(w, h);
    for(let y = 8; y < 44; y++)for(let x = 2; x < w - 2; x++){
        if (x < 14 && y < 8 + (14 - x)) continue;
        const stripe = y >= 28 && y < 33;
        setPx(img, x, y, stripe ? pick(CLOTH, 0.8, x, y, 0.2) : y < 12 ? body[4] : pick(body, 0.62 - (y - 8) / 120, x, y, 0.3));
    }
    {
        for(let y = 14; y < 24; y++)for(let x = 8; x < 24; x++)if (!(x < 14 && y < 8 + (14 - x) + 6)) setPx(img, x, y, pick(GLASS, 0.6 - (y - 14) / 20, x, y, 0.3));
    }
    for (const wx of [
        40,
        60,
        80,
        100
    ]){
        for(let y = 15; y < 23; y++)for(let x = wx; x < wx + 12; x++)setPx(img, x, y, pick(GLASS, 0.55, x, y, 0.3));
    }
    ball(img, 5, 36, 2, WARM);
    rect(img, 30, 4, 60, 4, STEEL[3]);
    rect(img, 96, 2, 14, 6, STEEL[2]);
    for(let y = 34; y < 42; y += 2)hline(img, 50, 90, y, body[1]);
    rect(img, 108, 34, 12, 6, YELLOW[3]);
    for (const bx of [
        18,
        92
    ]){
        rect(img, bx - 2, 44, 30, 4, STEEL[1]);
        for (const wx of [
            bx + 4,
            bx + 20
        ])ball(img, wx, 50, 5, STEEL);
    }
    rect(img, 0, 40, 4, 4, STEEL[2]);
    selOutline(img, 0.4);
    return img;
}
function trainCar(RED) {
    const w = 160;
    const h = 56;
    const img = createImage(w, h);
    for(let y = 8; y < 44; y++)for(let x = 0; x < w; x++){
        const band = y >= 30 && y < 35;
        setPx(img, x, y, band ? RED[3] : y < 11 ? STEEL[3] : pick(CLOTH, 0.7 - (y - 8) / 90, x, y, 0.3));
    }
    for(let y = 4; y < 8; y++)hline(img, 4, w - 5, y, STEEL[2 + (y === 4 ? 1 : 0)]);
    for (const wx of [
        8,
        26,
        44,
        100,
        118,
        136
    ]){
        for(let y = 14; y < 26; y++)for(let x = wx; x < wx + 14; x++)setPx(img, x, y, x === wx + 7 ? CLOTH[1] : pick(GLASS, 0.5 - (y - 14) / 30, x, y, 0.3));
    }
    for (const dx of [
        64,
        80
    ]){
        for(let y = 12; y < 42; y++)for(let x = dx; x < dx + 14; x++)setPx(img, x, y, x === dx || x === dx + 13 ? STEEL[1] : y < 26 ? pick(GLASS, 0.5, x, y, 0.3) : STEEL[3]);
    }
    for (const bx of [
        12,
        118
    ]){
        rect(img, bx - 2, 44, 32, 4, STEEL[1]);
        for (const wx of [
            bx + 4,
            bx + 22
        ])ball(img, wx, 50, 5, STEEL);
    }
    selOutline(img, 0.4);
    return img;
}
// End Easy Scene adaptation. Rex Video coastal railway begins here.
export const style = {lighting:false, shadows:false};
export function describe(prompt = '') {
  const scene = /雪山|雪原|雪景|雪地|冬日|冬天/.test(prompt) ? 'alpine' : 'coast';
  const time = /星夜|星空|月夜|夜晚|满月|夜色|深夜|夜幕|夜景|夜空|夜间|夜里/.test(prompt) ? 'night'
    : /白天|白昼|正午|晴天|蓝天|日间|午后/.test(prompt) ? 'day' : 'sunset';
  const color = /青色|青绿|青蓝|蓝色|蓝绿|绿皮|碧绿|青皮/.test(prompt) ? 'teal'
    : /黄色|明黄|黄皮|金黄.{0,3}(列车|火车)|金色.{0,3}(列车|火车)/.test(prompt) ? 'yellow' : 'red';
  const direction = /向左|往左|右到左|右往左|从右侧驶来/.test(prompt) ? 'left' : 'right';
  const lens = /推近|推进|靠近|拉近/.test(prompt) ? 'in' : /拉远|后退|退远|远离/.test(prompt) ? 'out' : 'track';
  return {scene,time,color,direction,lens};
}
const paints = {
  red:ramp('#4a1432','#7f1d32','#bc2938','#eb433d','#ff7953','#ffc676'),
  yellow:ramp('#612a2e','#984334','#cf7729','#ffd34b','#ffe57e','#fffabd'),
  teal:ramp('#122947','#115368','#137282','#19a5a2','#50e4c5','#b3ffe6')
};
const skies = {
  sunset:{
    stops:['#282058','#62529c','#ba6199','#fb7570','#ff9a56','#ffde81','#ffebaf'],
    clouds:['#602f67','#a24c72','#eb7463','#ffcf74'],sun:'#fffee2',
    sea:['#2e396b','#5b4c87','#c06078','#ff8764','#ffc274'],
    peak:['#6d4379','#915284','#c86a82','#ee8c7f'],snow:['#ffc298','#ffdcab','#fffeda'],haze:'#ffb078',
    hill:['#442654','#623461','#83426c','#9d5368'],trees:['#180f2e','#301737','#462042','#612447'],bridge:'#211736',edge:'#955264',shine:'#ffaa6a'
  },
  day:{
    stops:['#125eae','#227fcc','#30b2df','#60d2e8','#8ae8f1','#c6f9f0','#fffad1'],
    clouds:['#8dc6e0','#bcdef0','#e3f9fc','#fffdeb'],sun:'#ffffeb',
    sea:['#104f80','#1b93ac','#37c8bf','#80e6d1','#d5fff4'],
    peak:['#5e93ba','#73adc7','#8ec2ce','#b1dfdd'],snow:['#a3d3e7','#e1f3f6','#ffffea'],haze:'#ddffff',
    hill:['#226493','#2b8c9f','#4eb5ab','#7cd5b6'],trees:['#142a4b','#125665','#119578','#4db671'],bridge:'#192b49',edge:'#4a6581',shine:'#e8b17c'
  },
  night:{
    stops:['#0d0b29','#181445','#282370','#3d358d','#573fa6','#7265b3','#74aecb'],
    clouds:['#151c4e','#2b286a','#47389a','#8968c8'],sun:'#fff8ce',
    sea:['#0c102e','#161951','#312976','#524297','#6c7ec4'],
    peak:['#222558','#383878','#6e5b9d','#7266ae'],snow:['#887cc4','#a9bde6','#d3effa'],haze:'#8575ae',
    hill:['#101738','#22245d','#2a3870','#4a4b89'],trees:['#070d21','#0d1530','#181e42','#253560'],bridge:'#0b0c25',edge:'#2e2a50',shine:'#8a82b5'
  }
};
const {floor,round,abs,sin,cos,PI}=Math;
function canvas(w,h) {
  const c=document.createElement('canvas');
  c.width=w;c.height=h;return c;
}
function layer(img) {
  const c=canvas(img.width,img.height);
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data.buffer),img.width,img.height),0,0);
  return c;
}
function palette(arr,n) {
  const colors=ramp(...arr);
  return Array.from({length:n},(_,i)=>{
    const t=i/(n-1)*(colors.length-1);
    return mix(colors[floor(t)],colors[Math.min(floor(t)+1,colors.length-1)],t%1);
  });
}
function tile(ctx,c,x,y,w=c.width,h=c.height) {
  for(let p=round(wrapX(x,w))-w;p<ctx.canvas.width;p+=w)ctx.drawImage(c,p,round(y),w,h);
}
// Keep pixel diagonals hard and stable even on Metal.
function pixelLine(ctx,x0,y0,x1,y1,fill) {
  ctx.fillStyle=fill;
  const n=Math.max(1,Math.ceil(Math.max(abs(x1-x0),abs(y1-y0))));
  for(let i=0;i<=n;i++)ctx.fillRect(round(x0+(x1-x0)*i/n),round(y0+(y1-y0)*i/n),1,1);
}
function disk(ctx,x,y,r,fill) {
  ctx.fillStyle=fill;
  for(let dy=-r;dy<=r;dy++) {
    const b=round(Math.sqrt(r*r-dy*dy));
    ctx.fillRect(round(x)-b,round(y)+dy,b*2+1,1);
  }
}
function trainSprite(spec,p,isCar) {
  const body=paints[spec.color],im=isCar?trainCar(body):trainLoco(body);
  const night=spec.time==='night',day=spec.time==='day';
  const shade=rgb(night?'#151130':day?'#214561':'#521940');
  for(let y=0;y<im.height;y++)for(let x=0;x<im.width;x++) {
    if(!alphaAt(im,x,y)) continue;
    let c=getPx(im,x,y);
    const pane=GLASS.some(v=>v.every((b,i)=>b===c[i]));
    if(pane) {
      const lit=night||(!day&&(y<20||x%4===3));
      c=lit?pick(WARM,1-(y-14)*.058,x,y,.25):mix(c,rgb(p.haze),.19);
      if(y>=19&&(x%18===11||x%18===12))c=mix(c,shade,.65);
    } else c=mix(c,shade,night?.33:day?.07:.14);
    setPx(im,x,y,c);
  }
  // The livery follows the main body hue, with a handmade bar of reflected sunlight.
  for(let x=0;x<im.width;x++)if(alphaAt(im,x,8))setPx(im,x,8,rgb(p.shine));
  if(!isCar) {
    vline(im,33,13,41,body[1]);vline(im,34,13,41,body[4]);
    for(let x=48;x<93;x+=3)vline(im,x,34,41,body[2]);
    hline(im,14,21,25,body[0]);
    rect(im,20,4,6,4,STEEL[1]);rect(im,18,3,9,2,STEEL[3]);
    rect(im,100,11,18,2,body[1]);rect(im,6,34,3,3,WARM[4]);
  }
  return layer(im);
}
function landscape(w,h,seaY,spec,p,seed) {
  const n=spec.time==='night', ice=spec.scene==='alpine';
  const sunX=round(w*(spec.direction==='left'?.64:.36));
  const sunY=round(seaY*(ice?.39:.61)),r=round(Math.min(w,h)*(n?.104:.143));
  const sky=createImage(w,seaY+1),colors=palette(p.stops,42);
  for(let y=0;y<=seaY;y++)for(let x=0;x<w;x++){
    let col=pick(colors,y/seaY,x,y,.42);
    const dist=Math.hypot(x-sunX,y-sunY);
    const amount=Math.exp(-dist*dist/(r*r*2.55));
    col=mix(col,rgb(n?'#babafa':p.sun),floor(amount*11)/14);
    setPx(sky,x,y,col);
  }
  const bg=layer(sky),g=bg.getContext('2d');
  disk(g,sunX,sunY,r,p.sun);
  if(n)for(let k=0;k<13;k++) {
    const a=hash(k,22,seed)*6.28,b=hash(k,23,seed)*r*.81;
    disk(g,sunX+b*sin(a),sunY+b*cos(a),1+floor(hash(k,2,3)*r*.135),'#f4e6bf');
  }
  const cloudPal={hi:rgb(p.clouds[3]),base:rgb(p.clouds[2]),shade:rgb(p.clouds[1]),deep:rgb(p.clouds[0])};
  const clouds=[0,1].map(i=>{
    const c=createImage(W,seaY);
    for(let j=0;j<8;j++){
      const x=round(j*W/8+hash(i,j,seed)*60);
      const y=round(seaY*(i===0?.67+hash(j,3,seed)*.24:.02+hash(j,4,seed)*.40));
      cloud(c,x,y,round(27+hash(j,i+1,seed)*76),cloudPal,j+9*i+seed,i===0?.34:.71);
    }
    return layer(c);
  });
  const mountains=[0,1].map(i=>{
    const src=createImage(W,H);
    const summit=ice?104+68*i:196+14*i;
    const A=(ice?1:.41)*(i?.72:1);
    const top=x=>ridge(x,summit,[[2,43*A,.47+i*1.2],[5,14*A,1.1+i],[9,8*A,.6],[21,3*A,1.5]],ice?14:6,seed+i);
    mountainRange(src,top,ramp(...(i?p.hill:p.peak)),ramp(...p.snow),ice?103+21*i:0,rgb(p.haze),180+23*i,seed+i*4);
    if(i&&ice)for(let x=0;x<W;x+=5)fir(src,x,Math.min(228,top(x)+7),7+round(hash(x,10,7)*14),ramp(...p.hill),seed+x);
    return layer(src);
  });
  const water=createImage(w,h-seaY),sea=palette(p.sea,18);
  for(let y=0;y<water.height;y++)for(let x=0;x<w;x++) {
    const f=y/water.height;
    const wave=.21*(vnoise(x,y*6,18,seed)-.5);
    const glint=clamp01(1-abs(x-sunX)/(r*(.75+f*1.45)));
    const c=pick(sea,.80-f*.8+wave,x,y,.4);
    setPx(water,x,y,mix(c,rgb(p.shine),round(glint*6)/12));
  }
  return {sky:bg,clouds,mountains,water:layer(water),sunX,sunY,r};
}
function bridgeLayer(p,depth) {
  const c=canvas(156,depth),g=c.getContext('2d');
  const box=(x,y,w,h,f)=>{g.fillStyle=f;g.fillRect(x,y,w,h)};
  box(0,0,156,2,p.shine);box(0,2,156,5,p.bridge);
  box(0,7,156,1,p.edge);box(0,8,156,2,p.bridge);
  for(let x=0;x<156;x+=6)box(x,2,3,2,p.edge);
  for(let x=0;x<156;x+=13){
    box(x,9,2,14,p.bridge);
    const flip=(x/13)%2===0;
    for(let j=0;j<3;j++)pixelLine(g,x,flip?9+j:20+j,x+13,flip?20+j:9+j,p.bridge);
    box(x,21,13,2,p.bridge);
    box(x,23,13,1,p.edge);
  }
  for(let i=0;i<15;i++)box(46+2*i,9+i*2,64-i*4,2,p.bridge);
  box(65,22,26,depth,p.bridge);box(65,30,2,depth,p.edge);
  box(69,32,4,depth,p.edge);box(80,32,6,depth,'#090e20');box(60,depth-8,36,8,p.bridge);
  return c;
}
function shoreLayer(p,seed,ice){
  const im=createImage(W,96), rng0=rng(seed+342);
  const rock=ramp(...p.hill), leaf=ramp(...p.trees);
  const level=x=>round(91-19*(1+cos((x-146)*2*PI/W))+.4*(vnoise(x,0,18,seed)-.5)*29);
  for(let x=0;x<W;x++){
    let y0=level(x);
    for(let y=y0;y<96;y++)setPx(im,x,y,pick(rock,.70-.024*(y-y0)+.24*(vnoise(x,y,4,seed)-.5),x,y,.4));
  }
  for(let i=0;i<72;i++){
    const x=floor(rng0()*W);
    if(x>128&&x<168)continue;
    if(ice||rng0()>.75)fir(im,x,level(x)+5,round(9+rng0()*20),leaf,seed+i);
    else{
      const y=level(x)-round(5+rng0()*8),w=6+round(rng0()*10);
      rect(im,x,y,w,level(x)-y+3,rock[2]);rect(im,x,y,2,level(x)-y+3,rock[1]);
      for(let j=0;j<3;j++)rect(im,x+j-1,y-j-1,w+2-j*2,1,leaf[1]);
      for(let j=2;j<w-1;j+=4)rect(im,x+j,y+2,2,2,rng0()<.62?WARM[3]:rock[0]);
    }
  }
  // In the mountains this becomes a lookout with a beacon on the summit.
  const x=146,y=level(x);
  rect(im,x-11,y-4,23,7,rock[0]);rect(im,x-6,y-31,12,30,leaf[0]);
  for(let j=0;j<29;j++){
    const col=(j>10&&j<16)?rgb('#bc483f'):rgb('#fff3ca');
    rect(im,x-5,y-30+j,10,1,mix(col,rock[2],.28));rect(im,x+1,y-30+j,4,1,mix(col,rock[1],.65));
  }
  rect(im,x-8,y-31,16,2,leaf[0]);rect(im,x-5,y-39,10,8,leaf[0]);rect(im,x-4,y-38,8,6,WARM[4]);
  for(let k=0;k<6;k++)rect(im,x-7+k,y-40-k,14-2*k,1,leaf[0]);
  rect(im,x,y-49,1,6,leaf[0]);
  return {img:layer(im),lightY:y-35};
}
export default function build({T,width,height,prompt,scene,seed,seconds}){
  const spec=describe(prompt),p=skies[spec.time];
  const left=spec.direction==='left',d=left?-1:1, ice=spec.scene==='alpine', night=spec.time==='night';
  const w=round(width/4),h=round(height/4),wide=w>h;
  const sea=round(h*(wide?.535:.512)),rail=round(h*(wide?.675:.638)),base=round(h*.809);
  const frame=canvas(w,h),g=frame.getContext('2d');
  g.imageSmoothingEnabled=false;
  const tex=new T.CanvasTexture(frame);
  tex.colorSpace=T.SRGBColorSpace;
  tex.minFilter=tex.magFilter=T.NearestFilter;
  tex.generateMipmaps=false;
  scene.background=tex;
  const L=landscape(w,h,sea,spec,p,seed);
  const town=shoreLayer(p,seed,ice);
  const loco=trainSprite(spec,p,false),car=trainSprite(spec,p,true);
  const bridge=bridgeLayer(p,base-rail);
  const bank=createImage(480,116);
  for(let x=0;x<480;x++){
    const y=round(94+14*cos(x*.036)+5*sin(x*.17));
    vline(bank,x,y,116,rgb(p.trees[0]));
    if(x%12===0)fir(bank,x,y+4,round(8+24*hash(x,0,seed)),ramp(...p.trees),seed+x);
  }
  const shore=layer(bank);
  const structure=canvas(w,h),b=structure.getContext('2d');b.imageSmoothingEnabled=false;
  const box=(ctx,x,y,a,z,fill)=>{ctx.fillStyle=fill;ctx.fillRect(round(x),round(y),round(a),round(z))};
  return ({u,t})=>{
    const f=clamp01((u-.04)/.93),k=smooth(f);
    const zoom=spec.lens==='in'?.88+.47*k:spec.lens==='out'?1.35-.47*k:1.02+.055*sin(PI*k);
    // Fixed world speed for the wheels. Camera dolly follows at a slower rate.
    const nose=round(w*(.34+.52*u)),travel=t*133+w*.52*u;
    const xcam=d*t*133;
    g.drawImage(L.sky,0,0);
    if(night)for(let j=0;j<124;j++){
      const x=hash(j,1,seed)*w,y=hash(j,2,seed)*sea;
      if(Math.hypot(x-L.sunX,y-L.sunY)<L.r+1)continue;
      const s=sin(t*2.5+j*84);
      g.globalAlpha=.6+s*.32;box(g,x,y,1,1,'#ffffff');
      if(s>.7&&j%8===0){box(g,x-1,y,3,1,'#fffde8');box(g,x,y-1,1,3,'#fffde8')}
    }
    g.globalAlpha=.65;tile(g,L.clouds[0],-xcam*.041,0);
    g.globalAlpha=.92;tile(g,L.clouds[1],-xcam*.071,0);
    g.globalAlpha=1;
    for(let j=0;j<7;j++){
      const x=round((left?1:-1)*(w*.45-u*w*.98)-j*d*12+w*.5);
      const y=round(sea*.41+sin(t*.75+j*.43)*4+j*3);
      const a=round(2.5*sin((t+j*.085)*7.1));
      pixelLine(g,x-4,y-a,x,y,p.hill[0]);pixelLine(g,x,y,x+4,y-a,p.hill[0]);
    }
    const mh=round(.90*sea);
    for(let i=0;i<2;i++)tile(g,L.mountains[i],-xcam*(i?.15:.085),sea-mh,480,mh);
    g.drawImage(L.water,0,sea);
    const townX=-xcam*.31+(left?w*.12:w*.74)-146;
    tile(g,town.img,townX,sea-92);
    for(let x=wrapX(townX+146,W);x<w;x+=W) {
      const y=sea-92+town.lightY;
      g.globalAlpha=.6+.4*sin(t*2.4);disk(g,x,y,2,'#fff8ae');
      g.globalAlpha=1;
    }
    for(let i=0;i<290;i++){
      const r=hash(i,38,seed),x=wrapX(hash(i,2,seed)*w-t*(1+7*r)*d,w);
      const y=sea+3+r*(h-sea),phase=(1+sin(1.9*t+i*16))*.5;
      const bright=abs(x-L.sunX)<L.r*(.38+1.08*r)*(.25+hash(i,5,seed));
      g.globalAlpha=bright?.96:phase*.35;
      box(g,x,y,1+phase*(bright?10:7),1,bright?p.sun:p.sea[4]);
    }
    g.globalAlpha=1;
    b.clearRect(0,0,w,h);
    // Project both ends from the same bridge grid. Snapping a whole period
    // first would make a distant pier jump several pixels on each zoom step.
    const phase=wrapX(xcam,bridge.width);
    for(let j=-3;j<=3;j++){
      const x0=round(w/2+(j*bridge.width-phase)*zoom);
      const x1=round(w/2+((j+1)*bridge.width-phase)*zoom);
      b.drawImage(bridge,x0,rail,x1-x0,base-rail);
    }
    b.save();
    if(!left){b.translate(w,0);b.scale(-1,1)}
    const tx=w-nose;
    const th=round(56*zoom),ty=rail-th;
    const cab=round(128*zoom),cw=round(160*zoom),gap=round(4*zoom);
    b.drawImage(loco,tx,ty,cab,th);
    const wheels=(x,offsets)=>{
      for(const q of offsets){
        const cx=x+round(q*zoom),cy=ty+round(th*50/56),a=-travel/5;
        disk(b,cx,cy,round(3*zoom),p.bridge);
        box(b,cx-1,cy-1,2,2,p.edge);
        box(b,cx+cos(a)*2.5*zoom,cy+sin(a)*2.5*zoom,1,1,p.shine);
      }
    };
    wheels(tx,[22,38,96,112]);
    for(let x=tx+cab+gap;x<w;x+=cw+gap){
      box(b,x-gap-2,rail-round(15*zoom),gap+3,4,p.bridge);
      b.drawImage(car,x,ty,cw,th);
      wheels(x,[16,34,122,140]);
    }
    // Thin exhaust bursts follow the moving stack, then drift with the wind.
    for(let j=9;j>=0;j--){
      const age=(t*6%1+j)/10;
      const id=floor(t*6)-j;
      b.globalAlpha=.28*(1-age);
      disk(b,tx+(102+age*116)*zoom,ty-(2+age*(18+hash(id,1,seed)*22))*zoom,
           round((2+age*10)*zoom),night?'#d3d3fa':p.clouds[0]);
    }
    b.globalAlpha=1;
    if(spec.time!=='day') {
      for(let j=0;j<57;j++){
        const half=round(j*.19);
        b.globalAlpha=(1-j/57)*.48;
        box(b,tx+round(5*zoom)-j,rail-round(20*zoom)-half,1,1+half*2,'#fff6b9');
      }
    }
    b.globalAlpha=1;
    b.restore();
    g.drawImage(structure,0,0);
    // Mirror the moving train and trusses in the sea, displacing each scanline separately.
    for(let j=0;j<h-base;j++){
      g.globalAlpha=.56-.33*j/(h-base);
      const offset=round((.5+j*.09)*(sin(j*2.6+t*3.1)+.65*cos(j*1.3-t*2.7)));
      g.drawImage(structure,0,base-1-round(j*2.25),w,1,offset,base+j,w,1);
    }
    g.globalAlpha=1;
    tile(g,shore,-xcam*1.8,h-116);
    if(ice)for(let j=0;j<128;j++){
      const z=.35+.65*hash(j,7,seed);
      const x=wrapX(hash(j,9,seed)*w-(xcam*.32+sin(t*1.6+j)*8)*z,w);
      const y=wrapX(hash(j,3,seed)*h+t*39*z,h);
      g.globalAlpha=z*.77;box(g,x,y,z>.9?2:1,z>.9?2:1,'#f7fafb');
    }
    g.globalAlpha=1;
    tex.needsUpdate=true;
  };
}
