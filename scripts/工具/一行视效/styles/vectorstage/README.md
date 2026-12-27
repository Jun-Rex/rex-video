# Rex Video 矢量舞台

让同一辆汽车经过几层远近不同的楼群，让闪电撞上芯片后反弹，或让一颗卫星绕地球运行。每个角色都可以独立改轨迹和时间。场景由本地代码绘制，导演只给数据。原始数据中保留角色和路径即可离线重放。

## 先看城市样片

进入「一行视效」目录，按[引擎说明](../../engine/studio/README.md)设置本机浏览器。以下命令不调用模型。先把 EP 指向已存在的本期输出目录。

```sh
node --test styles/vectorstage/test.mjs
SPEC="$(node -p 'require("./styles/vectorstage/style.json").example')"
SOURCE="$(node -p 'require("./styles/vectorstage/style.json").brief')"
node styles/scene.mjs vectorstage "$SPEC" 6 "$SOURCE"
node engine/studio/render.mjs styles/vectorstage/scene.mjs --prompt "$SPEC" \
  --seconds 6 --fps 24 --frames 0,70,143,0 --out "$EP/矢量预览-$(date +%s)"
```

删除 `--frames 0,70,143,0` 参数、使用新目录即可导出完整无声画面。横屏加 `--wide`。引擎支持 5–12 整秒与 24/30 fps。本模块给出动作时间标记，可供总装拟音，不含音频文件。

## 换一个角色

下面的短句是“让卫星绕着地球转一圈，连线传回信号”。这是可修改的人工样例。实际一行输入由总装读取 [director.txt](director.txt)，让本地导演选择同样结构的参数，把未经修改的回答单独保存。导演只写 `actors` 和风格，不给路径。

```python
import json, runpy

lib = runpy.run_path("assets/glyphs/library.py")
spec = {"world":"space", "look":"neon", "actors":[
    {"id":"earth", "label":"地球", "x":50, "y":50, "size":30},
    {"id":"satellite", "x":18, "y":50, "size":16, "motion":"orbit", "to":[50,50], "link":0}
]}
spec["paths"] = lib["paths"]([a["id"] for a in spec["actors"]])
prompt = json.dumps(spec,ensure_ascii=False,separators=(",",":"))
print(prompt)
```

总装应使用[本地图标库](../../assets/glyphs/README.md)重建 `spec.paths`，拒绝模型提供的路径、脚本和未知 id。传给渲染器的 prompt 为 JSON 字符串。内嵌 car、plane、cloud-rain 三条示例路径。dot 未注入图库时支持程序圆预览。其他缺路径的图标预检标为 pending，执行绘制时拒绝。传入 paths 后所有 id 必须命中。

## 光点与网络

这一组可编辑参数会让三个点沿不同方向散开，连线从中心渐生。首个点留在中心，后两个点在整个镜头内移动。

```json
{"look":"neon","world":"city","actors":[{"id":"dot","size":3,"x":50,"y":50},{"id":"dot","size":2,"x":50,"y":50,"to":[20,38]},{"id":"dot","size":2,"x":50,"y":50,"to":[78,64]}],"links":[[0,1],[0,2]]}
```

- 顶层 `links` 是连线数组。每项为两个不同的 actor 下标，必须为零起始整数。下标越界、同一对正反重复、与已有 `actor.link` 重复都会报错。节点可以是点，也可以是已有图标。每根曲线从当前帧两个端点的位置重新计算，顺着给定顺序生长。光流只在既有线上传播。
- `timeUnit` 接受 `percent`（默认）或 `seconds`。9 秒镜头未声明单位时，角色 `end:9` 表示 9%，在 0.81 秒到位。要移动满 9 秒，省略起止或在顶层显式指定 `"timeUnit":"seconds"`。顶层镜头裁切秒数与图标动作时段各自独立。预检 `inputTimeUnit` 记录来源，`controls.actors` 的起止统一转换为百分比。
- dot 会使用本机 Lucide 圆形路径，亮核按可见性调整，外圈表达大小。重叠位置只绘制一个亮核，分开后各自显示。城市霓虹网络采用低地平线和水面反射，避开原公路与大太阳对细线的干扰。线条不会绕开路径中间的其他图标，过近或重合的两点间会暂时收起连线。

## 角色和动作

| 键 | 约定 |
|---|---|
| look | pop 为高反差套色与网点，paper 为纸纹、投影和分层插画，neon 为自发光描边与扫描线。 |
| world | city 城市公路、nature 山林、sky 海岸天气、space 星空、studio 演示台。五套背景和三套画风可交叉。 |
| actors | 1–9 个对象，按顺序由远及近画，建议 2–4 个主体和至多 3 个标签。 |
| id / label | 必填英文图标 id。标签可省，若提供须逐字来自原文的连续 1–8 字。只有传原文调用 checkSource 才能核对出处。 |
| x / y | 初始中心相对宽高的百分比，左上为 0,0。靠近边缘会为角色预留边距。 |
| size / color | 短边百分比 8–36，默认首个 28，其余 19。dot 单独允许 1–36，默认 2，亮核与光晕分别绘制。可选 red、orange、yellow、green、blue、purple、pink、white。 |
| to / via | 终点和路径中间点，均为 [x,y]。普通移动采用二次曲线，在动作中点经过 via。 |
| motion | move 沿轨迹移动，无位置变化时原地停留。jump 单跳，bounce 依次缩短滞空时间并衰减高度，drift 飘动，spin 自转，orbit 绕 to 一周。 |
| rotate | 总旋转角度，顺时针为正，±1440 度。spin 默认 360，其他默认 0。 |
| start / end | 默认 0–100 的动作百分比，省略则全镜。仅顶层 timeUnit 为 seconds 时改用秒。起止前后仍显示角色。 |
| hit / link | 目标为另一个角色的数组下标，从 0 开始。hit 优先于普通路径终点，在动作 62% 时冲击目标再弹回。link 生成带流动光点的曲线。 |

汽车和飞机有少量专属绘制逻辑。汽车的车窗和轮毂叠在已核对的 car 原始轮廓上，飞机随轨迹方向调整机头，雨雪图标在下方产生粒子。其他图标共用轮廓着色和动作。运动按绝对时间求值，画面可乱序取帧。每个标签采样全镜 41 个姿态后选择固定跟随方向，降低跳边风险。

**边界**　hit 是基于外接半径和弹簧响应的动画近似，适合一次有明确目标的接触，不解决连续多体刚性碰撞。orbit 靠边时会收窄半径。密集交叉和长标签仍要看抽帧，角色不会自动避让。城市车辆推荐 y=73，水面约 y=78。原句指定的物体若没有准确素材，应更换表现方式。画面是示意，不能用来证明真实设备或实验效果。

## 来源

- [ANVE motion-pack](https://github.com/ANVEAI/motion-pack/tree/33f36b3f1a3c69a12352cf2a55e29b446cfeb991/camera) 通过既有引擎提供正弦缓动、弹簧响应和种子随机数，保留 [MIT](LICENSE-motion-pack)。
- [Three.js r186](https://github.com/mrdoob/three.js/tree/9b4a2ac29c63ccb43fd51c5661f2f873ac2c39b8) 通过引擎提供 CanvasTexture 和输出，保留 [MIT](LICENSE-three)。
- [Lucide 1.96.0](https://github.com/lucide-icons/lucide/releases/tag/1.96.0) 提供图标。分发含内嵌路径的工程应随附 [ISC 和 Feather 衍生图标 MIT](LICENSE.lucide)。文件指纹和改动见 [SOURCES.json](SOURCES.json)。无再分发的字体、音乐或真实人物素材。
