# 分词与续写

把“今晚吃”接成“火锅”，或把“机械鸟飞向”接成“月色”。预设输入与续写组合见 [style.json](style.json)。先把短语拆成可见的键，再用两轮候选演示续写过程。预设的分词和编码值来自本机 o200k_base，候选与选择路径由场景作者设计，不代表任何模型的真实预测或概率。不能用本片证明 Glimmer 如何分词。

键帽来自 [Rex 的 pc-to-rocket](https://github.com/Jun-Rex/rex-vfx/tree/b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115/skills/pc-to-rocket/source)，重建布局、中文刻字、候选轨道和相机。MIT 全文随 [scene.mjs](scene.mjs) 保留。未带入编码器包、词表文件或外部音频。
