"""Impulse, pause and silence checks. All fixtures are generated locally."""
import array
import json
import math
from pathlib import Path
import random
import shutil
import subprocess
import sys
import tempfile
import unittest
import wave

BASE = Path(__file__).resolve().parents[1] / 'scripts'
BEATS = BASE / 'studio/beats.py'
EDITOR = BASE / '工具/一行视效/edit/rhythm/detect.py'
RATE = 44100


@unittest.skipUnless(shutil.which('ffmpeg'), 'requires FFmpeg')
class StudioBeats(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.python = next((exe for exe in dict.fromkeys((sys.executable, shutil.which('python3')))
                           if exe and subprocess.run([exe, '-EBP', '-c', 'import numpy'],
                                                     stderr=subprocess.DEVNULL).returncode == 0), None)
        if not cls.python:
            raise unittest.SkipTest('requires NumPy in the audio interpreter')

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / '测试 音轨.wav'
        self.out = self.path.with_suffix('.json')

    def save(self, samples):
        pcm = array.array('h', samples)
        if sys.byteorder != 'little':
            pcm.byteswap()
        with wave.open(str(self.path), 'wb') as f:
            f.setparams((1, 2, RATE, len(samples), 'NONE', 'uncompressed'))
            f.writeframes(pcm.tobytes())

    def taps(self, events, seconds=4):
        samples = [0] * (RATE*seconds)
        for at, gain, seed in events:
            rng = random.Random(seed)
            start = round(RATE*at)
            for k in range(min(RATE//24, len(samples)-start)):
                samples[start+k] = int(gain*rng.uniform(-22000, 22000)*math.exp(-135*k/RATE))
        self.save(samples)

    def run_cli(self, duration=4, fps=60, ok=True):
        proc = subprocess.run([self.python, '-EBP', BEATS, self.path, str(duration), str(fps), self.out],
                              capture_output=True, text=True, timeout=20)
        if ok:
            self.assertEqual(proc.returncode, 0, proc.stderr)
            return json.loads(self.out.read_text())
        self.assertNotEqual(proc.returncode, 0)

    def test_double_taps_keep_original_edit_track(self):
        events = [(i+.32+dt, 1, i) for i in range(4) for dt in (0, .15)]
        self.taps(events)
        result = self.run_cli()
        old = json.loads(subprocess.check_output([self.python, '-EBP', EDITOR, self.path, '4']))
        self.assertEqual(old['anchors'], [{k:v for k,v in a.items() if k!='frame'} for a in result['cuts']])
        self.assertEqual(len(result['cuts']), 4)
        self.assertEqual(len(result['cues']), len(events))
        for cue, (at, _, _) in zip(result['cues'], events):
            self.assertAlmostEqual(cue['t'], at, delta=.005)
            self.assertAlmostEqual(cue['frame'], at*60, delta=1)
            self.assertTrue(0 < cue['weight'] <= 1)
        self.assertFalse(result['echoes'])
        self.assertIsNone(result['tempo'])

    def test_weaker_identical_echo(self):
        self.taps([(i+.23+dt, gain, i) for i in range(4) for dt,gain in ((0, 1), (.15, .36))])
        result = self.run_cli()
        self.assertEqual(len(result['cues']), 4)
        self.assertEqual(len(result['echoes']), 4)
        for item in result['echoes']:
            self.assertAlmostEqual(item['t']-item['parent_t'], .15, delta=.005)

    def test_quiet_distinct_followup_is_preserved(self):
        self.taps([(i+.25+dt, gain, i+offset) for i in range(4)
                   for dt,gain,offset in ((0, 1, 0), (.132, .38, 23))])
        cues = self.run_cli()['cues']
        self.assertEqual(len(cues), 8)
        self.assertLess(sum(c['weight'] for c in cues[1::2]), sum(c['weight'] for c in cues[::2]))

    def test_clock_and_crop(self):
        self.taps([(i/2+.2, 1, i) for i in range(8)])
        result = self.run_cli(3, 24)
        self.assertEqual(len(result['cues']), 6)
        self.assertAlmostEqual(result['tempo']['bpm'], 120, delta=.25)
        self.assertTrue(all(c['frame'] < 72 and c['t'] < 3 for c in result['cues']))
        self.assertEqual(result['analyzed_s'], 3)

    def test_silence(self):
        self.taps([])
        result = self.run_cli()
        self.assertEqual(result['silences'], [{'start': 0., 'end': 4.}])
        for field in ('cuts', 'cues', 'pauses', 'echoes'):
            self.assertFalse(result[field])
        self.assertIsNone(result['tempo'])

    def test_sustained_pause(self):
        rng = random.Random(9)
        self.save([rng.randrange(-9000, 9000) if i < RATE or i >= RATE*2 else 0
                   for i in range(RATE*3)])
        result = self.run_cli()
        self.assertEqual(len(result['pauses']), 1)
        self.assertTrue(1 < result['pauses'][0]['t'] < 2)
        self.assertFalse([a for a in result['cues'] if 1.05 < a['t'] < 1.95])

    def test_reject_invalid_times_and_reuse(self):
        self.taps([])
        for sec, fps in [('nan', 24), (0, 24), (4, -3), (4, 'inf')]:
            self.run_cli(sec, fps, ok=False)
        self.assertFalse(self.out.exists())
        self.out.write_text('keep')
        self.run_cli(ok=False)
        self.assertEqual(self.out.read_text(), 'keep')
