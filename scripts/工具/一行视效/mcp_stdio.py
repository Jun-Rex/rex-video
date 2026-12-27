"""Optional Rex Video stdio adapter. Run beside the trusted rex-video executable with the official mcp 2 SDK."""
import argparse
import asyncio
import json
import hashlib
import math
from contextlib import contextmanager
import os
from pathlib import Path
import re
import runpy
import secrets
import stat
import subprocess
import tempfile
import threading
import time

os.environ["OTEL_SDK_DISABLED"] = "true"

from jsonschema import Draft202012Validator
from mcp import MCPError, types
from mcp.server import Server
from mcp.server.stdio import stdio_server

REX_ROOT = Path(__file__).resolve().with_name("rex-video")
STYLES = runpy.run_path(str(REX_ROOT.parent / "styles/catalog.py"))
JOB = r"rex-video-[a-f0-9]{32}"
JOB_HINT = "先查 rex_video_catalog。请由当前 AI 编写 decision。异步返回 job，用 rex_video_status 查询，不要重复创建。"


def _object(**properties):
    return dict(type="object", additionalProperties=False, required=list(properties),
                properties=properties)


def _decision_schema(edit=False):
    timing = dict(start=dict(type="number", minimum=0),
                  end=dict(type="number", exclusiveMinimum=0),
                  speed=dict(type="number", minimum=.8, maximum=1.3),
                  transition=dict(type="string", enum=["cut", "fade"]),
                  caption=dict(type="string", description="无字幕时为空字符串"),
                  en=dict(type="string", description="无英文翻译时为空字符串"))
    if edit:
        name = "shots"
        row = _object(id=dict(type="string", enum=["master"]), **timing)
    else:
        name = "scenes"
        row = _object(route=dict(type="string", enum=list(STYLES["NAMES"])),
                      prompt=dict(type="string", minLength=1, description="绘制要求。结构化场景请用 JSON 字符串"),
                      seconds=dict(type="integer", minimum=5, maximum=12), **timing)
    sizes = [1080, 1920]
    axis = dict(type="integer", enum=sizes, description="横版 1920×1080，竖版 1080×1920")
    plan = _object(width=axis, height=axis, fps=dict(type="integer", enum=[24, 30]),
                   **{name: dict(type="array", items=row, minItems=1, **({} if edit else {"maxItems": 6}))})
    return _object(prompt=dict(type="string", minLength=1, maxLength=4000, description="用户原始需求"),
                   decision=plan)


WRITES = types.ToolAnnotations(readOnlyHint=False, destructiveHint=False,
                               idempotentHint=False, openWorldHint=False)
READS = types.ToolAnnotations(readOnlyHint=True, openWorldHint=False)
CATALOG = types.Tool(
    name="rex_video_catalog",
    description=("列出本地程序动画场景与分镜规则。传 route 查单个场景示例。"
                 "若授权单片，另返回时长和尺寸，不传出片名、路径或画面。"),
    inputSchema=dict(type="object", additionalProperties=False,
                     properties=dict(route=dict(type="string", enum=list(STYLES["NAMES"])))),
    annotations=READS)
CREATE = types.Tool(
    name="rex_video_create",
    description=("按用户原话和宿主 AI 给出的 scenes 分镜在本机生成影片。" + JOB_HINT),
    inputSchema=_decision_schema(), annotations=WRITES)
STATUS = types.Tool(
    name="rex_video_status",
    description="查询本机作业。video 相对已授权根目录，review 状态需人工复核。",
    inputSchema=_object(job=dict(type="string", pattern="^" + JOB + "$")), annotations=READS)
EDIT = types.Tool(
    name="rex_video_edit",
    description=("按原片秒数剪辑唯一授权的单片，shots 每镜 id 为 master。不读取同名字幕。"
                 "每次保存整段原片副本。没有画面依据时，不要猜镜头位置。" + JOB_HINT),
    inputSchema=_decision_schema(edit=True), annotations=WRITES)


class Rejected(ValueError):
    pass


def _require(valid, why):
    if not valid:
        raise Rejected(why)


def _checked(path, *, directory):
    info = path.lstat()
    regular = stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode)
    _require(regular and path.resolve(strict=True) == path, "目录或文件有链接，已停止")
    if not directory:
        _require(info.st_nlink == 1, "不读取多重链接文件")
    return info


