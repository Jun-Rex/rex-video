"""The editorial library is optional context, never a mandatory route."""
import json
from pathlib import Path
import re
import runpy
import unittest

LOOKUP = runpy.run_path(str(Path(__file__).resolve().parents[1]/'scripts/studio/directions.py'))
catalog, detail, suggest = [LOOKUP[key] for key in ('catalog', 'detail', 'suggest')]


class Directions(unittest.TestCase):
    def test_catalog_and_distinct_approaches(self):
        summaries = catalog()
        ids = [entry['id'] for entry in summaries]
        self.assertGreaterEqual(len(ids), 12)
        self.assertEqual(len(set(ids)), len(ids))
        for key in ids:
            with self.subTest(id=key):
                self.assertRegex(key, r'^[a-z][a-z0-9-]*$')
                card = detail(key)
                self.assertTrue(all(card[k] for k in ('name', 'goal', 'verify', 'avoid')))
                self.assertTrue(any(k.isascii() for k in card['keywords']))
                self.assertTrue(any(re.search('[一-鿿]', k) for k in card['keywords']))
                self.assertEqual(len(card['approaches']), 2)
                a,b = card['approaches']
                for field in ('name','when','composition','material','camera','pace','sound'):
                    self.assertTrue(a[field] and b[field])
                    self.assertNotEqual(a[field], b[field])
                self.assertEqual(suggest(key, 1)[0]['id'], key)

    def test_bilingual_samples(self):
        samples = {
            'food':('松林咖啡新品', 'Cold-brew coffee'),
            'software':('软件操作演示', 'ＳａａＳ onboarding UI'),
            'science':('日全食的原理', 'Solar eclipse'),
            'hardware':('机械键盘硬件拆解', 'Industrial robot'),
            'travel':('灯塔旅行', 'A coastal road trip'),
            'luxury':('香水瓶的细节', 'Fine jewellery'),
            'culture':('博物馆的非遗展览', 'Museum exhibition'),
            'data':('月度留存率 80%', 'Monthly retention rate'),
            'architecture':('室内户型', 'Real-estate interior'),
            'fashion':('天鹅绒面料', 'Fall lookbook'),
            'sports':('足球比赛', 'Basketball'),
            'interview':('播客访谈', 'Talking-head interview')}
        for key,prompts in samples.items():
            for prompt in prompts:
                with self.subTest(prompt=prompt):
                    self.assertEqual(suggest(prompt)[0]['id'], key)

    def test_open_ended_and_unknown(self):
        for phrase in ('', '   ', '做一条精致的横版短片', 'build a team', 'contestants', '一片落叶'):
            self.assertEqual(suggest(phrase), [])
        self.assertEqual(detail('../private'), {})
        self.assertEqual(suggest('coffee',0), [])

    def test_hybrid_is_advisory(self):
        prompts = '松林咖啡一至三月的留存率'
        options = suggest(prompts)
        self.assertEqual({o['id'] for o in options}, {'food', 'data'})
        self.assertEqual(suggest(prompts,1),options[:1])
        self.assertEqual(suggest('Espresso machine',1)[0]['id'], 'hardware')
        for item in options:
            self.assertEqual(set(item), {'id','name','goal','ideas','verify'})
            self.assertEqual(len(item['ideas']), 2)
        self.assertLess(len(json.dumps(options,ensure_ascii=False)), 1400)

    def test_callers_do_not_edit_the_library(self):
        guide = detail('food')
        guide['approaches'][0]['name'] = 'rewritten'
        self.assertNotEqual(guide['approaches'],detail('food')['approaches'])


if __name__ == '__main__':
    unittest.main()
