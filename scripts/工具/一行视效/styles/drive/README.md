# 落日公路追车

[离线镜头引擎](../../engine/studio/README.md)加载 [scene.mjs](scene.mjs) 即可出图。利用主工程现有 Three.js r186、相机、几何构造、种子随机数、缓入缓出和离线浏览器渲染。无需另装 Godot、模型加载器或图像资源。

- 复古未来公路追车，红色跑车在落日峡谷加速超过皮卡，低机位跟拍
- 公路追车，青色皮卡在落日海岸加速超过跑车，航拍
- 白色跑车单车沿海岸独行，低机位跟拍

先写主车再写对手。主车按最先出现的跑车或皮卡选择，默认为跑车。主车颜色可选红、黄、青、蓝、白，副车自动反差配色。加「单车」或「独自」只保留主车。可选落日峡谷或海岸风电场，低机位跟拍或航拍。镜头时长 5 至 12 整秒，支持横竖 1080p 和 24、30 fps。主车沿弯道加速、随路转向，车轮转动，车身有侧倾与小幅起伏。约在片长 59% 处两车中心并排，随后副车掉到后面离开画面。按车辆投影范围调整构图。轨迹由参数计算，未做碰撞、悬挂动力学、真实地理还原或自由生成任意车型。

## 复跑

从一行视效工具根目录运行，沿用引擎环境。将 OUT 指向试验输出的父目录，以下两个子目录须不存在。去掉 --frames 和紧随的列表即可按相同参数输出完整静音视频。

```sh
node styles/scene.mjs drive '复古未来公路追车，红色跑车在落日峡谷加速超过皮卡，低机位跟拍' 6
node engine/studio/render.mjs styles/drive/scene.mjs --prompt '复古未来公路追车，红色跑车在落日峡谷加速超过皮卡，低机位跟拍' --seconds 6 --fps 24 --frames 0,70,85,107,143,0 --out "$OUT/canyon"
node engine/studio/render.mjs styles/drive/scene.mjs --prompt '公路追车，青色皮卡在落日海岸加速超过跑车，航拍' --seconds 5 --fps 30 --wide --frames 0,63,88,115,149,0 --out "$OUT/sea"
```

## 资产与许可

皮卡取自 Kenney 官方 [Starter Kit Racing](https://github.com/KenneyNL/Starter-Kit-Racing/tree/2f2e5f2646dda89cb21d4e8539bab60c6e955dc8)。[上游许可](https://github.com/KenneyNL/Starter-Kit-Racing/blob/2f2e5f2646dda89cb21d4e8539bab60c6e955dc8/README.md#license)单列 3D 资产为 CC0，程序为 MIT。保留 [许可声明](LICENSE.kenney)和 [CC0 全文](LICENSE.CC0)。未使用上游游戏程序、图标、商标、音频或截图。固定提交、原始文件及 SHA-256 详见 [SOURCES.json](SOURCES.json)。

从 vehicle-truck-red.glb 的 body 和 wheel-back-left 取顶点、三角面，坐标乘千后取整并按首次出现顺序去重。取每个三角面 UV 均值并按 16 列、4 行的色板格子分组。对应的 colormap.png 只供核对材质，未携带纹理像素。把上述数据以文本嵌入末尾 pickup 常量，重建四轮、平面法线和材质，另做后窗、底盘、货厢、备胎与尾灯。跑车、道路、红岩、海面、风机、分段落日、车漆与灯光着色器、追车动作和镜头由本模块编写。可直接编辑 paint、车辆几何、base、lead、lane 和相机曲线。
