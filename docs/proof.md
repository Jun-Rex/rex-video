# 同一帧，换个画幅再看

用户希望一条片能同时发布横版和竖版时，先试不同画幅的构图。助手选定一个方向后即可调用 `proof`，无需等整片渲染完。

```sh
./scripts/rex-video render --preset glass-dashboard --preview --out cuts/panel
./scripts/rex-video proof cuts/panel --sizes 1280x720,720x960,540x960 --out cuts/panel-proof
```

省略 `--sizes` 时使用上面三种尺寸。至少提供两个互不相同的宽高。尺寸遵循 [Studio 的限制](studio.md)。输入为之前生成成功的 Studio 作业根目录。多方向项目先用 `select` 选定一版。原作业若有 WAV，必须能找到与原文件摘要相同的音轨。

## 怎么看

打开 `cuts/panel-proof/proof.jpg`。每列是一个实际渲染尺寸，每行是同一全片帧号。各版本共用原来的场景、品牌、帧率、时长和音轨。校样缩略图等比缩放，透明区域用棋盘底显示。主图最多展示六个共同采样点，优先覆盖各镜中段。每种尺寸目录里另有独立的预览作业、接缝图和完整预览抽帧，见 `proof.json` 的 `sizes` 字段。

- 看太阳、车轮、杯口等形状。若原本的正圆变成椭圆，先检查场景是否对两个轴使用不同倍率。
- 看标题和标志。手机上仍要能读清关键字，避开主体、字幕和操作区。
- 看画面重心。横版可把标题与产品左右分开，竖版可把标题上移、产品下放，让视线从标题经过主体到达落版。

`proof` 不改原工程，也不自行选择画幅或调整构图。回执的 `state` 为 `review`，提示助手看图再决定。只有预览采样的画面接受检查，`review` 数组为空不代表所有对象均无形变。标出的边缘接触或比例变化也可能是创作意图。

## 确认后导出

在新的作业里指定最终尺寸。需要重新布局时同时附上 `patches` 修改对应镜头的布局参数或源码，再次校样并检查成片。

```sh
./scripts/rex-video run --json-stdin <<'JSON'
{
  "mode":"studio","prompt":"按竖版校样导出","previous":"cuts/panel","out":"cuts/panel-vertical",
  "decision":{"select":"main","width":720,"height":1280}
}
JSON
```

多画幅校样使用本地命令行，需要与原镜头相同的运行库。所有文件都留在新的输出目录。
