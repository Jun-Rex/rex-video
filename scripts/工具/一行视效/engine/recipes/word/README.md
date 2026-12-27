# 钻进一个汉字

输入一个汉字，把屏幕上的字推进到发光的 RGB 小灯，穿过铜线后，在芯片上逐组展开它的 UTF-8 编码。横版三组横排，竖版从上到下三排。暖色两位数为十六进制，右侧或下方八个开关从高位到低位表示同一个字节。开场的 U+ 编号是 Unicode 码点。

## 日常调用

在工具根目录运行。把「智」改成「芯」就会同步改变字形、取景点、码点、三个字节、开关灯和逐位音效。下例均为独立新目录，使用新名字重跑。

```sh
./make '7秒横版，钻进「智」字，穿过发光像素，展开它的 UTF-8 字节。' --24 --out renders/智
./make '7秒横版，钻进「芯」字，穿过发光像素，展开它的 UTF-8 字节。' --24 --out renders/芯
./make '9秒竖版，钻进「你」字，展开它的 UTF-8 字节。' --24 --out renders/你
node --test recipes/word/test.mjs
python3 -B recipes/word/verify.py renders/智/plan.json renders/智/film.mp4
```

时长支持 5 至 12 整秒，讲清楚每一排建议至少 7 秒。用引号把一个三字节汉字括起来。支持「」、『』、中英文双引号等。它不会把整句编码。常用汉字多数在这个范围内，部分生僻汉字占四字节，当前不做这种情况。使用系统中的中文字体，换机器字体变化会影响字面与构图。先抽帧确认字形没有显示成缺字方框。

## 哪里可以改

- [scene.mjs](scene.mjs) 入口 `describe(prompt)` 给出 char、codePoint、bytes、hex、bits、groups 和按时长比例计的 cues。动作位于 `build` 里的 `pose` 和逐帧函数。在镜头比例 0.26、0.36、0.48、0.62 依次停在 RGB、穿过灯阵、穿过绕线、落向芯片，0.67、0.724、0.778 开始锁定三组数据。最后约 17% 保持完整读数。换字只改提示词，改相机与造型才改场景代码。
- [sound.py](sound.py) 按同一个 plan 生成 48 kHz 双声道非音乐拟音。每排八个落点沿下一次锁定前的间隔安排。若改动动画的时间比例，保持镜头和音效同步。代码依赖 [声场工具](../sound/field.py)、NumPy、SciPy 与 FFmpeg。
- [verify.py](verify.py) 用 Python 的 UTF-8 实现复算字节，再解码原始 MP4 的最后一帧，按镜头投影回读 24 个开关下的青色灯带。它按 15×5 像素区域绿通道减红通道均值大于 35 判为一。只适用于当前未裁切、未叠字、原生 1080p 的镜头。字体字形、十六进制字符和观众能否看懂仍需看片。改了开关位置或颜色时同步调整采样点并保留错配反例。

## 复用的 Rex 资产

来源为 [Jun-Rex/rex-vfx 的 dive-into-a-word](https://github.com/Jun-Rex/rex-vfx/tree/b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115/skills/dive-into-a-word/source)，MIT © 2026 Rex，许可文本见 [LICENSE](../../vendor/rex-vfx/LICENSE)。

- [mkui.py](https://github.com/Jun-Rex/rex-vfx/blob/b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115/skills/dive-into-a-word/source/src/mkui.py) 的 320×180 字模、8 倍采样和“你”字单人旁自动取景移植为 `raster`、`shift`。对 28×27 区域用半径参数 7 的高斯权重做整数平移匹配，保留原位移惩罚。取消输入框和发送按钮，字模由本地浏览器取字。
- [mkmesh.py](https://github.com/Jun-Rex/rex-vfx/blob/b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115/skills/dive-into-a-word/source/src/mkmesh.py) 的跑道形灯罩与三次超椭球穹顶移植为 `lampGeometry`，保留 0.090、0.335、0.115 三个半尺度。近景采用真实立体灯体，远景用同字模着色器，减少三角面与闪烁。
- [scenes.h](https://github.com/Jun-Rex/rex-vfx/blob/b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115/skills/dive-into-a-word/source/src/scenes.h) 中三色灯距、亮度平方、托架与触点、十层交错金属线、节距每层乘 0.76 和带正弦起伏的椭圆开口移植到实例网格。重新安排穿越距离和灯位，调整了铜线密度与采样数量。
- [deep.h](https://github.com/Jun-Rex/rex-vfx/blob/b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115/skills/dive-into-a-word/source/src/deep.h) 的 dpAxis、dpWire 绕线轨迹和三组八位开关，结合 [board.h](https://github.com/Jun-Rex/rex-vfx/blob/b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115/skills/dive-into-a-word/source/src/board.h) 的分段海鸥翼引脚。重新设计了收尾芯片，逐位发光并同步显示十六进制。位值始终取自这一行输入的同一个汉字。
- [原音效代码](https://github.com/Jun-Rex/rex-vfx/blob/b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115/skills/dive-into-a-word/source/sound.py) 的掠过与按位轻重不同的双触点开关改写成可变时长的程序音效。无采样、无人声、无配乐。

本版使用 Three.js WebGL2，输出的是编码可视化。屏幕、铜线和芯片的空间关系为创作设计，不应当作真实电路内部结构，也不能据此推断像素亮度能直接解码 UTF-8。未运行原 Linux x86 的 ISPC/Embree 渲染器，未接入数字海、循环返回、整套原片的光追与过门机制。
