# 在出片前复核剪辑表

在本目录运行，输入 Glimmer 的镜头选择和本机素材表。读取 JSON，不启用模型、不读素材文件或路径、不修改剪辑。仅用于原片剪辑的 `shots`。三维生成的 `scenes` 不在这个接口内。

```sh
python3 -IB check.py "$JOB/model/output.txt" "$JOB/local-sources.json"
python3 -IB check.py "$JOB/render/cut.json" "$JOB/render/result/sources.json"
python3 -IB test_storycheck.py
```

Python 可用 `check = runpy.run_path("check.py")["check"]` 取得检查函数，再用 `check(plan, sources)` 获取字典。来源表可传 `clips`、`pools` 或素材列表。时间按源片秒数、左闭右开，镜头编号从 1 开始。成功调用进程退出 0，是否有错看 JSON。

- `blocking` 为真表示存在无法执行的结构，如素材编号缺失、无效区间、超界、帧率或倍速不支持。出点上限和合成器一致，允许元数据四舍五入误差 1 毫秒。没有 duration 时无法查上界。最终以合成器真实探测为准。
- `issues` 留下全部错误和提示。重复取同一来源至少一原片帧的时长会提示 reused_range。中间夹着别的来源、却在半个源帧内接续，提示 interrupted。取完后回到同一素材更早的位置，提示 backtrack。显式标成 hook 的预告可回到更早片段。不同来源不按编号、文件名、目录、清单顺序推断故事。
- `visual.avoid_cut` 是动作候选区间，进入或离开时落在区间内部会提示 motion_guard。按恒定速度映射到输出帧，去掉同帧重复提示。同一素材相邻硬切且首尾精确相接时，换字幕没有删画面，略过该切口。没有这项元数据时不预测动作。叠化可见度、声音连续性另查。
- `feedback` 只汇总前四个问题，硬错误优先。建议交回本机导演一次，二答仍有风险就保留证据请人复核。插叙、交叉剪辑、有意回看均可能被提示。跨素材的错序、字幕与实物不符可能完全无提示。不能用空列表宣称内容已验收。

## 复用已有成片测量

若已用[逐帧测量工具](../../delivery/quality.py)给同版本成片生成单条 JSON，可用独立的末检映射到输出镜头，省去重复解码。需保留成片与测量的文件对应关系，帧数相同不能证明同片。

```sh
python3 -IB after.py "$JOB/render/result/edit.json" "$QUALITY_JSON"
```

`after.py` 检查解码和帧数，一帧加 1 毫秒以上的音画流时长偏差、响度偏离 −16±1 LUFS、真峰高于 −1.5 dBTP 均需复查。它把黑白场与冻结区间对应到编译后的 timeline，叠化区可能同时命中两镜。冻结到片尾前 0.75 秒以内会单列为落版待看。这个工具不改音画，也不代替正式文件检查。

## 代码来源和改动

| 取自固定提交 | 使用点 | SHA-256 和许可 |
|---|---|---|
| [ForwrdCut planner.py](https://github.com/bussiomedia-sys/forwrdcut/blob/2beed33edd25d891bbc84588f34c325331134f86/src/forwrdcut/strategy/planner.py#L23-L24) | 原样引入 _overlaps。按来源独立保留已选窗口，改为给导演反馈，不剔除候选。 | `d18f12c417eab248e3524a72cd70271f6fb0528720c61411381a368781723203`，[MIT 原文](licenses/ForwrdCut.LICENSE) |
| [ForwrdCut qc.py](https://github.com/bussiomedia-sys/forwrdcut/blob/2beed33edd25d891bbc84588f34c325331134f86/src/forwrdcut/analysis/qc.py#L79-L98) | 改写 evaluate。改用现有测量、主工程响度、按帧容差和中文提示，增加定位到镜头与尾板提示。 | `72ef7024be907a97b281e3c649624825bc2f6a236ccd32553c29f13cfeb25ac6`，[MIT 原文](licenses/ForwrdCut.LICENSE) |
| [OpenFilm scene-cuts.ts](https://github.com/openfilm/openfilm/blob/2407c6a23380218858031daca49f53d9bbd66928/plugins/cut/src/lib/scene-cuts.ts#L4-L14) | 取 sceneFrames 的源时码换算、按帧取整和去重方法，移植到 Python。适配本地恒速剪辑段，只给切口提示，不操作轨道。 | `57772a5252d0491e15929fd725be2d99cd696204cebc686179676cebd42400fe`，[MIT 原文](licenses/OpenFilm.LICENSE) |

两份 MIT 许可均随引用保留。没有复制上游演示媒体、字体、模型或配乐。ForwrdCut 原许可附有字体说明，此模块未使用其字体。其他同类项目仅读取公开实现作对照，没有引入代码或依赖。

## 预告剪辑的二次选段

全靠抽帧生成场记的素材做集锦时，导演可能每镜一概取片头，错过中后段动作。若原剪辑没有结构告警、已在时长范围，且至少四个不同来源的独立镜头都从零开始裁短，程序可以再请同一 Glimmer 看场记，从片头、居中和片尾等长区间中各选一段。它只返回候选编号。保留原来的顺序、时长、字幕、速度和转场。每条来源只能出现一次，候选只取来自 sampled_frames 且取用后至少还剩 1 秒的镜头，至少有两条这样的候选才触发。[实帧信号](../focuscut/README.md)与[拟音起音](../soundmarks/README.md)只作参考。使用 --window-frames 时，开启分步场记，还会抽取三个候选各自 60% 处的一帧交给同一 Glimmer，见 boards 和 windows/vision.json。显式仅用文字时不送帧。已有明确片头要求、原始入点不全为零或重剪回放时不进入此步。

首份决定在 model 或 revision 下。windows/options.json 记录每镜区间，windows/output.txt 是原始编号回复。同源及动作保护检查通过后生成 compiled/output.txt，receipt.json 的 decision 会指向 compiled。编号无效或复查出现问题即保留原剪辑，见 windows/error.txt 或 windows/check.json。这个阶段不写模型原答，不保证所选画面一定更好。

在本目录运行 `python3 -IB test_windows.py` 校验区间、时长、已有人为约束和无效回复。
