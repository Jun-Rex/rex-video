# 七种离线商业动效

在 Studio 分镜中选择 `kind: "preset"`，填写镜头名、秒数和自己的内容。七个镜头都使用浏览器中的 Canvas 2D，不需要 React、Remotion、外部图片或网络。下方数值仅用于演示传参。

```json
{
  "width": 1080,
  "height": 1440,
  "fps": 30,
  "format": "mp4",
  "scenes": [
    {
      "kind": "preset",
      "preset": "glass-dashboard",
      "seconds": 5,
      "props": {
        "title": "本周导出",
        "unit": "条",
        "aggregation": "sum",
        "peakLabel": "最高日",
        "accent": "#785aff",
        "highlight": "#55e7df",
        "items": [
          {"name": "周一", "value": 32},
          {"name": "周二", "value": 97},
          {"name": "周三", "value": 70},
          {"name": "周四", "value": 52},
          {"name": "周五", "value": 81}
        ]
      }
    }
  ]
}
```

这里的每日导出量可以相加。显式选择 `sum` 后显示 332 条，最高日为周二的 97 条。

## 先确认主指标的统计口径

`glass-dashboard` 的 `aggregation` 默认是 `none`。旧工程如果依赖自动合计，请核对统计口径，再显式添加 `"aggregation": "sum"`。

| 目标 | 传入的参数 | 结果 |
| --- | --- | --- |
| 只展示各组数据 | 省略 `aggregation` 和 `metric` | 放大标题，不另设汇总值。柱标保留原值和单位。 |
| 显示最后一项 | `"aggregation": "latest"` | 取输入数组最后一项并标注名称。请先核对时间顺序。 |
| 合计可加数量 | `"aggregation": "sum"` | 用十进制求和。含明确百分比、均值、余额等标记时拒绝计算。 |
| 展示已核对的汇总 | `"metric": "季度留存率 73.4%"` | 逐字保留显示文本。请自行确认依据，不要同时传 `sum` 或 `latest`。 |

例如 1 月至 3 月的留存率为 70%、75%、80%。传 `"unit": "%"` 就能分别显示三根柱子，传 `"aggregation": "latest"` 可以突出 3 月 80%。若要算整个季度，需要核实口径和分母。程序只能筛查常见标记，不能判断所有数据是否互斥或可相加。

## 镜头参数

| 镜头 | 必填参数 | 可选内容和效果 |
| --- | --- | --- |
| `glass-dashboard` | `title`、`items` | 每项含单行 `name` 与非负数字 `value`，1–12 项。按输入顺序绘制。可传 `unit`、`metric`、`peakLabel` 和最高柱颜色 `highlight`。并列高点同时高亮，全零隐藏最高项。 |
| `organic-gradient` | `title` | 流动光场。可用 `subtitle` 和三个颜色组成的 `colors` 数组。 |
| `kinetic-type` | `phrases` | 1–10 个短句依次合拢。可用 `kicker` 写下栏目或品牌。 |
| `website-showcase` | `brand`、`headline`、`features` | 应用 1–6 个功能名称，透视页面逐个点亮。画面是程序绘制的示意，不会访问实站。 |
| `overlay-sticker` | `title` | 带 `note` 短注的标注贴纸，背景默认透明，结尾淡出。 |
| `milestone-stream` | `title`、`target` | 整数目标和可选的 `unit`，计数与刻度联动。 |
| `device-showcase` | `title` | 可配 `subtitle`。带波形的程序化手机投影，不能用作真实录屏证据。 |

## 让七个镜头共用品牌

在项目的 `brand` 中设定 `colors` 和 `fonts`。这七种镜头会继承背景、正文、强调色与标题和正文字体。仅在某镜的 `props` 设置 `accent` 可改变该镜头强调色，显式的 `colors` 或 `highlight` 优先于品牌默认值。无品牌时，`organic-gradient` 会从单个主色派生深浅色，也可以用三个明确的颜色锁定渐变。下方是品牌对象示例。

```json
{
  "name": "松林咖啡",
  "colors": {
    "background": "#221308",
    "foreground": "#FFF6EC",
    "primary": "#754519",
    "secondary": "#B28A45",
    "accent": "#E08321",
    "muted": "#D8B993"
  },
  "fonts": {
    "heading": "Georgia, Songti SC, serif",
    "body": "Menlo, PingFang SC, sans-serif"
  }
}
```

文字颜色与底色太接近时，绘制会适当调整文字明度。该处理只针对指定底色，仍需看真实帧，特别是渐变高光、透明叠层、极长标题和缺少字体的环境。

所有镜头都能传 `accent`（六位十六进制颜色，如 `"#00a7d1"`）与 `transparent`（布尔值）。需要保留透明通道时设置 `transparent: true`，并选择支持透明的导出方式，例如 PNG 帧序列。MP4 会叠加到背景色。画面跟随时间进度，支持任意跳帧。若提供节奏事件，附加脉冲只影响视觉强调，不改统计值。

柱状图允许 `raw` 保存小数格式，如 `{"name":"第一组","value":1.2,"raw":"1.20"}`，它必须等于对应数值。请用短名称，在手机上核对密集柱标。文字只作为数据传入绘图函数，不能在字段中执行 HTML 或脚本。

## 来源与修改

从 Bingo 与 Vibe Motion contributors 的 [MIT 镜头库](https://github.com/vibe-motion/remotion-code-motion-explainer/tree/d93c64393ae4c2a5485a3f8ddf4413c1e6fbe994/assets/shot-library) 移植。保留了[原始许可](../scripts/studio/presets/LICENSE.vibe-motion)与[上游来源声明](../scripts/studio/presets/UPSTREAM.md)。导出的 HTML 源码也内嵌了 MIT 许可原文。

- [AeProjectReferenceShots.tsx](https://github.com/vibe-motion/remotion-code-motion-explainer/blob/d93c64393ae4c2a5485a3f8ddf4413c1e6fbe994/assets/shot-library/src/AeProjectReferenceShots.tsx) 中的 AeGlassDashboard、AeOrganicGradientField、AeSaasKineticType 和 AeWebsitePerspectiveShowcase 移植至 [commercial.js](../scripts/studio/presets/commercial.js)。将固定柱高改为真实数据比例，用归一化进度和文字测量适配时长与画幅。
- [OfficialTemplateShots.tsx](https://github.com/vibe-motion/remotion-code-motion-explainer/blob/d93c64393ae4c2a5485a3f8ddf4413c1e6fbe994/assets/shot-library/src/OfficialTemplateShots.tsx) 中的 OfficialOverlaySticker、OfficialMilestoneStream 和 OfficialDeviceShowcase 移植至 [extra.js](../scripts/studio/presets/extra.js)。用动态刻度代替虚构的人名记录，设备效果由本地几何和程序波形产生。

此目录没有上游示例视频、其他品牌图形、音乐或商业字体文件。
