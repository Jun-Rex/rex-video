# Rex Video · 立体样机 mockup

把一张有使用权的本地图片映射到手机、笔记本电脑、硬壳书或包装盒上。四种外形都是原创演示模型。用户图片本身可是真实截图，三维机身、灯光、翻盖和台面仍是模拟画面，不能据此证明某款硬件、界面、功能或生产效果。

## 输入和编辑

主控在本地处理原图，仅向场景传入序列化的 `{"text":"蓝色手机转到背面再落台","image":"data:image/jpeg;base64,…"}`。省略 `image` 或直接传一行中文即进入示意模式，画面左上角固定标注“示意 · 未载入图片”，在反面和闭合阶段仍显示。显式传入无效数据将报错。图片经本地 JPEG 压缩后至多 40 KiB，最长边 8192 像素，像素总量不超过 16777216。建议在压缩时保留正确方向并移除 EXIF。不得在场景输入中填本地文件名或网址。

- 每镜指定一个产品种类。手机可“翻转”或“转到背面”。电脑、书、盒支持“打开”“合上”“开合”“保持关闭”。“微距”“特写”开启局部开场，“落台”安排落地动作。未指定时电脑展开，书和盒开合。送入主控的绘制指令需要保留产品名和动作词。
- 白棚和暗棚两种灯光，支持蓝色、银色、金色、绿色、红色、白色、橙色、紫色、石墨、钛色。手机屏幕和电脑屏幕正面使用输入图。精装书的封面和右侧扉页、包装盒的外表和抽出卡片复用同一图。
- 默认 `contain` 全图按原比例缩放，圆角边缘留一圈安全区。过宽或过窄时周围做虚化衬底。原句明确写“铺满”才使用 `cover` 居中裁切。微距镜头会局部出框，屏幕不可见时、书翻动中及卡片部分抽出时图片局部受到遮挡。细字质量受源图、压缩、镜头角度和输出分辨率限制。
- `describe(prompt,seconds)` 返回可审阅控制量和事件，`texture` 为 `local-jpeg` 或 `demo`，不回显图片内容。Studio 异步 `build(k)` 使用绝对帧号，时长 5 到 12 整秒，横竖 1080p，24 或 30 fps。灯光反射、落台和铰链运动按程序计算，未做物理引擎求解。

**隐私**  Studio 会在运行目录的 `job.json`、`run.jsonl` 和主控运行记录中保存完整场景参数，包含可还原的 JPEG。只在本地保存含私人素材的任务，分享时先检查运行记录、工程和视频。

## 直接试帧

从 Rex Video 根目录运行，沿用主项目已有的 Studio、Node、Playwright 和浏览器环境。先把 `OUT` 指定为本期新目录的父目录。以下命令仅调用镜头，无需启动模型。

```sh
node styles/scene.mjs mockup '暗棚银色笔记本电脑微距落台，随后打开' 6
node engine/studio/render.mjs styles/mockup/scene.mjs \
  --prompt '暗棚银色笔记本电脑微距落台，随后打开' \
  --seconds 6 --fps 24 --wide --frames 0,35,70,96,143,0 --out "$OUT/无图样机"
node --test styles/mockup/test.mjs
```

本机传图时先设置 `JPEG` 指向已压缩且有权使用的 JPEG。主控也可用同一格式注入。Studio 直接调用时使用下列命令。

```sh
spec=$(python3 -IB - "$JPEG" <<'PY'
import base64, json, sys
from pathlib import Path
b=Path(sys.argv[1]).read_bytes()
assert len(b)<=40960
print(json.dumps({"text":"深蓝手机在暗棚转到背面，再落台",
                  "image":"data:image/jpeg;base64,"+base64.b64encode(b).decode()},ensure_ascii=False))
PY
)
node styles/scene.mjs mockup "$spec" 6
node engine/studio/render.mjs styles/mockup/scene.mjs --prompt "$spec" \
  --seconds 6 --fps 24 --frames 0,35,70,96,143,0 --out "$OUT/手机贴图试帧"
```

去掉 `--frames` 并使用全新目录可导出无声 MP4。修改图像或文字后重新生成 `spec`，不要覆盖先前结果。内置测试覆盖非法媒体、提示词、尺寸、开合和落台。设置好 `BRUSH` 后还会用本地 Three.js 验证四种模型在两种画幅下的不含微距镜头的逐帧取景和接地。没有安装新依赖。

## 复用范围

笔记本键帽来自 [Rex VFX pc-to-rocket](https://github.com/Jun-Rex/rex-vfx/tree/b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115/skills/pc-to-rocket/source)。从现有烘焙数据提取一枚键帽的几何，经实例矩阵构成六行键区。机身、书本、包装盒、演示图、内嵌图片校验、材质、运动和构图由本模块实现。地面镜像适配自本项目的 sculpt。通过 Studio 使用 [Three.js r186](https://github.com/mrdoob/three.js/tree/9b4a2ac29c63ccb43fd51c5661f2f873ac2c39b8)、[motlab](https://github.com/staryone/motlab/tree/947330e9630d8638347d7e72af10e18586cc1fef)、[motion-pack](https://github.com/ANVEAI/motion-pack/tree/33f36b3f1a3c69a12352cf2a55e29b446cfeb991)。代码、素材、指纹及变更见 `SOURCES.json` 与四份 `LICENSE-*`。无外部图片、音乐、品牌图形和字体文件。用户提供的图片不属于组件授权范围。
