import argparse
import json
from pathlib import Path
import runpy

parser = argparse.ArgumentParser(description="Rex Video → Blender VSE 原生剪辑工程")
parser.add_argument("result_dir")
parser.add_argument("out_dir")
args = parser.parse_args()
export = runpy.run_path(str(Path(__file__).with_name("__init__.py")))["export"]
print(json.dumps(export(args.result_dir, args.out_dir), ensure_ascii=False, indent=2))
