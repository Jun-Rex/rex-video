"""Optional Rex Video stdio adapter. Run beside the trusted rex-video executable with the official mcp 2 SDK."""
import argparse
import asyncio
import base64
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
STUDIO_ID = r"[a-zA-Z][a-zA-Z0-9_-]{0,31}"
STUDIO_KINDS = ["html", "svg", "canvas", "three", "jsx", "preset"]
STUDIO_DRIVER = REX_ROOT.parents[2] / "studio" / "driver.py"
DIRECTIONS = runpy.run_path(str(STUDIO_DRIVER.with_name("directions.py")))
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


def _studio_schema():
    spec = dict(type="object", additionalProperties=False)
    logo = dict(**spec, properties=dict(
        src=dict(type="string", maxLength=3000023, pattern=r"^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$",
                 description="仅限用户授权的内嵌 PNG、JPEG 或 WebP，不接受路径或网址"),
        position=dict(type="string", enum=["top-left", "top-right", "bottom-left", "bottom-right"]),
        width=dict(type="number", exclusiveMinimum=0, maximum=1),
        opacity=dict(type="number", exclusiveMinimum=0, maximum=1)))
    colors = dict(**spec, properties={key: {} for key in ("primary", "secondary", "accent", "background", "foreground", "muted")},
                  description="使用 #RRGGBB 或不透明 sRGB 颜色对象")
    fonts = dict(**spec, properties=dict(heading={}, body={}), description="本机字体族名或字体栈")
    brand = dict(description="按项目、候选、镜头继承的风格。局部覆盖，false 停用该层的品牌。",
                 anyOf=[{"const": False}, dict(**spec, properties=dict(
                     name=dict(type="string"), colors=colors, fonts=fonts,
                     motion=dict(type="object"), tokens=dict(type="object", description="内嵌的 DTCG 设计令牌"),
                     logo=dict(anyOf=[{"const": False}, logo])))])
    source = dict(type="string", minLength=1, description="完整的本地场景代码或文档，不接受文件路径或程序命令")
    seconds = dict(type="number", minimum=.1, maximum=120)
    props = dict(type="object", description="仅提供场景数据。不要传本机文件或身份信息")
    scene = dict(**spec, properties=dict(kind=dict(type="string", enum=STUDIO_KINDS),
                                         source=source, preset=dict(type="string", minLength=1),
                                         seconds=seconds, props=props, brand=brand),
                 required=["kind", "seconds"],
                 oneOf=[{"required": ["preset"], "properties": {"kind": {"const": "preset"}},
                         "not": {"required": ["source"]}},
                        {"required": ["source"], "not": {"anyOf": [{"required": ["preset"]},
                            {"properties": {"kind": {"const": "preset"}}}]}}])
    scenes = dict(type="array", minItems=1, maxItems=64, items=scene)
    name = dict(type="string", pattern=f"^{STUDIO_ID}$")
    axis = dict(type="integer", minimum=64, maximum=4096, multipleOf=2)
    variant = dict(**spec, required=["id", "scenes"], properties=dict(id=name, scenes=scenes, brand=brand))
    variants = dict(type="array", minItems=2, maxItems=4, items=variant)
    settings = dict(width=axis, height=axis, fps=dict(type="integer", minimum=1, maximum=60),
                    format=dict(type="string", enum=["mp4", "webm", "mov", "png"]),
                    background=dict(type="string", pattern="^#[0-9a-fA-F]{6}$"),
                    preview=dict(type="boolean"), brand=brand,
                    audit_frames=dict(type="array", items=dict(type="integer", minimum=0),
                                      description="额外检查的全片帧号，首帧为 0"))
    new = dict(**spec, properties=dict(**settings, scenes=scenes, variants=variants),
               oneOf=[{"required": ["scenes"]}, {"required": ["variants"]}])
    patch = dict(**spec, required=["scene"], minProperties=2,
                 properties=dict(scene=dict(type="integer", minimum=0), **scene["properties"]))
    pick = dict(**spec, required=["select"], properties=dict(**settings, select=name, reason=dict(type="string"),
                                                               patches=dict(type="array", items=patch), append=scenes))
    return dict(**spec, required=["prompt", "decision"],
                properties=dict(prompt=dict(type="string", minLength=1, maxLength=4000),
                                decision=dict(oneOf=[new, pick]),
                                previous=dict(type="string", pattern=f"^{JOB}$", description="上次返回的 studio 作业编号"),
                                use_audio=dict(type="boolean", description="使用服务启动时唯一授权的 WAV，仅限新作业")))


