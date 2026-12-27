# 按台词或镜头选择插镜

[本模块](__init__.py) 接收主线的剪辑表和 [本机场记](../../catalog/describe.py) 结果，生成可供本地导演选择的字幕段或镜头。导演决定插不插、选哪个素材、用全屏还是小窗。程序核实路径、时长、原字幕、叠化和变速，把通过的项转换成 [Rex Video 插镜清单](../../edit/broll/README.md)。不启动模型，不写文件，也不接管原声。

**可以直接说**「提到“本地生成”时全屏插入灯塔，讲到“一键剪辑”时用红宝石画中画」。明确指定的主题必须在场记中出现。写法支持中文书名号、中文双引号、直角引号或不加引号。录制时的原词要能在同一条字幕里找到。只有说明、没有原字幕的剪辑表可以匹配对应主镜头的场记。

## 主线接法

从 Rex Video 目录加载，用最后一次重排后的 `shots` 计划，带上原字幕设置和原片表。相对路径从各自清单所在目录解析，直接传对象时按当前工作目录。插镜目录应与主轨素材分开。所选素材只能来自明确许可的本地目录，跟随完整作业保留。

```python
import runpy

api = runpy.run_path("director/insert/__init__.py")
ctx = api["prepare"](described, plan, sources, prompt, root=illustration_dir)
if ctx["slots"] and ctx["assets"]:
    prep(job, ctx["message"], ctx["system"])
    generate(job, runtime)
    result = api["compile_layers"](ctx, (job / "output.txt").read_text())
    save(job / "layers.json", result)
    if result["layers"]:
        plan["broll"] = str((job / "layers.json").resolve())
```

- 只给本地模型 `system` 和 `message`，完整的上下文含原件路径。主轨、字幕或节奏改变后重新 `prepare`。每项的 `slot` 从 1 开始，`id` 必须属于该位置的 `choices`，`mode` 只能从其 `modes` 选择。模型不能填时间或路径。
- 原答例如 `{"inserts":[{"slot":1,"id":"A","mode":"pip"}]}`，没有合适画面则返回 `{"inserts":[]}`。素材 ID 跟随本次清单。使用原始文本可以查出重复 JSON 键。格式异常返回空清单，单项冲突只跳过该项。查看 `ctx.skipped`、`result.accepted`、`result.rejected` 和 `result.layers`。空清单的正确处理是保留主画面。
- 使用真实的 [主线时钟](../../edit/assemble.py)，跳过硬字幕镜头、叠化重叠、原文证据等高风险文字以及明确的保护区域。首尾分别留约 0.4 和 0.55 秒，单次插入 0.75–2.5 秒，两次间至少隔 0.5 秒，累计不超过总帧数的三分之一，至多 4 次。只从补充视频中部取材并保持完整画幅。每个素材、插入位置各用一次。
- 画中画在原主镜头抽查三处，分别计算左上、右上区域的灰度变化，优先放在细节较少的一边。横竖比例变化时按完整画幅估计。自动取景、二次裁切、转场或后续版式可能改变构图。该方法不识别人脸、视线和文字含义，仍要抽看遮挡。
- 自动匹配按中文相邻双字和拉丁词加初筛。词义、别名、指代、复杂否定和跨句台词可能漏掉。三帧场记无法证明某个时刻发生了某个动作。来源标签、硬字幕标记和真人相关权限仍需真实核验。成片里陈述亲测、支付和原文证据时，保留原本的真实画面。

## 复测与来源

```sh
python3 -IB director/insert/test_insert.py -v
```

测试只生成本地色块短片，检查显式指令、候选、帧范围、小窗与全屏、原轨保护、换文件、换路径、重复键和非法答案。代码使用 Python 标准库和现有 FFmpeg。通过 [Rex Video storybeat](../storybeat/README.md) 复用 [CraftVideo 的短语定位](https://github.com/IPedrax/CraftVideo/blob/11b92d26a32cd85af0358bfa38f61c9448d6ce30/skills/craft-video/scripts/anchors.py#L27-L29) 和 [时间重叠](https://github.com/IPedrax/CraftVideo/blob/11b92d26a32cd85af0358bfa38f61c9448d6ce30/skills/craft-video/scripts/find_clips.py#L71-L72)。已保留 [MIT 全文](LICENSE.CraftVideo) 和 [版本、文件、指纹与改动](SOURCES.json)，未打包任何媒体、模型或外部运行库。
