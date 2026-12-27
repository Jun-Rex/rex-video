import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import data from '../data/captions.json';

// 字幕层：文字和时间照抄 字幕切条.py 出的 字幕.json（拷成 src/data/captions.json），别手改，改字幕改源文件再拷。
// 样式是校招01 定下来的（白字、深色半透明底条），下面一行是每条的 en，离底 80 px，见剪辑技能「字幕」。
export const Captions = () => {
  const t = useCurrentFrame() / useVideoConfig().fps;
  const cue = data.cues.find(c => t >= c.start && t < c.end);
  if (!cue) return null;
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 80 }}>
      <div style={{ fontFamily: '"PingFang SC", sans-serif', textAlign: 'center', color: '#FFFFFF', lineHeight: 1.25,
        background: 'rgba(43, 37, 48, .72)', padding: '4px 18px', borderRadius: 4 }}>
        <div style={{ fontWeight: 600, fontSize: 46 }}>{cue.text}</div>
        {cue.en && <div style={{ fontWeight: 500, fontSize: 30, opacity: .85 }}>{cue.en}</div>}
      </div>
    </AbsoluteFill>
  );
};
