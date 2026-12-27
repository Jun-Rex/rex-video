"""Rex Video 只读的阻断判定。接收 planparse 已解析对象，不读取路径或调用模型。"""


def _quote(text):
    # Keep evidence pointers and raw outputs intact. Print only one plain-text line.
    if not isinstance(text, str):
        return ""
    line = " ".join("".join(c if c.isprintable() else " " for c in text).split())
    return line[:200] + ("…" if len(line) > 200 else "")


def _block(code, evidence, message, action):
    feedback = message + action
    return dict(blocking=True, code=code, evidence=evidence, feedback=feedback,
                issues=[dict(code=code, severity="error", message=feedback)])


def classify(response, *, editing, prompt="", source_count=None):
    """返回必须停止的原因，或 None 交回原结构校验。绝不在这里放行执行。"""
    request = _quote(prompt)
    target = f"请对照原要求「{request}」核查。" if request else ""
    if editing and source_count == 0:
        return _block("no_media", [{"input": "clips", "count": 0}],
                      "当前素材清单里没有可选原片。", "请检查所选文件夹或素材池，加入可用原片后重试。")
    if not isinstance(response, dict):
        return None

    # Match only decision fields. Never infer a refusal from captions, prompts, or route typos.
    objects = [("", response)]
    for key in ("scenes", "shots"):
        if isinstance(response.get(key), list):
            objects.extend((f"/{key}/{i}", item) for i, item in enumerate(response[key])
                           if isinstance(item, dict))
    evidence = []
    malformed = []
    for path, obj in objects:
        route = obj.get("route") == "unsupported"
        value = obj.get("unsupported")
        if not route and value is not True and not _quote(value):
            if "unsupported" in obj:
                malformed.append({"pointer": path + "/unsupported"})
            continue
        marker = "/route" if route else "/unsupported"
        item = {"pointer": path + marker}
        fields = ("unsupported", "reason", "prompt") if route else ("unsupported", "reason", "missing")
        for key in fields:
            text = _quote(obj.get(key))
            if text:
                item.update(text_pointer=path + "/" + key, text=text)
                break
        evidence.append(item)
    if evidence:
        quote = next((e["text"] for e in evidence if e.get("text")), "")
        message = "导演明确表示无法完成，已停止制作。"
        if editing and quote and any(e.get("text_pointer","").endswith("/missing") and e.get("text")==quote for e in evidence):
            message = f"在本次审阅的素材里没找到「{quote}」，没有使用替代镜头。"
        else:
            message += f"导演原文「{quote}」。" if quote else "导演未说明原因。" + target
        action = ("请核对对应片段的原片和时间码。若尚未拍到，请补拍完整动作后再剪。"
                  if editing else "如需保留这一要求，请提供能完整展示该动作的原片，或补拍后改用素材剪辑。")
        return _block("model_unsupported", evidence, message, action)
    if malformed:
        return _block("invalid_declaration", malformed, "导演答复的 unsupported 字段格式无效。",
                      "请先复核原答，不能据此判断缺少什么。")

    key = "shots" if editing else "scenes"
    if response.get(key) == []:
        item = {"pointer": "/" + key, "count": 0}
        text = _quote(response.get("reason"))
        if text:
            item.update(text_pointer="/reason", text=text)
        why = f"导演原文「{text}」。" if text else "答复未说明原因。"
        if editing:
            message = "导演没有选中片段。" + why + "目前无法确认目标画面是否拍到。"
            action = target + "如已拍到，请标出对应原片和起止时间。若未拍到，请补拍要求中的完整动作。"
        else:
            message = "导演没有给出镜头方案。" + why
            action = target + "请明确要展示的主体和动作，或提供完整拍到这段动作的原片。"
        return _block("unknown_subject", [item], message, action)
    return None
