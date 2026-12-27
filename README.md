<p align="center">
  <a href="https://rex.openduckframe.cn/">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/rex-video.png">
      <img src="docs/rex-video.gif" width="100%" alt="Rex Video · 月下亮起的城市，黄昏追车，水墨行舟">
    </picture>
  </a>
</p>

<p align="center"><strong>用一句话做动画，或从一堆素材里挑出你要的镜头。</strong><br>
给 AI 助手的本地视频工具 · Skill &nbsp; / &nbsp; CLI &nbsp; / &nbsp; MCP</p>

<p align="center">
  <a href="https://rex.openduckframe.cn/"><b>Rex 的个人主页</b></a>　·　
  <a href="https://rex.openduckframe.cn/#work/vfx">视效教程</a>　·　
  <a href="QUICKSTART.md">跑第一个镜头</a>　·　
  <a href="PORTABLE.md">接入 AI</a>　·　
  <a href="README.en.md">English</a>
</p>

## 用你正在用的 AI，当这条片的导演

> 给春日出游做一条横版七秒动画，一辆红色的蒸汽小火车，拖着三节车厢，从右往左穿过微缩山村。不要字幕。

![红色蒸汽机车驶过山村，镜头逐渐拉远](docs/spring-train.jpg)

助手读完 [Skill](SKILL.md)，选择微缩山村场景，写下[这份分镜](examples/spring-train.json)。Rex Video 生成三维动画和车轮拟音，导出 7 秒成片和时间线。这次没有启动第二个模型。

**默认不绑定模型，也不用填 API Key。** 让支持本地工具的 AI 助手读取整个技能目录。你说一句话，它负责规划和提交，Rex Video 在电脑上执行。

