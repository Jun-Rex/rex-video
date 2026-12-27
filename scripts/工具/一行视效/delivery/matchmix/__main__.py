"""Balance confirmed hard cuts in a Rex Video film. Original files are preserved."""
import argparse
import json
from pathlib import Path
import runpy

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('result_dir', type=Path)
parser.add_argument('out_dir', type=Path, help='new, unused directory')
parser.add_argument('--foley-tail', action='store_true',
                    help='only for cleared, non-speech effects: allow a 220 ms source audio handle')
args = parser.parse_args()
run = runpy.run_path(str(Path(__file__).with_name('__init__.py')))['run']
try:
    result = run(args.result_dir, args.out_dir, foley_tail=args.foley_tail)
except OSError as error:
    parser.error(str(error))
print(json.dumps({k: result[k] for k in ('status', 'recommended', 'reasons', 'output', 'elapsed_s')}))
raise SystemExit(2 if result['status'] == 'error' else 0)
