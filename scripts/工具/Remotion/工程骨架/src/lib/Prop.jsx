import { Img, staticFile } from 'remotion';
import { css, jolts, pop as popIn } from './motion';
import { useGlobalTime } from './time';

// 生图贴图道具（面试官、机器、等结果的人……，做法见生图技能 image-gen）：(x, y) 是脚底中点，height 是高度。
// pop：几秒从地上冒出来（不填就一直在）；jolt：几秒一压一弹（列表）；pose：再叠的姿态（sway、slide…，按全片秒数算好传进来）。
// children 叠在贴图上（比如机器身上的「skill」标签），跟着贴图一起动。
export const Prop = ({ src, x, y, height, pop, jolt = [], joltAmt = 1, pose = {}, flip = false, style = {}, children }) => {
  const t = useGlobalTime();
  if (pop !== undefined && t < pop) return null;
  const st = css(pop !== undefined ? popIn(t, pop) : {}, jolts(t, jolt, joltAmt), pose);
  return (
    <div style={{ position: 'absolute', left: x, top: y - height, height, transform: 'translateX(-50%)' }}>
      <div style={{ position: 'relative', height, transformOrigin: '50% 100%', ...st, ...style }}>
        <Img src={staticFile(src)} style={{ height, display: 'block', transform: flip ? 'scaleX(-1)' : undefined }} />
        {children}
      </div>
    </div>
  );
};
