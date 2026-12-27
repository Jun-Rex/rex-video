# 让当前 AI 画一段二维动画

当现有镜头缺少需要的动作，支持本地工具的 AI 可以直接编写 [KAV 绘图指令](../scripts/工具/一行视效/creative/forge/language.md)。宿主把原话和完整源码一起交给 Rex Video。宿主模式不需要在本机安装模型。

## 试一条抛物线

在仓库根目录运行。以下代码是手写的接口示例。它在深蓝色背景上画一个带金色尾迹的小球。

```sh
./scripts/rex-video run --json-stdin <<'JSON'
{
  "director": "host",
  "mode": "forge",
  "prompt": "3秒横屏，一个金色小球从左向右划出一道弧线，身后拖着短短的尾迹",
  "out": "cuts/arc-01",
  "decision": {
    "source": "rect(0,0,100,100,'#101523')\nfor i in range(8):\n    u=max(0,t-i*0.03)\n    x=14+72*u\n    y=68-36*sin(pi*u)\n    circle(x,y,7-i*0.75,'#FFD178',1-i*0.12)\n"
  }
}
JSON
```

普通用户只需向已经接入工具的 AI 描述画面。AI 自行写入 `decision.source`，不要把用户原话拼成终端命令。输出为无声 H.264 动画，24 fps。默认 6 秒、720 × 1280，支持 3 至 12 整秒。提示词写明「横屏」可切换为 1280 × 720。

## 核对与修改

- 成片和六帧预览在 `cuts/arc-01/run/host-film/` 下，分别为 `film.mp4` 和 `preview.jpg`。
- `cuts/arc-01/run/host/source.kav` 保存提交的绘图代码。回执标识 `provider=host`，无需提供模型名称。这里记录提交方式，不能据此证明代码作者身份。
- 把预览与原话对照，检查主体、动作与收尾。需要修改时让 AI 调整源码，在新目录重跑。只提交过绘图代码的片段没有可供重剪的时间线。

## 运行条件

需要 macOS `sandbox-exec`、Python 3.11+、NumPy、Pillow、FFmpeg 和 ffprobe。KAV 最多 16 KiB。隔离进程只接受受限的图形和数学指令，不能导入模块或读外部素材。隔离条件不满足时任务会停止。程序会核验帧数、图形变化和源码摘要，作品权利与实际观感仍需单独检查。

也可在本机显式选择 [command 导演](director-command.md)。绘图请求的 `output_format` 为 `kav`，标准输出只写 `{"source":"完整绘图代码"}`。后续视觉复核会要求命令支持图片输入及 JSON 回答。命令失败不会自动换用其他模型。
