# 在渲染前核对中文原句

只读原句和已通过结构检查的 Rex Video 计划。支持生成场景 `scenes` 和原片剪辑 `shots`。无需网络、GPU、模型或新依赖，不读取原片，不改原答。

在工具根目录运行。把 `JOB` 指向包含原始对话的任务目录。

```sh
python3 -IB director/briefcheck/check.py "$JOB/model/prompt.txt" "$JOB/model/output.txt"
python3 -IB director/briefcheck/test_briefcheck.py -v
```

命令打印 JSON，退出 0 表示检查程序成功运行。检查结果分别见 `issues` 和 `timing.within_budget`。没有时长要求时，`requested_range_s` 为 null。CLI 收的是文字文件和 JSON 文件路径。

```python
from pathlib import Path
import runpy
director = Path("director")
brief = runpy.run_path(str(director / "briefcheck/check.py"))
timer = runpy.run_path(str(director / "budget.py"))

prompt = "横屏，字幕只在最后一镜出现，六秒。"
plan = dict(width=1920, height=1080, fps=24, shots=[
    dict(id="A", start=0, end=3, speed=1, transition="cut", caption="起步", en="Start"),
    dict(id="B", start=0, end=3, speed=1, transition="cut", caption="到站", en="Arrive"),
])
strip_examples = brief["budget_text"]
find_duration = timer["target"]
span = find_duration(strip_examples(prompt))
print(timer["check"](plan, span))      # 片长在预算内
print(brief["check"](prompt, plan))    # 字幕多出现在第一镜
```

## 责任范围

- `check(prompt, plan) -> list[str]` 报告原话与方案的明确冲突。只传用户的原句，不要拼入场景菜单、系统示例或素材描述。没有原句的重放、明确拒答或空镜头表不在此判定。
- `budget_text(prompt)` 遮住成对引文和有明显引导词的示例。只在主流程调用现有 [budget.py](../budget.py) 的 `target` 前使用。秒数、变速、叠化和一帧容差都由原预算器计算。成片时长仍需核对实际导出。
- 支持横竖、两种常规宽高比的方向、明确的 24 或 30 fps、镜数、一镜到底、原速、硬切或叠化、同一原片仅用一次。同源且首尾相接的硬切按一次连续取用计镜。位置提示按 JSON 条目从 1 编号。
- 字幕检查读取 `caption` 和 `en`。可要求不压字幕、双语字幕、只有一镜带字幕或多镜字幕原文按序出现。指名某动作那一镜时，只能检查字幕镜数及原文，没有图像或场记就不能核对动作。无字幕仍允许场景本身的题字、代码或图表。
- 原字幕重排时，在预检用 `check(prompt, plan, source_captions=True)`，只推迟对模型字幕栏的检查。合成后把 `captions.json` 中的 `cues` 数组交给 `check_projected(prompt, plan, cues)`，将返回的提示加入复核。该函数只看新增的字幕轨，按从 0 起算的 `shot` 聚合同镜多条文字。它不改变源 SRT 或字幕时码，也不能读取烧录在素材画面上的字。原 SRT 重排没有独立英文栏，要求双语时会提示人工核对。
- 单字镜头 `word` 与动态标题 `kinetic` 查绘制指令中明确指定的引文。字幕和标题保留大小写、标点及空格。引文中“八秒、竖屏”等词不会变成指令。
- 规则只认部分中文表达。省略、反问、复杂否定、无标记反例、多层引号及分散在多句话里的限定可能漏判或误判。输出空列表只表示未发现已覆盖冲突。画幅检查只比方向，无法判断裁切、内容连续性、是否真有点火或字幕是否可读。先走 [场景检查](../../styles/catalog.py) 或 [剪辑表检查](../../edit/storycheck/check.py)，再把本模块的提示交回导演复查。保留首次原答和复答。禁止把提示当作已自动纠正。

## 上游与改写

参考 [cutscene 的 brief 核对](https://github.com/BryceOB13/cutscene/blob/f1b011dd253f25dcd2048ab1198321e6c3de7fa5/src/cutscene/core/checks/brief.py)。从相同提交的 [base.py 第 295–300 行](https://github.com/BryceOB13/cutscene/blob/f1b011dd253f25dcd2048ab1198321e6c3de7fa5/src/cutscene/core/checks/base.py#L295-L300) 原样引入 `contains_sequence`，用于对整句字幕做连续次序检查。Rex Video 自行识别中文要求、区分示例与原文、定位镜头和输出反馈。没有引入其模型、语音、媒体、字体或其他包。

离线核对了上游原始分词函数、序列函数及 `must_say` 内层循环。无口播、仅一条字幕时，要求“停下”而实际“开门”，上游两者都分成空词表，结果通过。Rex Video 不使用该分词器，对中文逐字比对可报错。这次只运行了上述片段，未运行该项目完整编辑器。

代码使用 MIT 许可，版权归 Bryce Bailey，见 [LICENSE.cutscene](LICENSE.cutscene) 与 [来源清单](SOURCES.json)。上游演示媒体另受 [CC BY-NC-ND 4.0](https://github.com/BryceOB13/cutscene/blob/f1b011dd253f25dcd2048ab1198321e6c3de7fa5/LICENSE-MEDIA.md) 限制，未下载或使用。
