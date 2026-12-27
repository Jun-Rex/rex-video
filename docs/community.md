# 可编辑的社区镜头

在支持本机命令的助手里说「做一段教学动画，给出三个导出按钮，移动鼠标点第二个，再提示保存位置」。助手可用 `tutorial-spotlight` 做示意。需要展示真实应用时请提供有权使用的录屏，按钮示意不能当操作证据。

这些预设使用 [JSX 渲染环境](studio-jsx.md)。先设置相应的 node_modules 目录。用 `./scripts/rex-video catalog` 查看 `studio.presets` 中每个预设的说明和完整 example。把 example 的字段替换成所需内容。程序只读取 props 中的数据，不执行展示的代码片段。

```sh
./scripts/rex-video run --json-stdin <<'JSON'
{
  "mode":"studio",
  "prompt":"做一段教学动画，点击第二个按钮，再逐词强调操作顺序。",
  "out":"cuts/export-hint",
  "decision":{
    "width":1280, "height":720, "fps":30, "format":"mp4",
    "scenes":[
      {"kind":"preset","preset":"tutorial-spotlight","seconds":3,
       "props":{"title":"导出选项","options":["保存草稿","导出视频","复制时间线"],"target":2,"callout":"点这里保存成片"}},
      {"kind":"preset","preset":"karaoke-caption","seconds":2,
       "props":{"title":"记住这一步","words":["先检查","再导出"],"marks":[0,1],"accent":"#b6f36d"}}
    ]
  }
}
JSON
```

## 选择镜头

| 预设 | 用途 | 传入字段 |
| --- | --- | --- |
| karaoke-caption | 逐词色块高亮 | title，words |
| caption-focus | 底部字幕焦点 | words |
| lower-third | 姓名条，可设透明叠加 | name，role |
| audio-pulse | 起音驱动的柱列动画 | title |
| dialogue | 交替气泡 | title，messages，最多 5 句 |
| notification-stack | 通知逐张进场 | title，notifications，最多 4 条 |
| tutorial-spotlight | 点击示意 | title，options，target（从 1 数），callout |
| prompt-flow | 输入、提交与任务清单 | prompt，agentName，features |
| process-pills | 步骤组装 | title，prompt，steps |
| code-review | 对比两版代码并标记不同的行 | title，before 和 after 均为文本行数组 |
| story-timeline | 顺序点亮节点 | title，steps |
| chapter-ruler | 移动刻度与章节 | title，chapters |
| causal-map | 因果标签与结论 | pairs 数组的每项含 origin 和 result，另传 outcome |
| before-after | 两侧文字与数值滑动比较 | beforeLabel，before，afterLabel，after 均用文本 |
| metric-recap | 指标计数，最多三项 | title，metrics 数组，每项含 label、数字 value、文本 suffix |
| spotlight-reveal | 扫光揭题 | eyebrow，title |
| whip-pan | 甩镜连接两个标题 | fromTitle，toTitle |
| brand-card | 首字徽标和品牌落版 | brand，slogan |

- `accent` 可选六位十六进制颜色。`transparent:true` 移去底层背景，保留前景卡片和文字。透明交付需选择[支持透明的格式](studio-encode.md)。
- 两种词字幕都可额外给 `marks`，每个词对应一个从本镜起点算起的秒数，按严格递增顺序排列。未传时按时长均分。若尚无词时戳，均分只适合动效示意。
- `audio-pulse` 在检测到起音时随事件脉冲变化，未提供事件时显示程序波形。它不显示真实频谱。
- 使用短文案，先看试渲染结果，再调整过长词句、换行和色彩。章节进度与示意按钮取自输入数据，不会读取真实应用或跟踪鼠标。

[原作者、上游组件和改动](../scripts/studio/community/UPSTREAM.md) · [MIT 许可](../scripts/studio/community/LICENSE.vibe-motion)

## 跨镜头的颜色与字体

18 个 JSX 镜头都读取项目的 `brand.colors` 和 `brand.fonts`。以下例子可放入 Studio 的 `decision`。第一镜使用项目强调色，第二镜单独换成浅黄色。修改项目配色不会覆盖该例外。

```json
{
  "width": 720, "height": 960, "fps": 30,
  "brand": {
    "name": "松林咖啡",
    "colors": {
      "background": "#21150d", "foreground": "#fff3cf",
      "primary": "#8d4c29", "secondary": "#bd742b",
      "accent": "#ea943c", "muted": "#cca773"
    },
    "fonts": {
      "heading": "Georgia, Songti SC, serif",
      "body": "Arial, PingFang SC, sans-serif"
    }
  },
  "scenes": [
    {"kind":"preset", "preset":"dialogue", "seconds":3,
     "props":{"title":"今日手冲", "messages":["想喝一点果香？","试试新到的浅烘豆。"]}},
    {"kind":"preset", "preset":"brand-card", "seconds":2,
     "props":{"brand":"松林咖啡", "slogan":"在松林里，慢一点。", "accent":"#f8db94"}}
  ]
}
```

- `heading` 控制主标题和重要数字，`body` 用于辅助文案。代码内容保留等宽字体。所列字体应在渲染机上可用，缺失时浏览器按字体栈回退。
- 强调色优先用于色块、进度和高亮。品牌卡片的文字按实际底色选择前景；强调色文字和底色太接近时改用品牌前景。透明叠层合入真实底片后需再次核对。
- 标题、姓名条、对话等先测本机字形宽度。内容过长时允许换行，避免把整段话缩成极细的一行。代码、逐词字幕和刻度标签的空间固定，仍需按实际画幅检查。长段落可拆成两镜，不要为了容纳字数而删掉原文。