WRITES = types.ToolAnnotations(readOnlyHint=False, destructiveHint=False,
                               idempotentHint=False, openWorldHint=False)
READS = types.ToolAnnotations(readOnlyHint=True, openWorldHint=False)
CATALOG = types.Tool(
    name="rex_video_catalog",
    description=("列出本地程序动画场景与行业参考。传 route 查场景示例，prompt 查可选创意，direction 查行业详情。"
                 "这三个参数每次选一个，创意查询不会启动渲染。"
                 "若授权单片，另返回时长和尺寸。若授权 WAV，返回本地节奏摘要。均不返回文件名、路径、画面或声音。"),
    inputSchema=dict(type="object", additionalProperties=False,
                     properties=dict(route=dict(type="string", enum=list(STYLES["NAMES"])),
                                     prompt=dict(type="string", minLength=1, maxLength=4000,
                                                 description="用户需求，返回至多两类可选构图和动作建议"),
                                     direction=dict(type="string", enum=[row["id"] for row in DIRECTIONS["catalog"]()],
                                                    description="行业参考编号，与场景 route 独立"))),
    annotations=READS)
CREATE = types.Tool(
    name="rex_video_create",
    description=("按用户原话和宿主 AI 给出的 scenes 分镜在本机生成影片。" + JOB_HINT),
    inputSchema=_decision_schema(), annotations=WRITES)
STUDIO = types.Tool(
    name="rex_video_studio",
    description=("提交离线动画或商业预设。先查 rex_video_catalog。单镜或多镜用 scenes，多方向用 variants。"
                 "用 brand 继承品牌或局部覆盖，audit_frames 指定额外检查的全片帧号。"
                 "状态 awaiting_selection 时查看 board 后用 previous=作业编号和 decision.select 选版，"
                 "patches 仅改指定镜头，scene 从 0 开始。append 追加镜头，单版修改 select=main。" + JOB_HINT),
    inputSchema=_studio_schema(), annotations=WRITES)
STATUS = types.Tool(
    name="rex_video_status",
    description="查询本机作业。路径相对于授权根目录，diagnostics 提供检查提示的帧号与镜号。仅在已获准向当前客户端展示预览时传 image=true，读取该作业的抽帧拼图。",
    inputSchema=dict(type="object", additionalProperties=False, required=["job"],
                     properties=dict(job=dict(type="string", pattern="^" + JOB + "$"),
                                     image=dict(type="boolean", description="显式将预览 JPEG 传给当前 MCP 客户端"),
                                     sheet=dict(type="string", enum=["board", "seams"], description="抽帧或切点"),
                                     page=dict(type="integer", minimum=1, description="图片页序，从 1 开始"))),
    annotations=READS)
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


def _receipt(root, identity, path):
    with _file(root, identity, path / "rex-video.json") as src:
        packet = src.read(1048577)
        _require(len(packet) <= 1048576, "作业回执过大")
        data = json.loads(packet.decode())
    _require(isinstance(data, dict) and data.get("protocol") == "rex-video/1"
             and data.get("job") == str(path), "CLI 回执与本作业不匹配")
    return data


def _verify_pngs(root, identity, path, count):
    # Match the driver's 600 s × 60 fps limit. Never take filenames from the receipt.
    _require(type(count) is int and 1 <= count <= 36000, "PNG 帧数无效")
    with _file(root, identity, path / "run/png-hashes.json") as manifest:
        _require(os.fstat(manifest.fileno()).st_size <= 4194304, "PNG 清单过大")
        hashes = json.load(manifest)
    _require(isinstance(hashes, list) and len(hashes) == count, "PNG 数量与回执不匹配")
    for i, digest in enumerate(hashes):
        try:
            with _file(root, identity, path / f"run/frames/{i:06d}.png") as frame:
                _require(os.fstat(frame.fileno()).st_size > 0 and
                         hashlib.file_digest(frame, "sha256").hexdigest() == digest,
                         f"PNG 第 {i} 帧与回执不匹配")
        except FileNotFoundError:
            raise Rejected(f"PNG 第 {i} 帧缺失") from None


