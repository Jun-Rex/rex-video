# Rex Video 转 Blender 剪辑工程

给已完成的 Rex Video 结果另开一条可改时间线。按原片、原声、母带、叠化和双语字幕分轨，写出后由第二个 Blender 进程重开检查。无需再跑模型或重新编码视频。

## 用法

在 Rex Video 工具目录，RESULT 指向带 edit.json 和 sources.json 的结果目录。OUT 选尚不存在的目录。依赖本机 Python 3.12+、ffprobe 与含 Video Editing 模板的 Blender，实测 5.3.1。可用 KA_BLENDER 指定其可执行文件，KA_FONT_ZH 指定本地中文字体。

```sh
RESULT="$JOB/render/result"
OUT="$JOB/blender-$(date +%s)"
python3 -IB delivery/openedit "$RESULT" "$OUT"
open "$OUT/timeline.blend"
```

Python 接口为 `from delivery.openedit import export`，再调用 `report = export(result_dir, out_dir)`。成功时返回字典，含 mode、frames、shots、strips、reopened、seconds、limitations 和相对项目名 project。失败抛异常，保留在途日志。建议独立导出，避免可选编辑器缺失影响主线出片。

- timeline.blend 是原生工程。timeline.json 保存零起点帧表和相对路径。检查结果在 verified.json、receipt.json 和 blender.log。搬迁须保持工程与原片、净片的相对位置，重新确认本地字体。
- 打开后在 Video Editing 中改字或剪镜头。第 1 轨是母带，第 2、3 轨原声在有母带时关闭。改镜头长度后先关闭母带，打开原声并随画面调整，再重做混音。分轨原声没有 Rex Video 总线限幅与交叉淡变。
- 第 4、5 轨是视频，第 6 轨是原生 CROSS 叠化。第 7 轨净片对照默认关闭，打开它可切回成片的调色与转场，再关掉就能看原片改动。第 8、9 轨分别是英文和中文。外部文件里已经烧录的字不能单独改。
- 运行 `python3 -IB delivery/openedit/test_openedit.py` 做快速测试。真正调用 export 才会启动两次本机 Blender，检查时间线、重定时端点、媒体引用、轨道开关、叠化输入、标记和字幕文字。此检查不代替成片播放验收。

## 原轨字幕和净片对照

主线 `rex-video` 的视频任务加 `--blender` 可在本次输出下得到 `blender/timeline.blend`。已交付过的片子直接使用上方独立命令。

当 edit.json 设置 `source_captions: true`，从 captions.json 逐条读取原轨字幕。每条字幕自带零起点 shot 及帧区间，同镜多句、停顿和跨镜拆句保留。原文只在第 9 轨生成文字条，空英文不会生成第 8 轨的文字条。剪辑条自定义属性 ka_shot、ka_source_cue 用于找回镜号和原句号。保留整套 Rex Video 结果目录，包含布局 JSON 和 SRT 以便交叉核对。

在原片模式查看 receipt.json 的 `source_captions`、`cue_count` 和 `clean_reference`。最后一项是相对导出目录的净片链接，无参考时为 null。

| 项目 | 分轨重建 | 原效果在哪里看 |
|---|---|---|
| 特殊转场 move | 只在实际有重叠处重建等长 CROSS，直切保持原样 | 第 7 轨净片 |
| 自动取景和模糊填边 | 原片完整入框，按 reframe.json 记录实际定裁、跟随和完整入框镜数 | 第 7 轨净片 |
| look 调色 | 原片颜色 | 第 7 轨净片 |
| 字幕版式 | 当前字体和原字框定位，文字可改 | film.mp4 中含装饰，净片不带新增字幕 |

## 交换范围

原片模式 `native` 沿用 [exchange.py](../exchange.py) 核对时间线和字幕。Rex Video 区间 [138,144) 在 Blender 是 [139,145)，两者都是 6 帧。源画面按源帧取整，音频按项目帧取整。变速用原生重定时键。支持 24、30 fps 的 Rex Video 工程，源片须固定帧率、无旋转矩阵、起点对齐。变速采样可能落到相邻帧，字体、构图填边、调色、特殊转场和叠化色彩需复看。无源片模式 `flat` 仅在缺 edit.json 或 sources.json 时启用，优先 clean.mp4，缺失才用 film.mp4。保留现有镜头边界，叠化按中点切开，有字幕 JSON 或中文 SRT 则转文字轨。没有边界时保留整条视频。若画面来自 film.mp4，默认关闭文字轨防止叠字。已声明却失联的原片会报错。

## 开源对照

[OpenScene AutoClip](https://github.com/Theorvane/OpenScene/blob/64adc6cc371377ef5e8f9fad00c8902bb73088ad/src/shared/autoClipPlan.ts) 把源秒区间变成加轨、加片段和审批前校验的一组操作。[上游转场](https://github.com/Theorvane/OpenScene/blob/64adc6cc371377ef5e8f9fad00c8902bb73088ad/src/shared/timelineTransitionLogic.ts) 按同轨相接的两个片段找切口。Rex Video 已有含重叠的整数帧表，因此这里沿用它的切点，在 Blender 交替两条画轨做原生叠化。移植了 [OpenScene 时间换算](https://github.com/Theorvane/OpenScene/blob/64adc6cc371377ef5e8f9fad00c8902bb73088ad/src/shared/timelineClipGeometry.ts) 的源时刻和速度运算，含 [MIT 全文](LICENSE-OpenScene)。选用 2026-12-27 的 dev 提交 64adc6cc，和 [12 月 4 日发布的 v0.11.0](https://github.com/Theorvane/OpenScene/releases/tag/v0.11.0) 区分记录。没有安装或调用该应用的模型、客户端或 MCP 服务。

[Blender VSE](https://docs.blender.org/api/master/bpy.types.StripsTopLevel.html) 直接生成可重开的原生剪辑，不引入新应用。CLI 依赖、源文件哈希、许可和素材范围见 [SOURCES.json](SOURCES.json)。没有随工具再分发媒体、字体或二进制。
