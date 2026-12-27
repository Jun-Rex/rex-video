"""Host edit and recut inputs, exercised with tiny generated media, no AI or network."""
import hashlib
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
api = runpy.run_path(str(ROOT / 'host_inventory.py'))
prepare, revise = api['prepare'], api['revise']
SRT = '1\n00:00:00,250 --> 00:00:00,750\n第一句\n\n2\n00:00:01,150 --> 00:00:01,900\n第二句\n'


@unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'), 'needs FFmpeg')
class HostInventory(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.root = Path(tmp.name).resolve()
        media = cls.root / '素材'
        media.mkdir()
        cls.src = media / '原片 A.mp4'
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i',
                        'color=black:d=1:r=24:s=160x90', '-f', 'lavfi', '-i',
                        'color=white:d=1:r=24:s=160x90', '-f', 'lavfi', '-i',
                        'sine=f=550:r=48000:d=2', '-filter_complex',
                        '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-map', '2:a',
                        '-c:v', 'mpeg4', '-c:a', 'aac', cls.src], check=True)
        cls.src.with_suffix('.srt').write_text(SRT, encoding='utf-8')
        cls.compile_edit = staticmethod(runpy.run_path(str(ROOT / 'edit/assemble.py'))['compile_edit'])

    def stage(self):
        return Path(tempfile.mkdtemp(dir=self.root))

    def test_split_and_render_manifest_use_absolute_source_clock(self):
        stage = self.stage()
        frames = subprocess.run([sys.executable, '-EBP', '-c', 'from PIL import Image'],
                                stderr=subprocess.DEVNULL).returncode == 0
        result = prepare({'media': self.src, 'split_scenes': True}, stage, frames=frames)
        clip, = result['clips']
        self.assertEqual(clip['id'], 'master')
        self.assertEqual(clip['duration'], 2)
        self.assertEqual([(s['start'], s['end']) for s in clip['scenes']], [(0, 1), (1, 2)])
        if frames:
            board, = result['boards']
            self.assertTrue(Path(board['path']).is_file())
            self.assertEqual([row['id'] for row in board['rows']], ['master', 'master'])
            self.assertGreaterEqual(board['rows'][1]['seconds'][0], 1)
        self.assertNotIn('path', clip)
        source = json.loads(Path(result['media']).read_text())
        _, _, cues = self.compile_edit({'source_captions': True,
                                        'shots': [dict(id='master', start=1, end=2)]}, source, stage)
        self.assertEqual([c['text'] for c in cues], ['第二句'])

    def test_directory_hash_ids_match_engine(self):
        request = dict(media=self.src.parent)
        result = prepare(request, self.stage(), frames=False)
        clip, = result['clips']
        self.assertEqual(clip['id'], 'v' + hashlib.sha256(self.src.read_bytes()).hexdigest()[:16])
        self.assertEqual(clip['subtitles'][0]['text'], '第一句')
        self.assertNotIn('events', clip)
        with self.assertRaises(ValueError):
            prepare(dict(request, split_scenes=True), self.stage(), frames=False)
        with self.assertRaises(ValueError):
            prepare(dict(media=result['media']), self.stage(), frames=False)

    def test_talk_with_sidecar_or_explicit_transcription(self):
        with patch.dict(os.environ, REX_VIDEO_ASR='off'):
            result = prepare(dict(media=self.src, talk=True), self.stage(), frames=False)
            self.assertTrue(result['source_captions'])
            self.assertNotIn('transcript', result)
        # A deterministic command adapter, not speech recognition.
        code = "from pathlib import Path;import sys;Path(sys.argv[-1]).write_text(sys.argv[1],encoding='utf-8')"
        argv = json.dumps([sys.executable, '-IB', '-c', code, SRT.replace('第一句', '草稿')])
        with patch.dict(os.environ, REX_VIDEO_ASR='command', REX_VIDEO_ASR_COMMAND=argv):
            result = prepare(dict(media=self.src, transcribe=True), self.stage(), frames=False)
        self.assertEqual(result['clips'][0]['subtitles'][0]['text'], '草稿')
        self.assertTrue(result['review'])
        request = dict(media=self.src, reuse_transcript=result['transcript'])
        with patch.dict(os.environ, REX_VIDEO_ASR='off'):
            second = prepare(request, self.stage(), frames=False)
            self.assertEqual(second['clips'], result['clips'])
            (Path(result['transcript']) / 'transcript.srt').write_text('changed')
            with self.assertRaisesRegex(ValueError, '转写已变'):
                prepare(request, self.stage(), frames=False)

    def test_revision_preserves_media_and_limits_the_edit(self):
        base = self.stage()
        (base / 'rex-video.json').write_text('{"ok":true}')
        folder = base / 'run/render/result'
        folder.mkdir(parents=True)
        source = {'clips': [dict(id='master', path=str(self.src), duration=2)]}
        original = {'shots': [dict(id='master', start=1, end=2, caption='', en='')]}
        edit, _, _ = self.compile_edit(original, source, folder)
        (folder / 'edit.json').write_text(json.dumps(edit))
        (folder / 'sources.json').write_text(json.dumps(source))
        request = dict(previous=base, prompt='加字幕「第二句」')
        result = prepare(request, self.stage(), frames=False)
        self.assertEqual(result['plan']['shots'], original['shots'])
        plan, media = revise(dict(request, decision={'changes': [dict(shot=1, caption='第二句', en='')]}))
        self.assertEqual(plan['shots'], [dict(id='master', start=1, end=2, caption='第二句', en='')])
        self.assertEqual(str(media), result['media'])
        with self.assertRaises(ValueError):
            revise(dict(request, decision={'changes': [dict(shot=1, path='/tmp/foo')]}))


if __name__ == '__main__':
    unittest.main()
