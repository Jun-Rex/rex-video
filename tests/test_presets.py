"""Commercial scene data contracts. Browser probe can run against existing dependencies."""
import json
import shutil
import subprocess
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
        self.assertEqual(chart([0,0],unit="台",aggregation="sum")["metric"],"0台")
        self.assertEqual(chart([.1,.2],unit="千克",aggregation="sum")["metric"],"0.3千克")
        self.assertEqual(chart([0,2,1,2])["winners"],[1,3])
        self.assertEqual(chart([0,.001])["winners"],[1])
        self.assertEqual(chart([32,97,70,52,81],unit="条",aggregation="sum")["metric"],"332条")
        self.assertEqual(chart([1,2],metric="另一个指标")["metric"],"另一个指标")
        self.assertEqual(chart([1000,2.35],unit="元",aggregation="sum")["metric"],"1,002.35元")

    def test_rates_and_snapshot_totals(self):
        series=[70,75,80]
        self.assertEqual(chart(series,unit="%")["metric"],"")
        self.assertEqual(chart(series,unit="件")["metric"],"")
        self.assertEqual(chart(series,unit="%",metric="3 月 80%")["metric"],"3 月 80%")
        self.assertEqual(chart(series,unit="%",aggregation="latest")["metric"],"80%")
        amount=build("glass-dashboard",dict(
            title="留存率",items=[dict(name="三月",value=80,raw="80.00")],
            unit="%",aggregation="latest"))["props"]
        self.assertEqual(amount["metric"],"80.00%")
        for title,unit in [("留存率",""),("比例","％"),("增幅","%"),("均价","元"),("账户余额","元"),
                           ("Cumulative views",""),("Retention rate",""),("库存","‰")]:
            with self.subTest(title=title),self.assertRaisesRegex(ValueError,"求和"):
                build("glass-dashboard",dict(title=title,unit=unit,aggregation="sum",
                    items=[dict(name="Test",value=70)]))
        for agg in ("sum","latest","unknown"):
            with self.subTest(aggregation=agg),self.assertRaises(ValueError):
                chart(series,metric="手工核对",aggregation=agg)

    def test_gradient_single_colour_and_override(self):
        default=build("organic-gradient",dict(title="松林",accent="#db8318"))["props"]
        self.assertEqual(default["colors"][0],"#db8318")
        for color in default["colors"]:
            red,green,blue=bytes.fromhex(color[1:])
            self.assertGreater(red,green)
            self.assertGreater(green,blue)
        exact=["#AABBCC","#000000","#ff3377"]
        self.assertEqual(build("organic-gradient",dict(title="松林",colors=exact))["props"]["colors"],exact)
        self.assertEqual(build("glass-dashboard",dict(title="示例",highlight="#fe42ee",items=[
            dict(name="测试",value=1)]))["props"]["highlight"],"#fe42ee")

    @unittest.skipUnless(shutil.which("node"), "requires Node")
    def test_font_roles_and_foreground_fallback(self):
        script=(BASE/"theme.js").read_text()+"""
        const {font,text,ink}=presetTheme({
            colors:{background:'#fefefe',foreground:'#fefefe',muted:'#fffffe'},
            fonts:{heading:'Noto Serif',body:'Menlo, sans-serif'}
        });
        const ctx={};
        font(ctx,60,600,true);const heading=ctx.font;
        font(ctx,34,400,false);
        console.log(JSON.stringify([heading,ctx.font,text,ink('#141414','#fdfdfd')]));
        """
        result=subprocess.run(["node","-e",script],check=True,capture_output=True,text=True)
        heading,body,foreground,safe=json.loads(result.stdout)
        self.assertIn("Noto Serif",heading)
        self.assertIn("Menlo, sans-serif",body)
        self.assertNotEqual(foreground,"#fefefe")
        self.assertEqual(safe,"#141414")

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
