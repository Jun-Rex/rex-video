"""Forge source handoff and provenance without any model, network or heavy render."""
from pathlib import Path
import hashlib
import json
import os
import runpy
import sys
import tempfile
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1] / 'scripts' / '工具' / '一行视效' / 'creative'
HOST = runpy.run_path(str(ROOT/'host_forge.py'))
FORGE = HOST['forge']
SOURCE = "circle(20+60*t,50,12,'#FEC547')\n"


class ForgeHostTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.job = self.root/'run'

    def test_host_never_auto_infers(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(ValueError, '宿主'):
                FORGE['ask']['api']['ask'](self.job, 'draw', 'system')
        self.assertFalse(self.job.exists())

    def test_host_receipt(self):
        calls = []

        def fake_validate(code, folder, width, height, seconds):
            calls.append((code, width, height, seconds))
            folder.mkdir()
            (folder/'film.mp4').write_bytes(b'stub')

        with patch.dict(FORGE, validate=fake_validate):
            receipt = HOST['render_host'](self.job, '3秒横屏', SOURCE)
        self.assertEqual(calls, [(SOURCE, 1280, 720, 3)])
        self.assertEqual(receipt['provider'], 'host')
        self.assertEqual(receipt['selected'], 'host')
        self.assertNotIn('model', receipt['rights'])
        self.assertEqual((self.job/'host/source.kav').read_text(), SOURCE)
        self.assertEqual(json.loads((self.job/'receipt.json').read_text()), receipt)
        self.assertEqual(receipt['film_sha256'], hashlib.sha256(b'stub').hexdigest())
        with self.assertRaises(FileExistsError):
            HOST['render_host'](self.job, 'second', SOURCE)

    def test_no_sandbox_bypass(self):
        def refuse(*args):
            raise RuntimeError('sandbox stopped')

        with patch.dict(FORGE, validate=refuse):
            with self.assertRaisesRegex(RuntimeError, 'sandbox stopped'):
                HOST['render_host'](self.job, '4s', SOURCE)
        self.assertFalse((self.job/'receipt.json').exists())
        self.assertIn('sandbox stopped', (self.job/'attempts.json').read_text())

    def test_screen_rights_and_length(self):
        with self.assertRaisesRegex(ValueError, '16 KiB'):
            HOST['render_host'](self.job, '4s', '1'*16385)
        with self.assertRaisesRegex(ValueError, '来源'):
            HOST['render_host'](self.job, '4s', SOURCE+'# Copyright')
        self.assertFalse((self.job/'receipt.json').exists())

    def test_dimensions(self):
        self.assertEqual(HOST['dimensions']('横版十一秒'), (1280, 720, 11))
        self.assertEqual(HOST['dimensions']('3-second portrait'), (720, 1280, 3))
        self.assertEqual(HOST['dimensions']('landscape 8 seconds'), (1280, 720, 8))
        with self.assertRaises(ValueError):
            HOST['dimensions']('15秒')

    def test_command_uses_kav_contract_and_hash(self):
        # The child is a local protocol fixture. No model is installed or contacted.
        child = ('import sys,json; req=json.load(sys.stdin); '
                 'assert req["output_format"]=="kav"; '
                 f'print(json.dumps({{"source":{SOURCE!r}}}))')
        env = dict(REX_VIDEO_DIRECTOR='command',
                   REX_VIDEO_DIRECTOR_COMMAND=json.dumps([sys.executable, '-IB', '-c', child]),
                   KA_MODEL_LOCK=str(self.root/'absent'/'lock'))
        with patch.dict(os.environ, env, clear=True):
            code = FORGE['ask']['write_code'](self.job, '4s')+'\n'
        self.assertEqual(code, SOURCE)
        rights = FORGE['audit'](self.job, code)
        self.assertEqual(rights['provider'], 'command')
        self.assertNotIn('model', rights)
        (self.job/'output.txt').write_text(SOURCE+'\n')
        with self.assertRaisesRegex(ValueError, '摘要'):
            FORGE['audit'](self.job, code)

    def test_glimmer_requires_model_identity(self):
        (self.root/'output.txt').write_text(SOURCE)
        meta = dict(sha256=FORGE['sha'](SOURCE), model='other')
        (self.root/'elapsed.json').write_text(json.dumps(meta))
        with self.assertRaisesRegex(ValueError, '实际模型'):
            FORGE['audit'](self.root, SOURCE)
        meta.update(model='Muse-Glimmer-1.5-30B-Uncensored-oQ6e')
        (self.root/'elapsed.json').write_text(json.dumps(meta))
        self.assertEqual(FORGE['audit'](self.root, SOURCE)['provider'], 'glimmer')

    @unittest.skipUnless(sys.platform=='darwin' and Path('/usr/bin/sandbox-exec').is_file(),
                         'requires macOS sandbox-exec')
    def test_host_sandbox_real_sampling(self):
        sample = runpy.run_path(str(ROOT/'forge/isolate.py'))['sample']
        frames = sample(SOURCE, [0, .5, 1], 16/9)
        self.assertEqual([f[0][1] for f in frames], [20, 50, 80])
        with self.assertRaises(ValueError):
            sample('import os\n'+SOURCE, [0], 1)


if __name__ == '__main__':
    unittest.main()
