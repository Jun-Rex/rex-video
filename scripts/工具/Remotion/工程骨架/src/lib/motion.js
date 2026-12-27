import { random } from 'remotion';

// 动效小工具：每个函数按「现在几秒 t、从几秒开始 t0」算出一个姿态 {x, y, sx, sy, rot, o}，
// 用 css(姿态1, 姿态2, …) 叠起来变成 style。时间一律写全片秒数（从句级时间戳抄，镜头里用 useGlobalTime()）。
// 这些是校招02 审过的动法（落下、弹出、一压一弹、抛进去、翻面、滑进滑出、盖章、晃、抖），各自什么时候用见画面技能 动效.md。

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, k) => a + (b - a) * k;
// a 是 ±Infinity（如 fade 不填收走时间）时按「永远没到 / 早就过了」算，不然 (t-∞)/(∞-∞) 得 NaN，opacity 变 NaN 等于不透明，淡入失效
export const seg = (t, a, b) => (Number.isFinite(a) ? clamp((t - a) / (b - a)) : a < 0 ? 1 : 0);
export const ease = k => { k = clamp(k); return k * k * (3 - 2 * k); };
export const easeOut = k => 1 - Math.pow(1 - clamp(k), 3);
export const easeIn = k => Math.pow(clamp(k), 3);
export const backOut = k => { k = clamp(k); const s = 1.9; return 1 + (s + 1) * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2); };

// 关键帧：times 递增（秒，相对 t0），values 同长，中间线性
const keys = (dt, times, values) => {
  if (dt <= times[0]) return values[0];
  for (let i = 1; i < times.length; i++) if (dt < times[i]) return lerp(values[i - 1], values[i], (dt - times[i - 1]) / (times[i] - times[i - 1]));
  return values[values.length - 1];
};

const BASE = { x: 0, y: 0, sx: 1, sy: 1, rot: 0, o: 1 };
// 把几个姿态叠起来：位移、角度相加，缩放、透明度相乘。缩放的中心由元素的 transformOrigin 定（道具要在脚底，<Prop> 已设好）。
export const css = (...poses) => {
  const p = poses.reduce((a, b) => ({ x: a.x + (b.x ?? 0), y: a.y + (b.y ?? 0), sx: a.sx * (b.sx ?? b.s ?? 1),
    sy: a.sy * (b.sy ?? b.s ?? 1), rot: a.rot + (b.rot ?? 0), o: a.o * (b.o ?? 1) }), BASE);
  return { opacity: p.o, transform: `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) rotate(${p.rot.toFixed(2)}deg) scale(${p.sx.toFixed(4)}, ${p.sy.toFixed(4)})` };
};

// 还没到 t0 就藏着；到了就显示（给只想「到点出现」的东西）
export const show = (t, t0, t1 = Infinity) => ({ o: t >= t0 && t < t1 ? 1 : 0 });

// 淡入淡出：t0 开始淡入，t1 开始淡出（不填就不出）
export const fade = (t, t0, t1 = Infinity, dur = 0.3) => ({ o: Math.min(seg(t, t0, t0 + dur), 1 - seg(t, t1, t1 + dur)) });

// 纸卡落下：从上方 from 像素处落到原位，前三分之一时间出满，位置和大小带回弹，角度 rot 匀速回正
export const drop = (t, t0, { dur = 0.5, from = -60, rot = -6 } = {}) => {
  const k = seg(t, t0, t0 + dur), b = backOut(k);
  return { o: seg(t, t0, t0 + dur / 3), y: lerp(from, 0, b), s: lerp(0.92, 1, b), rot: lerp(rot, 0, k) };
};

// 贴图从地上冒出来：先压扁再拉长回正（transformOrigin 要在脚底）
export const pop = (t, t0, dur = 0.5) => {
  const b = backOut(seg(t, t0, t0 + dur));
  return { o: seg(t, t0, t0 + 0.08), sx: lerp(1.35, 1, b), sy: lerp(0.2, 1, b) };
};

