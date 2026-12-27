# Rex Video

Copyright © 2026 Rex. Unless identified separately, the original code in Rex Video is licensed under the [GNU Affero General Public License, version 3 only](LICENSE). SPDX identifier: `AGPL-3.0-only`.

## 上游代码和素材

本仓新增原创代码适用根目录许可证。上游代码、模型数据、字体、商标和素材保留各自权利。已有声明、版权头和修改记录应与相应文件一起保留。

- [来源与许可](scripts/工具/一行视效/来源与许可.md)列出场景、剪辑和导出模块的实际取用、改动和授权文件。包括 Three.js、HyperFrames、OpenTimelineIO、Lucide 等。
- [Rex VFX](https://github.com/Jun-Rex/rex-vfx) 原有 MIT 组件保留原授权。见[渲染器来源](scripts/工具/一行视效/engine/SOURCES.md)。
- [普通话预览辅助程序](scripts/工具/一行视效/edit/narration/cmn.py)单独适用 GPL-3.0-or-later。
- 外部运行库与模型不随仓库统一授权。使用前核对 [Remotion](https://www.remotion.dev/docs/license/pricing)、[FFmpeg](https://ffmpeg.org/legal.html) 和实际安装版本的条款。使用者负责确认输入素材、声音与输出的使用权。

## README 画面

横幅把三个程序动画的画面选段、裁切、排字和合成。城市来自 Rex 的 [window-to-city](https://github.com/Jun-Rex/rex-vfx/tree/b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115/skills/window-to-city/source)（MIT）。公路镜头使用 [Kenney](https://github.com/KenneyNL/Starter-Kit-Racing/tree/2f2e5f2646dda89cb21d4e8539bab60c6e955dc8) 的 CC0 卡车模型。水墨镜头包含 Lingdong Huang 的 [shan-shui-inf](https://github.com/LingDong-/shan-shui-inf/tree/9f754d2b2e73495db7883d4d4055a7b0903b0454) 算法（MIT）。字标由 [Barlow](https://github.com/jpt/barlow) ExtraBold 字形排成，字体归 The Barlow Project Authors（SIL OFL 1.1），仓库未附该字体文件。

春日列车来自 [diorama](scripts/工具/一行视效/styles/diorama/SOURCES.json)，使用 Kay Lousberg 的 KayKit Medieval Hexagon Pack（CC0）。其他示例抽帧来自本仓 [wordmark](scripts/工具/一行视效/styles/wordmark) 和 [origami](scripts/工具/一行视效/styles/origami) 的本地渲染。作品图仅用于展示本项目。根目录的软件许可不授予 Rex 名称、标志的商标权或代言权。

## Studio additions / 自由动画

- [Vibe Motion 社区 · Bingo 镜头库](https://github.com/vibe-motion/remotion-code-motion-explainer/tree/d93c64393ae4c2a5485a3f8ddf4413c1e6fbe994/assets/shot-library) 部分镜头和布局参考来自 Bingo and Vibe Motion contributors。遵守 [MIT](scripts/studio/community/LICENSE.vibe-motion)，保留[来源边界](scripts/studio/community/SOURCES.md)及[改编清单](scripts/studio/community/UPSTREAM.md)。[商业镜头](docs/studio-presets.md)另附[版权声明](scripts/studio/presets/LICENSE.vibe-motion)。
- [Oil UI · oil-motion-effect](https://github.com/oil-oil/oil-ui/tree/5c8578209764900df93fba6762cd74ba88e23cab/skills/oil-motion-effect) 的弹簧采样公式按帧调用，修改说明见[动效文档](docs/studio-motion.md)，保留 [MIT](scripts/studio/motion/LICENSE.oil-ui)。
- 节奏提示、切口叠帧与选版由 Rex Video 自行实现。仓库没有打包外部音乐、收费组件、用户作品或上述项目未授权的示例。日食与胶片示例为原创程序镜头。README 商业动效抽帧中使用的是演示文案和数据。

## 行业参考与品牌配置

[行业拍法](references/directions/README.md)和栖潮示意场景由本项目原创编写。品牌文件支持常用设计令牌的部分字段，未内置同行数据库、第三方商标或字体。示例品牌和数据仅用于演示。图片来自本项目程序渲染。
