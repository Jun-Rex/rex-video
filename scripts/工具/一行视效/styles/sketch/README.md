# 手绘白板 · sketch

给出标题和步骤，铅笔逐段描出轮廓，荧光笔跟随文字，箭头接到下一步，最后拉远看全图。适合解释顺序，不负责发明操作步骤。

- 竖屏按左右交错排列，横屏的 2–4 步从左到右，5–6 步分两排折返。两种画幅均为 1080p，24 或 30 fps，5–12 整秒。
- 一段支持 2–6 步，标题可省。每个文本 1–20 个字素且为一行。推荐逐步用「」包住，空格、数字与标点照抄。长句按测量宽度自动分行，建议每步不超过 8 字，6 步尽量给 10 秒以上。标题和步骤之外不要再放带引号的要求。
- 「」内可写中英文与符号。另一种输入是直接写“手绘白板：先冲洗→再注水→等 30 秒”，此时箭头两侧空白属于分隔符。纯文本箭头写法不要在末步之后追加要求。无步骤、改写、越界或混用引号与裸箭头步骤会报错。来源核对读取整条输入，跨镜包含多组引文时请将白板单独成镜。
- 49 个图标用关键词选取。缺少对应图形时绘制代表步序的圆点。图标是示意，复杂语义可能匹配不准。手写字采用本机字体按行揭示，未建模具体汉字的笔顺。字体链优先 Hannotate SC，然后 HanziPen SC、Kaiti SC、PingFang SC，移机缺字体会影响外观。仓中不分发字体。
- 在 `scene.mjs` 的 `subjects` 改选图规则，在 `paints` 和 `layout` 改色与排版。按曲线弧长驱动笔尖，背景和线条由种子生成，不依赖上一帧。同一镜头的 `describe` 返回 `title / steps / symbols / events`，事件时段单位为秒。

## 从一行视效根目录复现

先按 [本地渲染器说明](../../engine/studio/README.md) 指向现有浏览器和 Playwright。每次用未占用的输出目录。保留 `--frames` 只抽帧，完整导出时省略该参数。单独运行此渲染器不会调用模型或添加音轨。

```bash
A='手绘白板，标题「一条视频怎么做」，「写脚本」→「拍画面」→「剪掉停顿」→「导出成片」'
B='手绘白板，标题「阳台种薄荷」，「备好花盆」→「播种」→「浇水」→「移到阳光下」→「观察发芽」→「长出叶片」'
node styles/sketch/check.mjs
node styles/scene.mjs sketch "$A" 6 "$A"
node engine/studio/render.mjs styles/sketch/scene.mjs --prompt "$A" --seconds 6 --fps 24 --frames 0,8,17,27,70,109,143,70 --out renders/sketch-a
node engine/studio/render.mjs styles/sketch/scene.mjs --prompt "$B" --seconds 8 --fps 30 --frames 0,17,47,85,118,199,239,47 --wide --out renders/sketch-b
```

## 许可与改编

- 代码来自 [Rough.js 4.6.6](https://github.com/rough-stuff/rough/tree/56a2762171b1294d643501e8d14f120db6b27bd7/src)，提交 `56a2762171b1294d643501e8d14f120db6b27bd7`。取 `math.ts` 的 Random 与 `renderer.ts` 第 267–425 行，移除类型，禁用零种子的非确定性回退。仅加入手绘直线、曲线和随机数，不需包管理器安装或第三方路径解析器。© 2019 Preet Shihn，[MIT 全文](LICENSE-roughjs)。
- 图形来自 [Tabler Icons 3.62.0](https://github.com/tabler/tabler-icons/tree/169bd1f5f60ebfd2db9c9f74b8eb0f10fd860621/icons/outline)，提交 `169bd1f5f60ebfd2db9c9f74b8eb0f10fd860621`。取 49 个非品牌 outline SVG 的路径数据，重采样后使用手绘曲线、涂色和排线。© 2020–2026 Paweł Kuna，[MIT 全文](LICENSE-tabler-icons)。
- [源文件与 SHA-256](SOURCES.json) 逐项记录。两个上游根目录均未见额外 NOTICE。许可证也内嵌在 `scene.mjs`，请随源码保留。其余笔、纸、动态排版与镜头为本工程实现。未使用上游样片、照片、音乐或商标。
