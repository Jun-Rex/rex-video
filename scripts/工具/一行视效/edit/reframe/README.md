# Rex Video 按镜头自动取景

横片剪竖版会沿 x 轴裁切，竖片剪横版沿 y 轴裁切。主体能留在固定框内就锁定，移动范围大且速度可控时才跟随。失去目标、移动太快或无法容纳主体时保留全景。未填满的区域沿用 Rex Video 的虚化背景。

## 怎么用

从主仓根目录运行，输出选尚未使用的目录。下例使用已获准的本地素材表。第一条通过 Rex Video 导演生成计划，第二条仅重合成已有计划，不调用模型。

```sh
K=工具/一行视效
"$K/rex-video" '选取素材中从拆解到点火的镜头，剪成竖屏预告，保留中英字幕' --media "$MANIFEST" --reframe auto --out "$JOB"
python3 -IB "$K/edit/assemble.py" "$PLAN" "$MANIFEST" "$OUT"
```

新建素材剪辑可用 `--reframe fit` 锁定全景。直接运行合成器时，计划顶层写 `"reframe":"auto"` 启用自动取景，省略时保留全景。下例只允许第一镜重新取景。

```json
{"width":720,"height":1280,"fps":24,"reframe":"auto","shots":[
  {"id":"A","start":0,"end":2},
  {"id":"B","start":0,"end":2,"reframe":"fit"}
]}
```

源片已有烧录字幕时在素材表标 `"burned_in":true`。证据截图、密集录屏、人物与路人、必须保留边缘文字的镜头请显式用 `fit`。本模块依赖亮度变化与局部细节，不识别人脸、语义、鼠标或文字内容。低对比小物件、孤立火花和烟雾有被裁去的可能，看片要核对主体出入画和边缘信息。

## 接线与定位

`auto.py:prepare(edit, clips, out)` 在 `compile_edit` 之后运行一次，写 `out/reframe.json`，向 `graph(...,cropper=...)` 返回回调。字幕选位和编码共用同一回调。合成器只在启用 auto 且至少一个镜头跨画幅时生成这份记录。取景不改时间线、音频、字幕内容及原件。重新合成请改计划和素材表，直接改记录无效。Remotion 的净片保留成片构图，原切点交换文件不复现这些裁框。

- `shots` 按时间线顺序对应镜头，含源秒数、变速、输出帧区间和叠化帧数。模式有同画幅直通 `native`、全景 `fit`、定框 `hold`、跟随 `follow`。决定与原因见 `mode`、`reason`。
- `axis` 为 x 或 y，`path` 每项为镜内帧号和源左边或上边的像素位置。中间帧线性插值并取最近偶数像素。对应尺寸是 `crop_width` 或 `crop_height`，另一维保留原样。`samples` 若存在，包含每帧在 224×126 检测图上的左、上、右、下边缘，空值表示丢失。
- 固定保护区与镜头有时间交集、同一素材连续硬切、明确硬字幕、帧数少于 6 或多于 900、采样失败都会保留全景。镜内 65% 以下的帧有信号时放弃运动跟随。旧版独立后期命令仍使用原采样设置。
- 横转竖若运动估计覆盖大部分画面，或下方纹理疑似文字，另检查能否保留中部细节。定框只允许约 1.20 至 1.44 倍，保留全部密集边缘区和至少 98% 的高频采样点。疑似文字另统计高对比笔画范围。画面前景占高度不超过约 46%。`detail_lock` 记录初始原因、密集边缘范围、有效帧数和高频点保留比例；该比例不衡量主体识别准确度。

## 验证与来源

```sh
python3 -IB 工具/一行视效/edit/reframe/test_auto.py
python3 -IB 工具/一行视效/edit/finish/test_finish.py
```

复用 [Rex Video 3.4](../finish/reframe.py) 的时基、检测和轨迹求解，增加按输出帧抽样、竖向检查、定框和字幕边界检查。[simplify-js 1.2.4](https://github.com/mourner/simplify-js/blob/4f566b7368d4f4be8a9db40608bba557a2b5f643/simplify.js) 的 Douglas–Peucker 部分移植到 Python，用栈迭代并按同一帧的位置误差简化轨迹，保留 [BSD-2-Clause 许可](LICENSE.simplify-js)。直接调用本机 [FFmpeg crop](https://github.com/FFmpeg/FFmpeg/blob/n9.0.1/libavfilter/vf_crop.c)。[MediaPipe AutoFlip](https://github.com/google-ai-edge/mediapipe/blob/master/docs/solutions/autoflip.md) 的旧版文档记录了稳定与跟随模式，已停止支持，本模块未安装或分发其代码和模型。版本、哈希与改动见 [SOURCES.json](SOURCES.json)。无外部素材、付费接口或额外下载。
