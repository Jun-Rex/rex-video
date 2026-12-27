"""Studio MCP contract. The CLI launch probe never runs a renderer or invokes a model."""
import base64
import hashlib
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import wave

try:
    import mcp
except ImportError:
    mcp = None

ENTRY = Path(__file__).resolve().parents[1] / "scripts/工具/一行视效/mcp_stdio.py"


def request():
    scene = dict(kind="html", source="<p>Rex</p>", seconds=.5)
    variant = dict(id="second", scenes=[dict(kind="preset", preset="glass-dashboard", seconds=3)])
    plan = dict(width=960, height=540, fps=60, format="webm",
                variants=[dict(id="first", scenes=[scene]), variant])
    return dict(prompt="做两个动画方向", decision=plan)


@unittest.skipUnless(hasattr(mcp, "Client"), "requires the optional MCP 2 SDK")
class StudioTools(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve() / "jobs"
        self.root.mkdir()
        self.api = runpy.run_path(str(ENTRY))
        self.audio = self.root.parent / "personal test.wav"
        with wave.open(str(self.audio), "wb") as wav:
            wav.setparams((1, 2, 8000, 4000, "NONE", "NONE"))
            wav.writeframes(bytes(8000))

    def client(self, share=False):
        args = ["-IB", str(ENTRY), "--root", str(self.root)]
        if share:
            args.extend(["--audio", str(self.audio)])
        params = mcp.StdioServerParameters(command=sys.executable, args=args, env={"PATH": os.environ["PATH"]})
        return mcp.Client(params, read_timeout_seconds=15)

    def launch(self, bridge, spec):
        original = subprocess.Popen
        with patch.object(subprocess, "Popen") as child:
            def capture(command, **kwargs):
                if command[0] == "ffprobe":
                    return original(command, **kwargs)
                self.assertEqual(command, [str(ENTRY.with_name("rex-video")), "run", "--json-stdin"])
                self.assertFalse(kwargs.get("shell"))
                self.spec = json.load(kwargs["stdin"])
                return child.return_value
            child.side_effect = capture
            response = bridge.studio(spec)
        self.assertEqual(response["state"], "running")
        self.assertEqual(self.spec["mode"], "studio")
        self.assertEqual(self.spec["director"], "host")
        self.assertEqual(self.spec["decision"], spec["decision"])
        return response["job"]

    def mark_preview(self, bridge, audio=False):
        job = self.launch(bridge, dict(request(), use_audio=audio))
        path = self.root / job / "job"
        board = path / "run/review/board.jpg"
        board.parent.mkdir(parents=True)
        board.write_bytes(b"\xff\xd8\xffmock-preview\xff\xd9")
        status = dict(job=str(path), protocol="rex-video/1", mode="studio", ok=True,
                      state="awaiting_selection", board=str(board),
                      board_sha256=hashlib.sha256(board.read_bytes()).hexdigest(), ids=["first", "second"], audio=audio)
        if audio:
            status["audio_sha256"] = hashlib.sha256(self.audio.read_bytes()).hexdigest()
        (path / "rex-video.json").write_text(json.dumps(status))
        return job, board

    async def test_sdk_tools_schema_and_no_paths(self):
        async with self.client() as c:
            self.assertIn("rex_video_studio", [t.name for t in (await c.list_tools()).tools])
            catalog = (await c.call_tool("rex_video_catalog", {})).structured_content
            self.assertIn("glass-dashboard", catalog["studio"]["presets"])
            self.assertNotIn("audio", catalog["studio"])
            self.assertIn("jsx", catalog["studio"]["kinds"])
            for extra in (dict(audio=str(self.audio)), dict(out="job"), dict(command="render"), dict(use_audio=True),
                          dict(previous="../job"), dict(previous="rex-video-"+"0"*32)):
                response = await c.call_tool("rex_video_studio", dict(request(), **extra))
                self.assertTrue(response.is_error)
                self.assertNotIn(str(self.root.parent), response.content[0].text)
            for patch in (dict(width=65), dict(fps=61), dict(scenes=[]), dict(audio=str(self.audio)),
                          dict(variants=[{"id": "../a", "scenes": []}]), dict(output="file")):
                args = request()
                args["decision"].update(patch)
                self.assertTrue((await c.call_tool("rex_video_studio", args)).is_error)
            self.assertEqual(list(self.root.iterdir()), [])

    async def test_optional_direction_lookups_use_no_media_or_model(self):
        # The catalog may be consulted even when the media has changed since startup.
        async with self.client(True) as c:
            listing = await c.list_tools()
            tool = next(t for t in listing.tools if t.name == "rex_video_catalog")
            keys = tool.input_schema["properties"]["direction"]["enum"]
            self.assertIn("food", keys)
            self.audio.write_bytes(b"changed")
            req = dict(prompt="精品咖啡店的春季新品")
            answer = (await c.call_tool("rex_video_catalog", req)).structured_content
            self.assertIn("food", [s["id"] for s in answer["suggestions"]])
            self.assertEqual([s["id"] for s in answer["directions"]], keys)
            self.assertNotIn("studio", answer)
            self.assertNotIn(req["prompt"], json.dumps(answer, ensure_ascii=False))
            self.assertTrue(1 <= len(answer["suggestions"]) <= 2)
            self.assertEqual((await c.call_tool("rex_video_catalog", dict(prompt="ZXCVBNM123")))
                             .structured_content["suggestions"], [])
            info = (await c.call_tool("rex_video_catalog", dict(direction="food"))).structured_content
            self.assertEqual(info["direction"]["id"], "food")
            self.assertGreaterEqual(len(info["direction"]["approaches"]), 2)
            for bad in (dict(direction="../x"), dict(prompt=""), dict(route="city", direction="food")):
                self.assertTrue((await c.call_tool("rex_video_catalog", bad)).is_error)
            self.assertEqual(list(self.root.iterdir()), [])

    async def test_brand_and_frame_schema_is_data_only(self):
        scene = request()["decision"]["variants"][0]["scenes"][0]
        async with self.client() as c:
            for spec in (dict(brand={"logo": {"src": "file:///tmp/logo.png"}}),
                         dict(brand={"logo": {"src": "https://example.invalid/test.jpg"}}),
                         dict(brand={"logo": {"src": "data:image/svg+xml;base64,AA=="}}),
                         dict(brand={"logo": {"path": "logo.png"}}),
                         dict(brand={"tokens": "/tmp/my-design.json"}),
                         dict(brand={"command": ["demo"]}), dict(brand=True),
                         dict(audit_frames=[-1]), dict(audit_frames=[.5]), dict(audit_frames=[False])):
                args = dict(prompt="制作短片", decision=dict(scenes=[scene], **spec))
                self.assertTrue((await c.call_tool("rex_video_studio", args)).is_error)
            self.assertEqual(list(self.root.iterdir()), [])
        bridge = self.api["Bridge"](self.root)
        args = request()
        logo = {"src": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8"
                       "/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "position": "top-left", "width": .1, "opacity": .8}
        args["decision"].update(brand=dict(name="松林", colors={"accent": "#d88d10"}, logo=logo,
                                            tokens={"color": {"primary": {"$value": "#553311"}}}),
                                audit_frames=[0, 1, 14])
        args["decision"]["variants"][0].update(brand={"colors": {"accent": "#265B12"}})
        args["decision"]["variants"][1]["scenes"][0].update(brand=False)
        self.launch(bridge, args)
        first, _ = self.mark_preview(bridge)
        repair = dict(prompt="第二版改色并确认第 10 帧", previous=first, decision=dict(
            select="second", brand={"colors": {"accent": "#faa274"}}, audit_frames=[10],
            patches=[dict(scene=0, brand={"logo": False})]))
        self.launch(bridge, repair)
        self.assertEqual(self.spec["decision"], repair["decision"])

    async def test_review_diagnostics_expose_only_scene_and_issue_codes(self):
        job, _ = self.mark_preview(self.api["Bridge"](self.root))
        marker = self.root / job / "job/rex-video.json"
        data = json.loads(marker.read_text())
        note = dict(variant="first", scene=0, frame=43, end=49, code="text_overlap", severity="review")
        data["review"] = [dict(note, message="private text", source=str(self.audio))] * 82
        data["review"] += [dict(code="file:///private/path", scene=False), str(self.audio)]
        marker.write_text(json.dumps(data))
        async with self.client() as c:
            result = await c.call_tool("rex_video_status", dict(job=job))
            self.assertEqual(result.structured_content["diagnostic_count"], 82)
            self.assertEqual(result.structured_content["diagnostics"], [note] * 80)
            self.assertNotIn("private", result.content[0].text)
            self.assertNotIn(str(self.root), result.content[0].text)

    async def test_sdk_image_is_opt_in_and_bound_to_the_job(self):
        bridge = self.api["Bridge"](self.root)
        job, board = self.mark_preview(bridge)
        async with self.client() as c:
            result = await c.call_tool("rex_video_status", dict(job=job))
            self.assertEqual(len(result.content), 1)
            self.assertEqual(result.structured_content["ids"], ["first", "second"])
            self.assertEqual(result.structured_content["board"], str(board.relative_to(self.root)))
            self.assertNotIn(str(self.root), result.content[0].text)
            with_image = await c.call_tool("rex_video_status", dict(job=job, image=True))
            self.assertEqual(with_image.content[1].mime_type, "image/jpeg")
            self.assertEqual(base64.b64decode(with_image.content[1].data), board.read_bytes())
            original = board.rename(board.with_name("moved.jpg"))
            board.symlink_to(original)
            blocked = await c.call_tool("rex_video_status", dict(job=job, image=True))
            self.assertTrue(blocked.is_error)
            self.assertEqual(len(blocked.content), 1)

    async def test_approved_pages_and_tampered_cuts(self):
        job, board = self.mark_preview(self.api["Bridge"](self.root))
        review = board.parent
        names = {"board": ["board.jpg", "board-2.jpg"], "seams": ["seams.jpg"]}
        (review / "report.json").write_text(json.dumps(dict(files=names)))
        marker = self.root / job / "job/rex-video.json"
        data = json.loads(marker.read_text())
        data.update(report=str(review / "report.json"), seams=str(review / "seams.jpg"), sheet_hashes={})
        for name in ("seams.jpg", "board-2.jpg"):
            blob = b"\xff\xd8\xff" + name.encode()
            (review / name).write_bytes(blob)
            data["sheet_hashes"][name] = hashlib.sha256(blob).hexdigest()
        marker.write_text(json.dumps(data))
        async with self.client() as c:
            req = dict(job=job, image=True)
            for kind, page, name in [("board", 2, "board-2.jpg"), ("seams", 1, "seams.jpg")]:
                r = await c.call_tool("rex_video_status", dict(req, sheet=kind, page=page))
                self.assertEqual(r.structured_content["pages"], {"board": 2, "seams": 1})
                self.assertEqual(base64.b64decode(r.content[1].data), (review / name).read_bytes())
            (review / "seams.jpg").write_bytes(b"\xff\xd8\xffchanged")
            for fields in (dict(sheet="seams"), dict(sheet="../outside"), dict(page=3), dict(page=0)):
                r = await c.call_tool("rex_video_status", dict(req, **fields))
                self.assertTrue(r.is_error)
                self.assertEqual(len(r.content), 1)

    def test_select_patch_keeps_original_and_maps_master(self):
        bridge = self.api["Bridge"](self.root)
        first, _ = self.mark_preview(bridge)
        repair = dict(prompt="只改第二版标题", previous=first,
                      decision=dict(select="second", patches=[dict(scene=0, props={"title": "New"})]))
        repair["decision"]["append"] = [dict(kind="html", source="<p>OUT</p>", seconds=1)]
        new = self.launch(bridge, repair)
        self.assertNotEqual(first, new)
        self.assertEqual(self.spec["previous"], str(self.root / first / "job"))
        self.assertEqual(bridge.status({"job": first})["state"], "awaiting_selection")
        with self.assertRaises(ValueError):
            bridge.studio(dict(repair, decision=dict(select="nope")))
        path = self.root / new / "job"
        video = path / "run/result/film.mp4"
        board = path / "run/review/board.jpg"
        master = path / "run/frames"
        for child in (video.parent, board.parent, master):
            child.mkdir(parents=True)
        video.write_bytes(b"movie")
        board.write_bytes(b"\xff\xd8\xffimage")
        status = dict(job=str(path), protocol="rex-video/1", mode="studio", ok=True,
                      state="ready", board=str(board), video=str(video), master=str(master),
                      format="png", frame_count=2,
                      board_sha256=hashlib.sha256(board.read_bytes()).hexdigest(),
                      sha256=hashlib.sha256(video.read_bytes()).hexdigest())
        marker = path / "rex-video.json"
        marker.write_text(json.dumps(status))
        manifest = path / "run/png-hashes.json"
        frames = [master / f"{i:06d}.png" for i in range(2)]
        hashes = [hashlib.sha256(payload).hexdigest() for payload in (b"first", b"last")]
        manifest.write_text(json.dumps(hashes))
        with self.assertRaisesRegex(ValueError, "缺失"):
            bridge.status(dict(job=new))
        frames[0].write_bytes(b"first")
        frames[1].write_bytes(b"last")
        self.assertEqual(bridge.status(dict(job=new))["master"], str(master.relative_to(self.root)))
        frames[1].write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError, "不匹配"):
            bridge.status(dict(job=new))
        manifest.write_text(json.dumps(hashes[:1]))
        with self.assertRaisesRegex(ValueError, "数量"):
            bridge.status(dict(job=new))
        for suffix in ("webm", "mov"):
            movie = video.with_suffix("." + suffix)
            movie.write_bytes(b"master")
            updated = dict(status, master=str(movie), format=suffix,
                           master_sha256=hashlib.sha256(movie.read_bytes()).hexdigest())
            marker.write_text(json.dumps(updated))
            self.assertEqual(bridge.status(dict(job=new))["master"], str(movie.relative_to(self.root)))
            movie.write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError, "不匹配"):
                bridge.status(dict(job=new))
        marker.write_text(json.dumps(dict(status, master=str(self.audio))))
        with self.assertRaises(ValueError):
            bridge.status(dict(job=new))

    @unittest.skipUnless(shutil.which("ffprobe"), "requires ffprobe")
    async def test_audio_authorization_rechecked_on_selection(self):
        async with self.client(True) as c:
            catalog = await c.call_tool("rex_video_catalog", {})
            audio = catalog.structured_content["studio"]["audio"]
            self.assertEqual(audio["seconds"], .5)
            self.assertNotIn("path", audio)
            self.assertNotIn("sha256", audio)
            if audio.get("analysis") != "unavailable":
                self.assertEqual(audio["action_times"], [])
                self.assertEqual(audio["cut_times"], [])
            self.assertNotIn(str(self.audio), catalog.content[0].text)
        bridge = self.api["Bridge"](self.root, audio=self.audio)
        job, _ = self.mark_preview(bridge, True)
        self.assertNotEqual(Path(self.spec["audio"]), self.audio)
        self.assertEqual(Path(self.spec["audio"]).read_bytes(), self.audio.read_bytes())
        selection = dict(prompt="选第一版", previous=job, decision=dict(select="first"))
        self.launch(bridge, selection)
        self.assertEqual(Path(self.spec["audio"]).read_bytes(), self.audio.read_bytes())
        with self.assertRaises(ValueError):
            self.api["Bridge"](self.root).studio(selection)
        with self.audio.open("ab") as f:
            f.write(b"modified")
        for old_or_new in [bridge, self.api["Bridge"](self.root, audio=self.audio)]:
            with self.assertRaises(ValueError):
                old_or_new.studio(selection)


if __name__ == "__main__":
    unittest.main()
