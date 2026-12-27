# 按任务借用拍法

[原始资料](library.json)给当前 AI 读。这里的 12 类任务各有两种起点，每种都说明适用素材、构图、材料、运镜、节奏和声音。你可以混搭、反转或全部舍弃。先看用户真正想让观众记住的那件事，再决定需不需要参考。

| 想解决的问题 | ID | 可考虑的两条路 |
| --- | --- | --- |
| 让人想尝一口，或感受用餐氛围 | food | 贴近杯沿的液滴、俯看的早餐桌 |
| 证明功能真的完成了某个操作 | software | 真实操作跟拍、抽象状态接力 |
| 让观众理解一次变化 | science | 固定参照改变一个量、从整体推入剖面 |
| 展示结构与工艺 | hardware | 依轴装配、静物侧光 |
| 建立方向感或目的地记忆 | travel | 沿路抵达、固定机位观察 |
| 表现精密工艺与气味联想 | luxury | 近距离看反射、远距离看影子 |
| 展示文化与工艺出处 | culture | 跟踪一道痕迹、由纹样带出器物 |
| 说明时间变化或业务差距 | data | 游标沿时间移动、同一基线并排比较 |
| 让人看懂空间关系与材料 | architecture | 走过门槛、观察材料上的光 |
| 比较色号或感受穿着动态 | fashion | 同光源比较、跟随一次转身 |
| 讲清一次比赛或训练动作 | sports | 贴地跟拍、固定全景读路径 |
| 让观众听懂原话并看到证据 | interview | 留在人物表情上、由原声串起证据 |

## 一次选择

用户要做“松林咖啡三个月的留存率变化”。食品条目可提供开场的杯沿和材质处理，数据条目更适合解释核心结论。可以把杯沿的位置留给横轴，切到同一位置的月份标记。也可以直接从三个客群读数开场。若强调指标，先让月份和比率在手机上清楚可读，再决定是否保留杯沿。

出现品牌文件时，沿用它的字体、色彩和标志比例。例如琥珀色品牌未必需要暖色滤镜，用一小段琥珀色游标也能保持识别度。素材中仅给了分月百分比，不能直接加总。若需要整体留存率，应有正确的分母和对应统计口径。

预览时看动作开始、形态变化的那一刻和最终停留画面。选方向时具体说清哪个方案更能完成任务。原片证据、品牌约束和用户提出的例外优先。如果一条新创意更好，直接用它。

## 检索边界

[检索代码](../../scripts/studio/directions.py)按中英文主题词查找，默认至多两条。没有匹配就留空。关键词可能出现在反例或否定句里，需要当前助手自己判断是否相关。检索不会修改项目数据、强制配色、分配镜头或调用其他模型。技术校验和运行许可仍由各个工具负责。

## 来源和使用范围

拍法描述、检索词和示例为本项目原创，使用[仓库许可](../../LICENSE)。未打包其他项目的文稿、数据表、媒体或字体。以下一手资料供理解设计方法，项目本身的许可见各链接。

- [UI UX Pro Max 的设计系统生成](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/6232af2d96dd32274d7fbbac67c3ae3f3fffc71d/src/ui-ux-pro-max/scripts/design_system.py)提供按任务查找设计方向与保存项目规范的参考。[MIT](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/6232af2d96dd32274d7fbbac67c3ae3f3fffc71d/LICENSE)
- [Google Labs DESIGN.md](https://github.com/google-labs-code/design.md/tree/326ec860e51fce0241ce4d750df0fe880a374759)说明如何用可读的项目规范传递视觉意图。[Apache-2.0](https://github.com/google-labs-code/design.md/blob/326ec860e51fce0241ce4d750df0fe880a374759/LICENSE)
- [Taste Skill 的手机检查](https://github.com/Leonxlnx/taste-skill/blob/033b4aa63209158a6a8dd90c8a20bc2e782efbca/skills/taste-skill/scripts/picture-phone-checks.mjs)启发了小尺寸下重新核对遮挡和可读性的建议。[MIT](https://github.com/Leonxlnx/taste-skill/blob/033b4aa63209158a6a8dd90c8a20bc2e782efbca/LICENSE)
- [Impeccable 的截图对比度检查](https://github.com/pbakaus/impeccable/blob/6e7765487e0753ba4ac7fd9cd8af6b6086e7d78a/crates/browser/src/screenshot_contrast.rs)提供在真实背景上检查文字的参考。[Apache-2.0](https://github.com/pbakaus/impeccable/blob/6e7765487e0753ba4ac7fd9cd8af6b6086e7d78a/LICENSE)
