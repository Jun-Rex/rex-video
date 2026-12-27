# 单条长片抽出多个镜头

从一条本机视频查找镜头边界，给 Rex Video 视觉分镜表提供源秒数。只解码第一视频流，不抽出音频、不切分文件、不写清单、不联网。主入口只依赖 Python 标准库和已有的 FFmpeg、ffprobe。实测 Python 3.14.6、FFmpeg 9.0.1。

从一行视效目录运行，输出 JSON 到标准输出。

```sh
python3 -IB catalog/multicut/__init__.py "$视频"
```

```python
import runpy

analysis = runpy.run_path("catalog/multicut/__init__.py")["analyze"] ("素材.mp4")
for s in analysis["scenes"]:
    print(s["start"], s["end"], s["kind"], s["sample_at"])
```

- `duration` 与素材清单一致，按第一视频流声明时长取值，缺失时用容器时长。首帧为 0，按微秒级 PTS 计时，不用平均帧率换算帧号。区间左闭右开。若尾部帧 PTS 超出声明时长，`ignored_tail_frames` 记录未参与选择的帧数。
- 每段 `start`、`end` 和 `sample_at` 均是**源片绝对秒**。调用 [boards.py](../boards.py) 的 `--windows` 时沿用源片的 path 和 duration，单独为候选编号。将每段三个采样时刻直接放入 `sample_at`，再加一次起点会跳错镜头。抽样目标是段内 16%、50%、84% 附近的实帧，避开识别到的快闪。
- `kind` 描述进入本段的方式，依次可取 `start`、`cut`、`fade`（经黑或经白）、`dissolve`（叠化）。`flashes` 是短暂跳出又返回的区间，保留在源片内。检测结果没有语义标签和推荐顺序。
- `total_scenes` 是压缩候选数之前的镜头数。大于 12 时 `truncated=true`，按镜头序号均匀保留 12 段，包含首尾。段间可能有空隙，禁止将上一段结尾替换为下一候选的开始。

## 如何判断

FFmpeg 在一次解码中给出 128 × 96 的 `scdet` 亮度差、场景分和 12 × 9 的 RGB 缩略帧。用 [PySceneDetect v0.7.4](https://github.com/Breakthrough/PySceneDetect/releases/tag/v0.7.4) 的自适应双侧窗口和强度阈值出入逻辑，替换其 OpenCV 特征，增加等亮度换色、快闪回看、淡变谷底、长淡变排重与叠化检测。叠化判断同时看两端距离、累计帧差、中间帧混合误差和前后运动。全程 CPU，不需要安装 PySceneDetect、NumPy 或 OpenCV。

两支已有程序动画成片合计 10 个硬切，首次盲测与默认 [FFmpeg scdet](https://github.com/FFmpeg/FFmpeg/blob/n9.0.1/libavfilter/vf_scdet.c) 均逐帧命中 10 处，无多报。用其中四镜低清另制三个 0.25 秒叠化，本模块命中三个中心，原版 scdet 未检出。此对照只覆盖这些输入，未运行完整 PySceneDetect 软件包。开源文件、版本、许可及改法见 [SOURCES.json](SOURCES.json)。没有随附外部程序、第三方画面或音频。

## 回归与限制

```sh
python3 -IB catalog/multicut/check.py "$尚未存在的测试目录"
```

回归用本机 libx264 生成低清色块、黑白闪和摇移图，保存每个案例的检测结果与默认 scdet 对照。覆盖 24、30、60 fps 及变帧率；测试视频合成只由上述命令触发。另可对已有文件单独跑原版检测。

```sh
python3 -IB -c 'import runpy, sys; print(runpy.run_path("catalog/multicut/check.py")["baseline"] (sys.argv[1]))' "$视频"
```

按 0.4 秒最短镜头去重，故意压制很短的插帧。弱对比叠化、强运镜、长黑场、持续曝光变化和多图层混合仍可能漏切或误切。淡变给一个代表时刻，不恢复原来的叠化长度，也无法恢复被遮挡的两层画面。全片逐帧分析，内存随帧数增长。120 秒实测使用同条 24 秒成片循环五次，不代表两小时素材的性能。
