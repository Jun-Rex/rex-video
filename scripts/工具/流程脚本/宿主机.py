"""只为便携版 Rex Video 暴露浏览器与本机转写位置，绝不转交到远端。"""
from pathlib import Path
import os
import shutil
import sys

ON_VM = False
VOICE_PY = os.environ.get("KA_ASR_PYTHON", sys.executable)
HF_HUB = Path(os.environ.get("HF_HUB_CACHE", Path.home()/".cache/huggingface/hub")).expanduser()


def browser():
    explicit = os.environ.get("CHROME_PATH")
    if explicit:
        return explicit
    roots = [Path.home()/"Library/Caches/ms-playwright", Path.home()/".cache/ms-playwright"]
    if os.environ.get("PLAYWRIGHT_BROWSERS_PATH"):
        roots.insert(0, Path(os.environ["PLAYWRIGHT_BROWSERS_PATH"]).expanduser())
    for root in roots:
        for name in ("chrome-headless-shell", "headless_shell"):
            options = sorted(p for p in root.glob("chromium_headless_shell-*/*/"+name) if os.access(p, os.X_OK))
            if options:
                return str(options[-1])
    binary = shutil.which("chrome-headless-shell")
    if binary:
        return binary
    raise FileNotFoundError("找不到本机 Chromium headless shell，请设置 CHROME_PATH")
