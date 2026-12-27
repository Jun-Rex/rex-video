# 按时间控制弹簧动画

在脚本镜头的 `render(ctx)` 里调用 `ctx.spring(经过秒数, 预设)`。返回值从 0 向 1 靠近，时间小于等于 0 时返回 0。相同时间总是得到相同位置，所以可以倒序采样或直接跳到指定帧。

| 预设 | 响应周期（秒） | bounce | 适合 |
| --- | ---: | ---: | --- |
| `snap` 或默认的 `snappy` | 0.28 | 0.12 | 开关、选中态 |
| `glide` | 0.42 | 0 | 卡片与面板 |
| `flow` | 0.50 | 0 | 大范围移动 |
| `pop` | 0.32 | 0.32 | 徽章与小图标 |

一个 Canvas 场景可以这样让圆球在第 0.2 秒开始弹出。

```js
function render(ctx) {
  const {g, width, height, time, spring} = ctx;
  const scale = spring(time - 0.2, 'pop');
  g.fillStyle = '#e48236';
  g.beginPath();
  g.arc(width / 2, height / 2, Math.min(width, height) * 0.15 * scale, 0, 2 * Math.PI);
  g.fill();
}
```

也可以传 `ctx.spring(ctx.time, {response: 0.35, bounce: 0.15})`。response 是无阻尼摆动周期，需要大于零。bounce 从零起且小于一。pop 可以超过 1 约 5.4%，用于透明度时先用 `Math.min(1, value)` 限幅。按拍点触发时，可将镜内事件时间 `cue.t` 从 `ctx.time` 中减去。

## 来源与改动

改编自 oil-oil 的 [Oil UI · oil-motion-effect · spring.mjs](https://github.com/oil-oil/oil-ui/blob/5c8578209764900df93fba6762cd74ba88e23cab/skills/oil-motion-effect/scripts/spring.mjs)，保留四个预设参数与临界阻尼、欠阻尼位置公式。Copyright © 2026 oil-oil。[子技能原许可](https://github.com/oil-oil/oil-ui/blob/5c8578209764900df93fba6762cd74ba88e23cab/skills/oil-motion-effect/LICENSE) 和[随包 MIT 副本](../scripts/studio/motion/LICENSE.oil-ui)。

[浏览器实现](../scripts/studio/motion/spring.js)去掉命令行、多平台代码生成和 CSS 采样，按帧直接求值，保留过冲，不强制把最后一次采样固定为 1。另加延时起点与 snappy 别名。[回归测试](../tests/test_motion.py)可从仓库根目录运行 `python3 -IB tests/test_motion.py`。
