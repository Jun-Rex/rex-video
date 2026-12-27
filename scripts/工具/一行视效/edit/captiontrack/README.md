# 跟原片走的 SRT 字幕

手里已有精确中文 SRT 时，把它放在视频旁边，例如 `开场.mp4` 搭配 `开场.srt`。在一行视效目录执行，输入可以是素材目录或素材清单。重放已确认的镜头表时，目录扫描生成的素材 ID 要和这份镜头表一致。

```sh
./rex-video --media "$MEDIA" --replay "$PLAN" --source-captions --caption-style punch --out "$OUT"
python3 -IB edit/captiontrack/test_track.py -v
```

也可给新剪辑需求加 `--source-captions`。只用原片同名字幕，覆盖计划里的字幕字段。不会重新识别、翻译或用模型补缺。单独调用 [合成器](../README.md) 时，在计划顶层设置 `"source_captions": true`。支持原版与[三种新样式](../captions/README.md)。

- 用 UTF-8 纯文本 SRT，支持 BOM、CRLF 和 `.SRT`，镜头起点按原视频第一帧记 0。条目内换行与连续空白折成一个空格，保留字词和标点。源字幕时间有重叠、倒序、越过素材时长或无效时码会报错。不能用软链接。已有硬字幕的镜头标 `burned_in`，避免重叠。
- 输出 `render/result/captions.json`、`film.srt` 和 `caption_track.json`。前者的整数帧区间左闭右开，`shot` 从 0 开始，`source_cue` 是该源轨按文件顺序从 1 开始的条目号，`en` 留空。诊断文件记录源 SRT 的 SHA-256、缺失素材编号、已压字镜头、剪口截句、叠化让位和不足一帧的片段。
- 以 `edit.timeline` 的实际起止帧为准。先求源镜头与字幕的交集，再将相对秒数除以镜头速度，换成最近整数帧并限制到已分配的帧内。源镜头边缘对应实际帧界。叠化中点切换字幕，邻镜已有硬字幕时让出完整交叠区间。
- 跨镜原句按镜头分别保留，便于 Remotion 调序。举例，24 fps 下，原句占 0.5 到 1.5 秒。第一镜取 0.25 到 1 秒，原速，下一镜从 1 秒开始，速度 1.5 倍。原句先显示第 6 到 17 帧，再显示第 18 到 25 帧。两段虽同文，分别跟随各自镜头。没有逐字时码时不会猜截去的具体字，请听审 `partial`。一帧残句可能过快，见字板 `fast_read`。
- 某素材缺同名字幕时，保留它的空轨并提示。所有入选区间均无可显示字幕时合成器停止。改变字幕后如需重排，请用新目录重跑。原字幕模式的 FCPXML 配套字幕是 `exchange/source.srt`，应单独导入。Remotion 用原字板以及可编辑的字幕轨。

## 开发接口和来源

`remap(edit, clips)` 接收合成器已编译的镜头表和素材字典，返回 `(cues, diagnostics)`。使用 `read_tracks` 只读查找同名字幕。传入预载 `clips[id]["srt"]` 文本或字节可跳过读盘。纯映射函数 `project(edit, tracks)` 不访问文件系统，适合测试。

[原字幕重排](../../director/remap_captions.py) 已能处理完整原句并校验时间线。这个入口复用其 [SRT 解析和时间轴校验](../../director/speech_cuts.py) 以及[素材扫描的同名文件规则](../../catalog/make_catalog.py)，新增多素材、跨切点、叠化和逐镜诊断。旧重排入口的完整原句限制保持不变。

`_clip` 改写自 [OpenTimelineIO timeRange.h](https://github.com/AcademySoftwareFoundation/OpenTimelineIO/blob/8d601ce3c8591942306ffb65d46acddec9c6fb7b/src/opentime/timeRange.h) 的区间交集判断与边界限制。采用 Python 分数和半开帧界，源句被裁掉头部时保留原结束位置。未安装其运行时或引入素材。[Apache 2.0](LICENSE.OpenTimelineIO) · [版权说明](NOTICE.OpenTimelineIO) · [上游指纹](SOURCES.json)
