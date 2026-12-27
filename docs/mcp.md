# 让当前 AI 通过 MCP 使用 Rex Video

客户端需要支持本机 MCP stdio。你正在使用的 AI 负责读懂用户需求、编写分镜和选择剪辑点。Rex Video 接收结构化决定，在本机渲染、剪辑并检查导出文件。MCP 模式无需任何指定模型、模型权重或推理服务。

## 在客户端注册本地命令

先按[试跑指南](../QUICKSTART.md)配好本地工具链。使用带有官方 Python MCP 2 SDK 的解释器，已用 SDK 2.3.0 验证。若没有 SDK，也能直接使用 [Skill 和 CLI](../SKILL.md)。

在本机创建一个专用于视频作业的目录。用真实绝对路径替换下列示意值。根据客户端的配置格式，将这段对象加入 MCP 服务器列表。启动器可执行文件位于仓库的 `scripts` 下。

```json
{
  "command": "/path/to/rex-video/scripts/rex-video",
  "args": ["mcp", "--root", "/path/to/jobs"],
  "env": {
    "MCP_PY": "/path/to/mcp-env/bin/python",
    "BRUSH": "/path/to/rex-video/.runtime",
    "PLAYWRIGHT_BROWSERS_PATH": "/path/to/rex-video/.runtime/browsers"
  }
}
```

客户端启动进程的 `PATH` 要能找到渲染环境的 Python、Node.js、ffmpeg 和 ffprobe。客户端若不继承终端环境，可在它的 `env` 或 Rex Video 的本地配置中提供所需路径。服务通过标准输入输出通信。不要把私有路径或密钥提交到仓库。

## 从一句话到生成

用户可以说「七秒横屏，红纸折成小船，向左穿过石桥，不加字幕」。后面的步骤由宿主 AI 完成。

1. 调用 `rex_video_catalog`，传 `{}` 查看场景清单，或传 `{"route":"origami"}` 获取一种场景的说明与示例。
2. 调用 `rex_video_create`。保留用户原话并给出 `decision`。每镜的 `start` 和 `end` 是该生成镜头内的入出点，单位为秒。示例参数如下。

```json
{
  "prompt": "七秒横屏，红纸折成小船，向左穿过石桥，不加字幕",
  "decision": {
    "width": 1920, "height": 1080, "fps": 24,
    "scenes": [
      {
        "route": "origami", "prompt": "红纸折成小船，顺水向左穿过石桥。",
        "seconds": 7, "start": 0, "end": 7, "speed": 1,
        "transition": "cut", "caption": "", "en": ""
      }
    ]
  }
}
```

3. 保存返回的 `job`。调用 `rex_video_status`，只传 `job` 字段及其原值。收到 `running` 就稍后再查，避免重复发起。完成后 `video` 是相对于授权作业根目录的路径。`review` 表示应打开本地回执并核对成片。失败时检查本地的 `launch.json`、`job/rex-video.json` 和 `job/process.log`。

## 剪一条授权原片

只有本机用户在启动参数里追加 `"--input", "/path/to/input.mp4"` 并重新连接后，才提供 `rex_video_edit`。一次仅接受一条普通 MP4 或 MOV。先调用 `rex_video_catalog`，它会额外返回 `input`，包含 `id`、宽高及 `seconds`。**元数据不能用于判断画面内容**。没有足够依据时，请用户指明时间段，勿凭空猜测。

例如从原片第 1 秒剪到第 4 秒。所有 `shots` 使用固定的 `master` 和原片时间轴，结束时间不得超过原片时长。

```json
{
  "prompt": "只要原片第1秒到第4秒，横屏，原声，不加字幕。",
  "decision": {
    "width": 1920, "height": 1080, "fps": 24,
    "shots": [
      {
        "id": "master", "start": 1, "end": 4, "speed": 1,
        "transition": "cut", "caption": "", "en": ""
      }
    ]
  }
}
```

