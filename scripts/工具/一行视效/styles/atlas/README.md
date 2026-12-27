# 地球自转与航线 · atlas

## 没有航线的地球

只要求地球自转或昼夜时，镜头只出现地球、云层、星空与夜灯。无需指定地点。对原句没有要求、导演自行添加的航线，`checkSource` 会拒绝执行。

- 「地球从夜晚转到白天」对应日出。「地球白昼转为夜晚」对应日落。还可单选夜景、白昼或晨昏线。默认晨昏线。一镜一次昼夜过渡。
- 可选「缓慢自转」「快速自转」「不自转」。默认平稳自转。相机可选「镜头拉远」「镜头推进」「固定镜头」，默认轻移。固定镜头定住机位，地表仍可转动。
- `describe` 在此模式返回 `mode: "earth"` 及 `light`、`speed`、`lens`，事件为 `sunrise`、`sunset` 或 `rotation`。无城市、客机、路线或地名标注。追踪原句明确要求的明暗方向、速度和镜头。城市航线保持原有字段。
- 从地球固连坐标计算视点、西移视角和日照，球面向东旋转。昼夜变化压缩为数秒。夜灯来自既有居民点的程序散点。地貌、风场、光照、云影和反射属于视觉设计，不代表实测天象、卫星影像、城市亮度或真实转速。
- 不支持地理标注、国界、其他天体、逆向自转、逐时预报或实时地图。两座城市或航线要求仍按下方城市航线规则核对。

在 Rex Video 工具目录可单独测试。抽帧命令沿用下方离线三维引擎环境，`JOB` 指向本期工作目录。

```sh
node styles/atlas/orbit.test.mjs
P='地球从夜晚转到白天，缓慢自转，镜头拉远。'
node styles/scene.mjs atlas "$P" 5 "$P"
node engine/studio/render.mjs styles/atlas/scene.mjs --prompt "$P" --frames 0,30,60,90,119,60 --fps 24 --seconds 5 --out "$JOB/昼夜抽帧"
```

## 城市间航线

把一句话中的两座城市连成一段航程。镜头先靠近起点，中段拉开跟随客机和发光航迹，最后贴近终点。远端被地球挡住时，对应地名隐去。只显示中文城市名、海岸和湖岸。来自实际地理数据的部分是陆地、湖泊和城市中心，飞行高度、飞机大小、云层、地表材质、夜灯亮度和日照变化为动画设计。航迹用球面短弧作地面投影，不代表实际航班轨迹、机场、航时或当日天象。

## 调用

主仓根目录中按 [Rex Video 使用说明](../../README.md) 设置当期外盘目录和运行环境。总装注册 atlas 后可用以下两条一行输入。建议完整保留镜头起落，剪短时至少保留至原镜头时长的 90%。

```sh
: "${EP:?先指定本期目录}"
K="$PWD/工具/一行视效"
JOB="$EP/制作过程/Rex Video/航线-$(date +%s)"
"$K/rex-video" '竖屏，6秒，地球航线，从上海飞往巴黎，金色航迹越过晨昏线，迎接日出。' --style atlas --out "$JOB/欧亚"
"$K/rex-video" '横屏，6秒，地球航线，从东京飞往旧金山，青色航迹越过太平洋，日落。' --style atlas --out "$JOB/跨太平洋"
```

仅改画面时在 Rex Video 工具目录可绕开导演，直接查表、验输入、抽帧。运行环境见[离线三维镜头](../../engine/studio/README.md)。下列命令仅使用 Node、现有本地引擎及素材。

```sh
cd "$K"
node -e "import('./styles/atlas/scene.mjs').then(m=>console.log(m.cityNames().join('、')))"
node styles/atlas/test.mjs
P1='地球航线，从上海飞往巴黎，金色航迹越过晨昏线，迎接日出。'
P2='地球航线，从东京飞往旧金山，青色航迹越过太平洋，日落。'
node styles/scene.mjs atlas "$P1" 6 "$P1"
node engine/studio/render.mjs styles/atlas/scene.mjs --prompt "$P1" --frames 0,32,70,105,143,70 --fps 24 --seconds 6 --out "$JOB/抽帧竖"
node engine/studio/render.mjs styles/atlas/scene.mjs --prompt "$P2" --frames 0,37,87,125,147,179,87 --fps 30 --seconds 6 --wide --out "$JOB/抽帧横"
```

