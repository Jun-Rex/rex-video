"""Exercise the optional React/Remotion bridge, including actual frame and sequence contexts."""
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
STUDIO = ROOT/'scripts/studio'
BUILD = """
import {buildJSX} from './react.mjs'
import {readFileSync} from 'node:fs'
for (const text of JSON.parse(readFileSync(0,'utf8'))) {
  try {
    const code = await buildJSX(text)
    console.log(JSON.stringify({ok: code.includes('window.render')}))
  } catch(e) {
    console.log(JSON.stringify({error:e.message}))
  }
}
"""


@unittest.skipUnless(shutil.which('node'), 'Node.js required')
class SceneJSX(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with patch.dict(os.environ):
            runpy.run_path(str(ROOT/'scripts/rex_video.py'))['config']()
            cls.env = os.environ.copy()

    def build(self, sources, env=None):
        proc = subprocess.run(['node', '--input-type=module', '-e', BUILD],
                              input=json.dumps(sources), env=env or self.env,
                              text=True, cwd=STUDIO, capture_output=True, timeout=20)
        self.assertEqual(proc.returncode, 0, proc.stderr[:500])
        results = [json.loads(line) for line in proc.stdout.splitlines()]
        self.assertEqual(len(results), len(sources))
        if env is None and 'REX_VIDEO_REMOTION_MODULES' in results[0].get('error',''):
            self.skipTest('Optional React runtime not configured')
        return results

    def test_optional_dependencies(self):
        result, = self.build(['export default () => null'], {'PATH':os.environ['PATH']})
        self.assertIn('REX_VIDEO_REMOTION_MODULES', result['error'])

    def test_user_source_never_runs_in_node(self):
        result, = self.build(["throw new Error('scene executed in Node'); export default () => <div/>"])
        self.assertTrue(result.get('ok'), result)

    def test_no_path_or_package_loading(self):
        cases = ["import x from 'node:fs'", "import './private.js'", "import 'https://example.invalid'",
                 "export {x} from 'other-package'", "import('other-package')", "require('./other')",
                 "import x = require('./other')"]
        for result in self.build([c+'; export default () => <div/>' for c in cases]):
            self.assertIn('error', result)
        result, = self.build(['const App = () => <div/>'])
        self.assertIn('default', result.get('error',''))

    def test_spotlight_shadow_matches_after_seek(self):
        if not (self.env.get('CHROME_PATH') or self.env.get('PLAYWRIGHT_BROWSERS_PATH')):
            self.skipTest('No browser configured')
        library=runpy.run_path(str(STUDIO/'community/__init__.py'))
        name='tutorial-spotlight'
        spec=library['build'](name,library['SHOTS'][name][1])
        self.build([spec['source']])
        spec.update(width=960,height=540,fps=30,seconds=3,frames=[0,1,30,60,89,0])
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/'scene.json'
            path.write_text(json.dumps(spec))
            p=subprocess.run(['node', STUDIO/'render.mjs',path,temp],env=self.env,
                             text=True,capture_output=True,timeout=40)
            self.assertEqual(p.returncode,0,p.stderr[:500])
            self.assertEqual(json.loads(p.stdout)['frames'],6)
            self.assertEqual(len(list(Path(temp).glob('*.png'))),5)

    def test_thumbnail_frames(self):
        if not (self.env.get('CHROME_PATH') or self.env.get('PLAYWRIGHT_BROWSERS_PATH')):
            self.skipTest('No browser configured')
        if not shutil.which('ffmpeg'):
            self.skipTest('FFmpeg required for pixel checks')
        src = """
import React from 'react'
import {AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig, spring, interpolate} from 'remotion'
const Box = () => {
  const n = useCurrentFrame()
  return <div style={{height:8,width:8,background:n===0?'#00ff00':'#0000ff'}}/>
}
type P = {ink:string,ctx:{frame:number,pulse:number}}
export const Scene = ({ink,ctx}:P) => {
  const frame = useCurrentFrame()
  const {width,height,fps,durationInFrames} = useVideoConfig()
  if(width!==240 || height!==320 || frame!==ctx.frame || fps!==60 || durationInFrames!==60)
    throw Error('Unexpected scene timing')
  const w = interpolate(spring({frame,fps}),[0,1],[0,width])
  return <AbsoluteFill>
    <div style={{height:12,width:w,background:ink}}/>
    <Sequence from={5} durationInFrames={2}><Box/></Sequence>
    {ctx.pulse===1 && <div style={{width:8,height:8,background:ink}}/>}
  </AbsoluteFill>
}"""
        self.build([src])
        spec = dict(kind='jsx',source=src,seconds=1,fps=60,width=240,height=320,
                    frames=[59,5,6,7,0],props={'ink':'#ff0000'},cues=[{'t':5/60}])
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            path = folder/'scene.json'
            path.write_text(json.dumps(spec))
            p = subprocess.run(['node', STUDIO/'render.mjs',path,folder], env=self.env,
                               text=True,capture_output=True,timeout=40)
            self.assertEqual(p.returncode,0,p.stderr[:500])
            def pixel(frame, y=3):
                return tuple(subprocess.check_output([
                    'ffmpeg','-v','error','-nostdin','-i',folder/f'{frame:06}.png',
                    '-vf',f'format=rgba,crop=1:1:2:{y}','-f','rawvideo','-']))
            self.assertEqual(pixel(5),(0,255,0,255))
            self.assertEqual(pixel(5,14),(255,0,0,255))
            self.assertEqual(pixel(6),(0,0,255,255))
            self.assertEqual(pixel(7),(255,0,0,255))
            self.assertEqual(pixel(59),(255,0,0,255))
            self.assertEqual(pixel(0)[3],0)
