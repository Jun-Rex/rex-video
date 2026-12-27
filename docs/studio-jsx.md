# 在当前 AI 中生成 React 动画

当标题、标签、图表或界面随帧变化时，当前助手可以把一个普通 React 组件交给 Rex Video。宿主选分镜、主题和时长。每一帧由本机 React 和 Remotion 的 `@remotion/player` Thumbnail 渲染，随后在离线 Chromium 内截帧。

## 运行环境

准备本机的 Node、Chromium 和 Playwright 渲染依赖。将 `studio_modules` 设为包含下列包的 **node_modules 绝对路径**，或在当前终端设置 `REX_VIDEO_STUDIO_MODULES`。也支持已配置的 `remotion_modules` 或 `BRUSH/node_modules`。若只用于 Studio 渲染，优先使用 `studio_modules`，避免将本机运行库关联到导出的工程。

| 依赖 | 本轮实际测试版本 |
| --- | --- |
| react、react-dom | 18.3.1 |
| remotion、@remotion/player | 4.0.543，两者保持一致 |
| esbuild | 0.28.1 |
| @babel/parser | 7.24.1 |

组件以字符串传入。Node 只对源码做语法检查和转译，打包器从本机可信依赖构建固定的播放器，组件仅在浏览器内运行。工具不运行项目自己的打包配置、脚本、包管理器或安装钩子。相关依赖单独准备，使用前请核对 [Remotion 的授权](https://www.remotion.dev/docs/license/pricing)。

## 试做一张透明标题

从仓库根目录运行以下示例。它创建一个 60 fps 的横屏 MOV，标题从第 8 帧开始入场。标题之外的区域保持透明。

```sh
python3 - <<'PY' | ./scripts/rex-video run --json-stdin
import json
source = """
import {AbsoluteFill, Sequence, spring, useCurrentFrame, useVideoConfig} from 'remotion';

function Badge({text}: {text: string}) {
  const frame = useCurrentFrame();
  const {fps, width} = useVideoConfig();
  const k = spring({frame, fps, config: {damping: 16, stiffness: 140}});
  return <AbsoluteFill style={{justifyContent:'center', alignItems:'center'}}>
    <div style={{
      fontFamily:'sans-serif', fontWeight:700, fontSize:width * 0.08,
      padding:'0.28em 0.75em', background:'#143d36', color:'#b7fadd',
      borderRadius:99, opacity:Math.min(1,k), transform:'translateY('+((1-k)*80)+'px)'
    }}>{text}</div>
  </AbsoluteFill>;
}

export default function Scene({title}) {
  return <Sequence from={8}><Badge text={title}/></Sequence>;
}
"""
print(json.dumps({
    "mode":"studio", "out":"cuts/jsx-title", "prompt":"两秒透明标题，弹性入场",
    "decision":{"width":640,"height":360,"fps":60,"format":"mov","scenes":[
        {"kind":"jsx","seconds":2,"props":{"title":"Rex Video"},"source":source}
    ]}
}))
PY
```

返回的 `master` 指向透明母版，`video` 用于普通播放器查看。示例故意让首帧完全透明，质检会给出 `blank` 提醒，可在检查抽帧后确认效果。想换片名直接改 `props.title`，换一个输出目录即可。若只需抽帧评审，在 decision 中加 `"preview": true`。

## 单文件组件约定

- 用 `export default` 或具名导出 `Scene`。允许 TSX 类型标注，仅转译，不做类型检查。
- 用静态 import 引入 `react` 或 `remotion`。可以使用真实的 `useCurrentFrame`、`useVideoConfig`、`interpolate`、`spring`、`AbsoluteFill` 和 `Sequence`。不支持项目入口 `registerRoot`、多文件依赖、动态 import、require、外部字体、外部素材或 Node 接口。若要复用现有项目，请只取独立组件，移除外部依赖后再交给助手。
- 组件参数是展开的 `props` 和专有字段 `ctx`。后者提供本镜的 frame、time、progress、duration、width、height、fps、props、cues 和 pulse。时间单位为秒，帧号从 0 开始。Sequence 内的 `useCurrentFrame()` 相对 Sequence 开头，`ctx.frame` 仍相对本镜开头。
- 同一个帧号应给出相同画面。用帧号驱动运动，随机纹理请设定种子。不要依赖系统时间、真实播放时钟、网络、存储或异步加载。音轨由外层剪辑处理。全工程导入、媒体解码和异步 `delayRender` 工作流未接入。
