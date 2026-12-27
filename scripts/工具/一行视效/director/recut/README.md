# 已完片的定向改剪

可只填原文字幕，此时 en 应为空字符串。打开已有 Rex Video 的作业目录，读取 `render/result/edit.json` 和 `sources.json`。生成镜头继续引用原来的单镜文件，实拍则引用原片。不拆带字成片，不重跑视效或生成场景。每次把修改计划与回放写到新目录，旧作业必须仍可读取。

## 一句要求与原镜编号

例如原片有三镜，给本机导演的要求是「第二镜换成首镜，原第二镜字幕改成“换我先来”，英文写“Let me go first.”。原第一镜开头和结尾各剪掉 0.125 秒，叠化入场。末镜慢一点。」

```json
{
  "order": [2, 1, 3],
  "changes": [
    {"shot": 2, "caption": "换我先来", "en": "Let me go first."},
    {"shot": 1, "head": 0.125, "tail": 0.125, "transition": "fade"},
    {"shot": 3, "speed": 0.9}
  ]
}
```

这是手填的协议示例。实际回答由本机导演按用户要求决定。所有编号从 1 起，始终指这一轮改剪之前的原镜。再次改剪时，按上一次成片重新编号。

| 字段 | 执行规则 |
|---|---|
| delete | 明确删除的原镜编号，例如 `{"delete":[2]}`。至少留一镜。 |
| order | 保留镜头的完整排列。不得遗漏、重复或借调序删除。未写时保持原顺序。 |
| changes | 每个原镜只出现一次，必须写 shot，其他字段按需写。不能改已删除镜头。 |
| speed | 最终绝对速度，0.7 至 1.5 倍。后续原声随画面一起变速。 |
| head、tail | 从改前镜头开头、末尾裁去的播放秒数，按旧速度换算回源时间，不得延长或裁光。变速与裁时同时出现时先裁再变速。 |
| caption、en | 同时给出一行中文和一行英文。两个空字符串一起去字。建议在原需求中逐句注明 `中文「…」，英文「…」`。 |
| transition | 入场转场，cut 或 fade。调到首位的镜头强制硬切。新增叠化不能覆盖原片硬字幕。 |

## 接入与回放

下面从一行视效目录运行。整个模块不发起模型调用。将第一步生成的 system 和 message 交给本机导演，原样保存模型回答到 `$answer`。计划文件取新文件名，不要覆盖旧作业中的 output.txt。

```bash
python3 -IB director/recut "$oldjob" "$prompt"
manifest=$(python3 -IB director/recut "$oldjob" "$prompt" --answer "$answer" --out "$work/revised.json")
./rex-video --replay "$work/revised.json" --media "$manifest" --out "$work/replay"
python3 -IB director/recut/test_recut.py "$new_test_dir"
```

总装仅需标准库 runpy。目录参数可指向完成作业、其 render 或 result 目录。素材清单里的相对路径以旧清单所在目录为基准，别把清单原封不动挪到新目录。

```python
import runpy
recut = runpy.run_path("director/recut/__init__.py")
system, message = recut["prepare"](old_job, prompt)
# 由主线推理，保留含原始字段的模型回答。
plan, sources_path = recut["apply"](old_job, raw_answer, prompt=prompt)
```

回答可传 JSON 原文、Path 或字典。原始文本才能检查重复键。传 prompt 时会复核常见引号写法的指定字幕，核对成对字幕归属同一镜。它无法穷举口语表达，没加引号的指定用词、翻译准确性和模型是否理解整句话仍需审看。

## 会保留什么

- 没有指定变动的镜头保留源 ID、入出点、速度、画面及文字参数。重新播放的绝对位置、相邻转场、累计帧取整、重新混音和压制可能改变可见时长或编码字节。原镜文件不会重写。
- 继承原有画幅、帧率、滤镜、字幕样式、取景及版式。镜头移动后，带时间的字幕避让区域按原镜时间投影。源字幕模式保护已对齐的原话，禁止直接改字以及截断、漏掉所留镜头的字幕。硬字幕保护依赖可信的 burned_in 标记，没有 OCR 检测。
- 不接受新素材、路径字段、新增或重复镜头、跨素材替换。原作业有外部同步音轨或画中画时，需先单独处理其时码。可选的逐字高亮、附加混音和导出副片需另跑。旧清单和原片有历史摘要时会比对，早期作业没留摘要时只能校验现存文件和时间轴。
- 计划中有 recut.original_order、前后帧数和旧 edit/sources 摘要。输出清单仍引用旧单镜文件，搬迁或归档时也须保留这些媒体。程序实现见 [编译器](__init__.py) 及 [输入协议](system.txt)。间接复用 Rex Video 现有字幕投影，来源和许可见 [SOURCES.json](SOURCES.json)。
