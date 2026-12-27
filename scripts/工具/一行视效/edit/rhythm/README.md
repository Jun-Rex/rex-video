# 按声音对齐换镜

已有一条可用的 WAV 和一段镜头计划时，在 Rex Video 的视频命令里加 `--sync-audio`。外轨从第一个样本开始，**替换原片声音**。画面总长不变，声音长了会截短，短了会补静音。先确认 WAV 的长度和内容，尤其检查结尾有没有半句话。外轨和素材须有本地使用权。

在 Rex Video 工具根目录复用之前的剪辑原答。令 JOB 指向旧任务目录，TRACK 指向 WAV，OUT 指向未使用的输出目录。采用修订答复的项目将 model 换成 revision，采用选窗结果的项目换成 compiled。

```bash
./rex-video --replay "$JOB/model/output.txt" --media "$JOB/render/result/sources.json" \
  --sync-audio "$TRACK" --out "$OUT"
```

换声音时从原答案重做，避免在已变速的剪辑表上重复改速。检查 `render/rhythm.json` 的 changed 和 cuts、`render/cut.json` 的速度、`render/result/edit.json` 的实测时间线。单镜或没有合适锚点时可以是零处变化。外轨替换与切点变化是两件事。

## 接口与限制

- 主程序在生成镜头转换成 shots 后调用。输入是未编译的计划。函数返回含新 shots 的计划，保留顺序、源片起止、字幕与转场，只调整必要镜头的 speed。外轨装配交给 assemble.py。
- 仅支持 24、30 fps。按硬切帧或叠化中间第一帧计算，每个切点最多移动 250 毫秒，每镜相对变速不超过 8%，改后速度在 0.8–1.3 倍内。保持总帧数和每段叠化帧数。过短镜头和超出导演限速范围的镜头不改速。遇到同一素材连续硬切时整份计划保留，报告用名义时钟，实际帧号由合成器按源视频时基判定。
- 用现有 [soundmarks](../soundmarks/README.md) 的 Cutscene 谱通量，在局部 1 毫秒能量窗内校准尖锐起音。用 pydub 滑窗 RMS 与区间合并逻辑找至少 180 毫秒的低能量区，要求两侧都有持续信号。短停顿取中间，长停顿取下一次发声前约 100 毫秒。一个信号只分给最近的换镜。动态规划平衡对齐误差和速度变化，每步按剪辑器的累计帧规则核对。
- 这些是声学候选。呼吸、风噪、句中留白也能触发。没有转写、语义断句、自动改词或改声。切点同步不代表画面里的撞击动作也同步。外轨没有重做源片字幕，源片对白与替换声音不同的项目须另外处理字幕。
- 运行依赖现有 Python、FFmpeg 和 NumPy。隔离入口只用标准库，单独用同一解释器的 `-EBP` 子进程分析声音，采用 22050 Hz 单声道，仅读取对应成片时长。无模型、联网或第三方音频。上游文件、固定提交、SHA-256 和 MIT 声明见 [SOURCES.json](SOURCES.json)、[Cutscene](LICENSE.cutscene)、[pydub](LICENSE.pydub)。
- 运行回归用 `python3 -IB edit/rhythm/test_rhythm.py`。含不规则起音、停顿、静音、同源连续片段、30 帧叠化、重复性和 400 组边界用例。

```python
import runpy
align = runpy.run_path('edit/rhythm/__init__.py')['align']
plan = align(plan, wav, out_dir)  # 写入 out_dir/rhythm.json，拒绝覆盖已有记录
```
