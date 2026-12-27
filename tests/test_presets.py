"""Commercial scene data contracts. Browser probe can run against existing dependencies."""
import json
from pathlib import Path
import runpy
import unittest

BASE = Path(__file__).resolve().parents[1] / "scripts/studio/presets"
api = runpy.run_path(str(BASE / "__init__.py"))
build = api["build"]


def chart(values, **extra):
    return build("glass-dashboard", dict(
        title="测试", items=[dict(name=str(i), value=v) for i,v in enumerate(values)], **extra
    ))["props"]


class TestPresets(unittest.TestCase):
    def test_catalog_and_notices(self):
        entries = api["catalog"]()
        self.assertEqual(len(entries),7)
        for name,entry in entries.items():
            result=build(name, entry["example"])
            self.assertEqual(result["kind"], "html")
            self.assertIn("window.render",result["source"])
            self.assertIn((BASE/"LICENSE.vibe-motion").read_text(),result["source"])
            json.dumps(result, allow_nan=False)
        entries["glass-dashboard"]["example"]["items"].clear()
        self.assertEqual(len(api["catalog"]()["glass-dashboard"]["example"]["items"]),5)

    def test_ties_zeros_units_and_precision(self):
        self.assertEqual(chart([0,0])["winners"],[])
        self.assertEqual(chart([0,0],unit="台")["metric"],"0台")
        self.assertEqual(chart([.1,.2],unit="千克")["metric"],"0.3千克")
        self.assertEqual(chart([0,2,1,2])["winners"],[1,3])
        self.assertEqual(chart([0,.001])["winners"],[1])
        self.assertEqual(chart([32,97,70,52,81],unit="条")["metric"],"332条")
        self.assertEqual(chart([1,2],metric="另一个指标")["metric"],"另一个指标")
        self.assertEqual(chart([1000,2.35],unit="元")["metric"],"1,002.35元")

    def test_malformed(self):
        for vals in ([],[0]*13,[True],[float("nan")],[float("inf")],[-1],["1"]):
            with self.subTest(values=vals),self.assertRaises(ValueError):
                chart(vals)
        with self.assertRaises(ValueError):
            build("glass-dashboard",dict(title="测试",items=[dict(name="A",value=1,raw="2")]))
        for name,entry in api["catalog"]().items():
            with self.assertRaises(ValueError):
                build(name,dict(entry['example'],accent='url(data:)'))
            with self.assertRaises(ValueError):
                build(name,dict(entry['example'],source='untrusted'))
        for name,props in (("kinetic-type",dict(phrases=[])),
                           ("milestone-stream",dict(title="a",target=-1)),
                           ("website-showcase",dict(brand="a",headline="b",features=[]))):
            with self.assertRaises(ValueError):
                build(name,props)

    def test_user_content_never_in_source(self):
        text='</script><img src="x" onerror="alert(1)">'
        shot=build("organic-gradient",dict(title=text))
        self.assertNotIn(text,shot["source"])
        self.assertEqual(shot["props"]["title"],text)
