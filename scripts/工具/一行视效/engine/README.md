# Rex Video 镜头引擎

这里负责把一条已经决定好的场景描述渲成片。规划、选素材、剪辑和验收在上层。引擎不调用大模型或云服务。

## 在一期里用

从主仓 `工具/一行视效/engine` 运行。先设置指向本机已有资源的环境变量，`EP` 指向该期外盘目录。每次输出选一个未占用的路径。

```sh
export PLAYWRIGHT_PATH="$BRUSH/node_modules/playwright-core"
export CHROME_PATH="$(python3 -IB -c 'import runpy;print(runpy.run_path("../../流程脚本/宿主机.py")["browser"]())')"
export TMPDIR_VFX="$EP/制作过程/临时/Rex Video"
./make '8秒，128次提问变成128扇亮窗，从一扇窗退到整座夜城。' --out "$EP/制作过程/Rex Video/窗" --wide --24
./make '7秒，钻进「芯」字，展开 UTF-8 字节。' --out "$EP/制作过程/Rex Video/字" --wide --24
./make '9秒，银色笔记本炸开，镜头穿过零件，拼成金色机械蝴蝶飞向月亮。' --out "$EP/制作过程/Rex Video/蝶" --24
./make '黄光萤火虫钻进粉色花苞，缓缓绽放，三粒花粉飞向镜头。' --out "$EP/制作过程/Rex Video/花" --24
./make '蓝色玻璃弹珠向左撞倒八张紫色骨牌，末牌落水。' --out "$EP/制作过程/Rex Video/珠"
```

默认 1080×1920、30 帧、9 秒。横屏请用 `--wide`，目前仅夜城和汉字按横版重构。骨牌支持默认 30 fps 和 `--24`，24 fps 按秒从 30 fps 烘焙轨迹插值。命令可加 `--plan` 仅出参数、`--frames 0,60,120` 试帧、`--silent` 输出无声片。时长以整数秒填写。输出有声片为 film.mp4，静音片为 picture.mp4。plan.json 保存原句、识别出的控制项和限制，run.jsonl 记录过程。解析冲突退出 2，技术错误退出 1。交付前核对日志最后一条 complete，并运行 [逐帧检查](tools/QC.md)。

| 场景 | 活动范围 | 主要改动位置 |
|---|---|---|
| 机械 | 笔记本、火箭、飞鸟、蝴蝶、行星两两变形，5 至 15 秒 | [词表和语义](parse.js)、[动作与相机](film.js)、[形态](shapes.js)、[飞行](flight.js)。穿越齿轮指令触发现有部件通道，不会新建齿轮箱。零件可缩放和相交，未作刚性装配验证。 |
| 夜城 | 1 至 1268 扇窗，5 至 12 秒 | [布局、计数、相机](recipes/city/scene.mjs)、[拟音](recipes/sound/city.py)。数量来自提示词，不能当作真实业务统计。capture/city.json 保留终点 GPU 编号检查。 |
| [汉字](recipes/word/README.md) | 一个三字节汉字，5 至 12 秒 | 字形决定穿越取景点、芯片灯位、十六进制读数和触点声音。 |
| [骨牌](recipes/domino/README.md) | 玻璃珠、4 至 16 张牌、整排颜色和左右方向，9 秒 | 程序读取预烘的独立刚体结果。触水后绘制预设水花。 |
| [温室](recipes/flower/README.md) | 花色、光色、开放速度和 1 至 6 粒花粉，9 秒 | 参数化花瓣、露珠、昆虫及按数量重新定时的拟音。 |

机械对照的 `--mode rex` 使用原版 0 至 333 帧世界位姿，压成 9 秒，换用竖屏相机，停在点火前。`--mode layers` 只把开源模板的分层曲线移植到笔记本网格。两者固定以笔记本起始、9 秒、静音。超出现有模板的题材需要使用 [独立场景接口](studio/README.md) 写镜头代码。为具体题编写的场景不要记作单纯换词。

## 环境与重建

- Node 22、Python 3、NumPy、SciPy、FFmpeg、ffprobe 与本机无界面 Chromium。不会自动安装或下载。BRUSH 指向[本机依赖说明](../README.md)，包含 Three.js r186 和 playwright-core。浏览器通过固定白名单读本地 JS 和数据。
- KA_ASSETS 指向独立资源目录。机械需要 assets/rex.json，原轨迹对照另需 assets/poses.bin，骨牌需 recipes/domino/scene.mjs。其余场景不依赖这三项。源仓版本与许可证见 [来源清单](SOURCES.md)。
- 重建时设置 REX_VFX 指向固定提交的 rex-vfx，BUILD 指向外盘新目录。重建前核实 Blender 和 Rapier 已就绪。重建需自行准备本机 Blender，且资源需有权使用。以下命令只生成新文件，不切换在用资源。

```sh
mkdir -p "$BUILD/assets" "$BUILD/recipes"
blender -b -t 2 --factory-startup --python-exit-code 1 -P "$PWD/export_rex.py" -- "$REX_VFX" "$BUILD/assets/rex.json"
python3 -B rex_path.py "$REX_VFX" "$BUILD/assets/poses.bin"
RAPIER_PATH="$BRUSH/node_modules/@dimforge/rapier3d-compat" python3 -B recipes/domino/pack.py "$BUILD/recipes/domino"
python3 -B recipes/domino/verify.py "$BUILD/recipes/domino"
python3 -B recipes/city/extract.py "$REX_VFX" "$BUILD/city.mjs"
node --test checks.test.mjs recipes/word/test.mjs recipes/domino/test-intent.mjs
```

更换骨牌物理参数后，重新核验全部档位，将同一次计算的 events-N.json 同步到 recipes/domino。只换运动表会造成声音错位。
