"""只加载同目录固定解释器。源文本作为数据输入，不作为 Python 程序运行。"""
import json
import os
import resource
import runpy
import sys


def _limits():
    for key, bound in ((resource.RLIMIT_CORE, 0), (resource.RLIMIT_FSIZE, 0),
                       (resource.RLIMIT_CPU, 8), (resource.RLIMIT_NOFILE, 32),
                       (resource.RLIMIT_NPROC, 0)):
        soft, hard = resource.getrlimit(key)
        value = min(bound, soft, hard)
        resource.setrlimit(key, (value, value))
        if resource.getrlimit(key) != (value, value):
            raise RuntimeError("采样进程资源限制未生效")


def main():
    if not (sys.flags.isolated and sys.flags.no_site and sys.flags.dont_write_bytecode):
        raise SystemExit("请通过沙箱采样入口运行")
    # A direct run outside the deny-default profile must not consume any source.
    try:
        os.uname()
    except PermissionError:
        pass
    else:
        raise SystemExit("当前进程未受预期的沙箱限制，停止采样")
    _limits()
    language = runpy.run_path(os.path.join(os.path.dirname(__file__), "language.py"))
    packet = sys.stdin.buffer.read(102401)
    if len(packet) > 102400:
        raise ValueError("采样请求过长")
    code, times, aspect = json.loads(packet)
    if not 1 <= len(times) <= 24:
        raise ValueError("时间点数量超限")
    program = language["compile_source"](code)
    frames = []
    size = 2
    for t in times:
        commands = language["draw"](program, t, aspect)
        block = json.dumps(commands, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
        size += len(block) + 1
        if size > 12 * 1024 * 1024:
            raise ValueError("绘图输出超过 12 MiB，请减小批量")
        frames.append(block)
    sys.stdout.buffer.write(b"[" + b",".join(frames) + b"]")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, ArithmeticError, RecursionError) as exc:
        print(json.dumps({"error": str(exc)[:400]}, ensure_ascii=False))
