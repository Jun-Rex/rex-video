"""Example command adapter for a user-selected local faster-whisper directory."""
import argparse
from pathlib import Path
import runpy
import subprocess


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--model', required=True, type=Path, help='existing local model directory')
    parser.add_argument('--language', help='e.g. zh or en, omit for automatic detection')
    parser.add_argument('source', type=Path)
    parser.add_argument('out', type=Path)
    args = parser.parse_args()
    if not args.model.is_absolute() or not args.model.is_dir():
        parser.error('--model requires an absolute path to a local model directory')

    import numpy as np
    from faster_whisper import WhisperModel

    # The command provider already launches us in its network sandbox on macOS.
    helpers = runpy.run_path(str(Path(__file__).with_name('transcribe.py')))
    pcm, media = helpers['decode'](args.source, subprocess.check_output)
    model = WhisperModel(str(args.model), device='cpu', compute_type='int8',
                         cpu_threads=2, local_files_only=True)
    segments, _ = model.transcribe(np.frombuffer(pcm, dtype='<f4'), language=args.language)
    rows = [dict(s=seg.start, e=seg.end, t=seg.text) for seg in segments]
    with args.out.open('x', encoding='utf-8') as stream:
        stream.write(helpers['mk_srt'](rows, media['duration']))


if __name__ == '__main__':
    main()
