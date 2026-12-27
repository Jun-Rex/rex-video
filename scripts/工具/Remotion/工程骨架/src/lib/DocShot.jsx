import { Img, interpolate, staticFile, useCurrentFrame, useVideoConfig, Easing } from 'remotion';

// 资料镜头：原文截图慢慢推近到要说的那句，再划黄线（画面技能「资料镜头」）。
// src        截图（public/ 下的路径）；size [宽, 高] 截图像素；lineH 原文一行多高（像素）
// box        要划的那句在截图里的位置 {x, y, w, h}；lines 那句占几行；lineW 每行划多长（占 box.w 的比例，最后一行常常短）
// frame      纸框在画面上的位置 {left, top, width, height}
// push       [开始, 结束]：镜头内第几秒开始推近、推到最近；mark [开始, 结束]：划线从第几秒划到第几秒
const MIN_LINES = 12; // 推到最近也要看得见 12 行原文，观众才知道是原文截图
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = Easing.bezier(0.33, 1, 0.68, 1);

export const DocShot = ({ src, size: [iw, ih], lineH, box, lines = 1, lineW = [],
  frame: { left = 160, top = 90, width = 1600, height = 900 } = {}, push = [0, 2.5], mark = [2.5, 3.5], style = {} }) => {
  if (ih < MIN_LINES * lineH) throw new Error(`资料截图只有 ${(ih / lineH).toFixed(1)} 行原文，至少要 ${MIN_LINES} 行：把截图上下多裁一些`);
  const t = useCurrentFrame() / useVideoConfig().fps;
  const kp = interpolate(t, push, [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const km = interpolate(t, mark, [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const cw = width, ch = height;
  const z0 = Math.max(cw / iw, ch / ih);
  const zMax = Math.max(z0, Math.min(ch / (MIN_LINES * lineH), (cw - 40) / box.w));
  const z = lerp(z0, zMax, kp);
  // 划线那句居中，但截图边不能露出纸框
  const cx = clamp(cw / 2 - (box.x + box.w / 2) * z, cw - iw * z, 0), cy = clamp(ch / 2 - (box.y + box.h / 2) * z, ch - ih * z, 0);
  const tx = lerp((cw - iw * z0) / 2, cx, kp), ty = lerp(0, cy, kp);
  const lh = box.h / lines;
  return (
    <div style={{ position: 'absolute', left, top, width, height, overflow: 'hidden', background: '#FBF6EC',
      borderRadius: 10, boxShadow: '0 18px 40px rgba(43,37,48,.18)', ...style }}>
      <Img src={staticFile(src)} style={{ position: 'absolute', left: 0, top: 0, width: iw, height: ih, transformOrigin: '0 0',
        transform: `translate(${tx}px, ${ty}px) scale(${z})` }} />
      {Array.from({ length: lines }, (_, i) => {
        const k = ease(clamp(km * lines - i)), w = box.w * (lineW[i] ?? 1);
        return k > 0 && <i key={i} style={{ position: 'absolute', left: box.x * z + tx - 6, top: (box.y + i * lh) * z + ty + 2,
          width: (w * z + 12) * k, height: lh * z - 4, background: 'rgba(242, 201, 76, .6)', mixBlendMode: 'multiply', borderRadius: 4 }} />;
      })}
    </div>
  );
};
