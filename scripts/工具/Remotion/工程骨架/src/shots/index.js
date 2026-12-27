import { S01 } from './S01';

// 镜头表：每个镜头的起止秒（全片时间），按实录或本期锁定时间轴填，镜头可带 join 指定入场转场。一个镜头一个文件 shots/SNN.jsx。
export const SHOTS = [
  { id: 's01', from: 0, to: DURATION, Shot: S01 },
];