## 约束和可编辑项

- 179 个中文城市。支持“从甲飞往乙”“甲到乙”“甲→乙”“甲起飞，乙落地”。可以在航向之后重复标注两端，如“从杭州飞往巴黎，两端标注杭州和巴黎”。标注顺序必须与航向一致，其他画面描述用逗号分隔。使用城市中心，伦敦取英国、悉尼取澳大利亚、温哥华取加拿大、苏州取江苏、奥克兰取新西兰。地名按白名单匹配，不能提供自定义经纬度、经停、回程或任意英文地址。原句含多条航线或复杂语序时请拆成独立镜头。
- 可选金色或青色航迹，日出或日落。默认金色、日出。5 至 12 整秒，支持 24 和 30 fps、1080×1920 和 1920×1080。地球按航向构图，北方并非始终位于正上方。短距离放大时海岸概括较明显，优先选用跨国或跨洲路线。
- [scene.mjs](scene.mjs) 内的 `describe` 提供城市和坐标、颜色、日照、事件。`checkSource` 对照原句检查起终点和显式颜色、日照。飞机沿起点到终点的球面大圆飞行，按弧线切向调整机头，屏幕标签基于城市单位向量投影。拟音锚点分别在镜头时长的 12%、50%、86.5%，`events[].start` 以秒为单位。
- 引擎复用 Rex Video studio 的 Three.js、相机、网格、PBR 和缓动接口。机身、机翼、发光航迹、昼夜与大气着色、视场、城市标签均在模块内生成。字体取本机中文字体，未内嵌字库。渲染无需网络或额外安装。离线解析和轨迹测试覆盖全部有向城市组合，无法替代逐片视觉检查。

## 上游和重建

[数据与代码清单](SOURCES.json) 记录下载网址、版本提交、文件与许可的完整 SHA-256。两份上游许可均保留。Natural Earth 的许可原件 SHA-256 为 `2631b5b39b6d1acc56de75235109b5af2dbb4b0ac5a127b6f06185977247fd4b`。本地许可改用纯文本后缀，正文仅去除行尾空格，本地 SHA-256 为 `c5e1662cfd5c45c555e61b39ecbf601581e91ecb5c8835f8646852db4f8c79cd`。跨项目复制时连同许可和清单带走。

| 上游 | 固定版本及提交 | 用途及改动 |
|---|---|---|
| [Natural Earth 数据](https://github.com/nvkelso/natural-earth-vector/releases/tag/v5.1.2) · [公共领域](LICENSE.natural-earth.txt) | 2022-05-13，v5.1.2，`f1890d9f152c896d250a77557a5751a93d494776` | [陆地](https://www.naturalearthdata.com/downloads/50m-physical-vectors/50m-land/)、[湖泊](https://www.naturalearthdata.com/downloads/50m-physical-vectors/50m-lakes/)取 1:5000 万物理图层，无行政线。[城市点](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/)取 1:1000 万简表。地图点和 7342 个灯光基点量化至 0.01° 后用文本编码。179 个可选城市保留 GeoJSON 原始点坐标，中文名人工映射，同名项按记录 ID 指定。 |
| [d3-geo](https://github.com/d3/d3-geo/blob/v3.1.1/src/interpolate.js) · [ISC](LICENSE.d3-geo) | 2024-03-12，v3.1.1，`8c53a90ae70c94bace73ecb02f2c792c649c86ba` | 改编球面插值部分，保留弧长和正弦权重，直接输出 Three.js 的 Y 轴朝北单位向量，拒绝重合和正对跖点。只内联这段计算，无需加载整个 D3。 |

Made with Natural Earth. 本机直接复用数据与球面计算，避开另起地图服务和加载外部瓦片。Natural Earth 标注了北俄、智利南部等局部海岸精度限制。不能按城市街区、实时夜灯或导航精度解读。

运行时数据已经嵌入，只有维护城市表或底图时才需重建。将清单内三个 GeoJSON 原样放入独立目录，按需编辑 [pack.py](pack.py) 的中文名和唯一名称或编号，再在 Rex Video 工具目录运行下列命令。脚本只依赖 Python 标准库，核对原件摘要后重建模块末尾的数据区。保留上方自有代码，检查 Git 差异再做抽帧。

```sh
python3 -IB styles/atlas/pack.py "$SOURCE_DIR"
node styles/atlas/test.mjs
```