def _pages(root, identity, path, data):
    if not data.get("report"):
        return {"board": 1, "seams": int(bool(data.get("seams")))}
    # The renderer paginates long shots. The report supplies counts, never paths to open.
    with _file(root, identity, path / "run/review/report.json") as f:
        _require(os.fstat(f.fileno()).st_size <= 8388608, "抽帧记录过大")
        files = json.load(f)["files"]
    pages = {}
    for key in ("board", "seams"):
        names = files[key]
        _require(isinstance(names, list) and names == [_sheet_name(key, i+1) for i in range(len(names))],
                 "拼图页号与作业记录不匹配")
        pages[key] = len(names)
    return pages


def _sheet_name(sheet, page):
    return f"{sheet}.jpg" if page == 1 else f"{sheet}-{page}.jpg"


def _status(root, identity, path, job):
    data = _receipt(root, identity, path)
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
    _require(data.get("ok") is True and state in ("ready", "review", "awaiting_selection"), "CLI 回执状态不一致")
    result = dict(job=job, state=state, ok=True)
    if data.get("mode") == "studio":
        board = path / "run/review/board.jpg"
        _require(data.get("board") == str(board), "预览图不在作业范围内")
        with _file(root, identity, board) as f:
            _require(hashlib.file_digest(f, "sha256").hexdigest() == data.get("board_sha256"),
                     "预览图与回执不匹配")
        result.update(mode="studio", board=str(board.relative_to(root)), audio=bool(data.get("audio")),
                      pages=_pages(root, identity, path, data))
        if data.get("seams"):
            seams = path / "run/review/seams.jpg"
            _require(data["seams"] == str(seams), "切点拼图不在作业范围内")
            with _file(root, identity, seams) as f:
                _require(f.read(3) == b"\xff\xd8\xff", "切点拼图不可用")
            result["seams"] = str(seams.relative_to(root))
        # Only expose bounded diagnostic labels; never forward untrusted receipt text.
        notes = []
        for issue in data.get("review", []):
            if not isinstance(issue, dict):
                continue
            note = {k: v for k, v in issue.items()
                    if (k in ("variant", "code", "severity") and isinstance(v, str)
                        and re.fullmatch(r"[A-Za-z0-9_-]{1,64}", v))
                    or (k in ("frame", "end", "scene") and type(v) is int and 0 <= v < 36000)}
            if "code" in note:
                notes.append(note)
        if notes:
            result.update(diagnostics=notes[:80], diagnostic_count=len(notes))
        ids = data.get("ids") or ["main"]
        _require(isinstance(ids, list) and all(isinstance(i, str) and re.fullmatch(STUDIO_ID, i)
                                              for i in ids), "作业方向编号无效")
        result["ids"] = ids
        if state == "awaiting_selection":
            return result
        master = Path(data.get("master") or "")
        if master == path / "run/frames":
            _require(data.get("format") == "png", "母版格式与目录不匹配")
            _checked(master, directory=True)
            _verify_pngs(root, identity, path, data.get("frame_count"))
        else:
            _require(master.parent == path / "run/result" and master.suffix in (".mp4", ".mov", ".webm")
                     and master.suffix[1:] == data.get("format"), "母版路径或格式与作业不符")
            with _file(root, identity, master, video=True) as f:
                _require(os.fstat(f.fileno()).st_size > 0, "母版为空")
                if str(master) != data.get("video"):
                    _require(hashlib.file_digest(f, "sha256").hexdigest() == data.get("master_sha256"),
                             "母版与回执不匹配")
        result["master"] = str(master.relative_to(root))
    _require(state in ("ready", "review"), "等待选版只适用于 studio")
    video = Path(data.get("video") or "")
    _require(video.is_absolute() and ".." not in video.parts and video.is_relative_to(path)
             and video.suffix.lower() == ".mp4", "影片超出作业范围")
    with _file(root, identity, video, video=True) as f:
        _require(os.fstat(f.fileno()).st_size and
                 hashlib.file_digest(f, "sha256").hexdigest() == data.get("sha256"),
                 "影片为空或与回执 SHA-256 不符")
    result.update(video=str(video.relative_to(root)),
                  review=["请核对作业目录内的本地回执"] if state == "review" else [])
    return result


