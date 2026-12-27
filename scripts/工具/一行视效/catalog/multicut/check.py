"""本机零素材回归。创建一个新目录保留测试源片、逐次检测与原版对照。"""
from pathlib import Path
import json
import re
import runpy
import subprocess
import sys

analyze = runpy.run_path(str(Path(__file__).with_name("__init__.py")))["analyze"]


def blend(a, b, x):
    return tuple(round(v * (1-x) + w * x) for v, w in zip(a, b))


def color(t):
    a, b, c, d = (232, 14, 12), (14, 125, 12), (25, 53, 205), (230, 174, 65)
    white, black = (255,) * 3, (0,) * 3
    if 1 <= t < 1.035 or 7 <= t < 7.11:
        return white
    if t < 2:
        return a
    if t < 3.5:
        return b
    if t < 4:
        return blend(b, black, 2 * (t - 3.5))
    if t < 4.5:
        return blend(black, c, 2 * (t - 4))
    if t < 5.6:
        return c
    if t < 6.4:
        return blend(c, d, (t - 5.6) / .8)
    if t < 8:
        return d
    if t < 9.5:
        return a
    if t < 10:
        return blend(a, white, 2 * (t - 9.5))
    if t < 10.5:
        return blend(white, b, 2 * (t - 10))
    return b


def fixture(path, fps, vfr=False):
    filters = ["-vf", r"setpts=PTS+max(0\,N-5*TB^-1)"] if vfr else []
    data = b"".join(bytes(color(frame / fps)) * (96 * 54) for frame in range(fps * 12))
    subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-n", "-f", "rawvideo",
                    "-pix_fmt", "rgb24", "-s", "96x54", "-r", str(fps), "-i", "-", *filters,
                    "-fps_mode", "passthrough", "-pix_fmt", "yuv420p", "-c:v", "libx264",
                    "-threads", "1", "-crf", "12", str(path)], input=data, check=True)


def baseline(source):
    """FFmpeg scdet，原分辨率、原版默认阈值，返回首帧起算的秒。"""
    filters = "settb=AVTB,setpts=PTS-STARTPTS,scdet,metadata=print:key=lavfi.scd.time:file=-"
    log = subprocess.check_output([
        "ffmpeg", "-nostdin", "-v", "error", "-xerror", "-threads", "2", "-hwaccel", "none",
        "-protocol_whitelist", "file", "-i", str(source), "-filter_threads", "1", "-map", "0:v:0",
        "-an", "-vf", filters, "-f", "null", "-"], text=True)
    return [int(x) / 1e6 for x in re.findall(r"pts:\s*(\d+)", log)]


def verify(folder):
    folder.mkdir()
    errors = []
    comparison = {}
    for fps, vfr in [(24, False), (30, False), (60, False), (24, True)]:
        source = folder / f"{fps}{'vfr' if vfr else 'cfr'}.mp4"
        fixture(source, fps, vfr)
        comparison[source.name] = baseline(source)
        result = analyze(source)
        expected = [0, 2, 4, 7, 11, 15] if vfr else [0, 2, 4, 6, 8, 10]
        kinds = ["start", "cut", "fade", "dissolve", "cut", "fade"]
        scenes = result["scenes"]
        (source.with_suffix(".json")).write_text(json.dumps(result, indent=2))
        print(source.name, [(row["start"], row["kind"]) for row in scenes], result["flashes"])
        if ([s["kind"] for s in scenes] != kinds or len(result["flashes"]) != 2 or
            any(abs(s["start"] - t) > (2 if vfr else 1) * 2 / fps + 1e-6
                for s, t in zip(scenes, expected)) or
            not all(s["start"] <= t < s["end"] for s in scenes for t in s["sample_at"])):
            errors.append(source.name)
    for name, graph, flash_count in [
        ("dimflash", r"color=0x181819:s=144x256:d=4:r=24,drawbox=color=black:thickness=fill:enable=between(t\,2\,2.05)", 1),
        ("pan", "testsrc2=size=288x192:duration=12:rate=24,crop=144:192:x=(iw-ow)/2*(1+cos(t*1.7)):y=0", 0)
    ]:
        source = folder / (name + ".mp4")
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-f", "lavfi", "-i", graph,
                        "-c:v", "libx264", "-threads", "1", "-an", "-n", str(source)], check=True)
        comparison[source.name] = baseline(source)
        result = analyze(source)
        print(source.name, result["total_scenes"], result["flashes"])
        source.with_suffix(".json").write_text(json.dumps(result, indent=2))
        if result["total_scenes"] != 1 or len(result["flashes"]) != flash_count:
            errors.append(source.name)
        if any(f["start"] <= stamp < f["end"] for s in result["scenes"]
               for stamp in s["sample_at"] for f in result["flashes"]):
            errors.append(source.name)
    (folder / "scdet.json").write_text(json.dumps(comparison, indent=2))
    if errors:
        raise AssertionError(errors)


if __name__ == "__main__":
    verify(Path(sys.argv[1]))
