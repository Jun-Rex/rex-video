# 水墨山水

手工搭建的程序动画。一个镜头中有近岸松树、层叠山峰、雁阵、日月和带红灯的乌篷船。山头松树与红梅用几何平面上的程序笔触，山体、船体、展翼和近岸有独立的空间位置。船头提灯和船桨随时间摆动。水面用同一世界的低机位镜像加波纹偏移，仿宣纸的纹理最后叠加。没有输入照片、外部贴图、字体、歌曲或原片。

给 Rex Video 的可用画面描述如下。

- 水墨山水，朱红日出，三只飞鸟掠过远山，一叶乌篷船向右行，镜头缓缓推近。
- 水墨山水，冷月高悬，红梅飘雪，五只飞鸟，一叶乌篷船向左行，缓缓拉远。
- 水墨山水，金色落日，两只归雁，小舟从右到左。

推荐 8 秒，不压字。横竖屏按相机重构。可写一至九只飞鸟或大雁，写“无鸟”去除雁阵，空缺默认五只。观感受画幅、船向和镜头移动影响，鸟数指场景数量，个别时刻会遮挡或飞出画框。天气可加红梅或飘雪。夜色、金色、朱红按顺序识别。关键词按正面描述解读，不能理解任意否定和复杂连续剧情。水面反射是近似效果，人物和划桨动作是简化的写意剪影。

## 重做试帧

从一行视效工具目录运行，需要[已有引擎依赖](../../engine/studio/README.md)。输出目录用本期外盘上的新位置。

```sh
node --test styles/ink/ink.test.mjs
node styles/scene.mjs ink '金色落日，两只归雁，小舟从右到左' 8
node engine/studio/render.mjs styles/ink/scene.mjs --prompt '水墨山水，朱红日出，三只飞鸟掠过远山，一叶乌篷船向右行，镜头缓缓推近' --seconds 8 --fps 24 --frames 0,119,191,0 --out "$EP/制作过程/水墨试帧"
```

加 `--wide` 得到横屏。重复帧用来核对同一时刻的结果，不将抽帧当作整片验收。引擎记录的 calls 和 triangles 仅反映最终画纸合成通道，前面的几何和反射另有渲染通道。

## 开源来源

改自 Lingdong Huang 的 [shan-shui-inf](https://github.com/LingDong-/shan-shui-inf/tree/9f754d2b2e73495db7883d4d4055a7b0903b0454)，固定 Git 提交 `9f754d2b2e73495db7883d4d4055a7b0903b0454`。保留 [MIT 全文](LICENSE.shan-shui)，单独复制 [scene.mjs](scene.mjs) 时也会带上完整声明。

| 上游 | 本地适配 |
|---|---|
| [stroke 和 blob](https://github.com/LingDong-/shan-shui-inf/blob/9f754d2b2e73495db7883d4d4055a7b0903b0454/index.html#L516-L625) | 复用两侧轮廓、按正弦渐变的笔宽与叶斑极坐标形状。由字符串 SVG 改为 Canvas 纹理，改用固定种子的噪声，修正方向跨越时的角度。 |
| [Mount.mountain](https://github.com/LingDong-/shan-shui-inf/blob/9f754d2b2e73495db7883d4d4055a7b0903b0454/index.html#L1804-L1843) | 复用山峰余弦轮廓与逐层收窄结构，改为带真实深度的曲面，叠加岩纹、浮岚和松树。 |
| [Arch.boat01](https://github.com/LingDong-/shan-shui-inf/blob/9f754d2b2e73495db7883d4d4055a7b0903b0454/index.html#L3209-L3253) | 保留船舷正弦开方型线，沿横断面生成三维船体。本地添加船篷、灯笼、船夫和摆桨动作。 |

上游 index.html 的 SHA-256 为 `858792db2659e7d4c6604606d4ff2175f137f07061f8af51644f06ab0788215f`，LICENSE 的 SHA-256 为 `a4930baf022d08935f2ec12c268d9b457ce190be61bca06d338839fcdffe73f0`。两文件均核对官方 Git 树对象。没有引入上游整页、全局随机数替换、外部噪声库或第三方示例媒体。场景运行使用共用的 [Three.js 及其许可](../../engine/vendor/three/LICENSE)。
