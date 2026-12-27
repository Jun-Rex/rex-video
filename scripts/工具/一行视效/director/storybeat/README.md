# 选段前后复核

`check.py` 只读中文要求、素材清单和镜头表。用 Python 标准库运行，不开模型，不改入出点，不读取媒体路径。模型仍负责选镜、排序与切点。判断会受场记质量影响。

## 在 Rex Video 里使用

从 `工具/一行视效` 执行。原片带同名 `.rex-video.json` 可提供按源秒标注的 `events`，带同名 SRT 可提供台词时码。视频实际时长、同源重复和运动保护仍由现有剪辑检查器核对。

```sh
python3 -IB director/storybeat/test_storybeat.py -v
python3 -IB - <<'PY'
from runpy import run_path
m = run_path('director/storybeat/check.py')
clips = [
    dict(id='A', title='上山', duration=6),
    dict(id='B', title='观景台', duration=8, event_source='metadata',
         events=[dict(start=4, end=7, label='云海散开')])
]
prompt = '只用两段，先上山，最后看到云海散开。'
plan = dict(shots=[dict(id='A', start=1, end=3), dict(id='B', start=4, end=5)])
print(m['hints'](prompt, clips))
print(m['audit'](prompt, plan, clips))
plan['shots'][-1]['end'] = 7
assert not m['audit'](prompt, plan, clips)
PY
```

- 在素材表后附 `hints(prompt, clips)`，最多 260 个字符。提示里的序号从 1 数，用于指明原表位置。返回的镜头仍按素材原有 id 读写。顺序提示根据共有字对和事件标注生成，不把素材标题和台词复制成系统指令。
- 对已通过结构校验的镜头表调用 `audit(prompt, plan, clips)`，返回中文提示列表。原要求保留，勿拼入模型系统词。只处理 `shots`，输入时间为原素材的秒数。长片切分后，在换回长片时钟前检查。
- `[段数]` 提示原句与实际段数冲突。只指明段数时，同源连续硬切按一段算。明确指定多少段素材时，按不同素材编号计数。只将无歧义的数量要求交给导演重答。中文里“剪成一段预告”也可能指成片数量，分组要求也可能只限定局部，需检查原文。
- `[顺序]`、`[事件]`、`[台词]`、`[复选]` 供复看。软提示保留原版复选机会，复选完成后重新检查实际计划。避免把这些提示直接加进会关闭复选或导出的错误列表。取片头是明确创作要求时会放行。
- 已知事件取 `events[].label/start/end`，对应 `metadata` 或旧清单。按较短区间算重叠率，低于 20% 建议复查。明确要求完整或结尾落在某动作时，按一个源帧或 60 毫秒取较大值核边界。纯文本只能估计有没有覆盖相应事件，不能判断动作是否真正完成。
- 明确引用原话且来源为 `srt` 时，允许匹配跨行中文，行间隔须短于 0.7 秒。重复、歧义或未命中不强猜。按句级起止留 80 毫秒容差。SRT 可能是说明文字，需听审原声。
- `sampled_frames` 的标题只作抽帧线索，`signals` 的变化与音量峰不作事件真值。至少四个独立镜头中，若可移位的弱标注镜头至少三个，且其中九成以上只取片头，提示比较中后段。可移位要求原片多出至少一秒，片头取入点不晚于 80 毫秒且出点在源片前 75% 内。另检查末镜只见前半、主体运动集中于入点前、只见结果没见变化等风险。场记遗漏、慢动作、掠过式镜头、静态落版和复杂否定都可能误判，空列表不能替代看片。

## 开源来源与实测边界

复用 [CraftVideo 1.8.0](https://github.com/IPedrax/CraftVideo/tree/11b92d26a32cd85af0358bfa38f61c9448d6ce30) 的 [短语定位](https://github.com/IPedrax/CraftVideo/blob/11b92d26a32cd85af0358bfa38f61c9448d6ce30/skills/craft-video/scripts/anchors.py#L27-L29) 和 [区间重叠率](https://github.com/IPedrax/CraftVideo/blob/11b92d26a32cd85af0358bfa38f61c9448d6ce30/skills/craft-video/scripts/find_clips.py#L71-L72)。逐字保留 `find_all`，重排 `overlap` 行格式，Rex Video 自行处理中文、素材顺序、源时码和弱证据提示。见 [MIT 许可](LICENSE.CraftVideo) 与 [固定提交和文件摘要](SOURCES.json)。未引入其引擎、接口、依赖、媒体、字体、人物或音乐。

对照只执行上述脚本相关函数。原版英文分词把中文台词归为空词表，本模块能定位中文字幕时码。100 对区间重叠率一致。上轮八段合辑的图像复选在第 3、6 镜错过了动作，两镜均被提示。白板讲解没有完整停留的案例仍漏报。这里验证了提示与风险识别，未验证再次推理会采纳建议。
