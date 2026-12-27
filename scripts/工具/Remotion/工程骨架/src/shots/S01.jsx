import { AbsoluteFill } from 'remotion';
import { css, drop, stamp } from '../lib/motion';
import { useGlobalTime } from '../lib/time';

// 示例镜头：时间一律写全片秒数（从句级时间戳抄），用 useGlobalTime() 拿现在几秒，动法从 lib/motion.js 挑（见画面技能 动效.md）。
// 画面只由时间决定：不用 Math.random()、Date.now()，要随机用 remotion 的 random('种子')。
const TITLE = '示例镜头';
export const S01 = () => {
  const t = useGlobalTime();
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', fontFamily: '"PingFang SC"', color: '#2B2530' }}>
      <div style={{ fontWeight: 800, fontSize: 110, ...css(drop(t, 0.3, { from: -80 })) }}>{TITLE}</div>
      {t >= 1.2 && <div style={{ position: 'absolute', top: 640, fontWeight: 900, fontSize: 64, color: '#D9553F', border: '6px solid #D9553F',
        borderRadius: 12, padding: '0 20px', ...css(stamp(t, 1.2)) }}>盖章</div>}
    </AbsoluteFill>
  );
};