def _fingerprint(file):
    s = os.fstat(file.fileno())
    return s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns


class SharedVideo:
    """The host selects a single file. Check every ancestor; never import sibling captions."""
    extensions = (".mp4", ".mov")

    def __init__(self, path):
        self.ext = path.suffix.lower()
        _require(path.is_absolute() and self.ext in self.extensions, "授权媒体路径或扩展名无效")
        self.path = path
        with self._open() as src:
            self.identity = _fingerprint(src)
            _require(self.identity[2] > 0, "共享媒体为空")

    def _open(self):
        anchor = Path(self.path.anchor)
        return _file(anchor, anchor.stat(), self.path, video=True)

    def metadata(self):
        # Probe only the already-authorized descriptor. Do not expose tags or names to the host.
        with self._open() as src:
            _require(_fingerprint(src) == self.identity, "共享媒体已变更，请重新授权")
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
            _require(_fingerprint(src) == self.identity, "共享媒体已变更，请重新授权")
            private = folder / "input"
            private.mkdir(mode=0o700)
            dest = private / ("source" + self.ext)
            size = self.identity[2]
            digest = hashlib.sha256()
            with dest.open("xb") as out:
                left = size
                while left:
                    block = src.read(min(1024 * 1024, left))
                    _require(block, "共享媒体在复制期间变更")
                    out.write(block)
                    digest.update(block)
                    left -= len(block)
            _require(_fingerprint(src) == self.identity, "共享媒体在复制期间变更")
        with _file(folder, _checked(folder, directory=True), dest) as check:
            _require(hashlib.file_digest(check, "sha256").digest() == digest.digest(), "源副本核验失败")
        return dest, size


class SharedAudio(SharedVideo):
    extensions = (".wav",)

    def metadata(self):
        with self._open() as src:
            _require(_fingerprint(src) == self.identity, "共享音频已变更，请重新授权")
            fd = src.fileno()
            info = json.loads(subprocess.check_output(
                ["ffprobe", "-v", "error", "-protocol_whitelist", "file", "-f", "wav",
                 "-show_entries", "format=duration", "-of", "json", f"/dev/fd/{fd}"],
                pass_fds=(fd,), timeout=20, stderr=subprocess.DEVNULL))
        seconds = float(info.get("format", {}).get("duration", 0))
        _require(math.isfinite(seconds) and seconds > 0, "需要可读取的 WAV 音频")
        return dict(seconds=seconds)

    def brief(self, root):
        with self._open() as src:
            _require(_fingerprint(src) == self.identity, "共享音轨已更改，请重新授权")
        if not hasattr(self, "_brief"):
            result = self.metadata()
            # Only analyze the startup-authorized WAV. Never expose its bytes, hashes or name.
            with tempfile.TemporaryDirectory(dir=root) as directory:
                tmp = Path(directory)
                wav, _ = self.copy_to(tmp)
                try:
                    data = runpy.run_path(str(STUDIO_DRIVER))["audio_brief"](tmp, wav)
                except (ImportError, OSError, RuntimeError, subprocess.SubprocessError):
                    result["analysis"] = "unavailable"
                else:
                    result.update(analyzed_s=data["analyzed_s"], tempo=data["tempo"],
                                  action_times=data["action_times"][:24], cut_times=data["cut_times"][:24],
                                  pause_times=[row["t"] for row in data["pauses"][:12]])
            self._brief = result
        return self._brief

    def matches(self, digest):
        with self._open() as src:
            return (_fingerprint(src) == self.identity and
                    hashlib.file_digest(src, "sha256").hexdigest() == digest and
                    _fingerprint(src) == self.identity)


