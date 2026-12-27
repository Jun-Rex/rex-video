# 多句动态字排 · motiontype

把题字逐组放到「」里，风格写在外面。推荐 6 秒 3–4 句，每句 2–8 个汉字。示例可直接交给 Rex Video 的本地导演。

> 多句字排，分屏、滚轴、透视、弹性接力「提个问题」「WHAT IF?」「换个角度」「再来一次！」

> 滚轴字排「先听原声」「再剪停顿」「最后校字幕」

> 多句字排，透视、分屏「你会 AI 吗？Try it. 真的可以！」

| 指令 | 画面 |
| --- | --- |
| 分屏 | 两片红黑印刷面沿斜切线反向移动，文字在接缝处对齐 |
| 滚轴 | 交替旋向的字符槽上下滚动，落点轻微回弹，外圈轮廓字持续转动 |
| 透视 | 字形从同一消失点冲出，沿视线方向展开，叠出金属字侧面 |
| 弹性 | 橡皮绳穿过字后，一字伸长时相邻字为它让位，再回弹 |

不指定时按表中顺序轮换。只写一种会全程保持，写多种按出现顺序循环，相邻重复风格合并。风格施加到自动分页后的每一页。每页有独立的进入、落稳和离开阶段，交接处仅背景做擦除，前景按时间边界整页换字，每帧只绘制一组题字。滚轴只循环本页字形。滚动和分屏时笔画会短暂错位，文案在落稳阶段完整展示。适合短标题和接力式文案，逐词对口播的字幕继续用 Rex Video 剪辑流程。

## 不开模型试帧

按[离线运行器](../../engine/studio/README.md)设置现有画笔与浏览器。在 Rex Video 根目录运行，下例的 EP 指向本期工作目录。去掉 `--frames` 可在**另一个新目录**导出完整静音 MP4。横屏加 `--wide`，可换成 30 fps。

```sh
line='多句字排，分屏、滚轴、透视、弹性接力「提个问题」「WHAT IF?」「换个角度」「再来一次！」'
node styles/motiontype/test.mjs
node styles/scene.mjs motiontype "$line" 6 "$line"
node engine/studio/render.mjs styles/motiontype/scene.mjs --prompt "$line" --seconds 6 --fps 24 --frames 0,20,56,70,91,143,70 --out "${EP:?请设置本期目录}/制作过程/字排-$(date +%s)"
```

输出目录的 `job.json` 保存提示词、种子、画幅和版本指纹，`scene.mjs` 是当次绘制源码。改变文案或排序后重跑即可。改字色、运动和出场顺序分别看 [scene.mjs](scene.mjs) 的四个绘制函数、`build` 与 `flavors`。画面是程序排版和投影，使用 Rex Video 的 Three.js 全屏着色器，透视字通过多层绘制表现厚度。没有逐字可编辑的三维网格或外部设计软件图层。

## 校验与限制

- 镜头须为 5–12 整秒，24/30 fps，横竖两种画幅。所有题字一起放入同一镜。画面自带文字，建议保留完整时段，关闭另外添加的字幕。
- 只认单行、非空、不得嵌套的「」。`checkSource(source,prompt)` 逐组比较源文和镜头，包括标点、大小写、空格、数字与顺序，并检查指定风格。单独运行渲染器只有镜头提示，要比较来源请用上方的 `styles/scene.mjs`，第四个参数放源文。
- `describe` 保留 `copy` 和每页 `events`。同一组内按系统的中文句界规则断句。长句每页以 22 个汉字等宽单位为目标，ASCII 字符按 0.54 单位估算，优先在词界分页。页内按实际字体测宽，保护常见生产词组、短英文单词与数字。超长连续词仍可能截到下一页，行尾空格留在数据里，视觉居中按有墨迹的部分计算。
- 每页至少分到 0.4 秒，密度超过 7 等宽单位/秒的页会令 `dense` 为真，建议加长时长或拆镜。文案过密时拒绝出片，不会丢弃后文。未接语音切点、口型、BGM 或模型。事件时间按长度分配。
- 字素使用 `Intl.Segmenter`，可保留组合重音和复合表情。系统字体回退、字形支持和中文分词受设备影响。文字校对覆盖输入、事件和排版数据，成像后的缺字或断行仍请看图。考察重复性请在同一套字体和浏览器中进行。

## 复用与授权

[来源清单](SOURCES.json) 记录逐文件固定版本、原始 SHA-256、许可 SHA-256 和改造范围。分发模块时保留许可全文、来源和源码头。

- [HyperFrames 滚轴](https://github.com/heygen-com/hyperframes/blob/8e8987097b96183d5635bb5c200e2ed1b0e70a0f/registry/components/slot-machine-roll/slot-machine-roll.html)与[阻尼求解](https://github.com/heygen-com/hyperframes/blob/8e8987097b96183d5635bb5c200e2ed1b0e70a0f/packages/parsers/src/springEase.ts)采用 [Apache-2.0](LICENSE.hyperframes.txt)。将 DOM 双行槽、方向和行高联动移植到 Canvas，保留原文空格，取消默认补零。欠阻尼曲线按绝对时间求解。
- [Sloteffect](https://github.com/jauderho/sloteffect/blob/0251f644ee77c71cd5c565595ee2bda80050a581/src/reel.ts)采用 [MIT](LICENSE.sloteffect.txt)。将原版 61 点滚轴曲线改为按帧插值。无需 React、GSAP 或网络资源。
- [Remotion 排版工具](https://www.remotion.dev/docs/layout-utils/fit-text-on-n-lines)只用于本机对照，未带入源码或运行依赖。中文字距、断行、分镜时间、联动变形、文字着色和转场在 Rex Video 本地实现。
- 所有图形由程序绘制，没有打包或下载字体、图片、音乐、示例视频。运行时读取本机可用字体。具体文案的使用权由提供者确认。