| 你的环境 | 从哪里开始 |
| --- | --- |
| 能加载 Skill 的 AI | 下载 [rex-video.zip](https://github.com/Jun-Rex/rex-video/releases/latest/download/rex-video.zip)，解压后保留整个文件夹，按客户端方式加载 [SKILL.md](SKILL.md)。 |
| 能调用终端的 AI | 使用 [CLI 和 JSON 接口](PORTABLE.md)，可先看素材和抽帧，再提交剪辑决定。 |
| 支持 MCP 的客户端 | [配置本地 MCP](docs/mcp.md)，提供场景目录、生成、授权单片剪辑与状态查询。 |
| 想自己选语音识别或导演程序 | [接入语音识别](docs/asr.md) · [接入独立导演](docs/director-command.md) |

## 让镜头延续同一个品牌

> 给「栖潮」独立旅店做一条 7 秒的海边秋日预告。松石蓝、浅沙色，有移过窗帘的日光、海面和最后落下的「栖潮」两字。要横版也要竖版。

![栖潮片头的三帧横版和同一时刻的竖版](docs/tide.jpg)

助手参考旅行和空间设计的拍法，创作了[一份画面程序](examples/tide.js)，用[一份品牌文件](examples/tide.json)控制色彩与字体。对照横竖版后，重新调整帘子和日光的位置。这是原创动画示意，未使用酒店实拍。

- [行业参考](references/directions/README.md)提供 12 类创作任务、24 种拍法。选题匹配时给助手一些构图、运镜和声音建议，允许自由发挥。
- [品牌配置](docs/brand.md)支持项目共享、单镜覆盖、本机标志与常用设计令牌导入。
- [画幅校样](docs/proof.md)在同一个时刻查看几个尺寸。HTML 与 JSX 的可见文字框会在实际渲染时逐帧检查，发现冲突会指出具体帧段。

```sh
./scripts/rex-video render examples/tide.js --brand examples/tide.json --size 1280x720 --seconds 7 --fps 24 --out cuts/tide
./scripts/rex-video proof cuts/tide --sizes 1280x720,720x960,720x1280 --out cuts/formats
```

## 题材不在镜头库里，也可以新写

> 竖版 3:4，做一条 6 秒的日全食动画。月球遮住太阳时有耀眼日冕，继续移动，直到太阳重新出现。不要字幕。

![从初亏、全食的日冕到复圆](docs/eclipse.jpg)

助手为这个请求编写了 [Canvas 场景](examples/eclipse.js)。看过生成的画面后，又调整日冕、颗粒和首尾运动。你也可以交给它 HTML、SVG、Three.js 或单文件 React / Remotion 组件。按[使用说明](docs/studio.md)准备本地依赖后，就能重放。

```sh
./scripts/rex-video render examples/eclipse.js --size 720x960 --fps 30 --seconds 6 --out cuts/eclipse
```

## 同一个想法，先试几个方向

![手机样机、品牌渐变、网页展示和玻璃数据图表](docs/motion-shots.jpg)

- **选镜头**　[7 类商业动效](docs/studio-presets.md)和 [18 类 React 镜头](docs/community.md)可以改主题、文案和数据。React 部分需要单独的运行库。
- **看图再改**　先比较 2–4 种设计方向，当前 AI 看真实帧后选择，能只改某个镜头。回执保留分镜、抽帧与切点前后图。
- **跟着声音动**　用授权 WAV 提取起音与停顿，给动作和切点不同的节奏。可调用[弹簧动效](docs/studio-motion.md)。
- **交付透明素材**　[导出](docs/studio-encode.md) MP4、ProRes 4444 MOV、VP9 WebM 或 PNG 序列。支持自定义宽高与最高 60 fps。

[查看完整步骤与可复制命令](docs/studio.md)

## 先让纸船动起来

![纸船从摊开、对折、成形到穿桥的四帧](docs/paper-boat.jpg)

只用终端也能试。准备 Python 3.11+、Node.js 22、FFmpeg 等[渲染依赖](QUICKSTART.md)后，运行下面的命令。

```sh
git clone https://github.com/Jun-Rex/rex-video.git
cd rex-video
./scripts/rex-video catalog
python3 examples/smoke.py --out cuts/boat
```

打开 `cuts/boat/run/render/result/film.mp4`。这个示例用[手写分镜](examples/paper-boat.json)，换掉纸色、季节和方向就能复跑。也可以回放上面的小火车。

```sh
./scripts/rex-video run --mode replay --plan examples/spring-train.json --out cuts/train
```

## 有素材就直接剪

> 只剪出海岸灯塔的四秒，不要字幕。

在一条 19 秒、4 个镜头的测试片上，助手查看 Rex Video 抽出的画面，选中第三镜的 11.25 到 15.25 秒。再说「加上字幕『暮色航标』」，就可以在原剪辑上改出下一版。

- 已有口播字幕，放一份同名 SRT 即可。语音识别默认关闭，可以[自行配置识别程序、模型和语言](docs/asr.md)。
- 在支持本地工具的客户端里，助手负责执行完整流程。只在普通终端传原句会得到 `awaiting_decision`，可提交分镜或选用[自己的导演命令](docs/director-command.md)。纯聊天窗口需连接本地执行工具。
- 实测环境为 macOS。其他系统尚未整片验收。渲染工具、语音模型与大型预烘焙素材按需另备。

## 能改到哪一步

- **做动画**　原有生成路径有 32 类程序化场景，包括 [水墨](scripts/工具/一行视效/styles/ink)、[公路追车](scripts/工具/一行视效/styles/drive)和[折纸](scripts/工具/一行视效/styles/origami)。每类都有自己的动作范围。部分依赖额外资产。实验性的 [Forge](docs/forge.md) 能补充受限的二维静音动画。
- **剪原片**　从长素材中找镜头，按口播和字幕剪辑，调整取景、色彩和声音。自动转写的字幕要听校。
- **继续改**　自由动画保留可编辑的 `project.json`，原有剪辑作业保留 `edit.json`、FCPXML 和 Remotion 工程源码。纯绘图作业保留绘图程序。交付前请看一遍动作结尾、字幕和声音。

> [!IMPORTANT]
> 可编辑工程可能包含整段原片和本地路径。即使成片只有四秒，分享整个作业目录也可能暴露未剪入的内容。只发成片时，取出已核对的 MP4 即可。

## 作者和许可

由 [Rex](https://rex.openduckframe.cn/) 制作，延续 [Rex VFX](https://github.com/Jun-Rex/rex-vfx) 的镜头实验。页首动图由三个实渲镜头手工选段、排字和合成。

新增原创代码采用 [AGPL-3.0-only](LICENSE)。第三方代码与资产保留各自许可。可查阅[署名与使用范围](NOTICE.md)和[逐项来源及改动](scripts/工具/一行视效/来源与许可.md)。