每次剪辑在作业目录中复制整条原片，不带同名字幕。MCP 工具参数不接受文件路径、执行命令、模型配置或任意输出目录。宿主 AI 会看到原始提示、分镜、授权媒体的尺寸时长和工具响应。分享时只取已核对过的成片。需要批量素材、转写或对已有作业进行改剪时，请使用 [CLI](../PORTABLE.md)。

## 从行业参考到品牌继承

先把用户的原话放在 `rex_video_catalog` 的 `prompt` 字段。例如 `{"prompt":"给松林咖啡做五秒新品预告"}`。返回的 `directions` 列出行业编号与名称，`suggestions` 给出最多两个相关参考。要深入了解某一项，传 `{"direction":"food"}`，读取 `direction.approaches` 中的构图、材质、镜头、节奏和声音建议。两种查询都只查本地参考库，不读取授权原片或音轨，也不启动渲染。未匹配时助手仍可自由设计。

空对象 `{}` 可查完整目录、行业编号和已授权媒体的摘要。旧的 `route` 查询保持可用。每次最多传 `prompt`、`direction`、`route` 中的一项。

在 `rex_video_studio` 的 `decision.brand` 中给出用户确认的品牌规范。方向或单镜需要例外时，再传局部品牌对象，或用 `brand:false` 关闭该层继承。徽标可用 `logo:false` 单独关闭。自定义 HTML、Canvas 和 JSX 源码可以读取 `ctx.brand`。显式绘制的固定颜色、字形和图片仍需助手核对。

```json
{
  "prompt": "给松林咖啡做一张暖琥珀色新品预告，先看预览。",
  "decision": {
    "width": 960,
    "height": 540,
    "fps": 30,
    "brand": {
      "name": "松林咖啡",
      "colors": {"primary": "#5A3019", "accent": "#E79B40", "background": "#1C1610", "foreground": "#FFF5D8"}
    },
    "audit_frames": [43, 46, 49],
    "preview": true,
    "scenes": [
      {"kind":"preset", "preset":"organic-gradient", "seconds":3, "props":{"title":"松林咖啡","subtitle":"新豆上市"}},
      {"kind":"preset", "preset":"kinetic-type", "seconds":2, "brand":{"colors":{"accent":"#F5B466"}}, "props":{"phrases":["新豆上市","松林咖啡"]}}
    ]
  }
}
```

`brand.tokens` 接收内嵌的 DTCG 数据对象。徽标的 `brand.logo.src` 仅接收已授权的 PNG、JPEG 或 WebP base64 数据地址。不要提交本机路径、远程网址、凭据或未获授权的品牌资产。使用私有徽标前，先确认当前客户端可以读取相关内容。

`audit_frames` 是额外希望看到的全片帧号，首帧为 0。预览将这些时刻加入抽帧。在选版请求中也能传入 `decision.brand`、`decision.audit_frames` 和 `decision.patches` 中的局部 `brand`。检查 `rex_video_status` 的 `diagnostics`，按 `variant`、`scene`、`frame` 和可选 `end` 定位 `code` 对应的提示。镜号和帧号从 0 开始，结束帧计入范围。最多返回 80 条结构化索引，`diagnostic_count` 为可索引的问题总数。状态不转发画面文案和本机路径。没有诊断也需要看图，尤其留意有意叠字、品牌色和 Canvas 绘制的文字。

## 多方案预览与选版

`rex_video_studio` 用于自定义动画和商业镜头。在 `rex_video_catalog` 传入空对象，查看 `studio.presets` 中的镜头、参数示例，以及可用的画幅与格式。下面的调用先生成两个方向的预览。想直接出片时只传 `scenes`。单方向也可设置 `preview: true`，方向名为 `main`。

