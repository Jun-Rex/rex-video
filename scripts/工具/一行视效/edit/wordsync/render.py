"""Rex Video 逐词字幕。只读已有 render/result，输出到新目录。"""
import argparse
from array import array
from collections import Counter
from datetime import datetime
from fractions import Fraction
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import subprocess
import sys
import time

HERE = Path(__file__).resolve().parent
T = runpy.run_path(str(HERE/"timing.py"))
read, digest = T["read"], T["digest"]


def save(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")


def ffmpeg_ass():
    custom = os.environ.get("KA_FFMPEG_ASS")
    candidates = [custom] if custom else [shutil.which("ffmpeg"),shutil.which("ffmpeg-full")]
    if not custom and shutil.which("brew"):
        brew = subprocess.run(["brew","--prefix","ffmpeg-full"],capture_output=True,text=True)
        if not brew.returncode:
            candidates.append(str(Path(brew.stdout.strip())/"bin/ffmpeg"))
    for exe in candidates:
        if exe and shutil.which(exe):
            filters = subprocess.check_output([exe,"-hide_banner","-filters"],text=True)
            if re.search(r"\bass\s+V->V",filters):
                return str(Path(shutil.which(exe)).resolve())
    raise ValueError("缺可用的 FFmpeg ass 滤镜。请用 KA_FFMPEG_ASS 指向已装带 libass 的 FFmpeg")


def probe(path, count=False):
    args = ["ffprobe","-v","error"]
    if count:
        args.append("-count_frames")
    streams = json.loads(subprocess.check_output(args+["-show_streams","-of","json",str(path)]))["streams"]
    v = next(s for s in streams if s["codec_type"]=="video")
    return dict(width=v["width"],height=v["height"],fps=str(Fraction(v["avg_frame_rate"])),
                frames=int(v["nb_read_frames" if count else "nb_frames"]),
                audio=[s["codec_name"] for s in streams if s["codec_type"]=="audio"])


def audio_hash(exe,path):
    return subprocess.check_output([exe,"-v","error","-i",str(path),"-map","0:a","-c:a","copy",
                                    "-f","streamhash","-hash","sha256","-"],text=True).splitlines()


def quiet_leads(exe, film, track):
    """Flag quiet leading frames for listening. Do not silently change a word time."""
    if not track["timing_counts"].get("transcript"):
        return []
    fps = track["fps"]
    n = 12000//fps
    threshold = n*(32768*10**(-42/20))**2
    args = [exe,"-v","error","-i",str(film),"-map","0:a:0","-ac","1","-ar","12000","-f","s16le","-"]
    quiet = []
    with subprocess.Popen(args,stdout=subprocess.PIPE) as proc:
        while chunk := proc.stdout.read(2*n):
            samples = array("h",chunk)
            if sys.byteorder!="little":
                samples.byteswap()
            quiet.append(sum(x*x for x in samples) < threshold)
        if proc.wait():
            raise ValueError("无法读取音轨能量")
    markers = []
    for i, cue in enumerate(track["cues"]):
        for j, word in enumerate(cue["words"]):
            a,b = word["from_frame"],word["to_frame"]
            flags = quiet[a:b]
            count = flags.index(False) if False in flags else len(flags)
            if count*5 >= fps:
                markers.append(dict(cue=i,word=j,from_frame=a,quiet_frames=count))
    return markers


def srt(cues, fps):
    def stamp(n):
        ms=round(n*1000/fps)
        return f"{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}"
    return "\n".join(f"{i}\n{stamp(c['from_frame'])} --> {stamp(c['to_frame'])}\n{c['text']}\n"
                     for i,c in enumerate(cues,1))


def create_track(args, edit, signatures):
    if args.words:
        track = read(args.words)
        track["words_sha256"] = digest(args.words)
        if signatures != track["input"]:
            raise ValueError("words.json 对应另一份底片或剪辑时间轴")
        for cue in track["cues"]:
            cue["text"] = "".join(w["text"] for w in cue["words"])
    else:
        cues, source = T["existing"](args.result, edit)
        docs, evidence = T["load_transcripts"](args.transcript, edit["timeline"], args.result/"sources.json")
        warnings = []
        if len(T["windows"](edit)) != len(edit["timeline"]):
            warnings.append("已主动避让标记有硬字幕的镜头")
        rows = T["compile_pages"](edit, cues, docs, args.keep_script, warnings)
        track = dict(input=signatures, source=source, transcripts=evidence, keep_script=args.keep_script,
                     warnings=warnings, cues=rows)
    track.update({k:edit[k] for k in ("width","height","fps","frames")})
    track["regions"] = edit.get("regions",[])
    if not args.style:
        args.style = track.get("style","highlight")
    if args.style not in ("highlight","karaoke","simple"):
        raise ValueError("未知字幕样式")
    track["style"] = args.style
    T["validate"](track["cues"], edit)
    counts = Counter(w["timing"] for c in track["cues"] for w in c["words"])
    notes = []
    if counts["estimated"]:
        notes.append("含估时，仅按句内字数分配，未取得这些词的语音时刻")
    if counts["fixture"]:
        notes.append("含自制测试时码，不能当作语音识别结果")
    if counts["transcript"]:
        notes.append("逐词时刻来自转写，文字和断句仍需人工听审")
    if any(not c["en"] for c in track["cues"]):
        notes.append("部分原句无英文，未生成翻译")
    if any((c["to_frame"]-c["from_frame"])/edit["fps"] < .6 for c in track["cues"]):
        notes.append("部分句子短于 0.6 秒，需复核阅读速度")
    track["timing_counts"] = dict(counts)
    track["warnings"] = list(dict.fromkeys(track["warnings"]+notes))
    return track


def run(args):
    out, folder = args.out, args.result
    start = time.monotonic()
    stamp = datetime.now().astimezone().isoformat(timespec="seconds")
    base = folder/"clean.mp4"
    edit = read(folder/"edit.json")
    T["validate_edit"](edit)
    before = probe(base)
    for key in ("width","height","fps","frames"):
        if str(before[key]) != str(edit[key]):
            raise ValueError(f"底片和 edit.json 的 {key} 不一致")
    signatures = {"clean_sha256":digest(base),"edit_sha256":digest(folder/"edit.json")}
    track = create_track(args, edit, signatures)
    save(out/"words.json", track)
    titles = [{k:c[k] for k in ("text","en","from_frame","to_frame","shot","last_shot") if k in c} for c in track["cues"]]
    for cue in titles:
        cue.update(start=cue["from_frame"]/edit["fps"],end=cue["to_frame"]/edit["fps"])
    save(out/"captions.json",{"cues":titles,"timing_counts":track["timing_counts"]})
    (out/"film.srt").write_text(srt(titles,edit["fps"]), encoding="utf-8")
    layout = read(folder/"layout.json")["layers"] if (folder/"layout.json").is_file() else []
    payload = dict(track=track,style=args.style,layout=layout)
    # As in Rex Video assemble, Pillow is installed in the user site, not the isolated Python.
    subprocess.run([sys.executable,"-EBP",str(HERE/"style.py")],cwd=out,check=True,
                   input=json.dumps(payload).encode())
    exe = ffmpeg_ass()
    cmd = [exe,"-nostdin","-hide_banner","-nostats","-n","-threads","2","-i",str(base),
           "-map","0:v:0","-map","0:a?","-vf","ass=film.ass","-c:v","libx264","-threads","2",
           "-preset","veryfast","-crf","16","-pix_fmt","yuv420p","-c:a","copy","-movflags","+faststart","film.mp4"]
    with (out/"burn.log").open("w") as log:
        subprocess.run(cmd,cwd=out,check=True,stderr=log)
    film = out/"film.mp4"
    after = probe(film,True)
    audio = [audio_hash(exe,p) for p in (base,film)] if before["audio"] else [[],[]]
    log = (out/"burn.log").read_text(encoding="utf-8",errors="replace")
    if "failed to find any fallback" in log.lower():
        raise ValueError("libass 无法找到备用字形，请查看 burn.log")
    markers = quiet_leads(exe,film,track) if after["audio"] else []
    if markers:
        track["warnings"].append(f"有 {len(markers)} 个词开头至少 0.2 秒低于 -42 dBFS，请对照 quiet_leads 听审")
    qc = dict(quiet_leads=markers,started_at=stamp,style=args.style,elapsed_seconds=round(time.monotonic()-start,3),
              ffmpeg=subprocess.check_output([exe,"-version"],text=True).splitlines()[0],
              libass=[s.split("] ")[-1] for s in log.splitlines() if "libass API version" in s or "fontselect:" in s],
              input=before,output=after,frame_check=before==after,audio_packet_hashes=audio,
              audio_check="absent" if not before["audio"] else audio[0]==audio[1],
              timing_counts=track["timing_counts"],cues=len(titles),warnings=track["warnings"],
              sha256={n:digest(out/n) for n in ("film.mp4","film.ass","film.srt","words.json","captions.json")})
    save(out/"qc.json",qc)
    if before != after or audio[0] != audio[1]:
        raise ValueError("解码后帧数、画幅、帧率或音频包指纹不一致，详见 qc.json")
    print(json.dumps(dict(file=str(film),style=args.style,timing=track["timing_counts"],warnings=qc["warnings"],
                          seconds=qc["elapsed_seconds"]),ensure_ascii=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("result",type=Path,help="已有的 Rex Video render/result 目录")
    parser.add_argument("out",type=Path,help="全新的导出目录")
    parser.add_argument("--style",choices=("highlight","karaoke","simple"))
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--transcript",action="append",default=[],metavar="[ID=]transcript.json",
                       help="按素材 ID 指定同源 Whisper 词时刻，多条可重复传")
    group.add_argument("--words",type=Path,help="读取同一工程的可编辑 words.json 重新渲染")
    parser.add_argument("--keep-script",action="store_true",help="以已有字幕文字为准，只借用匹配的转写词时刻")
    args = parser.parse_args()
    if args.keep_script and not args.transcript:
        parser.error("--keep-script 需与 --transcript 同用")
    args.result,args.out = args.result.resolve(),args.out.resolve()
    if args.out.exists():
        parser.error("输出目录已存在，换一个新目录")
    args.out.mkdir(parents=True)
    try:
        run(args)
    except Exception as exc:
        save(args.out/"error.json", {"type":type(exc).__name__, "error":str(exc)})
        raise
