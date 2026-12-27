"""Exercise provider gating without rendering, running user commands or loading weights."""
import json
import os
from pathlib import Path
import runpy
import sys
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1] / 'scripts/工具/一行视效'
doctor = runpy.run_path(str(ROOT / 'doctor.py'))['doctor']


def probe(args, **kwargs):
    # Isolate capability dependencies. These are not real codec, GPU or model checks.
    if '-version' in args:
        return (Path(args[0]).name + ' version 7.0').encode()
    if '-filters' in args:
        filters = 'trim atrim fps scale overlay concat atempo apad aresample ebur128 xfade acrossfade'
        return b''.join(b' ... '+f.encode()+b' V\n' for f in filters.split())
    if '-show_streams' in args:
        return b'{"streams":[{"codec_name":"h264","nb_read_frames":"3"},{"codec_name":"aac","nb_read_frames":"2"}]}'
    if '--list-styles' in args:
        return b'mechanical'
    if '-c' in args and 'version' in args[args.index('-c')+1]:
        return b'{"version":[3,11,1],"numpy":true,"scipy":true,"pillow":true}'
    if '-e' in args and 'parseArgs' in args[args.index('-e')+1]:
        return b'{"ok":true,"major":22}'
    if '-e' in args and 'chromium.launch' in args[args.index('-e')+1]:
        return b'{"playwright":true,"chromium":true,"webgl":true}'
    return b'ok'


class DoctorTest(unittest.TestCase):
    def report(self, **env):
        paths = {'PATH':str(Path(sys.executable).parent), 'CHROME_PATH':sys.executable}
        with patch.dict(os.environ, {**paths, **env}, clear=True), \
                patch.dict(doctor.__globals__, _cmd=probe, _file=lambda path: True,
                           _json=lambda p: {}, _binary=lambda name: Path(name) if name else None), \
                patch('subprocess.run', side_effect=AssertionError('Unexpected subprocess')):
            return doctor(ROOT)

    def test_default_uses_host_without_model(self):
        with patch.dict(doctor.__globals__, _weights=lambda path: self.fail('Accessed weights')):
            report = self.report()
        self.assertEqual((report['director'], report['asr']), ('host','off'))
        self.assertTrue(report['ok'])
        for task in ('generate','edit','revise','auto','forge','edit_unlabelled'):
            cap = report['capabilities'][task]
            self.assertTrue(cap['ok'], (task,cap['missing']))
            self.assertFalse(set(cap['required']) & {'glimmer','vision','inference_python','runtime','whisper'})
        self.assertTrue(report['checks']['glimmer']['skipped'])
        self.assertFalse(report['capabilities']['transcribe']['ok'])

    def test_edit_without_browser(self):
        report = self.report(CHROME_PATH='/absent/chrome')
        self.assertTrue(report['capabilities']['edit']['ok'])
        self.assertFalse(report['capabilities']['generate']['ok'])

    def test_local_whisper_is_independent_of_director(self):
        report = self.report(REX_VIDEO_ASR='whisper')
        self.assertEqual(report['director'], 'host')
        self.assertIn('whisper', report['capabilities']['asr']['missing'])
        self.assertTrue(report['capabilities']['generate']['ok'])
        self.assertTrue(report['capabilities']['edit']['ok'])

    def test_minimal_replay_does_not_require_subtitle_or_vision_libs(self):
        real_probe = probe
        def no_pillow(args, **kw):
            return real_probe(args, **kw).replace(b'"pillow":true', b'"pillow":false')
        with patch(__name__ + '.probe', no_pillow):
            report = self.report()
        caps = report['capabilities']
        self.assertTrue(caps['render_replay']['ok'])
        self.assertTrue(caps['generate']['ok'])
        for task in ('captions','frame_boards','edit_unlabelled','forge'):
            self.assertIn('pillow', caps[task]['missing'])


    def test_optional_glimmer_missing(self):
        report = self.report(REX_VIDEO_DIRECTOR='glimmer')
        self.assertFalse(report['ok'])
        self.assertIn('glimmer', report['capabilities']['director']['missing'])
        self.assertTrue(report['capabilities']['render_replay']['ok'])

    def test_user_commands_never_executed_or_echoed(self):
        argv = json.dumps([sys.executable, '-c', 'raise ValueError("secret-string")'])
        report = self.report(REX_VIDEO_DIRECTOR='command', REX_VIDEO_DIRECTOR_COMMAND=argv,
                             REX_VIDEO_ASR='command', REX_VIDEO_ASR_COMMAND=argv)
        self.assertTrue(report['capabilities']['generate']['ok'])
        self.assertTrue(report['capabilities']['transcribe']['ok'])
        self.assertNotIn('secret-string', json.dumps(report))

    def test_bad_adapter_configuration_has_no_implicit_fallback(self):
        for argv in ('[]','{}','not-json','["/absent/executable"]'):
            with self.subTest(argv=argv):
                report = self.report(REX_VIDEO_DIRECTOR='command', REX_VIDEO_DIRECTOR_COMMAND=argv)
                self.assertFalse(report['ok'])
                self.assertEqual(report['capabilities']['director']['missing'], ['director_command'])
                report = self.report(REX_VIDEO_ASR='command', REX_VIDEO_ASR_COMMAND=argv)
                self.assertTrue(report['ok'])
                self.assertFalse(report['capabilities']['asr']['ok'])
        self.assertFalse(self.report(REX_VIDEO_DIRECTOR='unknown')['ok'])


if __name__ == '__main__':
    unittest.main()
