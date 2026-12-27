"""Numerical regression for the offline Oil UI spring adapter."""
import json
from pathlib import Path
import shutil
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'scripts/studio/motion/spring.js'


@unittest.skipUnless(shutil.which('node'), 'requires Node.js')
class MotionTest(unittest.TestCase):
    def evaluate(self, expression):
        result = subprocess.run(
            ['node', '-'], input=SCRIPT.read_text(encoding='utf-8') +
            '\nconsole.log(JSON.stringify(' + expression + '));',
            text=True, capture_output=True, timeout=10, check=True,
        )
        return json.loads(result.stdout)

    def test_reference_samples(self):
        # Oil UI v0.38.0 spring(PRESETS[name]).points at interior indices.
        # Their last sample is forcibly set to 1 and isn't a physics sample.
        table = {
            'snap':  [229, 14, [[2, .1756], [7, .7828], [13, .9883]]],
            'glide': [497, 31, [[3, .1626], [16, .8958], [30, .9939]]],
            'flow':  [592, 37, [[4, .1927], [15, .8032], [36, .9941]]],
            'pop':   [351, 22, [[6, .6931], [14, 1.0540], [21, 1.0092]]],
        }
        actual = self.evaluate("Object.entries(" + json.dumps(table) + ").flatMap("
                               "([key,[ms,n,samples]])=>samples.map(([i])=>spring(ms*i/n/1000,key)))")
        expected = [v for _, _, pairs in table.values() for _, v in pairs]
        self.assertEqual(len(actual), len(expected))
        for number, reference in zip(actual, expected):
            self.assertAlmostEqual(number, reference, delta=.000051)

    def test_seek_and_custom(self):
        self.assertEqual(self.evaluate("""[
            spring(-1), spring(0), spring(40), spring(.225,'pop')>1,
            spring(.1)===spring(.1,'snap'),
            spring(.1,'snappy')===spring(.1,{response:.28,bounce:.12}),
            spring(.2,'flow')===spring(.2,{response:.5}),
            [8,0,2,8].map(i=>spring(i/60)).at(-1)===spring(8/60)
        ]"""), [0, 0, 1, True, True, True, True, True])

    def test_invalid_settings(self):
        self.assertTrue(self.evaluate("""[
            [NaN], [Infinity], ['2'], [1,'slow'], [1,null], [1,'constructor'],
            [1,{response:0}], [1,{response:.3,bounce:1}], [1,{response:.3,bounce:-.2}]
        ].every(args=>{try{spring(...args);return false;}catch(e){return e instanceof Error;}})"""))


if __name__ == '__main__':
    unittest.main()
