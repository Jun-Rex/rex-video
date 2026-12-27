# 从一句话到可改的动效

`studio` 是 Rex Video 的无界面渲染模式，和剪辑共用同一个 Skill、命令行和本机配置。用户在支持工具的助手里说需求。助手可以选预设，也可以编写独立场景，自己看图、改分镜，再交片。所有示例在仓库根运行，每次换一个新的输出目录。

## 第一次出片

先按[快速开始](../QUICKSTART.md)准备渲染依赖，运行 `./scripts/rex-video doctor`。确认 `capabilities.studio.ok`。用 Python 入口时把下方的 `./scripts/rex-video` 换成 `python3 scripts/rex_video.py`。示例使用本地帧渲染，不要求另外部署导演模型。

```sh
./scripts/rex-video render examples/eclipse.js --kind canvas \
  --size 720x960 --fps 30 --seconds 6 --out cuts/eclipse
./scripts/rex-video result cuts/eclipse
```

![日食观测示意，太阳渐渐被遮挡，日冕显现后重新复圆](eclipse.jpg)

这里是对当前助手先前写好的[动画源码](../examples/eclipse.js)进行回放。作品用于演示可控动画，物理尺度和时间已做艺术处理。

## 选工具

可以先听取[拍法建议](../references/directions/README.md)，给整个项目传入[品牌](brand.md)，再用[画幅校样](proof.md)看同一时刻在手机与大屏上的表现。行业建议不限制镜头选择。

| 任务 | 能力与入口 |
| --- | --- |
| 给软件、业务、品牌做产品片 | [7 类 HTML 镜头](studio-presets.md)，包括玻璃图表、设备样机、网页展示、标题和透明贴纸 |
| 对话、代码、引导点击、步骤和字幕 | [18 类社区适配镜头](community.md)，需 JSX 可选库 |
| 自己设计画面 | [HTML、SVG、Canvas、Three.js](studio-browser.md) 或 [React 和 Remotion 单文件组件](studio-jsx.md) |
| 安排动效跟拍点 | [声音分析](studio-beats.md) 与 [Oil UI 弹簧](studio-motion.md) |
| 同题多案、看图修正 | [抽帧、触边与切口叠帧](studio-review.md) |
| 透明叠加或其他比例 | [导出与透明度核验](studio-encode.md) |
| 让 MCP 客户端执行 | [MCP 配置](mcp.md)，由宿主提供分镜，按作业 ID 查询和读取拼图 |

```sh
./scripts/rex-video render --preset glass-dashboard --seconds 4 --out cuts/dashboard
./scripts/rex-video render --preset overlay-sticker --size 720x720 --fps 60 \
  --seconds 2.2 --format mov --out cuts/alpha
./scripts/rex-video render examples/film-loop.js --kind three \
  --size 720x960 --fps 60 --seconds 3 --out cuts/reel
```

单个预设省略 `--props` 会使用目录里的演示数据。用 `--props ./data.json` 传自己的 JSON 对象。调用 `catalog` 查看每种预设的名称、后端与示例字段。图表使用用户提供的数值。字幕用经授权的台词。不要将演示数字当作实绩发布。

## 让助手做三案并自己选

同样的主题可以先从材质、构图、字体、动势中挑至少两项做出差异。只想快速定稿的用户无需操作选版界面。下面的命令重放[三个设计方向](../examples/directions.json)，用户正常使用时由助手在幕后生成和提交这些决定。

```sh
./scripts/rex-video run --mode studio '给 Rex Video 做一个偏橙色的动感片头' \
  --decision examples/directions.json --out cuts/options
```

返回 `awaiting_selection` 时，先打开回执的 `board`。首屏是首、中、尾等帧的组合图，更多页见 `report`。依据标题准确性、视觉焦点、动作与原句是否吻合、末帧是否可读选择。示例中 B 的字排和暖色更符合要求。将理由和修改放入下一个作业。

```sh
./scripts/rex-video run --json-stdin <<'JSON'
{
  "mode":"studio","prompt":"用第二版，落版留足阅读时间",
  "previous":"cuts/options","out":"cuts/chosen",
  "decision":{"select":"b","reason":"橙色字排最符合动感要求",
    "patches":[{"scene":0,"seconds":3,"props":{"phrases":["说一句","排镜头","出短片"]}}],
    "append":[{"kind":"preset","preset":"organic-gradient","seconds":2,
      "props":{"title":"Rex Video","subtitle":"让想法动起来","accent":"#ff8650"}}]
  }
}
JSON
```

再次修改成片时，`previous` 指向成片作业，`select` 为 `main`。按 0 起算的镜号改 `source`、`props` 或 `seconds`，其余镜头沿用原计划。单方向也可先用 `preview:true`。每版独立保存。要独立重放或手改，复制 `project.json` 到新文件，改后用 `--decision` 重新提交。外部 WAV 需再次显式提供。若要复用已经渲染的成片做剪辑，交给 `run --mode edit --media`。该模式下的主工程是场景与时间线 JSON，原剪辑入口仍能导出 FCPXML。

## 给节奏配动作

```sh
./scripts/rex-video run --mode studio --audio ./authorized.wav \
  '按重音设计一个八秒片头' --out cuts/onsets
```

助手读取 `audio_brief` 的起音、停顿和剪辑建议，按用户要求分配各镜时长。用 `./scripts/rex-video submit cuts/onsets --json-stdin` 提交完整分镜。支持的场景可直接用 `ctx.pulse` 推动字重、位移、缩放或运动速度。自写场景可以用 `ctx.spring(time, 'pop')` 计算弹簧位置。没有写入响应逻辑的场景不会因为放入音轨就自行编舞。提供的音频会混入成品，超长截尾，短音补静音。只有确认有权使用的本机 WAV 可以作为输入。

## 机器调用契约

- 已有分镜的助手可一次性向 `run --json-stdin` 传 `{"mode":"studio","prompt":"原句","out":"新目录","decision":{…}}`。也可先取得 brief，再提交决策对象。宿主自己写源码，不把用户文本拼进 shell。
- 决策可指定 `brand`、`audit_frames`、`width`、`height`、`fps`、`format`、`background`、`preview`。默认 1280×720、30 fps、MP4。宽高为 64 至 4096 的偶数，总像素不超过 9,437,184。帧率支持 1 至 60 的整数。每镜 0.1 至 120 秒，每个方向 1 至 64 镜，总长最多 600 秒。按累计帧数确定实际时长，每镜最少一帧。高分辨率长片会占用大量临时空间。
- 用 `scenes` 表示一条时间线，或用 2 至 4 个 `variants` 表示多案。每案有唯一 `id` 和 `scenes`。每镜填 `kind`、`seconds`。预设附 `preset` 与 `props`。自写镜头附 `source`，可附 `props`。禁止给场景源码提供额外文件、网络地址、外部执行命令或凭据。
- 检查 `board`、`report`、可选 `seams`，必要时对照视频逐帧确认。触边可能是刻意近景。自动检查不能判断所有美术、物理、穿模和语义问题。当前助手要能看图才可宣称做过视觉验收。
- 可播放预览为 `video`。请求的透明 MOV、WebM 或 PNG 序列在 `master`，仅有透明内容的场景才有有效透明区域。PNG 只含图像。成品回执附摘要。不要对外分享包含原素材或私人路径的整个作业目录。

当前仅对 macOS 环境做过完整测试。使用离线 Chromium、同帧复查和网络限制，无需开放服务。请审核外来程序，只运行信任的自包含源码。不能原样导入任意 npm 工程、多文件网站或依赖在线资源的场景。
