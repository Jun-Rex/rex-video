# 保留原答的结构化场景解析

只在 JSON 文法不成立时检查明确的行标点缺失。完整对象直接返回，重复键、非有限数或非对象会失败。只用 Python 标准库，不读取文件、不执行模型内容。外层仍要走场景编译、注册表、原句和预算检查。

从 `工具/一行视效` 目录运行：

```sh
python3 -IB director/planparse/test_planparse.py -v
```

```python
import runpy

parser = runpy.run_path('director/planparse/check.py')
raw = '{"scenes":[{"route":"sculpt","prompt":{"move":[["axis","x",0,1],"axis","y",0,1]]}}]}'
plan, fixes = parser['parse'] (raw)
assert fixes == [dict(offset=raw.index('"axis","y"'), insert='[', path=['scenes',0,'prompt','move',1])]
resolved = parser['apply_fixes'](raw, fixes)
assert parser['parse'] (resolved) == (plan, [])
```

示例只演示解析。完整计划另需画幅、镜长、部件和合法的轨道引用。

- `parse(raw)` 返回 `(dict, list[dict])`。原文为字符串，偏移是从 0 起算的原文本字符索引，非 UTF-8 字节位置。每条记录有 `offset`、`insert`、`path`，路径中镜头和行号从 0 起算。记录按偏移递增。
- `apply_fixes(raw, fixes)` 只传同一次解析返回的记录。未修改任何已有字符。另存该字符串与原文、变更清单及两者摘要，供复查和重放。重新序列化字典可能改变空白、转义或小数写法。原始 `output.txt` 保持不动。
- 限定 `scenes[i].route == "sculpt"` 且 `prompt` 是对象，仅检查 `parts`、`move` 顶层行。行首应出现数组却直接出现字符串时，试补一个左方括号。相邻的两行在完整右方括号之后直接出现左方括号时，试补一个逗号。必须保留原有闭合标点，每个修补过的表至少有一条原有方括号完整的行，整表行类型符合当前结构。所有其他值交给 JSON 解码器。
- 不在字符串中找补丁，不截去头尾文字、不补单词、数字、引号、右括号或字段。拒绝不确定修补，抛 `ValueError`，上层保留原有失败路径。遗漏一对括号或数值内部逗号后仍可能是合法 JSON，解析层不猜原意，保留原对象交下一层检查。
- 行的类型与长度只保证可识别为部件或动作表，颜色、轴向、部件引用、画面和语义需继续核验。解析成功不能算渲染成功。

## 上游与改动

参考 [jsonrepair 3.15.0 的 parseArray](https://github.com/josdejong/jsonrepair/blob/4a80ed87fb1155db064945bc2aa4f6b4f4e89c27/src/regular/jsonrepair.ts#L361-L408)，按逐行读取、处理缺失分隔符的思路改写。Rex Video 限定表格和变更类型，并增加行首恢复、原文位置和结构校验。未引入第三方运行时或媒体。[ISC 许可](LICENSE.jsonrepair)与[精确来源](SOURCES.json)。
