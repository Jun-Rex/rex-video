# 一套品牌，跨镜复用

只想让 AI 做片，直接说品牌与画面要求。没有品牌文件也能工作。需要反复制作时，将品牌写入独立 JSON 文件，或在 studio 的 decision 里放一个 `brand` 对象。

```json
{
  "name": "松林咖啡",
  "colors": {
    "primary": "#c37835",
    "secondary": "#724023",
    "accent": "#f4aa50",
    "background": "#1c120e",
    "foreground": "#fff0d4",
    "muted": "#d5bda5"
  },
  "fonts": {"heading":"Songti SC, serif","body":"PingFang SC, sans-serif"},
  "motion": {"spring":"glide"}
}
```

```sh
./scripts/rex-video directions '手冲咖啡的秋季新品和门店故事'
./scripts/rex-video directions --id food
./scripts/rex-video render --preset organic-gradient --brand examples/amber.json --props examples/coffee-title.json --out cuts/title
./scripts/rex-video run --mode studio '给松林咖啡做一条月度回顾，使用演示数据' --brand examples/amber.json --decision examples/coffee-month.json --out cuts/month
./scripts/rex-video proof cuts/month --sizes 1280x720,720x960,540x960 --out cuts/sizes
```

## 跟着品牌走，也可以例外

1. 使用 --brand 再渲染以前保存的计划时，本次文件里的字段优先于旧计划的项目级字段。自上而下依次是项目、候选方向、单镜的 brand。只改想改变的字段，其他沿用上层。把某级 brand 设为 false 可关闭继承。预设里用户明确给出的 accent 或 colors 优先。角标用 logo:false 关闭。颜色用于指定角色，文字遇到对比度不足时部分镜头会调整绘制亮度。
2. 修改已完成的项目时，用 previous 指向原作业，decision 传入新 brand 和 select。沿用的其余设置和单镜例外会保留，不更改旧作业。用全新计划做彻底换牌。校对 run/design.json，那里记录每镜收到的品牌、单镜覆盖字段和实际检查帧数。
3. 自编镜头读取 ctx.brand。可用 name、colors、fonts、motion，以及 CSS 变量 `--rex-accent`、`--rex-heading` 等。自定义动效可以用 `ctx.spring(ctx.time, ctx.brand.motion?.spring || 'snap')`。motion 供作者使用，框架不篡改手写动作或硬编码色值。未传品牌时 ctx.brand 为空对象。自带的静态字体文件不会自动下载，字体未安装时浏览器按字体栈回退。品牌名不会自动替换用户写的标题。
4. 本地命令可加 `--logo 已授权角标.png`。角标嵌入画面，保持比例。也可直接传 `logo` 对象，src 为 base64 的 PNG、JPEG 或 WebP 数据 URL，最大 2.25 MB，position 可选 top-left、top-right、bottom-left、bottom-right，width 为占画布宽度的比例，opacity 为不透明度。默认右上角、宽度 0.1、高度最多占画幅 24%。项目文件包含标志原始数据，请按素材授权使用。场景不接受远程图片地址。
5. HTML 和 JSX 成片逐帧查可见文字框，预览只查所渲染帧。报告中的文字相交通知含镜号和起止帧。Canvas 的画布变形提示仅覆盖特定非等比缩放。图像里的字、画面语义和主动叠字仍由助手看图核实。

## 导入已有设计令牌

可将 UI UX Pro Max 生成的 tokens.json 直接交给 `--brand`，也可通过 `brand.tokens` 放入 JSON。兼容 DTCG 常用子集，识别 color、font 或 semantic 下的同名分组，支持 `$value`、`{color.primary}` 式别名、六位十六进制颜色、不透明 sRGB 数组和字体族。显式 colors 与 fonts 优先。其他命名方法请由助手映射，未解释的令牌不自动改变布局。不直接解析任意 DESIGN.md 文档，助手可先读已有规范再提取上面的字段。

依据 [DTCG 颜色规范](https://www.designtokens.org/tr/2025.10/color/) 和[格式规范](https://www.designtokens.org/tr/2025.10/format/)，用 [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) 的本地输出验证。未将其行业数据库打包进本项目。


## 把分镜交给当前 AI

只给原句也可以提前带上品牌。例如 `./scripts/rex-video run '拍一段咖啡手冲' --brand examples/amber.json --out cuts/brew`。回执的 `identity` 带有颜色与字体摘要，`brief.suggestions` 是可选的行业拍法。助手根据这些信息调用 submit。输入中既有明确的品牌文件又有模型提出的项目级色彩时，优先让用户文件生效。局部品牌可只写 `{"logo":{"position":"bottom-left"}}` 复用上层的图像。

为成片加查某几个时刻，在 studio 决策写 `"audit_frames":[43,46,49]`，或给 render 添加 `--audit-frames 43,46,49`。选版后默认保留，时间轴改变时按原镜号与相对进度换算。显式传空数组可以清除这批指定帧。检测到的冲突会另外附在报告里。检查结果依赖具体渲染画面，不能代替人工或宿主助手对内容、构图与数字的复核。
