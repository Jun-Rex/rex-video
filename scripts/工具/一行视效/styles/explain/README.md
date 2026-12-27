# Rex Video 动态图解

把一组名词的关系演出来。以「把镜头、人声、字幕合成一条成片」为例，镜头图标先碎成粒子，再与人声、字幕两股汇合，最后在场记板的笔画上拼起来。换成一对多，粒子就从一个来源分向多个目标。

## 输入与可编辑项

给导演的约束见 [director.txt](director.txt)。场景接收一个 JSON 字符串，例子如下。

```json
{"mode":"merge","look":"glass","title":"剪成一条片","nodes":[["镜头","camera"],["人声","mic"],["字幕","captions"],["成片","clapperboard"]]}
```

| 字段 | 范围 |
|---|---|
| mode | flow 按顺序传递，loop 回到起点。split 首项分给其余各项，merge 前几项汇到末项。exchange 两项双向交换，compare 两项并列对照。 |
| look | glass 发光玻璃芯片，print 彩色套印与网点，orbit 有星环的球体。 |
| title | 未指定标题时留空。指定标题逐字保留，单行 16 字以内。仅标题校验可忽略原句中成对的中文引号，仍需文字连续。 |
| nodes | 2–5 个 [原文短词, 英文图标 id]。分流和汇合至少 3 个，对照和交换恰好 2 个。每个短词 1–8 字，建议 2–4 字。没有合适的图标时 id 给空串。 |
| paths | 由调用端用[本地图库](../../assets/glyphs/)按 id 提取后注入。只传 24×24 的描边路径数据，不接受整段 SVG。 |

每镜 5–12 整秒，24 或 30 fps，1080×1920 或 1920×1080。五节点建议 8–12 秒。场景自带标签，叠加字幕可能遮挡。两项对照不蕴含强弱、胜负和数值比较。需要展示实测数值时另选图表场景。

## 复跑

在 Rex Video 工具根目录运行，环境沿用[镜头引擎](../../engine/studio/README.md)。下方两组均是人工给定场景参数的离线回归，不调用模型。先将 `EP` 指向本期工作目录。

```bash
node --test styles/explain/test.mjs
SPEC=$(node -p "require('./styles/explain/style.json').example")
node styles/scene.mjs explain "$SPEC" 6 '剪成一条片，把镜头、人声、字幕合到成片'
node engine/studio/render.mjs styles/explain/scene.mjs --prompt "$SPEC" \
  --seconds 6 --fps 24 --frames 0,70,143,70 --out "$EP/图解-汇合-$(date +%s)"
```

第二组展示换词和图库注入。实际任务由导演选词和图标，程序根据选中的 id 注入路径。预览四个内嵌图标以外的内容时也要完成这一步。

```bash
SPEC=$(python3 -IB - <<'PY'
import json, runpy
g = runpy.run_path('assets/glyphs/library.py')
nodes = [['风电','wind'],['电池','battery-charging'],['工厂','factory'],['住宅','house']]
paths = g['paths']([i for _, i in nodes])
print(json.dumps(dict(mode='split',look='print',title='风电去哪了',nodes=nodes,paths=paths),ensure_ascii=False))
PY
)
node styles/scene.mjs explain "$SPEC" 6 '风电去哪了，风电分给电池、工厂、住宅'
node engine/studio/render.mjs styles/explain/scene.mjs --prompt "$SPEC" \
  --wide --seconds 6 --fps 24 --frames 0,70,143,70 --out "$EP/图解-分流-$(date +%s)"
```

删去命令里的 `--frames 0,70,143,70` 可导出静音 MP4。每次使用新目录。渲染参数保存在 `job.json`，拷出 prompt 修改关系、标签或风格后可以重跑。修改图标 id 后应重新注入路径。打包编辑源时连同本目录的 LICENSE 文件和 SOURCES.json 一并保留。

## 谁做什么

- 导演选关系、标签、图标和画风。调用端保留原始输出。checkSource 核对标题、标签在原句中出现，顺序和循环有箭头时另查先后。仍需人工确认有没有遗漏、因果是否成立、所选图标是否贴切。
- 引擎的 score 决定节奏和声音事件的时刻。stage 按画幅、关系和节点数决定位置、三次曲线、箭头避让和跟拍。emblem 在浏览器内采样真实路径的描边。transfer 把出发笔画的采样点沿弯曲路径送到接收笔画。使用固定种子和绝对帧时间，支持乱序抽帧。
- Canvas2D 绘制图层，Rex Video Studio 用 Three.js CanvasTexture 合成。球体、体积光和视差为二维程序绘制。该场景不生成写实三维模型，不能从文字推导任意物理过程。找不到图标时显示抽象几何，describe.icons 会标成 geometry。未注入路径时仅内嵌的 camera、mic、captions、clapperboard 显示 preview。调用端已注入的路径标成 library。
- `test.mjs` 覆盖六种关系和三类路径来源、当前图库路径格式、原文与格式拒收、运镜参考值、64 种节点数与画幅及标题组合的首尾几何边界。几何测试不等于所有字形都实际渲染。完整验收仍要看具体镜头和音画。

## 代码与素材许可

- [d3-interpolate 3.0.1](https://github.com/d3/d3-interpolate/blob/v3.0.1/src/zoom.js) 的缩放算法按 ISC 许可改写，改用内置双曲函数，加入按动作定时的镜头轨迹。见 [LICENSE-d3-interpolate](LICENSE-d3-interpolate)。
- [Lucide 1.96.0](https://github.com/lucide-icons/lucide/releases/tag/1.96.0) 的四个预览图标与注入图标由图库转成路径。授权含 ISC 与 Feather 衍生图标的 MIT，保留 [LICENSE.lucide](LICENSE.lucide) 和[图库来源表](../../assets/glyphs/SOURCES.json)。本目录的上游提交与文件摘要在 [SOURCES.json](SOURCES.json)。
- 曲线绘制、粒子、布局和三套材质为本地程序。沿用引擎提供的 [motion-pack](../../engine/vendor/motion-pack/LICENSE) 和 [Three.js](../../engine/vendor/three/LICENSE)。字体由运行系统提供，无额外字体文件、图片、音视频或在线请求。
