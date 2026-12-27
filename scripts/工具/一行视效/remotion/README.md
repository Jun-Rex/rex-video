# 将本地剪辑结果导入 Remotion

在本目录运行，第二个参数指向不存在或空的输出目录。程序调用主工程的 [新工程脚本](../../Remotion/新工程.py) 建立独立的 Remotion工程，不改结果文件、原片、公共组件和其他期的工程。需要现有的共享 Remotion 运行环境、Python 3 与 ffprobe。

```sh
python3 -I export.py "$RESULT_DIR" "$OUT_DIR"
```

输入目录含 edit.json、captions.json 和 clean.mp4。素材清单优先用同目录的 sources.json，兼容早期放在上一级的清单。也可以加 `--sources "$MANIFEST"`。每个相对素材路径从对应清单所在目录解析，只有剪辑用到的原件会被复制到新工程的 public/clips。

导入保留切点、速度、重叠帧、素材、净片和独立双语字幕。支持直切、叠化、24 或 30 帧及横竖画布。缺源文件或未知转场时采用整条净片，原因和上游错误写在导入记录.json。镜头表与字幕重排、母带与音量的关系见[编辑说明](编辑说明.md)。

在生成的 Remotion工程 目录使用已有本地 Remotion 运行环境。示例假设 KA_REMOTION_MODULES 指向 node_modules，帧号从 0 开始。

```sh
"$KA_REMOTION_MODULES/.bin/remotion" still film out/首帧.png --frame=0
"$KA_REMOTION_MODULES/.bin/remotion" studio
```

用 Remotion 重剪会重新采样源片。原有 FFmpeg 成片的音频响度、真峰和画面校验结果不能直接沿用到修改后的版本。

若结果内有 layout.json，导入时沿用各条字幕的安全矩形和对应底板。修改文字后同一层改用可编辑文本，保留位置。未附底板也能沿用安全矩形。旧版没有布局时沿用工程字幕层。
