# Rex Video 后期副本

从已完成的 Rex Video 视频任务导出独立 MP4，可重新取竖幅、在一处直切加光圈，或同时做两件事。只用本机 CPU，保留源任务、总帧数、剪辑时点与声音。没有模型调用，也不向原工程写入。

在主仓根目录运行。JOB 指向原任务、其 render 目录或 result 目录。OUT 设为未占用的新目录。三种用法任选一种。

```sh
python3 -IB 工具/一行视效/edit/finish/finish.py "$JOB" "$OUT" --portrait
python3 -IB 工具/一行视效/edit/finish/finish.py "$JOB" "$OUT" --iris 3 --duration .5 --palette jade --hub
python3 -IB 工具/一行视效/edit/finish/finish.py "$JOB" "$OUT" --portrait --iris 3
```

## 哪些情况下会保留原画面

- `--portrait` 从 sources.json 回到原片，使用[原合成器](../assemble.py)的帧级时间线和调色。横版调换宽高，竖版保留画布。程序按源帧差与边缘分析横素材，先尝试锁定一处裁框，再尝试平滑跟随。动作范围太宽、疑似已有字幕、目标丢失或跨屏太快时保留全景并用虚化背景填满。源镜头同画幅时保留原构图。它无法识别人物身份或理解画面，交付前应复核主体和屏幕文字。
- 换方向时按原字幕的时码、中文和英文重新制字板，需要主仓已有字体和 Pillow。横版有手工标注的保护区时拒绝直接换方向。重新编译出的剪辑时点或字幕与原片不同也会停止，需使用同版素材和时间线。
- `--iris 3` 在第二镜到第三镜的切点加入光圈。入场镜号从 2 开始。默认半秒，24 fps 对应前后各 6 帧，支持 indigo 与 jade 两种配色，`--hub` 启用中央轮毂。叠化、硬字幕、同源等速连续分段、前后镜头余量不足时跳过光圈。若没有其他画面变化，直接复制成片。光圈可能遮挡重要动作，勿用在必须看清的证据帧。
- 仅加光圈时直接使用原 clean.mp4 与原字幕板。转场在字幕下面，字幕切点不变。原声由 film.mp4 的首条音轨流拷贝，保留无声片。每次检查帧数、尺寸、帧率和音频负载哈希，输出 `finish.json` 后才算执行完成。请检查其中的 mode 与 iris.reason，文件存在不代表光圈生效。

## 输出与前提

`film.mp4` 为后期副本，`edit.json`、`captions.json` 和原有 SRT 留给复查。启用取景时，`reframe.json` 内逐镜记录 native、fit、hold 或 follow 以及理由。启用光圈时，`iris/iris.json` 记录窗口与参数，成功生成的 `iris/iris.mov` 可按其中的 from_frame 单独叠入。后期版不重写 Remotion 和 FCPXML，调整源剪辑后请用新目录重跑。副本缺少重剪所需原件，应保留原任务。

来源为 Rex Video 自研智能取景 v3.4 与鎏金光圈 v2.1，剪辑时间线改为只从主仓读取。需要 Python、FFmpeg、ffprobe，光圈另用系统 C++17 编译器编译本目录内的 [iris.cpp](iris.cpp)。无额外下载。轻量回归可运行 `python3 -IB 工具/一行视效/edit/finish/test_finish.py`。
