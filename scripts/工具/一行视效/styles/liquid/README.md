# 液态玻璃字标

让水滴从四周旋聚，或从水面上涌。中间的主滴会铺成短名，扫光沿真实笔画掠过。适合一镜到底的品牌开场和片尾。推荐 2–4 个汉字或 2–7 个英数，给最后三分之一留足阅读时间。

- 用一对「」标出实际字标。含汉字最多 6 个字符，纯英数最多 10 个，可含内部空格及 `&.+-`，都计入长度。字母大小写与内部空格保留。镜内已有文字，避免重复字幕。
- 引号外可选 **冰蓝**、**琥珀** 与 **旋聚**、**上涌**，默认冰蓝旋聚。建议直接写想要的颜色及动作，避免否定、备选和互相冲突的描述。只接收文字，不接收图片标志或指定商标字体。
- 支持 5–12 整秒，24 或 30 fps，1080×1920 与 1920×1080。更换系统或字体后要抽帧复核缺字和笔画间隙。长、细或生僻的字在手机上更难认。
- 这是程序化的屏幕空间玻璃效果。法线和折射由距离场计算，水滴路径、体积变化和水面倒影由动画控制。没有求解流体体积守恒，也不能绕到字标背后拍摄。

## 换字与复跑

在 Rex Video 的 `工具/一行视效` 目录使用[本机离线运行器](../../engine/studio/README.md)，先按[环境说明](../../engine/README.md#环境与重建)配置依赖，EP 指向本期工作目录。每次使用新输出目录。下列命令只检查参数和出关键帧，省略 `--frames` 可直接渲染整镜静音视频。

```sh
A='冰蓝水滴旋聚，融成液态玻璃字标「澄光」'
B='琥珀玻璃上涌，合为液态字标「RIVER」'
node styles/scene.mjs liquid "$A" 6 "$A"
node styles/scene.mjs liquid "$B" 6 "$B"
D="${EP:?请先设置本期目录}/制作过程/Rex Video/玻璃-$(date +%s)"
node engine/studio/render.mjs styles/liquid/scene.mjs --prompt "$A" --seconds 6 --fps 24 --frames 0,17,70,85,118,124,143,70 --out "$D/竖版"
node engine/studio/render.mjs styles/liquid/scene.mjs --prompt "$B" --seconds 6 --fps 30 --wide --frames 0,18,30,57,89,110,154,179,89 --out "$D/横版"
```

模型导演模式在 [Rex Video 主入口](../../README.md) 的 `--list-styles` 列出 liquid 后可加 `--style liquid`。建议一镜保留首尾。字标、颜色和动作记入 `plan.json` 的 `controls`。有原句时，`checkSource` 检查短名与原文引号内内容完全一致，原句仅有一个题字时也核对点名的配色及动作。

## 改动画

在 [scene.mjs](scene.mjs) 的 `plate` 调整字距与圆角。24 颗水滴从附近笔画选择落点，`build` 按绝对时间更新路径，`field` 控制合并和沿笔画扩散，`glass` 与 `studio` 控制折射和棚灯。动作标记由 `events` 输出，水滴聚拢、融合、成字、灯带经过画面中央的时间分别在全镜时长的 13%、32%、62%、79% 附近。星芒随实际字形稍后出现。

## 代码与素材

| 固定来源 | 在本镜中的改动 | 许可 |
|---|---|---|
| [自有 rex-vfx 的 mkui.py](https://github.com/Jun-Rex/rex-vfx/blob/b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115/skills/dive-into-a-word/source/src/mkui.py)，经 [Rex Video word](../../engine/recipes/word/scene.mjs) 的 raster 移植 | 用字面边界居中并读取字模，改为整行测量和按画幅缩放。字模同时决定滴落位置、成字和闪光落点。未使用原界面或单字电路动画。 | [MIT © 2026 Rex](LICENSE-rex-vfx.txt) |
| [Mapbox TinySDF 的 index.js](https://github.com/mapbox/tiny-sdf/blob/81da9d8c66bbaa55018296d00cc1f11755a0e004/index.js) | 直接复用透明度查表及两次一维距离变换，改用整行内外距离、圆角滤波与半精度纹理。 | [BSD-2-Clause © 2016–2024 Mapbox](LICENSE-tiny-sdf.txt) |
| [liquid-glass 的 shaders.ts](https://github.com/ptu14/liquid-glass/blob/c90ff9f098aea4b9705edf3ac83dabf3d98704d7/packages/core/src/shaders.ts) | 移植平滑合并及四次边缘折射计算，混合厚度和梯度。自制光场、水波倒影、球面偏折与色散。 | [MIT © 2026 Mateusz Daniluk](LICENSE-liquid-glass.txt) |

上游文件、固定提交和完整 SHA-256 见 [SOURCES.json](SOURCES.json)。分发源码时保留本目录三份许可和修改记录。运行时沿用 [Rex Video Three.js](../../engine/vendor/three/LICENSE)。全镜无外部贴图、商标素材、音视频或字体文件。正式使用前确认题字和所在地装载的字体授权。
