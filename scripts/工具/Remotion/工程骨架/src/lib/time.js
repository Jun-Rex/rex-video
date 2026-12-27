import { createContext, useContext } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';

// 镜头里拿「全片秒数」：Film 给每个镜头包一层 ShotStart（镜头起点秒），这里加上镜头内帧号。
// 小川动作、台词时间、声音包络都按全片秒数走，换镜头不跳。
export const ShotStart = createContext(0);
export const useGlobalTime = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return useContext(ShotStart) + frame / fps;
};
