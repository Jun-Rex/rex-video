import { useEffect, useState } from 'react';
import { cancelRender, continueRender, delayRender, staticFile } from 'remotion';

// 配音每 1/24 秒的音量（0..1）：public/voice-env.js，由 工具/流程脚本/声音包络.py 从定稿配音算出来，配音换了要重算。
// 没有这份文件也能渲（只放 Rex 的姿势、不说话的镜头）；要跟着配音张嘴时才必须有。
let loading = null;
const load = () => (loading ??= fetch(staticFile('voice-env.js')).then(r => (r.ok ? r.text() : '')).then(t => {
  const m = t.match(/VOICE_ENV = (\[[^\]]*\])/);
  if (!m) loading = null;   // 没有就别记住「没有」：补上文件后不用重开预览
  return m ? JSON.parse(m[1]) : null;
}));

// 返回 voiceAt(全片秒数) → 0..1。enabled（这一帧要跟配音张嘴）时没有音量文件就报错；不张嘴时一直返回 0 也没关系
export const useVoice = (enabled = true) => {
  const [env, setEnv] = useState(undefined);   // undefined 还在读，null 没有这份文件
  const [h] = useState(() => delayRender('读声音包络'));
  useEffect(() => { load().then(e => { setEnv(e); continueRender(h); }).catch(cancelRender); }, [h]);
  if (enabled && env === null) throw new Error('要跟着配音张嘴，得有 public/voice-env.js（里面有 VOICE_ENV）：用 工具/流程脚本/声音包络.py 生成');
  return t => (env ? env[Math.max(0, Math.min(env.length - 1, Math.round(t * 24)))] || 0 : 0);
};
