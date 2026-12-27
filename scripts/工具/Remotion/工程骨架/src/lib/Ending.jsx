import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { backOut, ease, easeOut, lerp, seg } from './motion';
import { FONT } from './kit';
import { Sfx } from './Sfx';

// 原系列可选结尾（建工程时加 --关注片尾）：最后一句说完，切到一张干净的纸面：中间是毛茸茸小川的圆头像（求关注的样子），
// 下面一个红色「＋ 关注」按钮；鼠标从右下角快速滑过来点一下（啵），头像换成第二张（被关注了、开心），按钮变「✓ 已关注」（叮）。
// 两张头像是生图（工具/素材库/结尾/：原图 结尾-求关注.png、结尾-已关注.png，缩成 720 的 ending-ask.jpg、ending-followed.jpg 由新工程.py 拷到 public/img/），按钮、鼠标、动效是代码。
// t0 = 结尾开始秒（全片末尾预留三秒），Film.jsx 自动取。
const T = { in: [0, .3], button: .35, move: [.95, 1.35], click: 1.45, swap: 1.5, leave: [2.3, 2.7] };
const AV = { x: 960, y: 420, r: 265 };              // 头像中心、半径
const BTN = { y: AV.y + AV.r + 125, w: 380, h: 114 }; // 按钮中心高度、大小
const RED = '#FE2C55';
const useT = () => { const f = useCurrentFrame(), { fps } = useVideoConfig(); return f / fps; };

const Cursor = ({ x, y, s }) => (
  <svg width="92" height="92" viewBox="0 0 24 24" style={{ position: 'absolute', left: x, top: y, transform: `scale(${s})`, transformOrigin: '4px 3px',
    filter: 'drop-shadow(0 4px 6px rgba(0,0,0,.25))' }}>
    <path d="M4 2.5 L4 19 L8.3 15 L11.2 21.3 L14 20 L11.1 13.8 L17 13.8 Z" fill="#111" stroke="#FFF" strokeWidth="1.4" strokeLinejoin="round" />
  </svg>
);

export const Ending = ({ t0 }) => {
  const t = useT() - t0;
  if (t < 0) return null;
  const bg = ease(seg(t, T.in[0], T.in[1]));
  const av = backOut(seg(t, .05, .45));
  const bt = backOut(seg(t, T.button, T.button + .35));
  // 鼠标：右下角外面快速滑进来，停在按钮上点一下（缩一下），之后往右下慢慢让开
  const mv = easeOut(seg(t, T.move[0], T.move[1])), lv = ease(seg(t, T.leave[0], T.leave[1]));
  const cx = lerp(1980, AV.x + 30, mv) + 140 * lv, cy = lerp(1120, BTN.y - 8, mv) + 100 * lv;
  const press = Math.sin(Math.PI * seg(t, T.click - .06, T.click + .12));
  const done = t >= T.swap, sw = ease(seg(t, T.swap, T.swap + .15));
  const bounce = 1 + .07 * Math.sin(Math.PI * seg(t, T.swap, T.swap + .3));
  const ripple = seg(t, T.click, T.click + .45);
  return (
    <AbsoluteFill style={{ opacity: bg, background: 'radial-gradient(ellipse at 50% 42%, #FBF6EC 0%, #F3EBDC 70%)', fontFamily: FONT }}>
      {/* 头像：白圈 + 阴影，两张图叠着，点完淡到第二张 */}
      <div style={{ position: 'absolute', left: AV.x - AV.r, top: AV.y - AV.r, width: 2 * AV.r, height: 2 * AV.r, borderRadius: '50%', overflow: 'hidden',
        border: '12px solid #FFF', boxSizing: 'border-box', boxShadow: '0 22px 50px rgba(43,37,48,.22)', transform: `scale(${(av * bounce).toFixed(4)})` }}>
        <Img src={staticFile('img/ending-ask.jpg')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        <Img src={staticFile('img/ending-followed.jpg')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: sw }} />
      </div>
      {/* 按钮：红色「＋ 关注」，点完变白底「✓ 已关注」 */}
      <div style={{ position: 'absolute', left: AV.x - BTN.w / 2, top: BTN.y - BTN.h / 2, width: BTN.w, height: BTN.h, borderRadius: BTN.h / 2,
        background: done ? '#FFF' : RED, color: done ? '#8A8178' : '#FFF', border: done ? '3px solid #E4DACB' : '3px solid transparent', boxSizing: 'border-box',
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 54, fontWeight: 800, letterSpacing: 4,
        boxShadow: done ? '0 8px 20px rgba(43,37,48,.08)' : '0 12px 28px rgba(254,44,85,.35)', transform: `scale(${(bt * (1 - .06 * press)).toFixed(4)})` }}>
        {done ? '✓ 已关注' : '＋ 关注'}
      </div>
      {/* 点下去的一圈波纹 */}
      {ripple > 0 && ripple < 1 && <div style={{ position: 'absolute', left: AV.x + 30 - 90 * ripple, top: BTN.y - 8 - 90 * ripple, width: 180 * ripple, height: 180 * ripple,
        borderRadius: '50%', border: `4px solid ${RED}`, opacity: 1 - ripple }} />}
      {t >= T.move[0] && <Cursor x={cx - 12} y={cy - 9} s={1 - .15 * press} />}
      <Sfx cues={[[t0 + T.click, '啵', .32], [t0 + T.swap + .05, '叮', .28]]} />
    </AbsoluteFill>
  );
};
