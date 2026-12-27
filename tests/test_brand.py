"""Integration boundaries shared by the Skill, CLI and offline renderer."""
import base64
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]
TOOLS=runpy.run_path(str(ROOT/'scripts/studio/driver.py'))
BRAND=TOOLS['BRAND']
SCENE=dict(kind='preset',preset='organic-gradient',seconds=2,props=dict(title='TEST',subtitle='Hello'))
TOKENS={'color':{'primary':{'$value':'#D49531'},'accent':{'$value':'{color.primary}'},
                 'background':{'$value':{'colorSpace':'srgb','components':[0.25,0,0]}}},
        'font':{'body':{'$value':['Gill Sans','sans-serif']}}}
LOGO='data:image/png;base64,'+base64.b64encode(bytes.fromhex(
      '89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c020000000b4944415478da6364f80f00010501012718e3660000000049454e44ae426082')).decode()


class Identity(unittest.TestCase):
    def test_inheritance(self):
        root={'name':'A','tokens':TOKENS,'logo':dict(src=LOGO,width=.12)}
        opt={'colors':{'primary':'#FFF001'},'fonts':dict(heading='Serif')}
        local={'logo':{'position':'bottom-left'},'colors':{'primary':'#cd5600'}}
        identity=BRAND['resolved'](root,opt,local)
        self.assertEqual(identity['colors']['primary'],'#cd5600')
        self.assertEqual(identity['colors']['background'],'#400000')
        self.assertEqual(identity['fonts'],dict(heading='Serif',body='Gill Sans, sans-serif'))
        self.assertEqual(identity['logo'],dict(src=LOGO,width=.12,opacity=1,position='bottom-left'))
        self.assertNotIn('logo',BRAND['resolved'](root,{'logo':False}))
        self.assertEqual(BRAND['resolved'](root,opt,False),{})
        self.assertNotIn('colors',root)
        self.assertEqual(BRAND['prepare'](SCENE,identity,'html')['accent'],'#d49531')
        shot=dict(SCENE,props=dict(accent='#00fff1'))
        self.assertEqual(BRAND['prepare'](shot,identity,'html')['colors'][0],'#00fff1')

    def test_bad_data(self):
        for obj in [{'logo':{'src':'https://example.invalid/1.png'}},{'logo':{'src':'file:///etc/passwd'}},
                    {'logo':{'width':1}}, {'logo':{'src':LOGO,'position':'injected'}},
                    {'fonts':{'body':'url(https://example.invalid)'}},
                    {'tokens':{'color':{'primary':{'$value':'{color.primary}'}}}},
                    {'tokens':{'color':{'primary':{'$value':'{color.missing}'}}}},
                    {'tokens':{'color':{'accent':{'$value':{'colorSpace':'srgb','components':[2,1,1]}}}}}]:
            with self.subTest(obj=obj),self.assertRaises(ValueError):
                BRAND['resolved'](obj)

    def test_selection_and_retime(self):
        plan=TOOLS['normalize'](dict(brand={'tokens':TOKENS},fps=24,audit_frames=[0,23,47,48,95],
            variants=[dict(id='a',scenes=[SCENE,dict(SCENE,brand=False)],brand={'name':'A'}),
                      dict(id='b',scenes=[SCENE,SCENE],brand={'name':'B'})]))
        selected=TOOLS['select'](plan,dict(select='a',brand={'colors':{'accent':'#AB6741'}}))
        self.assertEqual(selected['brand']['name'],'A')
        self.assertEqual(selected['brand']['colors']['accent'],'#ab6741')
        self.assertEqual(selected['audit_frames'],plan['audit_frames'])
        self.assertFalse(selected['scenes'][1]['brand'])
        short=TOOLS['select'](selected,dict(patches=[dict(scene=0,seconds=1)]))
        self.assertEqual(short['audit_frames'],[0,11,23,24,71])
        self.assertEqual(TOOLS['select'](short,{'audit_frames':[]})['audit_frames'],[])
        for item in [[96],[-1],[True],['1']]:
            with self.assertRaises(ValueError):
                TOOLS['select'](selected,dict(audit_frames=item))

    def test_brief_without_model(self):
        with tempfile.TemporaryDirectory() as d:
            with open(Path(d)/'tokens.json','w') as f: json.dump(TOKENS,f)
            env=dict(os.environ,XDG_CONFIG_HOME=d)
            env.pop('REX_VIDEO_CONFIG',None)
            p=subprocess.run([sys.executable,'-IB',ROOT/'scripts/rex_video.py','run','松林咖啡',
                              '--brand','tokens.json','--out','test'],cwd=d,env=env,
                              capture_output=True,check=True,text=True)
            r=json.loads(p.stdout)
            self.assertEqual(r['identity']['colors']['accent'],'#d49531')
            self.assertEqual(r['brief']['suggestions'][0]['id'],'food')
            self.assertEqual(r['state'],'awaiting_decision')

    @unittest.skipUnless(os.getenv('BRUSH') and shutil.which('ffmpeg'),'browser dependencies not set')
    def test_feedback_interval_and_extra_frames(self):
        with tempfile.TemporaryDirectory() as d:
            job=Path(d)/'cut'
            html='<div style="position:absolute;left:20px;top:8px;font:18px Arial">Example</div><div id="b" style="position:absolute;left:20px;font:18px Arial">Subtitle</div><script>window.render=({frame})=>document.getElementById("b").style.top=(frame>=7&&frame<=9?10:60)+"px"</script>'
            req={'mode':'studio','out':str(job),'prompt':'layout test','decision':
                {'width':320,'height':160,'fps':24,'audit_frames':[3],
                'scenes':[dict(kind='svg',source='<svg><rect width="60" height="10"/></svg>',seconds=.5),
                          dict(kind='html',source=html,seconds=1)]}}
            p=subprocess.run([sys.executable,'-IB',ROOT/'scripts/rex_video.py','run','--json-stdin'],
                             input=json.dumps(req),text=True,capture_output=True,timeout=60,check=True)
            result=json.loads(p.stdout)
            self.assertEqual(result['state'],'review')
            hits=[(x['frame'],x['end'],x['scene']) for x in result['review'] if x['code']=='text_overlap']
            self.assertEqual(hits,[(19,21,1)])
            frames=json.loads((job/'run/frames.json').read_text())['variants'][0]['frames']
            self.assertTrue({3,19,20,21}<={x['frame'] for x in frames})
