"""Contract tests. No runtime download, browser or external model needed."""
from hashlib import sha256
import json
from pathlib import Path
import re
import runpy
import unittest

ROOT = Path(__file__).resolve().parents[1] / "scripts/studio/community"
MODULE = runpy.run_path(str(ROOT / "__init__.py"))
catalog = MODULE["catalog"]
build = MODULE["build"]


class Community(unittest.TestCase):
    def test_scene_sources(self):
        templates = (ROOT / "shots.tsx.in").read_text(encoding='utf-8')
        names = re.findall(r"^// @shot (\S+)", templates, flags=re.M)
        self.assertCountEqual(names, list(catalog()))
        sources = set()
        for key, info in catalog().items():
            asset = build(key, info["example"])
            self.assertEqual(asset['kind'], 'jsx')
            src = asset["source"]
            self.assertIn("Copyright (c) 2026 Bingo and Vibe Motion contributors", src)
            self.assertEqual(src.count("export default function Scene("), 1)
            self.assertEqual(re.findall(r"from '(.*?)'",src), ['react', 'remotion'])
            self.assertNotRegex(src, r"fetch\(|https?://|dangerouslySetInnerHTML|require\(")
            sources.add(sha256(src.encode()).digest())
            json.dumps(asset, allow_nan=False)
        self.assertEqual(len(sources),len(names))

    def test_example_isolation_and_untrusted_text(self):
        name='code-review'
        data=catalog()[name]['example']
        first=build(name,data)
        data['after'][0]='</script><script>alert("data")</script>'
        second=build(name,data)
        self.assertEqual(first['source'],second['source'])
        self.assertNotEqual(first['props']['after'],second['props']['after'])
        self.assertEqual(first,build(name,catalog()[name]['example']))

    def test_boundaries(self):
        for name, field, invalid in [
            ('lower-third','transparent',1), ('lower-third','accent','url(file:///tmp/image)'),
            ('tutorial-spotlight','target',0), ('tutorial-spotlight','target',4),
            ('metric-recap','metrics',[dict(label='x',value=float('inf'),suffix='')]),
            ('dialogue','messages',[]), ('story-timeline','steps',[None]),
            ('code-review','before','print()'), ('caption-focus','marks',[0,.2]),
            ('caption-focus','marks',[.1,.1,.2]), ('caption-focus','marks',[0,True,.2]),
            ('brand-card','__proto__',{})]:
            data=catalog()[name]['example']
            data[field]=invalid
            with self.subTest(name=name,field=field),self.assertRaises(ValueError):
                build(name,data)
        with self.assertRaises(ValueError):
            build('../private',{})
        with self.assertRaises(ValueError):
            build('story-timeline',{})

    def test_timing(self):
        d=build('caption-focus',dict(words=['画面','切换'],marks=[.4,1.5],transparent=True))
        self.assertEqual(d['props']['marks'],[.4,1.5])
        self.assertTrue(d['props']['transparent'])

    def test_brand_controls_are_isolated(self):
        for key, shot in catalog().items():
            with self.subTest(key=key):
                local = build(key,dict(shot['example'],accent='#e58f62'))
                auto = build(key,shot['example'])
                self.assertEqual(local['source'],auto['source'])
                self.assertNotIn('accent',auto['props'])
                self.assertEqual(local['props']['accent'],'#e58f62')
                self.assertIn('ctx.brand',auto['source'])

    def test_actual_brand_colors_fonts_and_long_titles(self):
        import os
        import shutil
        import subprocess
        import tempfile
        from unittest.mock import patch

        if not shutil.which('node') or not shutil.which('ffmpeg'):
            self.skipTest('Needs Node.js and FFmpeg')
        with patch.dict(os.environ):
            runpy.run_path(str(ROOT.parents[1]/'rex_video.py'))['config']()
            env = os.environ.copy()
        roots = [Path(env[k]) for k in ('REX_VIDEO_STUDIO_MODULES','REX_VIDEO_REMOTION_MODULES',
                                         'KA_REMOTION_MODULES') if env.get(k)]
        if env.get('BRUSH'):
            roots.append(Path(env['BRUSH'])/'node_modules')
        if not any((p/'@remotion/player').is_dir() for p in roots) or not (
                env.get('CHROME_PATH') or env.get('PLAYWRIGHT_BROWSERS_PATH')):
            self.skipTest('Needs the optional local JSX runtime and browser')
        colors = dict(background='#28180e',foreground='#ffeacc',muted='#d9c6bb',
                      primary='#663320',secondary='#916438',accent='#f4a630')
        long = '从雨季幼苗到指尖的一杯咖啡'*6
        with tempfile.TemporaryDirectory() as tmp:
            def render(label, heading, override=None):
                folder = Path(tmp)/label
                folder.mkdir()
                props = dict(name='Espresso',role=long,transparent=False)
                if override:
                    props['accent']=override
                scene = build('lower-third',props)
                scene.update(brand=dict(colors=colors,fonts=dict(heading=heading,body='sans-serif')),
                             seconds=3,fps=24,width=384,height=640,frames=[0,47,11,47])
                spec = folder/'source.json'
                spec.write_text(json.dumps(scene),encoding='utf-8')
                subprocess.run(['node',ROOT.parent/'render.mjs',spec,folder],env=env,
                               capture_output=True,check=True,timeout=40)
                flags=json.loads((folder/'layout.json').read_text(encoding='utf-8'))['issues']
                self.assertFalse({i['code'] for i in flags}&{'text_overflow','tiny_text','text_overlap'},flags)
                image=folder/'000047.png'
                return subprocess.check_output(['ffmpeg','-v','error','-nostdin','-i',image,
                                                '-pix_fmt','rgb24','-f','rawvideo','-'])
            original=render('original','serif')
            self.assertEqual(original[:3],bytes.fromhex('28180e'))
            self.assertIn(bytes.fromhex('f4a630')*2,original)
            self.assertNotEqual(original,render('type-change','monospace'))
            local=render('override','serif','#82e0bc')
            self.assertIn(bytes.fromhex('82e0bc')*2,local)
            self.assertNotIn(bytes.fromhex('f4a630')*2,local)
