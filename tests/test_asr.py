"""ASR adapter contract tests. The synthetic tone and stub never run a speech model."""
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1] / 'scripts/工具/一行视效'
ASR = ROOT / 'catalog/transcriber'
api = runpy.run_path(str(ASR / 'transcribe.py'))
transcribe = api['transcribe']


class AsrConfig(unittest.TestCase):
    def test_default_off(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(ValueError, '--talk'):
                transcribe(__file__, Path(tmp) / 'off')
            os.environ['REX_VIDEO_ASR'] = 'unknown'
            with self.assertRaisesRegex(ValueError, 'REX_VIDEO_ASR'):
                transcribe(__file__, Path(tmp) / 'unknown')

    def test_bad_command(self):
        for value in ('python app.py', '"python"', '[]', '[null]', '["python"]',
                      '["./program"]', json.dumps([sys.executable, 7])):
            with self.subTest(value=value), patch.dict(os.environ, REX_VIDEO_ASR_COMMAND=value):
                with self.assertRaisesRegex(ValueError, 'REX_VIDEO_ASR_COMMAND'):
                    api['command_argv']()

    def test_whisper_paths(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(
                os.environ, REX_VIDEO_WHISPER_DIR=tmp, REX_VIDEO_ASR_PYTHON=sys.executable,
                KA_ASR_PYTHON='ignored', KA_WHISPER_DIR='ignored'):
            self.assertEqual(api['local_runtime'](), (sys.executable, Path(tmp)))


@unittest.skipUnless(shutil.which('ffprobe') and shutil.which('ffmpeg'), 'requires FFmpeg')
class SrtCommand(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        directory = tempfile.TemporaryDirectory()
        cls.addClassCleanup(directory.cleanup)
        cls.tmp = Path(directory.name).resolve()
        cls.source = cls.tmp / 'sample A 测试.mp4'
        subprocess.run(['ffmpeg', '-v', 'error', '-nostdin', '-f', 'lavfi', '-i',
                        'color=0x112233:s=160x90:d=2:r=24', '-f', 'lavfi', '-i',
                        'sine=f=800:r=48000:d=2', '-c:v', 'mpeg4', '-c:a', 'aac', cls.source],
                       check=True)
        cls.stub = cls.tmp / 'local adapter.py'
        cls.stub.write_text("""import pathlib, sys
text, token, src, target = sys.argv[1:]
assert token == 'literal ; $HOME'
assert pathlib.Path(src).is_absolute() and pathlib.Path(src).is_file()
assert pathlib.Path(target).is_absolute()
if text == 'exit':
    sys.exit(8)
if text != 'missing':
    pathlib.Path(target).write_text(text, encoding='utf-8-sig')
""", encoding='utf-8')

    def call(self, text, name):
        command = [sys.executable, '-IB', str(self.stub), text, 'literal ; $HOME']
        with patch.dict(os.environ, REX_VIDEO_ASR='command', REX_VIDEO_ASR_COMMAND=json.dumps(command)):
            return transcribe(self.source, self.tmp / name)

    def test_success_and_reuse(self):
        raw = '1\r\n00:00:00,100 --> 00:00:01,400\r\n第一行\r\nSecond line'
        result = self.call(raw, 'ok')
        self.assertEqual(set(result), {'json', 'srt', 'meta'})
        doc = json.loads(Path(result['json']).read_text(encoding='utf-8'))
        meta = json.loads(Path(result['meta']).read_text(encoding='utf-8'))
        self.assertEqual(doc['segs'][0]['t'], '第一行\nSecond line')
        self.assertEqual(doc['segs'][0]['w'], [])
        self.assertEqual(meta['timing_source'], 'subtitle')
        self.assertFalse(meta['reviewed'])
        self.assertNotIn('literal', str(meta))
        self.assertEqual(meta['stage'], 'complete')
        self.assertEqual(meta['source_sha256'], api['digest'](self.source))
        for kind in ('srt', 'json'):
            self.assertEqual(meta[kind + '_sha256'], api['digest'](Path(result[kind])))
        with self.assertRaises(FileExistsError):
            self.call(raw, 'ok')
        with self.assertRaisesRegex(ValueError, '句级字幕'):
            runpy.run_path(str(ASR / 'align.py'))['align'](
                self.tmp / 'ok', Path(result['srt']), self.tmp / 'aligned')

    def test_failure_preserves_evidence_without_fallback(self):
        a = '00:00:00,100 --> 00:00:00,600\nfirst\n\n'
        for i, text in enumerate(('exit', 'missing', '', 'not srt',
                                  '00:00:00,100 --> 00:00:02,001\nout of bounds',
                                  '00:00:01,100 --> 00:00:00,100\nreverse',
                                  a + '00:00:00,500 --> 00:00:01,100\noverlap')):
            folder = self.tmp / f'fail-{i}'
            with self.subTest(text=text):
                with self.assertRaises((ValueError, RuntimeError)):
                    self.call(text, folder.name)
                meta = json.loads((folder / 'meta.json').read_text(encoding='utf-8'))
                self.assertNotEqual(meta['stage'], 'complete')
                self.assertIn('error', meta)
                self.assertFalse((folder / 'transcript.srt').exists())


if __name__ == '__main__':
    unittest.main()
