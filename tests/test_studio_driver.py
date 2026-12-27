"""End-to-end contracts of the public CLI, no extra model or network."""
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest
import wave

ROOT=Path(__file__).resolve().parents[1]
TOOLS=runpy.run_path(str(ROOT/'scripts/studio/driver.py'))
SCENE=dict(kind='canvas',seconds=.5,source="""function render({frame,g,spring,pulse}){
 g.fillStyle='#ff6527';g.fillRect(40+frame*2,10,20+spring(frame/12)*5+pulse,30)
}""")
ALT=dict(kind='svg',seconds=.5,source='<svg xmlns="http://www.w3.org/2000/svg"><circle cx="60" cy="42" r="29" fill="#ffc066"/></svg>')
BASE=dict(width=192,height=108,fps=12)
def request(**kw):
    return dict(mode='studio',prompt='看两种方向，检查标题',director='host',**kw)


class DriverTest(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.dir=Path(temp.name)
        self.env=dict(os.environ)
        self.env.update(REX_VIDEO_DIRECTOR='host',REX_VIDEO_ASR='off')

    def cli(self,*args,data=None,fail=False):
        p=subprocess.run([sys.executable,'-IB',ROOT/'scripts/rex_video.py',*args],cwd=self.dir,
                         text=True,env=self.env,capture_output=True,timeout=100,
                         input=json.dumps(data) if data is not None else None)
        self.assertEqual(p.returncode!=0,fail,p.stderr+p.stdout[:550])
        return json.loads(p.stdout)

    def test_parameters(self):
        raw=dict(BASE,scenes=[SCENE])
        for change in [dict(fps=61),dict(format='shell'),dict(scenes=[]),dict(height=93),
                       dict(variants=[{}]),dict(scenes=[dict(SCENE,path='/x')]),dict(width=True),
                       dict(scenes=[dict(SCENE,source=None)]),dict(background='x'),dict(preview='yes'),
                       dict(scenes=[dict(SCENE,seconds=.01)])]:
            with self.subTest(change=change),self.assertRaises(ValueError):
                TOOLS['normalize']({**raw,**change})
        self.assertEqual(TOOLS['offsets']([dict(seconds=.31)]*50,24)[-1],372)
        old=TOOLS['normalize'](dict(BASE,scenes=[SCENE]))
        newer=TOOLS['select'](old,dict(patches=[dict(scene=0,props={'x':3})],append=[ALT]))
        self.assertEqual(len(newer['scenes']),2)
        self.assertNotIn('props',old['scenes'][0])
        with self.assertRaises(ValueError):
            TOOLS['select'](old,dict(select='none'))

    def test_catalog_and_cli(self):
        catalog=self.cli('catalog')
        self.assertEqual(len(catalog['routes']),32)
        self.assertIn('glass-dashboard',catalog['studio']['presets'])
        self.assertIn('dialogue',catalog['studio']['presets'])
        response=self.cli('run','--mode','studio','--json-stdin',data=request(out='draft'))
        self.assertEqual(response['state'],'awaiting_decision')
        self.assertFalse((self.dir/'draft/run').exists())
        self.cli('run','--json-stdin',data=request(out='bad',decision=dict(BASE,scenes=[SCENE],audio='no')),fail=True)
        self.assertEqual(self.cli('result','bad',fail=True)['state'],'failed')

    def test_offline_studio(self):
        if not all(shutil.which(exe) for exe in ('node','ffmpeg','ffprobe')) or not self.env.get('BRUSH'):
            self.skipTest('set BRUSH to run browser tests')
        with wave.open(str(self.dir/'input.wav'),'wb') as f:
            f.setparams((1,2,48000,0,'NONE',''))
            f.writeframes(bytes(2*48000))
        draft=self.cli('run','--mode','studio','听节奏','--audio','input.wav','--out','take')
        self.assertIn('audio_brief',draft)
        choice=dict(BASE,variants=[{'id':'a','scenes':[SCENE]},{'id':'b','scenes':[ALT]}])
        prev=self.cli('submit','take','--json-stdin',data=choice)
        self.assertEqual(prev['state'],'awaiting_selection')
        self.assertNotIn('video',prev)
        self.assertTrue(Path(prev['board']).is_file())
        end=self.cli('run','--json-stdin',data=request(out='picked',previous='take',
                      decision=dict(select='a',format='png',append=[ALT])))
        self.assertEqual(end['selected'],'a')
        self.assertTrue(end['audio'])
        self.assertEqual(end['frame_count'],12)
        self.assertTrue(Path(end['seams']).is_file())
        self.assertEqual(self.cli('result','picked'),end)
        (Path(end['master'])/'000004.png').write_bytes(b'changed')
        self.cli('result','picked',fail=True)
        self.assertEqual(self.cli('result','take'),prev)
        self.cli('submit','take','--json-stdin',data=choice,fail=True)
        (self.dir/'input.wav').write_bytes(b'edited')
        self.cli('run','--json-stdin',data=request(out='stale',previous='take',
                 decision=dict(select='b')),fail=True)
