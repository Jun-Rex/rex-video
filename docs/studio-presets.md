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

这组数值的合计为 332 条，最高日为周二的 97 条。若数据不能相加（例如转化率），请传入已核对的 `metric` 完整显示文本，如 `"月均 12.4%"`。Rex Video 不会替你判断统计口径。

| 镜头 | 必填参数 | 可选内容和效果 |
| --- | --- | --- |
| `glass-dashboard` | `title`、`items` | 每项含单行 `name` 与非负数字 `value`，1–12 项。按输入顺序绘制。可传 `unit`、`metric`、`peakLabel` 和最高柱颜色 `highlight`。并列高点同时高亮，全零隐藏最高项。 |
| `organic-gradient` | `title` | 流动光场。可用 `subtitle` 和三个颜色组成的 `colors` 数组。 |
| `kinetic-type` | `phrases` | 1–10 个短句依次合拢。可用 `kicker` 写下栏目或品牌。 |
| `website-showcase` | `brand`、`headline`、`features` | 应用 1–6 个功能名称，透视页面逐个点亮。画面是程序绘制的示意，不会访问实站。 |
| `overlay-sticker` | `title` | 带 `note` 短注的标注贴纸，背景默认透明，结尾淡出。 |
| `milestone-stream` | `title`、`target` | 整数目标和可选的 `unit`，计数与刻度联动。 |
| `device-showcase` | `title` | 可配 `subtitle`。带波形的程序化手机投影，不能用作真实录屏证据。 |

所有镜头都能传 `accent`（六位十六进制颜色，如 `"#00a7d1"`）与 `transparent`（布尔值）。需要保留透明通道时设置 `transparent: true`，并选择支持透明的导出方式，例如 PNG 帧序列。MP4 会叠加到背景色。画面跟随时间进度，支持任意跳帧。若提供节奏事件，附加脉冲只影响视觉强调，不改统计值。

柱状图允许 `raw` 保存小数格式，如 `{"name":"第一组","value":1.2,"raw":"1.20"}`，它必须等于对应数值。请用短名称，在手机上核对密集柱标。文字只作为数据传入绘图函数，不能在字段中执行 HTML 或脚本。

## 来源与修改

从 Bingo 与 Vibe Motion contributors 的 [MIT 镜头库](https://github.com/vibe-motion/remotion-code-motion-explainer/tree/d93c64393ae4c2a5485a3f8ddf4413c1e6fbe994/assets/shot-library) 移植。保留了[原始许可](../scripts/studio/presets/LICENSE.vibe-motion)与[上游来源声明](../scripts/studio/presets/UPSTREAM.md)。导出的 HTML 源码也内嵌了 MIT 许可原文。

- [AeProjectReferenceShots.tsx](https://github.com/vibe-motion/remotion-code-motion-explainer/blob/d93c64393ae4c2a5485a3f8ddf4413c1e6fbe994/assets/shot-library/src/AeProjectReferenceShots.tsx) 中的 AeGlassDashboard、AeOrganicGradientField、AeSaasKineticType 和 AeWebsitePerspectiveShowcase 移植至 [commercial.js](../scripts/studio/presets/commercial.js)。将固定柱高改为真实数据比例，用归一化进度和文字测量适配时长与画幅。
- [OfficialTemplateShots.tsx](https://github.com/vibe-motion/remotion-code-motion-explainer/blob/d93c64393ae4c2a5485a3f8ddf4413c1e6fbe994/assets/shot-library/src/OfficialTemplateShots.tsx) 中的 OfficialOverlaySticker、OfficialMilestoneStream 和 OfficialDeviceShowcase 移植至 [extra.js](../scripts/studio/presets/extra.js)。用动态刻度代替虚构的人名记录，设备效果由本地几何和程序波形产生。

此目录没有上游示例视频、其他品牌图形、音乐或商业字体文件。
