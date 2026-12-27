# 复古像素列车

[单文件场景](scene.mjs)通过[离线镜头引擎](../../engine/studio/README.md)绘制，无需外部图、字体、网络、音轨或新依赖。镜头是二维像素动画，原生 480×270 或 270×480 网格，按最近邻放大到横竖 1080p。带数字的图形和山海地貌均作原创示意，不对应实拍地点或具体列车型号。

## 一句话控制

- 像素风，橙红夕阳下，红色列车向右驶过海边铁桥，镜头缓缓拉远。
- 复古像素，星夜雪山，黄色列车向左驶过铁桥，镜头推进。
- 像素画，白天，青色列车沿海岸向右驶过铁桥，镜头跟拍。

`describe(prompt)` 将文本解析为场景（海岸或雪山）、时间（夕阳、星夜、白天）、车色（红、青、黄）、行驶方向和运镜（推近、拉远、跟拍）。未指定时默认海岸夕阳、红车右行、跟拍。行驶方向由车头朝向和跨画幅位置共同控制。定制主体、任意环境和负面提示不在本镜头范围。测试帧可从引擎目录按以下命令分别输出到新位置。

```sh
node studio/render.mjs ../styles/retro/scene.mjs --prompt '橙红夕阳下，红色列车向右驶过海边铁桥，镜头拉远' --wide --fps 24 --seconds 8 --frames 0,96,191,0 --out "$OUT/wide"
node studio/render.mjs ../styles/retro/scene.mjs --prompt '星夜雪山，黄色列车向左驶过铁桥，镜头推进' --fps 24 --seconds 8 --frames 14,93,184,14 --out "$OUT/tall"
```

## 引入与改动

直接移植 [Salahuddin Benno 的 Easy Scene](https://github.com/Saladin2020/easyscene/tree/047af1358109e3af648562b7f136d5a52c8f9aec)，固定提交 `047af1358109e3af648562b7f136d5a52c8f9aec`，2026-11-28 UTC。[MIT 原文](LICENSE.easy-scene)保留在本目录和 scene.mjs 文件头。上游[许可声明](https://github.com/Saladin2020/easyscene/blob/047af1358109e3af648562b7f136d5a52c8f9aec/README.md#license--credit)和[列车模块说明](https://github.com/Saladin2020/easyscene/blob/047af1358109e3af648562b7f136d5a52c8f9aec/src/lib/sampleTownLife.ts#L1-L7)明确将生成的示例美术以 [CC0-1.0](CC0-1.0.txt) 贡献给公众。代码仍保留 MIT 声明。未使用其商标、人物、字体、示范截图或音视频。

| 上游文件 | 采用的部分与变化 |
|---|---|
| [raster.ts](https://github.com/Saladin2020/easyscene/blob/047af1358109e3af648562b7f136d5a52c8f9aec/src/shared/raster.ts) | 创建像素缓冲区和十六进制调色 |
| [pixelArt.ts](https://github.com/Saladin2020/easyscene/blob/047af1358109e3af648562b7f136d5a52c8f9aec/src/lib/pixelArt.ts) | 周期噪声、Bayer 色阶、轮廓和取样，删除与独立夜间蒙版有关的写入 |
| [sampleParts.ts](https://github.com/Saladin2020/easyscene/blob/047af1358109e3af648562b7f136d5a52c8f9aec/src/lib/sampleParts.ts) | 云块、山脊、岩壁、针叶树绘制函数，重做布局、主题与视差 |
| [sampleTownLife.ts](https://github.com/Saladin2020/easyscene/blob/047af1358109e3af648562b7f136d5a52c8f9aec/src/lib/sampleTownLife.ts#L449-L500) | trainLoco 与 trainCar，改车身色阶、玻璃光、车灯和细节，去掉夜间蒙版调用 |

选取所需 TypeScript 函数，去类型后整合进 scene.mjs。Rex Video 新增镜头随时间投影、车轮旋转、排烟、水面逐行扰动反射、铁桥网格、小镇、灯塔、飞鸟、雪和星光。整段按绝对帧时间求值，不依赖上一个画面。原始文件 SHA-256 见[校验列表](upstream.sha256)。CC0 文本来自 [SPDX License List](https://github.com/spdx/license-list-data/blob/main/text/CC0-1.0.txt)，对应[官方法律文本](https://creativecommons.org/publicdomain/zero/1.0/legalcode.en)。