```json
{
  "prompt": "做两种青色片头，先看预览。",
  "decision": {
    "width": 1280,
    "height": 720,
    "fps": 60,
    "format": "mp4",
    "variants": [
      {
        "id": "glow",
        "scenes": [
          {
            "kind": "preset",
            "preset": "organic-gradient",
            "seconds": 3,
            "props": {"title": "Rex Video", "subtitle": "一句话剪片", "accent": "#43c6aa"}
          }
        ]
      },
      {
        "id": "type",
        "scenes": [
          {
            "kind": "preset",
            "preset": "kinetic-type",
            "seconds": 3,
            "props": {"phrases": ["一句话", "一条片"], "kicker": "Rex Video", "accent": "#43c6aa"}
          }
        ]
      }
    ]
  }
}
```

用 `rex_video_status` 查询作业。返回 `awaiting_selection` 后，`board` 指向本地预览拼图，`ids` 给出可选的方向。这时还没有成片。默认只返回相对路径和摘要。若用户允许当前客户端读取预览，再传 `{"job":"上次返回的作业编号","image":true}`，工具会将该作业的 JPEG 拼图作为第二项 MCP 内容返回。客户端可将图像转给模型，使用私有数据时请核对客户端的处理方式。

多页作业的 `pages.board` 与 `pages.seams` 分别是抽帧和切点拼图页数。传 `{"job":"上次返回的作业编号","image":true,"sheet":"seams","page":1}` 读取第一页切点拼图。页码从 1 开始，未指定时返回 `board` 第一页。

当前助手查看后可以选择最佳方向，并在同一回合再次调用 `rex_video_studio`。把示例中的 `previous` 换成上次返回的作业编号。下面只修改第一个镜头，编号从 0 开始。无需改动时省略 `patches`。

```json
{
  "prompt": "选第一版，主色调改成蓝紫色。",
  "previous": "rex-video-00000000000000000000000000000000",
  "decision": {
    "select": "glow",
    "patches": [
      {"scene": 0, "props": {"title": "Rex Video", "subtitle": "一句话剪片", "accent": "#7469ff"}}
    ]
  }
}
```

每次选版都会生成新作业，旧版仍保留。需要续接片尾时可在 `decision` 内加入 `append`，传入与 `scenes` 相同格式的镜头数组。也可以根据完成后的抽帧，修正该作业的某个镜头。成功后 `video` 是可播放的 MP4，`master` 是请求的母版文件或 PNG 序列目录。查看渲染结果仍需检查字幕、节奏、透明层和末帧。

## 自定义镜头与授权音轨

自定义镜头的 `kind` 可选 `html`、`svg`、`canvas`、`three`、`jsx`，通过 `source` 传完整的离线场景。不要在镜头里引用本机路径、网络资源或执行系统命令。外部依赖须在渲染端另行准备。示例展示一个随音轨事件改变大小的小球。

```json
{
  "prompt": "蓝绿色小球从左移到右，跟音轨上的短促敲击一起放大。",
  "use_audio": true,
  "decision": {
    "width": 640,
    "height": 360,
    "fps": 60,
    "format": "mov",
    "background": "#0a1626",
    "scenes": [{
      "kind": "canvas",
      "seconds": 3,
      "source": "function render({g, width, height, progress, pulse}) { g.fillStyle = '#31ffe0'; g.beginPath(); g.arc(70 + (width - 140) * progress, height / 2, 28 + 32 * pulse, 0, Math.PI * 2); g.fill(); }"
    }]
  }
}
```

需要音轨时，由用户在服务启动参数追加 `"--audio", "/path/to/authorized.wav"` 并重新连接。一次仅授权一条 WAV。空参数 `rex_video_catalog` 会在本机临时复制这条 WAV，分析开头至多 600 秒，返回时长、估算节奏、前 24 个候选动作和切点秒数及前 12 个停顿时间。没有稳定拍速时 `tempo` 可能为空，缺少分析依赖时 `analysis` 为 `unavailable`。未授权 WAV 时不会返回音轨摘要。新建动画显式传入 `use_audio: true` 后才把这条音轨保存到作业目录。后续选版或修正自动沿用该作业的音轨，会复核当前授权的内容并将同一份 WAV 复制到新作业。不要再传 `use_audio`。未提供 WAV 时省略此项，`pulse` 为零。目录仅供本机授权使用，请勿直接共享整个作业。
