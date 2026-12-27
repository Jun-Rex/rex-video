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

    def test_text_collisions_group_contiguous_frames(self):
        # Include a repeated seek, reverse order and intentionally missing samples.
        source = """<style>div{position:absolute;left:30px;font:32px sans-serif}</style>
          <div style="top:18px">Headline</div><div id="subtitle">Subheading</div>
          <script>function render({frame}) {
            document.getElementById('subtitle').style.top=frame>=43&&frame<=49?'22px':'98px'
          }</script>"""
        dest,p=self.scene('html',source,seconds=6,frames=[49,0,42,43,44,45,46,47,48,50,179,49])
        self.assertEqual(p.returncode,0,p.stderr)
        data=json.loads((dest/'layout.json').read_text())
        self.assertEqual(data['checked'],11)
        self.assertEqual([(e['code'],e['frame'],e['end']) for e in data['issues']],
                         [('text_overlap',43,49)])
        dest,p=self.scene('html',source,seconds=6,frames=[43,49])
        self.assertEqual(p.returncode,0,p.stderr)
        self.assertEqual([(e['frame'],e['end']) for e in json.loads((dest/'layout.json').read_text())['issues']],
                         [(43,43),(49,49)])

    def test_geometry_exemptions_and_clips(self):
        source="""<style>div{position:absolute;font:28px sans-serif}</style>
        <div style="left:-30px">Headline</div>
        <div style="left:10px" data-rex-overlap>Highlight</div>
        <div style="left:10px;opacity:0">Hidden</div>
        <div style="right:-15px;bottom:0" data-rex-clip>Animate</div>"""
        for data,expected in [(source,['text_overflow']),
                              (source.replace('left:-30px','left:0px'),[])]:
            dest,p=self.scene('html',data,frames=[0])
            self.assertEqual(p.returncode,0,p.stderr)
            issues=json.loads((dest/'layout.json').read_text())['issues']
            self.assertEqual([r['code'] for r in issues],expected)

    def test_brand_context_and_logo(self):
        # Construct a small, non-square logo fixture without network or extra dependencies.
        import zlib,struct,base64
        def chunk(tag,data):
            return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data))
        png=(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>2I5B',4,2,8,2,0,0,0))
             + chunk(b'IDAT',zlib.compress((b'\0'+b'\0\xff\0'*4)*2))+chunk(b'IEND',b''))
        logo=dict(src='data:image/png;base64,'+base64.b64encode(png).decode(),
                  position='top-left',width=.25,opacity=.5)
        brand=dict(colors={'accent':'#ff0000'},fonts={'heading':'Arial'},logo=logo)
        src="""<style>body {background:var(--rex-accent);font:22px var(--rex-heading)}</style>
        <div>Headline</div>
        <script>function render({brand}) {
            if (brand.colors.accent!=='#ff0000'||getComputedStyle(document.body).fontFamily!=='Arial')
                throw Error('brand');
        }</script>"""
        dest,p=self.scene('html',src,brand=brand,frames=[0])
        self.assertEqual(p.returncode,0,p.stderr)
        self.assertIn('logo_overlap',[d['code'] for d in json.loads((dest/'layout.json').read_text())['issues']])
        self.assertEqual(self.pixel(dest/'000000.png',200,100),(255,0,0,255))
        dest,p=self.scene('canvas','function render(){}',brand=brand,frames=[0])
        self.assertEqual(p.returncode,0,p.stderr)
        self.assertIn(self.pixel(dest/'000000.png',84,44)[3],(127,128))
        self.assertEqual(self.pixel(dest/'000000.png',84,48)[3],0)
        self.assertEqual(self.pixel(dest/'000000.png',88,44)[3],0)
        brand['logo']['src']='file:///unavailable.png'
        dest,p=self.scene('canvas','function render(){}',brand=brand,frames=[0])
        self.assertNotEqual(p.returncode,0)
        self.assertIn('角标',p.stderr)

    def test_canvas_fit_and_deliberate_squash(self):
        src="""function render({g,width,height,fit}){
          g.scale(width/320,height/320);g.fillRect(0,0,320,320);
          g.beginPath();g.arc(100,100,20,0,Math.PI*2);g.fill()
        }"""
        for cmd,expected in [('g.scale(width/320,height/320)',['canvas_stretch']),
                             ('fit(320,320)',[]),('fit(320,320,"cover")',[]),
                             ('g.fillRect(0,0,width,height);g.translate(10,30);g.scale(.2,1)',[])]:
            dest,p=self.scene('canvas',src.replace('g.scale(width/320,height/320)',cmd),frames=[0,1,5])
            self.assertEqual(p.returncode,0,p.stderr)
            issues=json.loads((dest/'layout.json').read_text())['issues']
            self.assertEqual([item['code'] for item in issues],expected)
            if expected:
                self.assertEqual(issues[0]['severity'],'note')
