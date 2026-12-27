"""MCP 2 is optional. These tests use the real stdio server, never a model or renderer."""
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

try:
    import mcp
except ImportError:
    mcp = None

SRC = Path(__file__).resolve().parents[1] / "scripts" / "工具" / "一行视效"
ENTRY = SRC / "mcp_stdio.py"


def request(edit=False):
    row = dict(start=0, end=1 if edit else 7, speed=1, transition="cut", caption="", en="")
    plan = dict(width=1920, height=1080, fps=24)
    if edit:
        plan["shots"] = [dict(row, id="master")]
    else:
        plan["scenes"] = [dict(row, route="origami", seconds=7, prompt="红色折纸船向左漂")]
    return dict(prompt="保留第一秒" if edit else "七秒折纸船", decision=plan)


@unittest.skipUnless(hasattr(mcp, "Client"), "requires the optional MCP 2 SDK")
class HostTools(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.directory = Path(folder.name).resolve()
        self.jobs = self.directory / "private jobs"
        self.jobs.mkdir()
        self.input = self.directory / "private sample.mp4"
        self.bridge = runpy.run_path(str(ENTRY))["Bridge"]

    def client(self, shared=False):
        args = ["-IB", str(ENTRY), "--root", str(self.jobs)]
        if shared:
            args += ["--input", str(self.input)]
        params = mcp.StdioServerParameters(command=sys.executable, args=args,
                                          env={"PATH": os.environ["PATH"]})
        return mcp.Client(params, read_timeout_seconds=15)

    async def call(self, client, tool, args):
        result = await client.call_tool("rex_video_" + tool, args)
        text = result.content[0].text
        self.assertNotIn(str(self.directory), text)
        self.assertNotIn(self.input.name, text)
        self.assertEqual(result.structured_content, json.loads(text))
        self.assertEqual(result.is_error, "error" in result.structured_content)
        return result.structured_content

    async def test_catalog_and_host_only_contract(self):
        async with self.client() as c:
            tools = {t.name for t in (await c.list_tools()).tools}
            self.assertEqual(tools, {"rex_video_catalog", "rex_video_create", "rex_video_status", "rex_video_studio"})
            catalog = await self.call(c, "catalog", {})
            self.assertEqual(catalog["director"], "host")
            self.assertNotIn("input", catalog)
            self.assertIn("origami", [r["id"] for r in catalog["routes"]])
            detail = await self.call(c, "catalog", {"route": "origami"})
            self.assertTrue(detail["example"])
            self.assertEqual(len(detail["routes"]), 1)
            self.assertFalse((await self.call(c, "catalog", {"route": "../outside"}))["ok"])
            for args in ({"prompt": "only a prompt"}, dict(request(), director="command"),
                         dict(request(), media=str(self.input)), dict(request(), out="./new")):
                self.assertEqual((await self.call(c, "create", args))["state"], "invalid")
            args = request()
            args["decision"]["scenes"][0]["command"] = "not accepted"
            self.assertEqual((await self.call(c, "create", args))["state"], "invalid")
            args = request()
            args["decision"]["scenes"][0]["transition"] = "fade"
            self.assertEqual((await self.call(c, "create", args))["state"], "invalid")
            self.assertEqual((await self.call(c, "status", {"job": "../outside"}))["state"], "invalid")
            self.assertFalse((await self.call(c, "status", {"job": "rex-video-" + "0"*32}))["ok"])
            self.assertEqual(list(self.jobs.iterdir()), [])

    def check_launch(self, edit):
        bridge = self.bridge(self.jobs, self.input if edit else None)
        args = request(edit)
        popen = subprocess.Popen
        with patch.object(subprocess, "Popen") as child:
            def capture(command, **kwargs):
                if command[0] == "ffprobe":
                    return popen(command, **kwargs)
                self.assertEqual(command, [str(SRC / "rex-video"), "run", "--json-stdin"])
                self.assertFalse(kwargs.get("shell"))
                self.assertEqual(kwargs["env"]["REX_VIDEO_DIRECTOR"], "host")
                self.spec = json.load(kwargs["stdin"])
                return child.return_value
            child.side_effect = capture
            result = bridge.edit(args) if edit else bridge.create(args)
        self.assertEqual(result["state"], "running")
        self.assertEqual(self.spec["decision"], args["decision"])
        self.assertEqual(self.spec["director"], "host")
        self.assertEqual(self.spec["mode"], "edit" if edit else "generate")
        self.assertNotIn("split_scenes", self.spec)
        folder = self.jobs / result["job"]
        self.assertEqual(Path(self.spec["out"]), folder / "job")
        if edit:
            copied = Path(self.spec["media"])
            self.assertTrue(copied.is_relative_to(folder))
            self.assertEqual(copied.read_bytes(), self.input.read_bytes())
            self.assertFalse(copied.with_suffix(".srt").exists())
        (folder / "launch.json").write_text('{"state":"invalid"}')
        self.assertEqual(bridge.status({"job": result["job"]})["state"], "failed")

    def test_host_create(self):
        self.check_launch(False)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "requires FFmpeg")
    async def test_authorized_single_input(self):
        subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i",
                        "color=size=160x90:duration=1:rate=24", "-c:v", "mpeg4", self.input], check=True)
        self.input.with_suffix(".srt").write_text("do not copy me")
        async with self.client(shared=True) as c:
            self.assertIn("rex_video_edit", [t.name for t in (await c.list_tools()).tools])
            data = await self.call(c, "catalog", {})
            self.assertEqual(data["input"], dict(id="master", seconds=1, width=160, height=90))
            args = request(True)
            args["decision"]["shots"][0]["end"] = 2
            self.assertEqual((await self.call(c, "edit", args))["state"], "invalid")
            args = request(True)
            args["decision"]["shots"][0]["id"] = str(self.input)
            self.assertEqual((await self.call(c, "edit", args))["state"], "invalid")
            with self.input.open("ab") as out:
                out.write(b"changed")
            self.assertEqual((await self.call(c, "edit", request(True)))["state"], "invalid")
            self.assertEqual(list(self.jobs.iterdir()), [])
        self.check_launch(True)


if __name__ == "__main__":
    unittest.main()
