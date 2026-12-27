# Rex Video 离线图标库

给图解镜头找一个可编辑的单色图标。Python 只用标准库，运行时不下载、不调模型。在「一行视效」目录运行以下示例。

```python
import json, runpy

glyphs = runpy.run_path("assets/glyphs/library.py")
names = glyphs["search"]("太阳能与风力发电，送到家里和工厂", limit=4)
assert names == ["solar-panel", "wind", "house", "factory"]
payload = json.dumps({"paths": glyphs["paths"] (names)}, ensure_ascii=False)
```

- `search(text, limit=24)` 返回小写连字符 id 列表。支持 `battery-charging`、`BatteryCharging`、`battery_charging`、中文词和英文短语。先按提及顺序取各实体首选，再给相关候选，缺词时只返回命中结果。每个进程加载一次即可。
- `paths(names)` 接受 id 列表或单个 id，返回可直接写入 JSON 的 `{id: d}`。只接受真实 id。未知 id 略过，调用方应检查返回值。比如搜 `waves` 可得到 `waves-horizontal`，传给 paths 用后者。
- 推荐先对每个镜头的主体词单独取候选，保留用户选择的 id 与对应路径。整句检索能提供多种候选，词序不代表镜头关系。词典不能辨认任意物种、商标或商品型号，也不能理解复杂否定。查不到合适对象时应显示无匹配或改用已明确标注的几何示意。
- 词表 `lexicon.txt` 每行格式为「空格分隔的词 | 首选图标 相关图标」。编辑后跑 `python3 -IB assets/glyphs/test_library.py -v`。英文 id、英文检索词、中文触发词各有独立检查。中文分词优先覆盖较多字符，再优先用更少的完整词，例如“读取数据库”拆成“读取”和“数据库”。只对有限单字做上下文判断。
- 坐标系为 `0 0 24 24`，所有轮廓采用圆头圆角描边，建议线宽 2，无填充。闭合路径不应统一实心上色。下面的函数以图标左上角为原点。

```js
function drawIcon(ctx, d, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.lineWidth = 2;
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.stroke(new Path2D(d));
  ctx.restore();
}
```

## 上游、改动与许可

图标和显式英文标签取自 [Lucide 1.96.0](https://github.com/lucide-icons/lucide/releases/tag/1.96.0)，2026-12-23 发布，固定提交 [92e9f31](https://github.com/lucide-icons/lucide/tree/92e9f3192b35c5ef10375626234e68bf29afde52)。本地编写转换、检索、中文词表和测试，未引入上游可执行代码。图标与标签使用 [Lucide 许可](https://lucide.dev/license)，包括 ISC 和对应 Feather 衍生图标的 MIT 声明。复制或分发含该素材的源文件、离线包和可编辑工程时随附 [LICENSE.lucide](LICENSE.lucide) 全文。

[官方品牌政策](https://lucide.dev/brand-logo-statement) 不接收品牌图标。这里另按保守筛选排除 22 个专用符号、协议或平台相关图形，并去掉 19 个上游已弃用项。完整名单和每个源文件的 SHA-256 见 [SOURCES.json](SOURCES.json)。不提供品牌授权或产品标志。apple 表示水果。

2,212 对源 SVG 与 JSON 中保留 2,171 个 id。clock 和 clock-4 的路径相同，故有 2,170 种唯一 d 字符串。中文词表共 2,535 个触发词，对应 1,016 个候选 id，其中 862 个可作为首选。不同 id 和同义词的数量均不能衡量能生成多少类镜头。

转换将圆、椭圆、圆角矩形、线段、折线及原有路径并为复合路径，修正每段独立相对起点，保留隐式相对线段。原始极小实心圆添加圆头中心点。宽度明显低于 1 时，纯描边不能完全复现原始实心圆。英文标签保留显式项，未展开上游私有的标签分组与继承语法。

## 复现上游快照

进入本目录，在新的临时目录下载 [固定官方归档](https://codeload.github.com/lucide-icons/lucide/tar.gz/92e9f3192b35c5ef10375626234e68bf29afde52) 并重建。转换脚本先核对原始包的 SHA-256，只读指定素材与许可，不解压运行上游程序。常规离线使用无需执行这一步。

```sh
tmp="$(mktemp -d)"
url="$(python3 -IB -c 'import json;print(json.load(open("SOURCES.json"))["archive"])')"
curl -fsSL "$url" -o "$tmp/lucide.tar.gz"
python3 -IB build.py "$tmp/lucide.tar.gz" --out "$tmp/rebuild"
for f in LICENSE.lucide paths.json tags.json SOURCES.json; do
  cmp "$f" "$tmp/rebuild/$f" || exit 1
done
python3 -IB test_library.py -v
```

更换上游版本须重新审查许可、排除名单、图形类型和原图对照。回退只需移除调用方对本目录的依赖。已嵌入的路径可以随既有工程、许可继续离线使用。
