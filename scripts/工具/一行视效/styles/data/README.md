# 动态排行 · data

一组非负数从输入顺序切换到排序结果。各项图标携带颜色沿曲线换位。数值和条长始终对应同一个观测值，移动只表示排序，不合成中间时点。左侧或上部的大数显示排序首项，并列时改为“并列最高”或“并列最低”。

## 输入

直接给 Rex Video 一行中文，适合 5 到 12 秒的横竖屏独立镜头。示例使用这次 Rex Video 实验四条 24 fps 样片的帧数，横版时长按秒保留两位小数。另用数据时替换每个名称、数字和单位。

- 竖屏 7 秒，动态图表，标题『样片帧数』，单位帧，咖啡264，骨牌216，灵光492，火箭313，按从高到低排序，不加字幕。
- 横屏 8 秒，动态排行，标题「样片时长」，单位秒，火箭13.04，灵光20.50，骨牌9.00，咖啡11.00，从小到大排序。

支持 2 至 6 项。类别名以汉字或英文字母开头，最长 10 个字符，尾部有数字时用冒号分隔名称和数值。数字最多 9 位整数、4 位小数，不写千位分隔符。所有值使用同一单位，可以单列单位字段，也可在每一项后重复写单位。无单位时只显示数值。标题可省，上限 16 字。默认从高到低，数值相等时按输入顺序。文字越长字体越小，手机优先使用六字以内的名称和六位以内的数字。负值、混合单位、重复类别与不明指令会报错。

[场景实现](scene.mjs) 的 `describe(prompt)` 返回原序和最终序各自的类别、数值字符串、数值、色彩与序号。`checkSource(source, generated)` 在进入渲染器之前比较用户原句和本机导演生成的场景。原句不可解析或名称、原序、值、精度、单位、标题、升降序不同都会报错。该检查保证转写一致，数据来源与事实需另外核对。单独跑引擎时只解析场景，绕过导演时也应主动调用该检查。

## 离线验证

从本目录运行，依赖[引擎环境](../../engine/README.md#环境与重建)。输出目录须事先不存在。

```sh
node test.mjs
LINE="$(node -p "require('./style.json').example")"
node ../scene.mjs data "$LINE" 7 "$LINE"
node ../../engine/studio/render.mjs "$PWD/scene.mjs" --prompt "$LINE" --seconds 7 --fps 24 --frames 14,79,153,153 --out "$EP/制作过程/Rex Video/排行-$(date +%s)"
```

## 复用和改动

所有外部代码均按提交定位，[七份上游文件清单](upstream.json)记录原始地址、SHA-256 和 Git blob。完整许可及版权声明置于 scene.mjs 首部，复制这个单文件时一并保留。没有分发原项目的示例媒体、数据、字体或二进制包。

| 来源 | 这里做了什么 | 许可 |
|---|---|---|
| [RacingBars 排名](https://github.com/hatemhosny/racing-bars/blob/6cdb043b6a179c9ef6955be33596d39c5b42e5bc/src/lib/utils/data.ts) 与 [尺寸计算](https://github.com/hatemhosny/racing-bars/blob/6cdb043b6a179c9ef6955be33596d39c5b42e5bc/src/lib/renderer/calculate-dimensions.ts) | 移植 getDateSlice 的排序、getRank 的固定顺序分支、条形高度和间距计算。省去 Redux、Worker 和日期缓存，新增升序及并列处理，按离线渲染器帧号驱动。 | [MIT](https://github.com/hatemhosny/racing-bars/blob/6cdb043b6a179c9ef6955be33596d39c5b42e5bc/LICENSE) |
| [D3 Array](https://github.com/d3/d3-array/blob/24c015e4d894ee44af6cf6a2cc9e300b1885b0d9/src/ticks.js) | 内嵌 tickSpec 与 ticks，保留小数刻度逻辑，移除默认导出。 | [ISC](https://github.com/d3/d3-array/blob/24c015e4d894ee44af6cf6a2cc9e300b1885b0d9/LICENSE) |
| [D3 Ease](https://github.com/d3/d3-ease/blob/4a37057588130cd791ebaaaf079f1a8f9be2b88e/src/cubic.js) | 内嵌 cubicOut 与 cubicInOut，控制数据高光和换位曲线。 | [BSD-3-Clause](https://github.com/d3/d3-ease/blob/4a37057588130cd791ebaaaf079f1a8f9be2b88e/LICENSE) |

彩色标记、旋转线纹、排序轨迹、版式和中文输入解析由 Rex Video 生成。二维 Canvas 输出挂在现有 Three.js 的场景背景，沿用 Rex Video 本机捕获器。系统字体只在本机渲染。