@contextmanager
def _file(root, identity, path, *, video=False):
    # Open each component relative to an already checked directory. No tree walk.
    parts = path.relative_to(root).parts
    _require(parts and ".." not in parts, "路径越界")
    flags = os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW
    fd = os.open(root, flags)
    try:
        _require(os.path.samestat(identity, os.fstat(fd)), "授权工作根已更改")
        for name in parts[:-1]:
            new = os.open(name, flags, dir_fd=fd)
            os.close(fd)
            fd = new
        st = os.stat(parts[-1], dir_fd=fd, follow_symlinks=False)
        _require(stat.S_ISREG(st.st_mode), "不读取链接和特殊文件")
        if video and st.st_nlink == 2 and parts[-1] == "film.mp4":
            clean = os.stat("clean.mp4", dir_fd=fd, follow_symlinks=False)
            _require(stat.S_ISREG(clean.st_mode) and clean.st_nlink == 2 and os.path.samestat(st, clean),
                     "影片的硬链接不匹配")
        else:
            _require(st.st_nlink == 1, "文件有未授权硬链接")
        with os.fdopen(os.open(parts[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK,
                               dir_fd=fd), "rb") as f:
            live = os.fstat(f.fileno())
            _require(os.path.samestat(st, live) and live.st_nlink == st.st_nlink, "文件已变化")
            yield f
    finally:
        os.close(fd)


def _status(root, identity, path, job):
    with _file(root, identity, path / "rex-video.json") as src:
        packet = src.read(1048577)
        _require(len(packet) <= 1048576, "作业回执过大")
        data = json.loads(packet.decode())
    _require(isinstance(data, dict) and data.get("protocol") == "rex-video/1"
             and data.get("job") == str(path), "CLI 回执与本作业不匹配")
    state = data.get("state")
    if state == "running" and data.get("ok") is False:
        pid = data.get("pid")
        if type(pid) is int and 1 < pid < 2**31:
            try:
                os.kill(pid, 0)  # Liveness check only; no signal is delivered.
            except ProcessLookupError:
                return dict(job=job, state="failed", ok=False, error="执行进程已退出，未收到终态回执")
            except PermissionError:
                pass
        return dict(job=job, ok=False, state=state)
    if data.get("ok") is False and state in ("failed", "unavailable", "invalid"):
        return dict(job=job, state=state, ok=False, error="作业未导出，请查看授权目录内的本地回执")
    _require(data.get("ok") is True and state in ("ready", "review"), "CLI 回执状态不一致")
    video = Path(data.get("video") or "")
    _require(video.is_absolute() and ".." not in video.parts and video.is_relative_to(path)
             and video.suffix.lower() == ".mp4", "影片超出作业范围")
    with _file(root, identity, video, video=True) as f:
        _require(os.fstat(f.fileno()).st_size and
                 hashlib.file_digest(f, "sha256").hexdigest() == data.get("sha256"),
                 "影片为空或与回执 SHA-256 不符")
    return dict(job=job, state=state, ok=True, video=str(video.relative_to(root)),
                review=["请核对作业目录内的本地回执"] if state == "review" else [])


def _fingerprint(file):
    s = os.fstat(file.fileno())
    return s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns


class SharedVideo:
    """The host selects a single file. Check every ancestor; never import sibling captions."""
    def __init__(self, path):
        self.ext = path.suffix.lower()
        _require(path.is_absolute() and self.ext in (".mp4", ".mov"), "需要绝对路径的 MP4 或 MOV")
        self.path = path
        with self._open() as src:
            self.identity = _fingerprint(src)
            _require(self.identity[2] > 0, "共享视频为空")

    def _open(self):
        anchor = Path(self.path.anchor)
        return _file(anchor, anchor.stat(), self.path, video=True)

    def metadata(self):
        # Probe only the already-authorized descriptor. Do not expose tags or names to the host.
        with self._open() as src:
            _require(_fingerprint(src) == self.identity, "共享原片已变更，请重新授权")
            fd = src.fileno()
            data = json.loads(subprocess.check_output(
                ["ffprobe", "-v", "error", "-protocol_whitelist", "file", "-format_whitelist", "mov",
                 "-select_streams", "v:0", "-show_entries",
                 "stream=width,height,duration:stream_side_data=rotation:format=duration",
                 "-of", "json", f"/dev/fd/{fd}"],
                pass_fds=(fd,), timeout=20, stderr=subprocess.DEVNULL))
            _require(_fingerprint(src) == self.identity, "读取期间原片已变更，请重新授权")
        _require(data.get("streams"), "授权媒体没有可读视频轨")
        stream = data["streams"][0]
        duration = float(stream.get("duration") or data.get("format", {}).get("duration") or 0)
        _require(math.isfinite(duration) and duration > 0, "授权视频缺少有效时长")
        w, h = stream.get("width"), stream.get("height")
        if any(row.get("rotation", 0) % 180 for row in stream.get("side_data_list", [])):
            w, h = h, w
        return dict(id="master", width=w, height=h, seconds=duration)

    def copy_to(self, folder):
        # No path from the prompt or the MCP call is used in this operation.
        with self._open() as src:
            _require(_fingerprint(src) == self.identity, "共享原片已变更，请重新授权")
            private = folder / "input"
            private.mkdir(mode=0o700)
            dest = private / ("source" + self.ext)
            size = self.identity[2]
            digest = hashlib.sha256()
            with dest.open("xb") as out:
                left = size
                while left:
                    block = src.read(min(1024 * 1024, left))
                    _require(block, "共享原片在复制期间变更")
                    out.write(block)
                    digest.update(block)
                    left -= len(block)
            _require(_fingerprint(src) == self.identity, "共享原片在复制期间变更")
        with _file(folder, _checked(folder, directory=True), dest) as check:
            _require(hashlib.file_digest(check, "sha256").digest() == digest.digest(), "源副本核验失败")
        return dest, size


class Bridge:
    def __init__(self, root, shared=None):
        _require(root.is_absolute() and root.parent != root, "请指定绝对路径的专用工作目录")
        self.root = root
        self.identity = _checked(root, directory=True)
        self.shared = SharedVideo(shared) if shared is not None else None
        _require(REX_ROOT.is_file() and not REX_ROOT.is_symlink() and os.access(REX_ROOT, os.X_OK),
                 "缺少与本桥接同目录的 rex-video 可执行文件")

    def _verify_root(self):
        _require(os.path.samestat(self.identity, _checked(self.root, directory=True)),
                 "授权工作根已变化，请重启桥接")

    def catalog(self, args):
        self._verify_root()
        route = args.get("route")
        _require(not args or (set(args) == {"route"} and isinstance(route, str)
                              and route in STYLES["NAMES"]), "请只传一个有效场景 route，或空对象")
        result = dict(ok=True, director="host", routes=[
            dict(id=k, name=v, menu=STYLES["STYLES"].get(k, {}).get("menu", ""))
            for k, v in STYLES["NAMES"].items() if not route or k == route],
            rules=("每镜 5–12 整秒，flower 和 domino 固定 9 秒。完整镜头 start=0，end=seconds，"
                   "speed=1，首镜 transition=cut，后续可用 fade。无字幕时 caption 和 en 均为空字符串。"
                   "机械和骨牌需要额外资产。输入视频剪辑的 start 和 end 使用原片时间轴的秒数。"))
        if route:
            result["example"] = STYLES["STYLES"].get(route, {}).get("example")
            guide = runpy.run_path(str(REX_ROOT.parent / "styles/composition.py"))
            result["instructions"] = guide["instructions"]("", route, [])
        if self.shared:
            result["input"] = self.shared.metadata()
        return result

    def create(self, args):
        return self._launch(args, "generate")

    def edit(self, args):
        _require(self.shared is not None, "没有授权单片")
        return self._launch(args, "edit")

    def _launch(self, args, mode):
        tool = EDIT if mode == "edit" else CREATE
        # The SDK advertises the schema but clients need not enforce it.
        error = next(Draft202012Validator(tool.input_schema).iter_errors(args), None)
        if error:
            field = ".".join(map(str, error.path)) or "prompt + decision"
            raise Rejected(f"请按 {tool.name} 的 schema 提交 {field}，不接受额外字段")
        prompt, decision = args["prompt"], args["decision"]
        _require(prompt.strip() and "\0" not in prompt, "请提供非空提示词")
        _require(decision["width"] != decision["height"], "请使用横版或竖版 1080p")
        rows = decision["shots"] if mode == "edit" else decision["scenes"]
        duration = self.shared.metadata()["seconds"] if mode == "edit" else None
        _require(rows[0]["transition"] == "cut", "首镜请使用 cut")
        for row in rows:
            if mode == "generate" and row["route"] in ("flower", "domino"):
                _require(row["seconds"] == 9, "flower 和 domino 仅支持 9 秒")
            limit = duration if duration is not None else row["seconds"]
            _require(0 <= row["start"] < row["end"] <= limit, "入出点必须在镜头或授权原片时长内")
        self._verify_root()
        job = "rex-video-" + secrets.token_hex(16)
        folder = self.root / job
        folder.mkdir(mode=0o700)
        _checked(folder, directory=True)
        out = folder / "job"
        _require(not os.path.lexists(out), "作业已存在")
        spec = dict(mode=mode, director="host", prompt=prompt, decision=decision, out=str(out))
        response = dict(job=job, ok=False, state="running")
        if mode == "edit":
            dest, size = self.shared.copy_to(folder)
            self._verify_root()
            spec["media"] = str(dest)
            response["source_copy_bytes"] = size
        packet = json.dumps(spec, ensure_ascii=False, allow_nan=False).encode()
        # File-backed stdin lets the CLI continue after disconnection without inheriting MCP pipes.
        with tempfile.TemporaryFile(dir=folder) as src, (folder / "launch.json").open("xb") as log:
            src.write(packet)
            src.seek(0)
            child = subprocess.Popen([str(REX_ROOT), "run", "--json-stdin"], cwd=REX_ROOT.parent,
                                     env=dict(os.environ, REX_VIDEO_DIRECTOR="host"),
                                     stdin=src, stdout=log, stderr=subprocess.DEVNULL,
                                     start_new_session=True, close_fds=True)
        threading.Thread(target=child.wait, daemon=True).start()
        return response

    def status(self, args):
        job = args.get("job")
        _require(set(args) == {"job"} and isinstance(job, str) and re.fullmatch(JOB, job),
                 "请提供 rex_video_create 返回的作业编号")
        self._verify_root()
        folder = self.root / job
        _checked(folder, directory=True)
        marker = _checked(folder / "launch.json", directory=False)
        path = folder / "job"
        if not os.path.lexists(path / "rex-video.json"):
            if marker.st_size == 0 and time.time() - marker.st_mtime < 30:
                return dict(job=job, ok=False, state="running")
            return dict(job=job, state="failed", ok=False, error="提交失败，请检查分镜和本机启动回执")
        return _status(self.root, self.identity, path, job)


def make_server(bridge):
    methods = {CATALOG.name: bridge.catalog, CREATE.name: bridge.create, STATUS.name: bridge.status}
    tools = [CATALOG, CREATE, STATUS]
    if bridge.shared is not None:
        methods[EDIT.name] = bridge.edit
        tools.append(EDIT)

    async def list_tools(ctx, params):
        return types.ListToolsResult(tools=tools)

    async def call(ctx, params):
        method = methods.get(params.name)
        if method is None:
            raise MCPError(-32602, "未知工具")
        try:
            _require(params.arguments is None or isinstance(params.arguments, dict), "参数必须是对象")
            data = await asyncio.to_thread(method, params.arguments or {})
        except Rejected as exc:
            data = dict(ok=False, state="invalid", error=str(exc))
        except (OSError, ValueError, TypeError, RuntimeError, subprocess.SubprocessError):
            data = dict(ok=False, state="unavailable", error="本地作业或回执不可用，请检查作业编号、目录和 CLI")
        return types.CallToolResult(content=[types.TextContent(text=json.dumps(data, ensure_ascii=False))],
                                    structuredContent=data, isError="error" in data)

    return Server("rex-video", version="2.0.0", on_list_tools=list_tools, on_call_tool=call)


async def main():
    parser = argparse.ArgumentParser(prog='rex-video mcp', allow_abbrev=False)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--input", type=Path, action="append", default=[])
    args = parser.parse_args()
    if len(args.input) > 1:
        parser.error("最多显式共享一条本机视频")
    try:
        server = make_server(Bridge(args.root, args.input[0] if args.input else None))
    except (Rejected, OSError, RuntimeError):
        parser.error("请核对授权目录、同层 rex-video 程序和可选的单条 MP4/MOV 绝对路径")
    async with stdio_server() as (read, write):
        await server.run(read, write, server.create_initialization_options())


if __name__ == "__main__":
    asyncio.run(main())
