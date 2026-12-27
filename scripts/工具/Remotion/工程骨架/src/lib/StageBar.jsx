import { css, drop, seg } from './motion';
import { useGlobalTime } from './time';
import { C, FONT } from './kit';

// 顶部阶段进度条（校招02、校招03 用过）：讲到哪段亮哪段，讲过的变灰。放在镜头表里当一个常驻镜头。
// stages: [{ k: '12 月', sub: '滚动招聘' }, …]，最后一格可以 { k: 'Rex', dark: true } 用深色；
// on: 每格点亮的全片秒数（和 stages 一样长）；from: 进度条落下来的秒数。
export const StageBar = ({ stages, on, from, x = 600, y = 26, w = 260 }) => {
  const t = useGlobalTime();
  if (stages.length !== on.length) throw new Error('StageBar：stages 和 on 要一样长');
  const cur = on.filter(s => t >= s).length - 1;
  return (
    <div style={{ position: 'absolute', left: x, top: y, display: 'flex', gap: 14, fontFamily: FONT, ...css(drop(t, from, { from: -60, rot: 0 })) }}>
      {stages.map((s, i) => {
        const now = i === cur, done = i < cur, k = seg(t, on[i], on[i] + 0.3);
        return <div key={s.k} style={{ width: w, height: 64, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12,
          fontSize: 32, fontWeight: 800, transform: `scale(${now ? 1 + 0.08 * (1 - Math.abs(2 * k - 1)) : 1})`,
          background: now ? (s.dark ? C.ink : C.amber) : done ? '#E3D9CB' : 'rgba(251,246,236,.85)', color: now ? '#FBF6EC' : done ? '#8F857B' : C.ink,
          border: '2px solid rgba(43,37,48,.15)' }}>{s.k}{s.sub && <span style={{ fontSize: 24, fontWeight: 600 }}>{s.sub}</span>}</div>;
      })}
    </div>
  );
};
