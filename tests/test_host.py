"""The default tools work without an extra model, project config or personal media."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]
CLI=ROOT/'scripts/rex_video.py'


class Skill(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder=Path(temp.name)
        self.env={'PATH':os.environ['PATH'],'HOME':temp.name,'REX_VIDEO_MODEL_LOCK':'/nonexistent/lock'}

    def call(self,*args,payload=None,error=False):
        p=subprocess.run([sys.executable,'-IB',CLI,*args],cwd=self.folder,env=self.env,
                         input=json.dumps(payload) if payload is not None else None,
                         text=True,capture_output=True,timeout=25)
        self.assertEqual(p.returncode!=0,error,p.stderr+p.stdout[:400])
        return json.loads(p.stdout)

    def test_default(self):
        (self.folder/'config.json').write_text('{"director":"glimmer"}')
        info=self.call('config')
        self.assertEqual((info['director'],info['asr'],info['loaded']),('host','off',False))
        state=self.call('run','七秒折纸船','--out','job')
        self.assertEqual(state['state'],'awaiting_decision')
        self.assertEqual(self.call('result','job'),state)
        self.assertFalse((self.folder/'job/run').exists())
        self.assertIn('origami',state['brief']['routes'])

    def test_independent_settings(self):
        cfg=self.folder/'my settings.json'
        cfg.write_text(json.dumps({'director':'command','asr':'whisper','director_command':['never-run-this']}))
        self.env.update(REX_VIDEO_CONFIG=str(cfg),REX_VIDEO_DIRECTOR='host')
        info=self.call('config')
        self.assertEqual((info['director'],info['asr']),('host','whisper'))
        self.assertNotIn('never-run-this',str(info))
        self.assertEqual(self.call('run','五秒标题','--out','title')['director'],'host')
        self.env['REX_VIDEO_CONFIG']='./untrusted.json'
        self.call('config',error=True)

    def test_rejected_decisions_can_be_corrected(self):
        self.call('run','萤火开花','--out','job')
        plan=dict(width=1920,height=1080,scenes=[dict(route='flower',seconds=7,prompt='萤火虫')])
        err=self.call('submit','job','--json-stdin',payload=plan,error=True)
        self.assertIn('9',err['error'])
        err=self.call('submit','job','--json-stdin',payload=dict(plan,texture='other.jpg'),error=True)
        self.assertIn('字段',err['error'])
        self.assertEqual(self.call('result','job')['state'],'awaiting_decision')
        self.assertFalse((self.folder/'job/run').exists())

    def test_no_settings_in_input(self):
        for override in ({'director':'command'}, {'director_command':['other']},{'asr_command':['other']}):
            self.call('run','--json-stdin',payload=dict(prompt='开场',out='job',**override),error=True)
        self.assertFalse((self.folder/'job').exists())

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'),'requires FFmpeg')
    def test_changed_media_and_failing_asr(self):
        media=self.folder/'film.mp4'
        subprocess.run(['ffmpeg','-nostdin','-v','error','-f','lavfi','-i','color=s=160x90:r=24:d=2',
                        '-f','lavfi','-i','sine=duration=2','-c:v','libx264','-c:a','aac',media],check=True)
        self.call('run','取第一秒','--media',media,'--out','job')
        self.env.update(REX_VIDEO_ASR='command',REX_VIDEO_ASR_COMMAND=json.dumps([sys.executable,'-c','raise SystemExit(1)']))
        failed=self.call('run','转写','--media',media,'--transcribe','--out','asr',error=True)
        self.assertEqual(failed['state'],'failed')
        self.assertEqual(self.call('result','asr',error=True)['state'],'failed')
        media.write_bytes(b'changed')
        response=self.call('submit','job','--json-stdin',payload={'width':1920,'height':1080,
                 'shots':[dict(id='master',start=0,end=1)]},error=True)
        self.assertIn('变化',response['error'])
