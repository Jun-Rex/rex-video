"""Run tiny local director stubs. No model, browser, network or media required."""
import hashlib
import json
import os
from pathlib import Path
import runpy
import sys
import tempfile
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]/'scripts/工具/一行视效'
DIRECTOR = runpy.run_path(str(ROOT/'director/command.py'))


class CommandDirectorTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.job = Path(tmp.name)/'模型 目录'
        patcher = patch.dict(os.environ, {'REX_VIDEO_DIRECTOR': 'command',
                                         'REX_VIDEO_DIRECTOR_TIMEOUT': '5'})
        patcher.start()
        self.addCleanup(patcher.stop)

    def stub(self, code):
        argv = [sys.executable, '-IB', '-c', code]
        os.environ['REX_VIDEO_DIRECTOR_COMMAND'] = json.dumps(argv)

    def prepare(self, prompt, board=None):
        ka = runpy.run_path(str(ROOT/'director_main.py'))
        self.generate = ka['generate']
        ka['prep'](self.job, prompt, '镜头选择')
        if board:
            path = self.job/'request.json'
            req = json.loads(path.read_text())
            req['boards'] = [board]
            req['messages'][1]['content'] = [{'type':'text','text':prompt}, {'type':'image'}]
            path.write_text(json.dumps(req))

    def test_director_request_and_original_picture_order(self):
        prompt = '不要执行 $(exit 1)\n"原句"'
        self.prepare(prompt, 'board-01.png')
        board = self.job.parent/'boards/board-01.png'
        board.parent.mkdir()
        board.write_bytes(b'fixture')
        self.stub('import json,sys; print(json.dumps(json.load(sys.stdin)))')
        result = self.generate(self.job, None)
        data = json.loads(result)
        self.assertEqual(data, {'system': '镜头选择', 'prompt':prompt, 'images':[str(board.resolve())],
                               'protocol':'rex-video.director/1', 'max_tokens':1400, 'output_format':'json'})
        self.assertEqual((self.job/'output.txt').read_text(), result)
        self.assertFalse((self.job/'weights.json').exists())
        self.assertFalse((self.job/'response.json').exists())
        trace = json.loads((self.job/'vision.json').read_text())
        self.assertEqual(trace['inputs'][0]['sha256'], hashlib.sha256(b'fixture').hexdigest())
        record = json.loads((self.job/'provider.json').read_text())
        self.assertEqual(record['provider'], 'command')
        self.assertIsNone(record['model'])
        self.assertTrue(record['ok'])
        self.assertNotIn('import json,sys', str(record))
        with self.assertRaises(FileExistsError):
            DIRECTOR['generate'](self.job, None)

    def test_forge_returns_source_and_separate_provenance(self):
        self.stub('import json,sys; r=json.load(sys.stdin); assert r["output_format"]=="kav" and r["max_tokens"]==1800; print(json.dumps({"source":"x = t"}))')
        result = DIRECTOR['ask'](self.job, '画线', '编写', limit=1800, output_format='kav')
        self.assertEqual(result, 'x = t')
        record = json.loads((self.job/'elapsed.json').read_text())
        self.assertEqual(record['provider'], 'command')
        self.assertEqual(record['sha256'], hashlib.sha256(result.encode()).hexdigest())
        self.assertEqual((self.job/'output.txt').read_bytes(), result.encode())

    def test_refuse_board_outside_job(self):
        self.prepare('题目', '../other.png')
        self.stub('raise AssertionError()')
        with self.assertRaisesRegex(ValueError, '抽帧'):
            DIRECTOR['generate'](self.job, None)

    def test_invalid_json_and_invalid_forge(self):
        for i, raw in enumerate(['[]', '{"n":1,"n":2}', '{"n":NaN}', '{"n":1e999}',
                                 '{}\nexplanation', '{}{}', 'not json']):
            with self.subTest(raw=raw):
                self.stub(f'print({raw!r})')
                folder = self.job/str(i)
                with self.assertRaisesRegex(ValueError, 'JSON'):
                    DIRECTOR['ask'](folder, 'p', 's')
                self.assertFalse((folder/'output.txt').exists())
                self.assertFalse(json.loads((folder/'provider.json').read_text())['ok'])
        self.stub("print('{}')")
        with self.assertRaisesRegex(ValueError,'source'):
            DIRECTOR['ask'](self.job/'forge', 'p', 's', output_format='kav')

    def test_missing_or_invalid_config(self):
        for i, config in enumerate(['', '[]', '["./untrusted"]', '"shell string"', '[42]']):
            with self.subTest(config=config):
                os.environ['REX_VIDEO_DIRECTOR_COMMAND'] = config
                with self.assertRaises(ValueError):
                    DIRECTOR['ask'](self.job/str(i), 'p', 's')

    def test_missing_executable(self):
        os.environ['REX_VIDEO_DIRECTOR_COMMAND'] = json.dumps([str(self.job.parent/'missing')])
        with self.assertRaisesRegex(ValueError, '无法启动'):
            DIRECTOR['ask'](self.job, 'p', 's')
        self.assertFalse((self.job/'output.txt').exists())

    def test_forge_writer_and_origin_audit(self):
        self.stub('import json,sys; r=json.load(sys.stdin); assert r["output_format"]=="kav"; print(json.dumps({"source":"x = t"}))')
        forge = runpy.run_path(str(ROOT/'creative/forge_run.py'))
        code = forge['ask']['write_code'](self.job, '测试')+'\n'
        self.assertEqual(forge['audit'](self.job, code)['provider'], 'command')

    def test_timeout_and_exit_status(self):
        os.environ['REX_VIDEO_DIRECTOR_TIMEOUT'] = '0.1'
        self.stub('import time; time.sleep(10)')
        with self.assertRaisesRegex(RuntimeError,'0.1'):
            DIRECTOR['ask'](self.job/'timeout','p','s')
        os.environ['REX_VIDEO_DIRECTOR_TIMEOUT'] = '5'
        self.stub('import sys; print("sensitive", file=sys.stderr); sys.exit(14)')
        with self.assertRaisesRegex(RuntimeError, '退出码 14'):
            DIRECTOR['ask'](self.job/'status','p','s')
        self.assertNotIn('sensitive', (self.job/'status/provider.json').read_text())


if __name__ == '__main__':
    unittest.main()
