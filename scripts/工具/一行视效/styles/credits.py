"""Retain the notices that travel with a captured Rex Video scene."""
import hashlib
import json
from pathlib import Path
import shutil

HERE = Path(__file__).resolve().parent
NAMES = ('LICENSE', 'REMOCN-', 'APACHE-', 'CC0', 'KayKit-', 'SOURCES.', 'upstream.', 'README.')


def include(route, capture):
    src = HERE / route
    if not src.resolve().is_relative_to(HERE) or not (src / 'style.json').exists():
        raise ValueError('未知的场景包')
    if (src/'scene.mjs').read_bytes() != (capture/'scene.mjs').read_bytes():
        raise ValueError('渲染代码与场景版本不一致，不能补录许可')
    files = [p for p in src.iterdir() if p.is_file() and p.name.startswith(NAMES)]
    for file in files:
        if (capture/file.name).exists() and (capture/file.name).read_bytes()!=file.read_bytes():
            raise ValueError('已有不同版本的许可或说明')
        if not (capture/file.name).exists():
            shutil.copyfile(file,capture/file.name)
    return {p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in [*files,src/'scene.mjs']}
