"""Decode one finished copy. Preserve the measurements and route their warnings."""
import json
from pathlib import Path
import runpy
import subprocess
import sys


def assess(result):
    here = Path(__file__).resolve().parent
    measurement = result / 'quality.json'
    with measurement.open('x') as stream:
        ret = subprocess.run(['python3', '-EBP', here/'quality.py', result/'film.mp4'], stdout=stream)
    report = json.loads(measurement.read_text())['clips'][0]
    check = runpy.run_path(str(here.parent/'edit/storycheck/after.py'))['check']
    issues = check(json.loads((result/'edit.json').read_text()),report)
    (result/'inspection.json').write_text(json.dumps({'issues':issues},ensure_ascii=False,indent=2))
    if ret.returncode or any(i['severity']=='error' for i in issues):
        raise RuntimeError('文件复核失败，详见 quality.json 和 inspection.json')
    return issues


if __name__=='__main__':
    print(json.dumps(assess(Path(sys.argv[1])),ensure_ascii=False))