class Bridge:
    def __init__(self, root, shared=None, audio=None):
        _require(root.is_absolute() and root.parent != root, "请指定绝对路径的专用工作目录")
        self.root = root
        self.identity = _checked(root, directory=True)
        self.shared = SharedVideo(shared) if shared is not None else None
        self.audio = SharedAudio(audio) if audio is not None else None
        _require(REX_ROOT.is_file() and not REX_ROOT.is_symlink() and os.access(REX_ROOT, os.X_OK),
                 "缺少与本桥接同目录的 rex-video 可执行文件")

    def _verify_root(self):
        _require(os.path.samestat(self.identity, _checked(self.root, directory=True)),
                 "授权工作根已变化，请重启桥接")

    def catalog(self, args):
        self._verify_root()
        _require(len(args) <= 1 and Draft202012Validator(CATALOG.input_schema).is_valid(args),
                 "只传 route、prompt 或 direction 之一，或空对象")
        # Creative lookup needs no shared footage or audio. Return only trusted reference material.
        if "prompt" in args:
            return dict(ok=True, director="host", directions=DIRECTIONS["catalog"](),
                        suggestions=DIRECTIONS["suggest"](args["prompt"]))
        if "direction" in args:
            return dict(ok=True, director="host", direction=DIRECTIONS["detail"](args["direction"]))
        route = args.get("route")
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
        if not route:
            result["directions"] = DIRECTIONS["catalog"]()
            result["studio"] = dict(
                kinds=STUDIO_KINDS, formats=["mp4", "mov", "webm", "png"],
                presets=runpy.run_path(str(STUDIO_DRIVER))["catalog"](),
                rules=("使用偶数宽高 64–4096，合计不超过 9437184 像素。fps 1–60，单镜 0.1–120 秒。"
                       "html 定义 window.render(ctx)，canvas 与 three 定义 function render(ctx)，"
                       "svg 提交独立文档，jsx 提交单文件组件。ctx 提供 frame、time、progress、duration、"
                       "width、height、fps、props、brand、cues 和 pulse。禁用外部链接、文件及网络。"
                       "preset 提交 preset 名和 props。多方向用 variants，单版先看图设 preview=true。"))
            if self.audio:
                result["studio"]["audio"] = self.audio.brief(self.root)
        if self.shared:
            result["input"] = self.shared.metadata()
        return result

    def create(self, args):
        return self._launch(args, "generate")

    def edit(self, args):
        _require(self.shared is not None, "没有授权单片")
        return self._launch(args, "edit")

    def studio(self, args):
        return self._launch(args, "studio")

    def _studio_parent(self, args):
        decision = args["decision"]
        parent = args.get("previous")
        _require(bool(parent) == ("select" in decision), "请同时提供 previous 和 decision.select")
        if not parent:
            _require(not args.get("use_audio") or self.audio is not None, "未授权 WAV 音轨")
            if args.get("use_audio"):
                self.audio.metadata()
            return None, args.get("use_audio", False)
        _require(not args.get("use_audio"), "选版自动沿用原作业音轨")
        status = self.status({"job": parent})
        _require(status.get("ok") and status.get("mode") == "studio", "只允许已完成或待选版的 studio 作业")
        _require(decision["select"] in status["ids"], "请选择该作业已有的方向")
        previous = self.root / parent / "job"
        if status.get("audio"):
            receipt = _receipt(self.root, self.identity, previous)
            _require(self.audio and self.audio.matches(receipt.get("audio_sha256")), "原作业的 WAV 未授权或已变更")
        return previous, status["audio"]

    def _check_legacy(self, mode, decision):
        _require(decision["width"] != decision["height"], "请使用横版或竖版 1080p")
        rows = decision["shots"] if mode == "edit" else decision["scenes"]
        duration = self.shared.metadata()["seconds"] if mode == "edit" else None
        _require(rows[0]["transition"] == "cut", "首镜请使用 cut")
        for row in rows:
            if mode == "generate" and row["route"] in ("flower", "domino"):
                _require(row["seconds"] == 9, "flower 和 domino 仅支持 9 秒")
            limit = duration if duration is not None else row["seconds"]
            _require(0 <= row["start"] < row["end"] <= limit, "入出点必须在镜头或授权原片时长内")

    def _launch(self, args, mode):
        tool = {"edit": EDIT, "generate": CREATE, "studio": STUDIO}[mode]
        # The SDK advertises the schema but clients need not enforce it.
        error = next(Draft202012Validator(tool.input_schema).iter_errors(args), None)
        if error:
            field = ".".join(map(str, error.path)) or "prompt + decision"
            raise Rejected(f"请按 {tool.name} 的 schema 提交 {field}，不接受额外字段")
        prompt, decision = args["prompt"], args["decision"]
        _require(prompt.strip() and "\0" not in prompt, "请提供非空提示词")
        if mode == "studio":
            prior, use_audio = self._studio_parent(args)
        else:
            self._check_legacy(mode, decision)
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
        if mode == "studio":
            if prior:
                spec["previous"] = str(prior)
            if use_audio:
                dest, size = self.audio.copy_to(folder)
                self._verify_root()
                spec["audio"] = str(dest)
                response["audio_copy_bytes"] = size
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
        _require(not set(args) - {"job", "image", "sheet", "page"} and isinstance(args.get("image", False), bool)
                 and isinstance(job, str) and re.fullmatch(JOB, job), "请提供工具返回的作业编号")
        if "sheet" in args or "page" in args:
            _require(args.get("image") and args.get("sheet", "board") in ("board", "seams") and
                     type(args.get("page", 1)) is int and args.get("page", 1) > 0,
                     "需传 image=true，sheet 为 board 或 seams，page 为正整数")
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

    def image(self, data, sheet, page):
        _require(1 <= page <= data["pages"][sheet], "该拼图页不存在，请检查 pages")
        path = self.root / data["job"] / "job"
        packet = _receipt(self.root, self.identity, path)
        name = _sheet_name(sheet, page)
        digest = packet["board_sha256"] if name == "board.jpg" else packet.get("sheet_hashes", {}).get(name)
        _require(isinstance(digest, str) and len(digest) == 64, "缺少该页的完整性记录，请在本机查看")
        with _file(self.root, self.identity, path / "run/review" / name) as src:
            image = src.read(4194305)
            _require(len(image) <= 4194304 and image.startswith(b"\xff\xd8\xff") and
                     hashlib.sha256(image).hexdigest() == digest,
                     "预览图不可用，请在本机查看")
        return types.ImageContent(data=base64.b64encode(image).decode("ascii"), mime_type="image/jpeg")


