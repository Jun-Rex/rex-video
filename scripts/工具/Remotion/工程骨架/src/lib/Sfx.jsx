import { Audio, Sequence, staticFile } from 'remotion';
import { FILM } from '../film-config';

// 音效层（校招03 收进来）：素材库 工具/素材库/音效/ 的音效，响指往后八个由 工具/素材库/拟音.py 合成（FDE04），新工程.py 拷到 public/audio/sfx/。
// 只放在东西落地、盖章、数字跳、划线、揭晓这些点上，音量压在人声下（下面的默认值校招03 审过）。
// 用法：镜头表里加一个从 0 到全片的镜头，内容 <Sfx cues={[[0.15, '章'], [4.9, '啵'], …]} />（全片秒数）；
// 某一处要调音量写成 [秒, '啵', 0.2]，计数这类长的只要响一截写成 [秒, '数', 0.16, 0.8]。加了音效后真峰值常超，导出前照剪辑技能「响度」压一下。
const FILE = { 章: '盖章.mp3', 嗖: '嗖.m4a', 啵: '啵.m4a', 叮: '叮.m4a', 闪: '闪光.mp3', 数: '计数.mp3', 成: '成功.mp3', 响: '响指.wav', 炸: '大水花.wav', 溅: '小水花.wav', 翻: '翻牌.wav', 灌: '灌满.wav', 撕: '撕纸.wav', 破: '气球破.wav', 浪: '大浪.wav' };
const VOL = { 章: 0.32, 嗖: 0.22, 啵: 0.28, 叮: 0.22, 闪: 0.22, 数: 0.16, 成: 0.22, 响: 0.9, 炸: 0.5, 溅: 0.4, 翻: 0.6, 灌: 0.5, 撕: 0.5, 破: 0.5, 浪: 0.4 };
// 有的文件头上有一段没声音，跳过去，cue 写的那一秒就是响的那一秒
const 空 = { 章: 1.667 };
export const Sfx = ({ cues }) => (
  <>
    {cues.map(([s, k, v, 响], i) => {
      if (!FILE[k]) throw new Error(`Sfx：没有音效「${k}」，可用：${Object.keys(FILE).join(' ')}`);
      return (
        <Sequence key={i} from={Math.round(s * FILM.fps)} durationInFrames={Math.round((响 ?? 4) * FILM.fps)} name={`音效 ${k}`}>
          <Audio src={staticFile(`audio/sfx/${FILE[k]}`)} trimBefore={Math.round((空[k] ?? 0) * FILM.fps) || undefined} volume={v ?? VOL[k]} />
        </Sequence>
      );
    })}
  </>
);
