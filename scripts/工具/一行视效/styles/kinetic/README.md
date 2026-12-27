# 动态排版

使用 [Rex Video 的离线三维运行器](../../engine/studio/README.md)。输入单行短句，建议 2–8 字。用一对「」圈出实际题字，支持中英混排、数字和标点。仅取第一对引号的内容，单句须为 1–20 个字素，计入内部空格。引号外写颜色与构图。5–12 秒，24 或 30 fps，横竖版分别自动换行。镜头包含题字，可以关掉重复字幕。

- 弹跳海报用逐行推进的居中布局。字从右上进入，已到位的字向左让开，整句随后沿字序弹起。背后是一根带针织纹和高光的三维环结。
- 翻转字墙用双面实体翻牌。逐字绕横轴翻到彩色面，反向错时翻回纸白面。翻到侧面的短时间内文字会被遮住。
- 颜色支持酸橙绿、钴蓝、朱红。长英文单词优先保持完整，过长时允许断开。字体取自本机，缺少字形、跨系统字重变化和较长句子的分行需要看图确认。

从引擎目录试帧，环境按[主仓说明](../../engine/README.md#环境与重建)设置，输出使用外盘新目录。只看标题场景，不调用模型。

```sh
node studio/render.mjs ../styles/kinetic/scene.mjs --prompt '动态排版「先试再说」，酸橙绿，弹跳海报' --seconds 6 --fps 24 --frames 0,57,143,57 --out "$EP/制作过程/Rex Video/排版海报-$(date +%s)"
node studio/render.mjs ../styles/kinetic/scene.mjs --prompt '动态排版「换个角度看世界」，钴蓝，翻转字墙' --wide --seconds 6 --fps 24 --frames 0,60,143,60 --out "$EP/制作过程/Rex Video/排版翻牌-$(date +%s)"
```

## 上游、改动和分发

使用 [HyperFrames 固定提交](https://github.com/heygen-com/hyperframes/tree/04202e8a4c2e7f334636bf1e3b07dd38c77e5b43)。下列条目在 2026-12-27 取自该提交的本机 Git 对象，和同一提交的 GitHub 官方原文逐文件比对一致。仅列所用上游和固定版本。

| 来源 | 在 scene.mjs 中使用的部分 | 保留文件 |
|---|---|---|
| [Kinetic Center Build](https://github.com/heygen-com/hyperframes/blob/04202e8a4c2e7f334636bf1e3b07dd38c77e5b43/registry/components/kinetic-center-build/kinetic-center-build.html) · [组件登记](https://github.com/heygen-com/hyperframes/blob/04202e8a4c2e7f334636bf1e3b07dd38c77e5b43/registry/components/kinetic-center-build/registry-item.json) · [Remocn 原始实现](https://github.com/Remocn/remocn/blob/ea730a20b4ab09430ee7292aebc847c002375151/registry/remocn/kinetic-center-build/index.tsx) | 移植居中坐标表、首项与推进的节奏比例。把空格分词改为字素拆分和行宽规划，元素位移改为每帧计算的三维坐标。 | 文件头的 [Remocn MIT 原文](REMOCN-MIT.txt) |
| [HeyGen springEase.ts](https://github.com/heygen-com/hyperframes/blob/04202e8a4c2e7f334636bf1e3b07dd38c77e5b43/packages/parsers/src/springEase.ts) | 取 Bouncy、Stiff 两组欠阻尼预设与阻尼方程。改为每次按时间求值，去掉其他阻尼分支和 SVG 输出。海报使用弹跳，翻牌使用较强阻尼。 | [HeyGen 的 Apache-2.0 原文](APACHE-2.0.txt) |

分发此适配时请保留两个许可文件、来源与 scene.mjs 文件头的修改标记。画面几何、环结着色器、纸张颗粒、汉字换行和翻牌编排由本模块生成，使用主仓 Three.js。没有打包 GSAP、系统字体、原版媒体或音乐，不需运行上游 CLI。

## 输入文件 SHA-256

```text
774f75b80d82fbc0c6226b85743804fb7a2229fb038eb0d38fa2e9503072c2e0  kinetic-center-build.html
65ffed0a2b3f793658ae07d643e384a1865140837c495879b9f2167f8d0404c8  registry-item.json
31dd54f79411cea65dc477ba8596c7781c71c98a4c153dd721a7b207223cd5a8  springEase.ts
4259155fb06f127687ee7b0a8a3682d45132db0f2da26cbc0b7a2d1e796436b8  LICENSE
```
