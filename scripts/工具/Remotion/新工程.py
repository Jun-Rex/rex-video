"""从原工程的 Remotion 骨架生成 Rex Video 可编辑工程，不附加其他本机素材。"""
from pathlib import Path
import argparse
import os
import json
import math
import shutil

HERE = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("folder",type=Path)
    parser.add_argument("seconds",type=float)
    args = parser.parse_args()
    if not math.isfinite(args.seconds) or args.seconds <= 0:
        parser.error("时长必须为正数")
    dest = args.folder.resolve() / "Remotion工程"
    modules = os.environ.get("KA_REMOTION_MODULES")
    runtime = Path(modules).expanduser().resolve() if modules else HERE/"运行环境/node_modules"
    if modules and not (runtime/"remotion/package.json").is_file():
        parser.error("KA_REMOTION_MODULES 需要指向已有 Remotion 的 node_modules")
    shutil.copytree(HERE/"工程骨架",dest)
    if (runtime/"remotion/package.json").is_file():
        (dest/"node_modules").symlink_to(runtime,target_is_directory=True)
    else:
        print("已生成可编辑源码。本机缺少 Remotion 运行库，未启动预览或安装程序。")
    dependencies = json.loads((HERE/"运行环境/package.json").read_text(encoding="utf-8"))["dependencies"]
    package = json.loads((dest/"package.json").read_text(encoding="utf-8"))
    package["dependencies"] = dependencies
    (dest/"package.json").write_text(json.dumps(package,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    for file in ("src/film-config.js","src/shots/index.js"):
        path = dest/file
        path.write_text(path.read_text(encoding="utf-8").replace("DURATION",f"{args.seconds:g}").replace("ENDING","false"),encoding="utf-8")
    for path in ("audio","img"):
        (dest/"public"/path).mkdir(parents=True,exist_ok=True)
    print(dest)


if __name__ == '__main__':
    main()
