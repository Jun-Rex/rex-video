import { AbsoluteFill } from 'remotion';
import { css, easeOut, fade, lerp, seg } from './motion';

// 数据镜头的常用零件（校招03 收进来）：配色、字体、镜头外壳、出处小字、计数器、纸卡、红章。
// 配色是纸上工作台水彩那套；别的风格在本期改 C。
export const C = { ink: '#2B2530', red: '#D9553F', amber: '#E9A23B', gray: '#A39A90', paper: '#FBF6EC', blue: '#3F6FB5', green: '#5E9E6E' };
export const FONT = '"PingFang SC", "Hiragino Sans GB", sans-serif';
export const NUM = '"DIN Alternate", "Avenir Next Condensed", "PingFang SC", sans-serif';

// 镜头外壳：t0 起 0.25 秒淡入、t1 前 0.25 秒淡出（t 用 useGlobalTime()）
export const Shot = ({ t, t0, t1, children }) => {
  const o = Math.min(seg(t, t0, t0 + 0.25), 1 - seg(t, t1 - 0.25, t1));
  return <AbsoluteFill style={{ fontFamily: FONT, color: C.ink, opacity: o }}>{children}</AbsoluteFill>;
};

// 出处小字：数字从哪来写在画面上（机构、标题、日期、样本）
export const Src = ({ t, t0, x, y, children, w = 1000, align = 'left' }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: w, textAlign: align, fontFamily: FONT, fontSize: 26, color: '#6E655D', letterSpacing: 1, zIndex: 5, ...css(fade(t, t0)) }}>{children}</div>
);

// 计数器：t0–t1 从 a 跳到 b（先快后慢），配音效「数」
export const count = (t, t0, t1, a, b) => Math.round(lerp(a, b, easeOut(seg(t, t0, t1))));

// 米白纸卡
export const Card = ({ x, y, w, h, style = {}, children }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, background: C.paper, borderRadius: 14,
    boxShadow: '0 14px 34px rgba(43,37,48,.16)', border: '2px solid rgba(43,37,48,.12)', ...style }}>{children}</div>
);

// 红章（字的样子；砸下来的动法用 motion.js 的 stamp，配音效「章」）
export const Stamp = ({ children, color = C.red, size = 56, style = {} }) => (
  <div style={{ display: 'inline-block', fontWeight: 900, fontSize: size, color, border: `6px solid ${color}`, borderRadius: 12,
    padding: '2px 22px', background: 'rgba(251,246,236,.6)', whiteSpace: 'nowrap', ...style }}>{children}</div>
);