def make_server(bridge):
    methods = {CATALOG.name: bridge.catalog, CREATE.name: bridge.create, STATUS.name: bridge.status}
    methods[STUDIO.name] = bridge.studio
    tools = [CATALOG, CREATE, STATUS, STUDIO]
    if bridge.shared is not None:
        methods[EDIT.name] = bridge.edit
        tools.append(EDIT)

    async def list_tools(ctx, params):
        return types.ListToolsResult(tools=tools)

    async def call(ctx, params):
        method = methods.get(params.name)
        if method is None:
            raise MCPError(-32602, "未知工具")
        image = None
        try:
            _require(params.arguments is None or isinstance(params.arguments, dict), "参数必须是对象")
            data = await asyncio.to_thread(method, params.arguments or {})
            if params.name == STATUS.name and (params.arguments or {}).get("image") and data.get("board"):
                image = await asyncio.to_thread(bridge.image, data, params.arguments.get("sheet", "board"),
                                                params.arguments.get("page", 1))
        except Rejected as exc:
            data = dict(ok=False, state="invalid", error=str(exc))
        except (OSError, ValueError, TypeError, KeyError, RuntimeError, subprocess.SubprocessError):
            data = dict(ok=False, state="unavailable", error="本地作业或回执不可用，请检查作业编号、目录和 CLI")
        content = [types.TextContent(text=json.dumps(data, ensure_ascii=False))]
        if image:
            content.append(image)
        return types.CallToolResult(content=content,
                                    structuredContent=data, isError="error" in data)

    return Server("rex-video", version="3.1.0", on_list_tools=list_tools, on_call_tool=call)


async def main():
    parser = argparse.ArgumentParser(prog='rex-video mcp', allow_abbrev=False)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--input", type=Path, action="append", default=[])
    parser.add_argument("--audio", type=Path, action="append", default=[])
    args = parser.parse_args()
    if len(args.audio) > 1:
        parser.error("最多显式共享一条 WAV")
    if len(args.input) > 1:
        parser.error("最多显式共享一条本机视频")
    try:
        server = make_server(Bridge(args.root, args.input[0] if args.input else None,
                                    args.audio[0] if args.audio else None))
    except (Rejected, OSError, RuntimeError):
        parser.error("请核对授权目录、同层 rex-video 程序和可选的授权 MP4/MOV 与 WAV 绝对路径")
    async with stdio_server() as (read, write):
        await server.run(read, write, server.create_initialization_options())


if __name__ == "__main__":
    asyncio.run(main())
