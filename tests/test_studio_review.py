"""Local review fixtures have known geometry, scene IDs and alpha."""
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest

try:
    import numpy
    from PIL import Image, ImageDraw
except ImportError:
    Image = None

MODULE = Path(__file__).resolve().parents[1] / 'scripts/studio/review.py'


@unittest.skipUnless(Image, 'needs Pillow and NumPy')
class Review(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.size = (192, 108)
        self.review = runpy.run_path(str(MODULE))['review']
        self.files = 0

    def frame(self, k, bg, ink=None, box=(60, 20, 100, 70), scene=0):
        self.files += 1
        path = self.root / f'镜头 {self.files}.png'
        image = Image.new('RGBA', self.size, bg)
        if ink:
            ImageDraw.Draw(image).rectangle(box, fill=ink)
        image.save(path)
        return dict(path=str(path), frame=k, scene=scene)

    def spec(self, *variants, cuts=()):
        return dict(width=self.size[0], height=self.size[1], fps=60, cuts=list(cuts),
                    variants=[dict(id=f'方向{i}', frames=frames) for i, frames in enumerate(variants)])

    def test_hidden_rgb_and_alpha(self):
        transparent = self.frame(0, (222,0,10,0), (18,201,0,0))
        light = self.frame(3, (255,255,255,0), 'white')
        dark = self.frame(5, (0,0,0,0), 'black')
        v = self.review(self.spec([transparent, light, dark]), self.root)['variants'][0]
        a, b, c = v['frames']
        self.assertTrue(a['transparent'] and a['flat'])
        self.assertFalse(b['flat'] or c['flat'])
        self.assertGreater(b['delta'], .01)
        self.assertGreater(c['delta'], .01)
        self.assertEqual([i['code'] for i in v['issues']], ['blank'])

    def test_contact_is_directional(self):
        cases = [(bg, ink) for bg, ink in [('white','black'), ('black','white'), ((0,0,0,0),'red')]]
        stages = [[self.frame(0, bg, ink, (0,19,47,60)), self.frame(1, bg, ink)] for bg, ink in cases]
        data = self.review(self.spec(*stages), self.root)
        self.assertEqual(len(data['issues']), 3)
        for v in data['variants']:
            self.assertEqual(v['issues'][0]['code'], 'edge_contact')
            self.assertEqual(v['issues'][0]['sides'], ['left'])
            self.assertEqual(v['frames'][1]['edges'], [])

    def test_same_pixels_need_multiple_samples(self):
        rows = [self.frame(i,'navy','yellow',scene=int(i>=40)) for i in (0,9,18,38,40,54)]
        data = self.review(self.spec(rows), self.root)
        self.assertEqual([i['code'] for i in data['issues']], ['static_samples'])
        self.assertEqual((data['issues'][0]['first'],data['issues'][0]['frame']), (0,38))

    def test_changes_and_declared_cuts(self):
        rows = [self.frame(0,'navy','yellow'), self.frame(1,'white','blue'),
                self.frame(2,'black','white',scene=1), self.frame(8,'navy','yellow',scene=2)]
        data = self.review(self.spec(rows, cuts=[2,8]), self.root)
        self.assertEqual([i['code'] for i in data['issues']], ['large_change','missing_seam'])
        self.assertEqual(data['issues'][1]['missing'], [7])
        seams = data['variants'][0]['seams']
        self.assertEqual(len(seams), 1)
        self.assertEqual((seams[0]['before'],seams[0]['frame']), (1,2))
        with Image.open(self.root/'seams.jpg') as image:
            image.verify()

    def test_comparison_cli_portrait(self):
        self.size=(90,160)
        a = [self.frame(6,'black','yellow',box=(15,50,45,90)),
             self.frame(5,'black','yellow',box=(23,35,87,77))]
        b = [self.frame(5,(0,0,0,0),'white',box=(15,16,50,110))]
        s = self.spec(a, b, cuts=[6])
        s['variants'][1]['cuts']=[]
        manifest = self.root/'spec.json'
        manifest.write_text(json.dumps(s))
        subprocess.run([sys.executable, '-EBP', MODULE, manifest, self.root], check=True)
        data = json.loads((self.root/'report.json').read_text())
        self.assertEqual(data['issues'], [])
        self.assertEqual(data['files'], dict(board=['board.jpg'], seams=['seams.jpg']))
        self.assertEqual([f['frame'] for f in data['variants'][0]['frames']], [5,6])
        self.assertEqual(data['variants'][1]['seams'], [])
        with Image.open(self.root/'board.jpg') as image:
            image.verify()

    def test_square_pagination(self):
        self.size=(100,100)
        rows = [self.frame(i, 'black','white',box=(10+i,2,33+i,93)) for i in range(24)]
        data = self.review(self.spec(rows), self.root)
        self.assertEqual(data['files']['board'], ['board.jpg', 'board-2.jpg'])
        self.assertFalse((self.root/'seams.jpg').exists())

    def test_reject_duplicate_or_wrong_size(self):
        row = self.frame(0,'blue','white')
        with self.assertRaises(ValueError):
            self.review(self.spec([row,row]), self.root)
        with self.assertRaises(ValueError):
            self.review(dict(self.spec([row]),width=10),self.root)
