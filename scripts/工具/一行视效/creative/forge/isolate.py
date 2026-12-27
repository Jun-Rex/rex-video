"""强制由 macOS sandbox-exec 启动受限绘图解释器。没有非沙箱回退。"""
import ctypes
import json
import math
import os
from pathlib import Path
import selectors
import subprocess
import sys
import time

_ROOT = Path(__file__).resolve().parent
_SANDBOX = "/usr/bin/sandbox-exec"
_BATCH = 24
_WALL = 12.0
_OUTPUT = 12 * 1024 * 1024
_RSS = 256 * 1024 * 1024

# Only dyld's system bootstrap rules, not the broad system.sb or a home-directory profile.
_PROFILE = """
(version 1)
(deny default)
(import "dyld-support.sb")
(allow process-exec (literal (param "PY")))
(allow file-read* file-map-executable (literal (param "PY")) (literal (param "FRAME"))
    (subpath (param "LIB")))
(deny file-read* file-map-executable (subpath (param "SITE")))
(allow file-read* (literal (param "WORK")) (literal (param "LANG")))
"""


def _command():
    if sys.platform != "darwin" or not os.access(_SANDBOX, os.X_OK):
        raise RuntimeError("需要 macOS sandbox-exec，已停止采样")
    base = Path(sys.base_prefix).resolve(strict=True)
    lib = base / "lib" / f"python{sys.version_info.major}.{sys.version_info.minor}"
    app = base / "Resources/Python.app/Contents/MacOS/Python"
    py = app if app.is_file() else Path(sys.executable).resolve(strict=True)
    paths = dict(PY=py, FRAME=base / "Python", LIB=lib, SITE=lib / "site-packages",
                 WORK=_ROOT / "worker.py", LANG=_ROOT / "language.py")
    for key in ("WORK", "LANG"):
        if not paths[key].is_file() or paths[key].is_symlink():
            raise RuntimeError(f"受信文件缺失或为链接：{paths[key].name}")
    if not lib.is_dir() or lib.is_symlink() or py.is_symlink():
        raise RuntimeError("未能确认本机 Python 运行库，已停止采样")
    cmd = [_SANDBOX, "-p", _PROFILE]
    for name, path in paths.items():
        cmd.extend(("-D", f"{name}={path}"))
    return [*cmd, str(py), "-IBS", str(paths["WORK"])]


def _pipe(cmd, request):
    # Darwin proc_taskinfo (sys/proc_info.h). RSS is the second uint64, in bytes.
    probe = ctypes.CDLL("/usr/lib/libproc.dylib").proc_pidinfo
    probe.argtypes = (ctypes.c_int, ctypes.c_int, ctypes.c_uint64, ctypes.c_void_p, ctypes.c_int)
    info = (ctypes.c_uint64 * 12)()
    size = ctypes.sizeof(info)
    stop = time.monotonic() + _WALL
    data = bytearray()
    monitored = False
    with subprocess.Popen(cmd, env={}, cwd="/", close_fds=True, bufsize=0, stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT) as child:
        try:
            with selectors.DefaultSelector() as poll:
                for f, event in ((child.stdout, selectors.EVENT_READ), (child.stdin, selectors.EVENT_WRITE)):
                    os.set_blocking(f.fileno(), False)
                    poll.register(f, event)
                while poll.get_map():
                    if time.monotonic() >= stop:
                        raise RuntimeError("绘图采样超时")
                    if child.poll() is None:
                        if probe(child.pid, 4, 0, info, size) != size:
                            # During exit proc_pidinfo can stop reporting just before waitpid.
                            try:
                                child.wait(timeout=.02)
                            except subprocess.TimeoutExpired as exc:
                                raise RuntimeError("无法核验采样进程内存，已停止") from exc
                        else:
                            monitored = True
                            if info[1] > _RSS:
                                raise RuntimeError("采样进程内存超限")
                    for key, event in poll.select(.02):
                        if event == selectors.EVENT_WRITE:
                            try:
                                request = request[os.write(key.fd, request):]
                            except BrokenPipeError:
                                request = b""
                            if not request:
                                poll.unregister(key.fileobj)
                                child.stdin.close()
                        else:
                            block = os.read(key.fd, 65536)
                            if not block:
                                poll.unregister(key.fileobj)
                            data.extend(block)
                            if len(data) > _OUTPUT:
                                raise RuntimeError("绘图输出超过 12 MiB，请减小批量")
            child.wait(timeout=max(0, stop-time.monotonic()))
        except subprocess.TimeoutExpired as exc:
            raise RuntimeError("绘图采样超时") from exc
        finally:
            if child.poll() is None:
                child.kill()
                child.wait()
    if child.returncode:
        text = data.decode(errors="replace").strip()
        raise RuntimeError(f"沙箱采样停止（{child.returncode}）{text[-320:]}")
    if not monitored:
        raise RuntimeError("未能核验采样进程内存，拒绝使用结果")
    return bytes(data)


def _valid(x, low, high):
    return type(x) in (int, float) and low <= x <= high and math.isfinite(x)


def sample(code: str, times: list[float], aspect: float) -> list[list[list]]:
    """输入仅经 stdin。按传入顺序返回每个归一化时间点的绘图指令。"""
    if not isinstance(code, str) or len(code.encode()) > 16384:
        raise ValueError("源文本上限 16 KiB")
    if not isinstance(times, list) or not 1 <= len(times) <= _BATCH or not all(
            _valid(t, 0., 1.) for t in times):
        raise ValueError("每批需 1–24 个 0 到 1 的时间点")
    if not _valid(aspect, .1, 10.):
        raise ValueError("宽高比需在 0.1 到 10 之间")
    request = json.dumps([code, times, aspect], ensure_ascii=False, allow_nan=False).encode()
    try:
        raw = _pipe(_command(), request)
    except OSError as exc:
        raise RuntimeError(f"无法启动或监测受限采样，已停止：{exc}") from exc
    reply = json.loads(raw)
    if isinstance(reply, dict) and "error" in reply:
        raise ValueError(reply["error"])
    if (not isinstance(reply, list) or len(reply) != len(times)
            or any(not isinstance(frame, list) or len(frame) > 1500 or
                   any(not isinstance(cmd, list) for cmd in frame) for frame in reply)):
        raise RuntimeError("受限采样返回了无效帧")
    return reply
