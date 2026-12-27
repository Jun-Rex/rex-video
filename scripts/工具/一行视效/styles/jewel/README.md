# Jewel · 珠宝微距

可选一件六爪戒指或一条带椭圆吊坠的项链，展示主石切面、镶托和碎钻。戒指从微距环绕拉远，最后轻微推近。吊坠与相机先相对旋转到正面，短停后再拉远，最后保留完整链条。单镜 5 到 12 整秒，24 或 30 fps，横竖均可。戒指中心石为圆形切工，吊坠为椭圆切工。

| 控件 | 可用词 | 默认 |
| --- | --- | --- |
| 品类 | 戒指、钻戒、吊坠、项链 | 戒指 |
| 主石 | 钻石、红宝石、蓝宝石、祖母绿、紫水晶 | 钻石 |
| 镶托 | 玫瑰金、铂金、黄金 | 铂金 |
| 环绕 | 向左、向右 | 向右 |

这是程序生成的无品牌产品示意镜头。模型可选控件、时长和剪辑。首饰造型、运镜、灯光曲线和颜色由场景代码提供。不支持还原实物、印字、人物佩戴、异形切工或多件同框。石内最多追踪五次求交，碎钻三次。路径吸收、近似色散、景深和高光压缩用于美术表现，不能据此判断天然宝石的等级、色泽或价格。

## 吊坠与整链

吊坠在单镜时长的 38% 处转正，44.5% 开始拉远，89.5% 后整条链留在画面中。横竖构图依画布比例调整。若主剪辑只用到镜头前段，须检查出点是否包含拉远后的全貌。

链条的两条下垂边由带吊坠载荷的悬链线近似，吊环附近把尖点圆滑过渡到近水平，上沿接到具有纵深的弧形支撑轮廓。沿完整曲线等弧长放置偶数个金属环，圆线材绕成两头带圆弧的椭圆形链节。相邻环交替旋转 90 度，最下方穿过吊环。当前为固定陈列姿态，没有解算自由落体、摆动碰撞或活动搭扣。高光通过已有影棚环境和移动的柔光反射表现。

## 离线复跑

从一行视效工具根目录运行，先按[引擎说明](../../engine/studio/README.md)准备本机环境，并将 EP 指向已核实的实验目录。抽帧不调用模型。入口固定场景时使用 Rex Video 的 '--style jewel'，先用 '--list-styles' 确认总装已注册。

~~~sh
test -n "$EP" && test -d "$EP" || exit 1
A='一枚铂金蓝宝石戒指，微距看切面，镜头向右环绕拉远，露出两侧镶钻戒臂。'
B='玫瑰金祖母绿吊坠，镜头向左环绕，拉远露出镶钻外圈和细链。'
node styles/jewel/test.mjs
node styles/scene.mjs jewel "$A" 6
node styles/scene.mjs jewel "$B" 6
node engine/studio/render.mjs styles/jewel/scene.mjs --prompt "$A" --frames 0,70,143,0 --fps 24 --seconds 6 --out "$EP/ring-$(date +%s)"
node engine/studio/render.mjs styles/jewel/scene.mjs --prompt "$B" --frames 0,70,143,70 --fps 24 --seconds 6 --wide --out "$EP/pendant-$(date +%s)"
~~~

[scene.mjs](scene.mjs) 可独立放回 Rex Video Studio。改几何看 brilliant 和 assemble，改材质看 optical 和 alloy，改链形看 cable，吊坠运镜看 pendantPose，戒指运镜看 build。亮度贴图已随场景保存。场景先离屏渲染三维几何和深度，再做一次全屏镜头效果，运行器日志中的最后一遍只有两个三角面。测试入口用引擎的资源解析器定位 Three.js，检查两种切工是否闭合、法线朝向、指令解析、相邻链环穿接、采样间距、转正与拉远顺序及收尾画幅。

## 组件和权利

- 自制部分包括两种主石的切面裁剪、镶爪、戒圈、戒臂、碎钻、吊环、链节、光带、镜头和景深。沿用 Rex Video Studio 随附的 Three.js 和 motion-pack 相机，许可见引擎。
- 折射循环改自 [N8Programs 在 drei 的 MeshRefractionMaterial.tsx](https://github.com/pmndrs/drei/blob/cde4f6aedb2a8a2cc22ea6b6b5209ce4dca3d823/src/materials/MeshRefractionMaterial.tsx)，源文件 SHA-256 为 6ec0cf695bd43525620e7c47855a8f1bbb075507c299e2bbbe7dd6cdc51d582a。将 BVH 换成同一组切面与光线的直接求交，加入路径吸收和部分透射。未嵌入 React、BVH 库或外部模型。保留 [drei MIT](LICENSE-drei) 和[原作者 MIT](LICENSE-diamonds)。
- [Ferndale Studio 07](https://polyhaven.com/a/ferndale_studio_07) 由 Dimitrios Savva 拍摄、Greg Zaal 处理。[原始 1K HDR](https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/ferndale_studio_07_1k.hdr) 的 SHA-256 为 77807b818b4f0985abde94e203b2dc1586dad535ee294a0d0f1f0d4754d2e54d，使用 [Poly Haven 的 CC0 资产许可](https://polyhaven.com/license)，[全文](LICENSE-CC0)。只取照度表，没有使用网页截图或预览图。用 'node styles/jewel/pack-light.mjs ferndale_studio_07_1k.hdr' 可重新生成末行常量。
- [SOURCES.json](SOURCES.json) 记录原网址、改编范围、许可和摘要。上述代码和光照源于 2026-12-27 的核查，复跑没有联网、下载、费用或外部上传。