// 一压一弹再左右晃两下：道具被喂进东西、被砸中、被点名时。amt 越大越猛（0.8 喂纸，1.4 收尾大动）
export const jolt = (t, t0, amt = 1) => {
  const dt = t - t0;
  if (dt < 0 || dt > 0.4) return {};
  return { sx: keys(dt, [0, 0.08, 0.18, 0.32], [1, 1 + 0.08 * amt, 1 - 0.04 * amt, 1]),
    sy: keys(dt, [0, 0.08, 0.18, 0.32], [1, 1 - 0.1 * amt, 1 + 0.06 * amt, 1]),
    rot: keys(dt, [0, 0.07, 0.15, 0.23, 0.32], [0, -3 * amt, 2.4 * amt, -1.2 * amt, 0]) };
};
// 好几次 jolt：times 是时间点列表
export const jolts = (t, times, amt = 1) => times.reduce((p, t0) => { const j = jolt(t, t0, amt); return { sx: (p.sx ?? 1) * (j.sx ?? 1), sy: (p.sy ?? 1) * (j.sy ?? 1), rot: (p.rot ?? 0) + (j.rot ?? 0) }; }, {});

// 抛进去：从原位往 (dx, dy) 抛（比如漏斗口），先飞过头顶再落进去、越来越小，最后消失。落进去那一刻是 t0 + 0.5，接 jolt
export const toss = (t, t0, { dx, dy, lift = 80 }) => {
  const dt = t - t0;
  if (dt <= 0) return {};
  const a = easeOut(seg(dt, 0, 0.32)), b = easeIn(seg(dt, 0.32, 0.5));
  return { x: dt < 0.32 ? lerp(0, dx * 0.7, a) : lerp(dx * 0.7, dx, b), y: dt < 0.32 ? lerp(0, dy - lift, a) : lerp(dy - lift, dy, b),
    s: dt < 0.32 ? lerp(1, 0.45, a) : lerp(0.45, 0.25, b), o: 1 - seg(dt, 0.46, 0.52) };
};

// 翻面：横向压扁到一半时换面。返回 {pose, back}：back 为 true 时显示背面
export const flip = (t, t0, dur = 0.5) => {
  const k = ease(seg(t, t0, t0 + dur));
  return { pose: { sx: Math.max(0.001, Math.abs(Math.cos(k * Math.PI))) }, back: k >= 0.5 };
};

// 滑进滑出：一句一组的卡片从右边滑进、到 tOut 往左滑出
export const slide = (t, tIn, tOut = Infinity, { dist = 360, dur = 0.4 } = {}) => {
  const a = easeOut(seg(t, tIn, tIn + dur)), b = easeIn(seg(t, tOut, tOut + dur));
  return { x: lerp(dist, 0, a) - dist * b, o: Math.min(a, 1 - b) };
};

// 盖章 / 砸下红字：从 2.2 倍砸到原大，落地瞬间抖一下
export const stamp = (t, t0, { dur = 0.18, rot = -8 } = {}) => {
  const k = easeIn(seg(t, t0, t0 + dur)), after = t - t0 - dur;
  const s = after > 0 && after < 0.25 ? shake(t, 6 * (1 - after / 0.25), 'stamp') : {};
  return { o: seg(t, t0, t0 + 0.04), s: lerp(2.2, 1, k), rot, ...s };
};

// 轻轻晃：干等、紧张、发呆的人和物。amt 度，period 秒一个来回，phase 让几个人不同步
export const sway = (t, { amt = 2, period = 2, phase = 0 } = {}) => ({ rot: amt * Math.sin((t / period + phase) * 2 * Math.PI) });

// 抖：每帧换一个随机位移（按帧号取随机数，渲几遍都一样）
export const shake = (t, amt, seed = 'shake') => {
  const f = Math.floor(t * 24);
  return { x: (random(`${seed}-x-${f}`) - 0.5) * 2 * amt, y: (random(`${seed}-y-${f}`) - 0.5) * 2 * amt };
};
