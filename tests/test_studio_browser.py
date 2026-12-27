"""Real offline Chromium checks when a local rendering environment is available."""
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
RENDER = ROOT / 'scripts' / 'studio' / 'render.mjs'


class BrowserFrames(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not shutil.which('node'):
            raise unittest.SkipTest('Node.js not installed')
        with patch.dict(os.environ):
            runpy.run_path(str(ROOT / 'scripts/rex_video.py'))['config']()
            cls.env = dict(os.environ)
        if not (cls.env.get('PLAYWRIGHT_PATH') or cls.env.get('BRUSH')):
            raise unittest.SkipTest('No Playwright runtime configured')
        if not (cls.env.get('CHROME_PATH') or cls.env.get('PLAYWRIGHT_BROWSERS_PATH')):
            raise unittest.SkipTest('No test browser configured')

    def scene(self, kind, source, **kwargs):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        dest = Path(tmp.name)
        spec = dict(kind=kind, source=source, frames=[15,0,29,15], fps=30,
                    width=320, height=180, seconds=1)
        spec.update(kwargs)
        filename = dest/'scene.json'
        filename.write_text(json.dumps(spec))
        p = subprocess.run(['node', RENDER, filename, dest], env=self.env,
                           capture_output=True, text=True, timeout=40)
        return dest, p

    def frames(self, kind, source, **kwargs):
        dest, p = self.scene(kind, source, **kwargs)
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertEqual(json.loads(p.stdout)['kind'], kind)
        images = sorted(dest.glob('*.png'))
        self.assertEqual([im.name for im in images], ['000000.png','000015.png','000029.png'])
        self.assertEqual(len(set(im.read_bytes() for im in images)), 3)
        return images

    @staticmethod
    def pixel(image, x, y):
        if not shutil.which('ffmpeg'):
            raise unittest.SkipTest('ffmpeg required for pixel assertions')
        raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', image,
                                       '-pix_fmt', 'rgba', '-f', 'rawvideo', '-'])
        p = (320*y+x)*4
        return tuple(raw[p:p+4])

    def test_html_svg_seek_and_alpha(self):
        cases = {
            'html': """
              <style>@keyframes move {from{transform:translateX(0)}to{transform:translateX(200px)}}
              div{animation:move 1s linear both;width:50px;height:35px;background:red}</style><div></div>""",
            'svg': """
              <svg viewBox="0 0 320 180">
              <rect width="50" height="35" fill="red"><animate attributeName="x" from="0" to="200" dur="1s" fill="freeze"/></rect>
              </svg>""",
        }
        for kind, src in cases.items():
            with self.subTest(kind=kind):
                a,b,c = self.frames(kind, src)
                self.assertEqual(self.pixel(a,10,10), (255,0,0,255))
                self.assertEqual(self.pixel(b,10,10)[3], 0)
                self.assertEqual(self.pixel(b,115,10), (255,0,0,255))
                self.assertEqual(self.pixel(c,215,10), (255,0,0,255))

    def test_canvas_params_pulse_and_reset(self):
        images = self.frames('canvas', """
            async function render({g,progress,time,frame,width,height,duration,props,pulse,cues}) {
              if (frame===15 && (pulse!==0.8 || time!==0.5 || duration!==1 || cues.length!==1)) throw Error('cue');
              g.fillStyle=props.color; g.fillRect(progress*(width-20),0,20,height);
            }""", props={'color':'#00ff00'}, cues=[{'t':0.504,'weight':0.8}])
        self.assertEqual(self.pixel(images[-1],310,10), (0,255,0,255))
        self.assertEqual(self.pixel(images[-1],10,10)[3], 0)

    def test_three_is_local(self):
        if not (Path(self.env.get('BRUSH',''))/'node_modules/three/build/three.module.js').is_file():
            self.skipTest('Three.js is optional')
        self.frames('three', """
            let renderer;
            function render({canvas,THREE:T,time}) {
              renderer??=new T.WebGLRenderer({canvas,alpha:true,preserveDrawingBuffer:true});
              const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,16/9,.1,50);camera.position.z=3;
              const cube=new T.Mesh(new T.BoxGeometry(),new T.MeshNormalMaterial());
              cube.rotation.set(.2,time,.4);scene.add(cube);renderer.render(scene,camera);
              cube.geometry.dispose();cube.material.dispose();
            }""")

    def test_csp_and_errors(self):
        for html in ('<img src="https://blocked.invalid/image.png">',
                     '<iframe src="file:///rex-video-does-not-exist"></iframe>',
                     '<script>fetch("https://blocked.invalid").catch(()=>{})</script>',
                     '<iframe srcdoc="<div></div>"></iframe>',
                     '<script>window.open("https://blocked.invalid")</script>',
                     '<script>new Worker("data:,")</script>',
                     '<script>location.href="/other"</script>',
                     '<script>function render(){throw Error("test error")}</script>'):
            with self.subTest(html=html):
                dest,p = self.scene('html',html,frames=[0])
                self.assertNotEqual(p.returncode,0)
                self.assertFalse(list(dest.glob('*.png')))

    def test_reject_bad_index_before_launch(self):
        dest,p = self.scene('canvas','function render(){}',frames=[30])
        self.assertIn('帧号',p.stderr)
        self.assertNotEqual(p.returncode,0)
        self.assertFalse(list(dest.glob('*.png')))
