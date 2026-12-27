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
