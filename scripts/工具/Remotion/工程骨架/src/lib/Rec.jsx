import { AbsoluteFill, Freeze, OffthreadVideo, staticFile, useVideoConfig } from 'remotion';
import { clamp, ease, lerp, seg } from './motion';

// 录屏镜头（教人用工具的片子）：画面用 工具/流程脚本/录网页.py 录的，鼠标照它记的轨迹另画，电脑录的时候多忙都不卡。
// 坐标一律写网页自己的（1600×900），从 录网页.py 的「看」截图上量。时间写全片秒数。
//   src   public/ 里的录屏
//   path  同名 .鼠标.json 的内容，[[录屏秒, x, y, '移'|'点'], …]
//   at    全片哪一秒放录屏的哪一秒，[[全片秒, 录屏秒], …]，中间匀速，想快就把两点拉近，想停就让录屏秒不变
//   cam   镜头，[[开始动的秒, 中心x, 中心y, 放大几倍, 动多久], …]，第一条是开场的样子
//   right 右边让出多少（0–1），放「照着说」小票时用
//   marks 荧光划线，[[秒, x, y, 宽, 高, 收走的秒], …]，从左往右划
//   rings 圈出来，[[秒, x, y, 半径], …]
const W = 1600, H = 900;

export const along = (at, t) => {
  if (t <= at[0][0]) return at[0][1];
  for (let i = 1; i < at.length; i++) if (t < at[i][0]) return lerp(at[i - 1][1], at[i][1], (t - at[i - 1][0]) / (at[i][0] - at[i - 1][0]));
  return at[at.length - 1][1];
};

const look = (cam, t) => {
  let now = cam[0].slice(1, 4);
  for (const [t0, x, y, z, dur = 0.9] of cam.slice(1)) {
    const k = ease(seg(t, t0, t0 + dur));
    now = [lerp(now[0], x, k), lerp(now[1], y, k), Math.exp(lerp(Math.log(now[2]), Math.log(z), k))];
  }
  return now;
};

const mouse = (path, s) => {
  let i = 0;
  while (i + 1 < path.length && path[i + 1][0] <= s) i++;
  const a = path[i], b = path[Math.min(i + 1, path.length - 1)];
  const k = b[0] > a[0] ? clamp((s - a[0]) / (b[0] - a[0])) : 0;
  const hit = path.filter(p => p[3] === '点' && p[0] <= s).at(-1);
  return { x: lerp(a[1], b[1], k), y: lerp(a[2], b[2], k), hit };
};

export const Rec = ({ t, src, path, at, cam, right = 0, marks = [], rings = [], accent = '#D62758', ring = '#2F5FE0', pointer = 58, hideMouse = false }) => {
  const { fps, width, height } = useVideoConfig();
  const base = width / W, s = along(at, t);
  const [cx, cy, z] = look(cam, t);
  const k = base * z, room = width * (1 - right);
  // 镜头不拍到网页外面。右边让位时，只要求看得见的那一块别露底
  const ox = clamp(room / 2 - cx * k, room - W * k, 0), oy = clamp(height / 2 - cy * k, height - H * k, 0);
  const m = path && mouse(path, s);
  const hitT = m?.hit ? s - m.hit[0] : Infinity;
  return (
    <AbsoluteFill style={{ overflow: 'hidden', background: '#fff' }}>
      <div style={{ position: 'absolute', left: ox, top: oy, width: W * k, height: H * k }}>
        <Freeze frame={Math.round(s * fps)}>
          <OffthreadVideo muted src={staticFile(src)} style={{ width: '100%', height: '100%', display: 'block' }} />
        </Freeze>
        {marks.map(([t0, x, y, w, h = 24, t1 = Infinity], i) => (
          <div key={i} style={{ position: 'absolute', left: x * k, top: (y - h / 2) * k, height: h * k, width: w * k * ease(seg(t, t0, t0 + Math.min(1.2, w / 500))),
            background: '#FFDD55', mixBlendMode: 'multiply', borderRadius: 5 * z, opacity: 1 - seg(t, t1, t1 + 0.3) }} />
        ))}
        {rings.map(([t0, x, y, r], i) => t >= t0 && (
          <div key={i} style={{ position: 'absolute', left: (x - r) * k, top: (y - r) * k, width: 2 * r * k, height: 2 * r * k, borderRadius: '50%', border: `11px solid ${accent}`, boxSizing: 'border-box',
            opacity: seg(t, t0, t0 + 0.12), transform: `scale(${lerp(1.5, 1, 1 - Math.pow(1 - seg(t, t0, t0 + 0.3), 3))})` }} />
        ))}
      </div>
      {m && !hideMouse && (
        <div style={{ position: 'absolute', left: ox + m.x * k, top: oy + m.y * k }}>
          {hitT < 0.6 && <div style={{ position: 'absolute', left: -60, top: -60, width: 120, height: 120, borderRadius: 60, background: ring,
            opacity: 0.42 * (1 - seg(hitT, 0.1, 0.6)), transform: `scale(${lerp(0.25, 1.15, 1 - Math.pow(1 - seg(hitT, 0, 0.6), 3))})` }} />}
          <svg width={pointer} height={pointer} viewBox="0 0 24 24" style={{ position: 'absolute', left: -pointer * 0.17, top: -pointer * 0.09, transformOrigin: '17% 9%',
            transform: `scale(${hitT < 0.22 ? 0.84 : 1})`, filter: 'drop-shadow(0 4px 6px rgba(0,0,0,.28))' }}>
            <path d="M4 2l15 12h-8l-4 7z" fill="#111" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
        </div>
      )}
    </AbsoluteFill>
  );
};
