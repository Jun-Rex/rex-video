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

## 从一句话到一条片

> 给读书会做一条7秒横版片头，先大字「海」再缩回组成「山海录」，不要字幕。

![《山海录》四帧。海字从一把撑开的伞上缩回片名中间](docs/wordmark.jpg)

这条片头用本机 Glimmer 30B 选镜、定时和写分镜。Rex Video 用 Three.js 画出纸伞和汉字，合成声音，导出 MP4 和可编辑时间线。[这份分镜](examples/wordmark.json)保留了模型的原始决定。改两个引号里的字，就能换成自己的片名。

已经拍好了素材，也可以说 **「只剪出海岸灯塔的四秒，不要字幕」**。我们用一条有十个镜头的测试片试过，最终取了原片第 11.5 秒到 15.5 秒。剪完还可以继续提修改要求。

## 先让纸船动起来

![纸船从摊开、对折、成形到穿桥的四帧](docs/paper-boat.jpg)

这是一个**手写分镜**。不需要模型、账号或自己的素材，适合先检查这台电脑能不能出片。

```sh
git clone https://github.com/Jun-Rex/rex-video.git
cd rex-video
./scripts/rex-video catalog
```

按[三步试跑](QUICKSTART.md)准备 Python、Node.js、FFmpeg 和无界面 Chromium。准备好后，运行下面的脚本。

```sh
python3 examples/smoke.py --out cuts/boat
```

打开 `cuts/boat/run/render/result/film.mp4`。试着把[分镜](examples/paper-boat.json)里的秋日改成春日、白纸改成红纸，再换一个输出目录。

## 交给你常用的 AI

| 你的环境 | 怎么用 |
| --- | --- |
| 支持 Agent Skills | 把仓库作为一个完整技能目录，入口是 [SKILL.md](SKILL.md)。保留同级的 `scripts/`。 |
| 能执行本地命令 | 用 `./scripts/rex-video schema` 读参数，向 `run --json-stdin` 发送 JSON。 |
| 支持 MCP stdio | [配置本地进程](PORTABLE.md)。默认提供生成和状态查询，明确指定一条原片后才提供剪辑。 |

宿主需要能调用本机工具。当前自然语言导演依赖 Apple Silicon 上的指定 Glimmer 模型和 MLX 环境，权重与大型预烘焙素材单独准备。**没有模型也能复现上面的两条动画**。已验证 macOS，其他系统尚未做整片验收。

<details>
<summary><b>已配好本地导演？展开看生成、剪辑和改片命令</b></summary>

```sh
./scripts/rex-video doctor

./scripts/rex-video run --mode generate \
  '给读书会做一条7秒横版片头，先大字「海」再缩回组成「山海录」，不要字幕。' \
  --out cuts/title

./scripts/rex-video run --mode edit --media ./input.mp4 --split-scenes \
  '只剪出海岸灯塔的四秒，不要字幕' --out cuts/coast

./scripts/rex-video run --mode revise --previous cuts/coast \
  '加上字幕「风从海上来」' --out cuts/coast-v2

./scripts/rex-video result cuts/coast-v2
```

使用有权处理的本地原片。每次选一个新目录，保留上一版。若任务超时，先查询状态，避免重复渲染。

</details>

## 能改到哪一步

- **做动画**　目录有 32 类程序化场景，包括 [水墨](scripts/工具/一行视效/styles/ink)、[公路追车](scripts/工具/一行视效/styles/drive)和[折纸](scripts/工具/一行视效/styles/origami)。每类都有自己的动作范围。部分依赖额外资产。实验性的 [Forge](scripts/工具/一行视效/creative/forge/language.md) 能补充受限的二维静音动画。
- **剪原片**　从长素材中找镜头，按口播和字幕剪辑，调整取景、色彩和声音。自动转写的字幕要听校。
- **继续改**　常规作业保留 `edit.json`、FCPXML 和 Remotion 工程源码。纯绘图作业保留绘图程序。交付前请看一遍动作结尾、字幕和声音。

> [!IMPORTANT]
> 可编辑工程可能包含整段原片和本地路径。即使成片只有四秒，分享整个作业目录也可能暴露未剪入的内容。只发成片时，取出已核对的 MP4 即可。

## 作者和许可

由 [Rex](https://rex.openduckframe.cn/) 制作，延续 [Rex VFX](https://github.com/Jun-Rex/rex-vfx) 的镜头实验。页首动图由三个实渲镜头手工选段、排字和合成。

新增原创代码采用 [AGPL-3.0-only](LICENSE)。第三方代码与资产保留各自许可。可查阅[署名与使用范围](NOTICE.md)和[逐项来源及改动](scripts/工具/一行视效/来源与许可.md)。
