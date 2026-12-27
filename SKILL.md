---
name: rex-video
description: Generate a short video from one prompt, edit local footage, or revise an existing Rex Video cut. 用于一句话出片、自动选镜、口播剪辑、修改已有成片和制作动画。只讨论选题、文案或方法时不启动渲染。
---

# Rex Video

直接调用本地工具。便携包里的 `scripts/rex-video` 相对于本技能目录定位。已配置命令的宿主可用 PATH 中的 `rex-video`。首次使用运行 `rex-video doctor`，按本次所需能力查看结果。缺少必需依赖时报告具体项目。

保留用户原话、引号中的标题、数字和语言偏好。用宿主的进程接口把一个 UTF-8 JSON 对象写到 `rex-video run --json-stdin` 的标准输入。不要把用户文字拼成 shell 命令。在授权工作目录内选一个新的输出目录。不登录、不上传、不发布。

- 一句话创作用 `auto`。优先使用本机镜头库，允许实际看图后改用新编写的受限二维程序。新组件输出静音动画。只用已有镜头时选 `generate`。
- 剪原片用 `edit`，把已授权的本地文件或目录填入 `media`。单条长片可用 `split_scenes`。口播配同名 SRT 用 `talk`，自动转写用 `transcribe`，字幕草稿仍需听校。
- 改片用 `revise`，把旧作业目录填入 `previous`。仅有绘图组件源码的作品没有可重剪时间线。其余字段运行 `rex-video schema` 查看。

```json
{"mode":"auto","prompt":"六秒横屏，红宝石戒指微距，镜头向左环绕，不要字幕。","out":"./cuts/ruby-01"}
```

本机推理可能需要数分钟。宿主超时时先运行 `rex-video result ./cuts/ruby-01`。状态 `running` 时等待原作业，避免重复提交。`failed` 或 `invalid` 时说明原因。缺少指定主体时不能拿其他素材顶替。

完成后先给可播放的 `video`，再给片长、编辑文件和 `review` 中需复核的事项。按原句检查动作、结尾、字幕和声音，说明实际核验范围。编码通过不能代替内容验收。真人声音与素材默认仅本地。

若宿主提供本机 MCP，用 `rex_video_create` 生成，用 `rex_video_edit` 剪已授权的单片。两者都用返回的作业 ID 查询 `rex_video_status`。只有用户启动时指定 `--input` 才会提供剪辑工具。原片剪辑工具不可用时不要用生成代替。纯聊天窗口需要本地连接能力。
