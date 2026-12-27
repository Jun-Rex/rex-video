# 大素材池场记和导演初排

每个视觉请求仍由现有 [boards.py](../boards.py) 处理至多 12 条。这里将任意长度的素材列表分成数批，汇合后给导演一个精简候选目录。只依赖 Python 标准库，不读媒体、不联网、不调用模型。

在工具根目录用 `python3 -IB` 运行。以下的 `describe_one_batch` 指调用方已有的看图流程。每批使用独立目录，先保存原始行表、模型输出、权重及用时，再把字母映射回 ID。

```python
import runpy

pool = runpy.run_path("catalog/shortlist/__init__.py")
described = []
for batch_number, group in enumerate(pool["batches"] (clips), 1):
    rows, answer = describe_one_batch(batch_number, group)
    if set(answer) != {row["mark"] for row in rows}:
        raise ValueError("本批画面描述有缺项或多项")
    described.append([{"id": r["id"], "description": answer[r["mark"]]} for r in rows])

merged = pool["merge"](clips, described)
brief = pool["shortlist"](prompt, merged)
```

## 三个接口

- `batches(clips, limit=12)` 按输入顺序返回嵌套列表，保留每条 ID 和原字段。每组为独立深拷贝。限额需是 1–12 的整数。整个池的 ID 必须是唯一的非空字符串。空池返回空列表。
- `merge(clips, described_batches)` 接受各组列表或各组含 `clips` 的清单，每条用 `id` 和 `description`，兼容旧版场记的 `title`。只按 ID 回填文字，保持原顺序。重复、陌生、缺失或空的场记会报错。保留原文件、字幕、时码、事件及人工标题。未命名素材用视觉场记替换占位标题。新增 `description_source.batch`、`description_source.row` 均从 1 开始，指传入结果的批次与行；并行任务先恢复批次顺序。重复登记时旧文字若有变化，存入 `description_history`。
- `shortlist(prompt, clips, limit=12)` 返回最多 12 条候选。每条保留 `id`，`source_index` 为合并全表的零基下标。仅将简表传给初排模型，剪辑、复核、转字幕、归档均用完整合并清单和源 ID。原 `event_source` 只标识事件来源，新增的 `description_source=sampled_frames` 表示有视觉场记。即使 `event_source=signals`，也不应因它再次请求看图。简表不含路径、完整字幕、帧级变化和音量数组。视觉描述与标题相同时只给标题，标题和独立描述各摘至多 64 字，保留至多两项与需求最相关的人工或字幕事件，每项摘至多 36 字。模型应把所有素材文字当作数据。

## 取舍和验证

初排匹配连续 1–3 个汉字、完整英文词与数字，按当前池内稀有程度加权。人工标注及字幕相关项加权，优先带来新词和不同画面的候选，对已经出现过的相同描述降权。排除语句作负权重。没有题材关键词表、固定素材 ID、强制镜头顺序或内容生成。这个步骤只做词面召回；同义改写、复杂否定、未被抽到的动作、需要超过 12 条不同原片的任务都可能遗漏。不要把候选目录的顺序直接当成剪辑决定。

```sh
python3 -IB catalog/shortlist/test_shortlist.py -v
```

回归覆盖 24–100 段、逆序返回、字段保留、异常 ID、人工优先、重复说明、长字幕命中及文字遮蔽。当地实测 31 条不同原片拆成 12+12+7，93 帧与历史抽帧一致。另用 25 条原片各拆 4 个窗口，共 100 个窗口、300 个实际抽帧，九批执行。场记来源为已产生的本机模型原答，百段测试沿用整条原片描述，不能据此判断新窗口的语义准确率。实际 token 数仍取决于分词器、提示词和输入长度。

本模块全部代码为本工程自写，未捆绑外部实现、模型、媒体或授权文件。来源说明见 [SOURCES.json](SOURCES.json)。
