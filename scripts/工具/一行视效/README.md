# Rex Video 本地命令

从解压后的 rex-video 根目录调用 `./scripts/rex-video`，在本目录手工调试可用 `./rex-video`。输入、安装前提与隐私边界见[便携包说明](../../../PORTABLE.md)。示例中的 `EP` 为自行指定的本地输出目录，不能使用已有成片目录。

- 先执行 `./rex-video --list-styles` 查看实际场景，再用 `./rex-video schema` 获取 JSON 输入定义、`./rex-video doctor` 检查可用能力。
- [渲染器](engine/README.md)提供本地已安装依赖的调用说明。运行数据、推理模型和工具链需独立准备。此包不附模型。
- [Forge](creative/forge/language.md)只处理受限图形指令。[Review](creative/review/测量.md)检查实际画面。源工程研发回归文件、网站、工作台和本地测试影片不在便携包内。
- [来源和许可](来源与许可.md)涵盖原有素材和实现，模块目录随附版权文本。本仓新增代码适用[根目录许可证](../../../LICENSE)。自带或自行提供的素材应分别确认授权。
