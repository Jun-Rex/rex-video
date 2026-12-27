# 大字归位 · wordmark

一枚大字随纸伞收拢，缩回完整片名的对应位置。保留镜头原长，画面自带片名，额外中英文字幕留空。适合短片开场和栏目落版。

> 让「舟」字先撑满画面，再缩回组成「一叶舟」，用靛蓝色纸伞。

> 青绿色，一个大大的「山」字先占满屏幕，再缩小组成「见山海」。

在一行视效工具根目录按[运行器说明](../../engine/studio/README.md)设置离线浏览器后，可不启动模型验证。

```sh
p='让「舟」字先撑满画面，再缩回组成「一叶舟」，用靛蓝色纸伞'
node styles/wordmark/test.mjs
node styles/scene.mjs wordmark "$p" 6 "$p"
node engine/studio/render.mjs styles/wordmark/scene.mjs --prompt "$p" --seconds 6 --fps 24 --frames 0,64,99,143,64 --out "$新预览目录"
```

## 内容规则

- 需明确缩回或归位动作。推荐依次用两组「」给出单字和包含该字的完整片名。题字按原文字素分段，不自行补副标题、拼音、标点或英文。原句与镜头的内容、空格和大小写由 `checkSource` 比对。若导演先完整复述片名，且第三组与首组完全相同，允许省掉重复的首组。
- 同一个字在片名中多次出现时，固定落入第一个匹配位置。片名至少两个非空字素，有汉字时最多 8 个字素，其他最多 16 个。只做横排单行，建议 2 至 5 个汉字。系统字体优先 Songti SC，字体回退、组合符号和特殊语言需看图复核。
- 默认朱红，可改为青绿、靛蓝或酸橙绿。支持 5 至 12 整秒，横竖屏，24 或 30 fps。镜头动作按绝对时间求值，首帧即有主字，约前 21% 呼吸旋转，随后缩回，末段静稳展示完整片名。不要剪走开头或末尾。
- 与 `motiontype` 的多句字排、`kinetic` 的动态海报和 `word` 的编码镜头各自独立，不处理无引文的自由拟稿。片名上屏时不从本地文件、引用图片或网络读取文字。

## 画面来源

伞面使用 Three.js 的 32 瓣折面网格，按极角和半径绘制伞骨、边线与金色光带。光照随伞面法线变化。字形由本机字体光栅化，主字自始至终只有同一个网格，其他字依据真实字宽和距离依次入场。纸面、枝叶投影和颗粒均由程序生成。未引入第三方图片、音乐、字体文件或模型。

复用 Rex Video [motiontype](../motiontype/README.md) 的字素分段与移植自 [HyperFrames](https://github.com/heygen-com/hyperframes/blob/8e8987097b96183d5635bb5c200e2ed1b0e70a0f/packages/parsers/src/springEase.ts) 的欠阻尼弹性曲线，改为按字距分配时间。来源与许可证见 [SOURCES.json](SOURCES.json) 和 [LICENSE.hyperframes.txt](LICENSE.hyperframes.txt)。保留原声明和 Apache-2.0 许可全文。文字内容的使用权须由提供者确认。
