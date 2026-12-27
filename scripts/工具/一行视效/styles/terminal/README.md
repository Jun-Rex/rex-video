# 极客终端

把一行命令或带引号的短代码做成三维按键演示。键帽跟随输入轻动，最后一次按下带出原句指定的大字。不给大字就停在代码上。全程标示「示意」，不代替实录或实测证据。原文只送到分词和 Canvas 绘制，没有 Shell、解释器、HTML 注入或联网执行路径。

## 写一句

- 终端动画，逐字键入 git status --short，打完停一下。
- 极客终端，输入「git diff --stat」，显示「改了哪些文件？」
- 琥珀色的 Python 代码演示「clips = [12, 8, 10]」「for i in clips:」「    print(i * 2)」，显示「帧数翻倍」
- JavaScript 代码演示「const cue = "光标";」「console.log(cue);」

裸写一条命令时用“输入”“键入”“敲出”“命令”等引出。命令以中文逗号、句号、分号、叹号、问号、顿号或句末为界。英文逗号后接中文说明也会分隔。引导词后的空白与分隔符前的空白不计入命令，保留内部空格、制表符和引号内的参数。仅当用户紧接分隔符明确写出显示「原文」等指示才允许显示文字。缺省无结果。多条命令、中文参数、需精确保留首尾空白或有复杂引号时用外层「」。

每对「」一行，段内可有真实 LF 换行。反斜杠和字母 n 保持为两个原字符。命令与代码共 1–6 行、至多 120 字，计入换行与空格，制表符排为四个空格。大字用“显示”引出，一行至多 20 字。保留缩进和标点，自动软折行不改变原文。代码内有双引号时优先使用外层「」。冰绿为默认色，可选琥珀。5–12 整秒，24 或 30 fps，竖屏和横屏独立布局。复杂嵌套语法、双向文字、极宽字符与长文件请优先实录。高亮不验证代码是否正确。

## 调用与改动

从 Rex Video 根目录运行，按 [场景运行器](../../engine/studio/README.md) 配置现有画笔和浏览器。EP 指向本期工作目录，新输出目录不能已存在。

```sh
shot='极客终端，输入「git diff --stat」，显示「改了哪些文件？」'
node styles/scene.mjs terminal "$shot" 6 "$shot"
node engine/studio/render.mjs styles/terminal/scene.mjs --prompt "$shot" --seconds 6 --fps 24 --frames 0,70,91,105,143,70 --out "$EP/终端抽帧"
node --test styles/terminal/test.mjs
```

第二条命令加 `--wide` 切横屏，去掉 `--frames` 和帧序列可出完整静音视频。提示词作为单独参数传入，来源不受信任时使用参数数组，不拼接进 Shell 命令。任务文件保存原句，勿放密钥或私人路径。

[scene.mjs](scene.mjs) 的 `describe` 给出 code、text、lang、color、strike。`checkSource(source,prompt)` 在规划阶段比对裸写或带引号的命令、代码、缩进与大字。模型改变命令、参数或添加未经原句指定的结果时拒绝。多镜头原句须在该镜标明终端、命令或代码。直接调渲染器只解析本镜。改配色看 palettes，改构图看 layout 和 build，改按键看 switchKey。events 返回 type 和 strike 的秒数，供上层拟音。不附音频。

## 代码与素材

- [PrismJS v1.30.0](https://github.com/PrismJS/prism/tree/76dde18a575831c91491895193f56081ac08b0c5) 的 components 下取 prism-python.js、prism-javascript.js、prism-bash.js 词法规则。把部分关键字、数字、字符串和运算符规则改成按位置扫描，直接给画布字素分组着色。[MIT 许可](LICENSE-Prism.txt)。
- 通过 Rex Video 调用 [motion-pack 的 camera/ease.js](https://github.com/ANVEAI/motion-pack/blob/33f36b3f1a3c69a12352cf2a55e29b446cfeb991/camera/ease.js) 实现按键行程、输入回弹和文字揭示，用 [Three.js r186](https://github.com/mrdoob/three.js/tree/r186) 搭建几何、灯光和文字纹理。沿用引擎版本，[动作许可](LICENSE-motion-pack.txt) 和 [三维许可](LICENSE-three.txt) 均为 MIT。提交、原文件 SHA-256 和使用范围见 [SOURCES.json](SOURCES.json)。
- 键帽、底座、灯带和线路为本镜程序绘制。仅用本地系统字族，无外部图片、视频、声音或字体文件。
