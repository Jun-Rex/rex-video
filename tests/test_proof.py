"""Multi-size previews keep the original decision and use common frame numbers."""
from pathlib import Path
import os
import runpy
import shutil
import tempfile
import unittest
import wave

ROOT=Path(__file__).resolve().parents[1]
PROOF=runpy.run_path(str(ROOT/'scripts/studio/proof.py'))
DRIVER=PROOF['DRIVER']
RUN=runpy.run_path(str(ROOT/'scripts/工具/一行视效/agent_cli.py'))['run']
SOURCE="""function render({g,width,height,frame}) {
  g.fillStyle='#eb935b'
  g.beginPath()
  g.arc(width/2,height/2,5+frame,0,2*Math.PI)
  g.fill()
}"""
SCENE=dict(kind='canvas', source=SOURCE, seconds=.5)


class TestProof(unittest.TestCase):
    def test_dimensions(self):
        self.assertEqual(PROOF['dimensions'](' 1280x720,720X960, 540 × 960 '),
                         [(1280,720),(720,960),(540,960)])
        for text in ('14x14', 'abc,720x1200', '120x140, 120x140', '1x2,'):
            with self.subTest(text=text), self.assertRaises(ValueError):
                PROOF['dimensions'](text)

    def test_matching_frames(self):
        choose=PROOF['choose_rows']
        self.assertEqual(choose({0},[SCENE],2),[0])
        rows=choose(set(range(18)),[SCENE]*3,12)
        self.assertTrue({2,8,14}.issubset(rows))
        self.assertEqual(sorted(set(rows)),rows)
        self.assertEqual(len(rows),6)

    def test_reject_unselected_variants_and_source_tampering(self):
        with tempfile.TemporaryDirectory() as temp:
            job=Path(temp).resolve()/'job'
            job.mkdir()
            project=job/'project.json'
            DRIVER['save'](project,dict(variants=[dict(id='a',scenes=[SCENE]),dict(id='b',scenes=[SCENE])]))
            DRIVER['save'](job/'rex-video.json',dict(mode='studio',ok=True,job=str(job),
                state='awaiting_selection',project_sha256=DRIVER['digest'](project)))
            for error in ('select','原作业'):
                with self.assertRaisesRegex(ValueError,error):
                    PROOF['proof'](job,'128x72,72x128',job.parent/'out')
                project.write_text('{}')
            self.assertFalse((job.parent/'out').exists())

    @unittest.skipUnless(os.getenv('BRUSH') and shutil.which('ffmpeg'),'set BRUSH for browser tests')
    def test_real_sizes_and_bound_audio(self):
        with tempfile.TemporaryDirectory() as temp:
            base=Path(temp).resolve()
            job=base/'job'
            wav=base/'silent.wav'
            with wave.open(str(wav),'wb') as track:
                track.setparams((1,2,48000,0,'NONE',''))
                track.writeframes(bytes(2*48000))
            result=RUN(dict(mode='studio',prompt='测试圆形',out=str(job),audio=str(wav),
                            decision=dict(width=192,height=108,fps=12,preview=True,audit_frames=[3],
                                          brand={'name':'Pine Studio'},scenes=[SCENE,SCENE])))
            self.assertTrue(result['ok'],result.get('error'))
            before={p:DRIVER['digest'](p) for p in job.rglob('*') if p.is_file()}
            with self.assertRaisesRegex(ValueError,'原作业外'):
                PROOF['proof'](job,'192x108,108x192',job/'proof')
            proof=PROOF['proof'](job,'192x108,108x192',base/'proof')
            self.assertEqual(proof['state'],'review')
            self.assertEqual(before,{p:DRIVER['digest'](p) for p in job.rglob('*') if p.is_file()})
            self.assertTrue(Path(proof['board']).read_bytes().startswith(b'\xff\xd8'))
            self.assertEqual(proof,DRIVER['read'](base/'proof/proof.json'))
            self.assertEqual(set(proof['sizes']),{'192x108','108x192'})
            for sub in proof['sizes'].values():
                self.assertTrue(Path(sub['board']).is_file())
                subjob=Path(sub['job'])
                receipt=DRIVER['read'](subjob/'rex-video.json')
                self.assertEqual(receipt['audio_sha256'],result['audio_sha256'])
                subplan=DRIVER['read'](subjob/'project.json')
                self.assertEqual(subplan['scenes'],[SCENE,SCENE])
                self.assertEqual(subplan['audit_frames'],[3])
                self.assertEqual(subplan['brand']['name'],'Pine Studio')
            wav.write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError,'WAV'):
                PROOF['proof'](job,'192x108,108x192',base/'new')
