"""Load only the user's local settings, then invoke the Skill from any directory."""
import json
import os
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parent / '工具' / '一行视效'
SETTINGS = {
    'director': 'REX_VIDEO_DIRECTOR',
    'director_command': 'REX_VIDEO_DIRECTOR_COMMAND',
    'director_timeout': 'REX_VIDEO_DIRECTOR_TIMEOUT',
    'asr': 'REX_VIDEO_ASR',
    'asr_command': 'REX_VIDEO_ASR_COMMAND',
    'asr_python': 'REX_VIDEO_ASR_PYTHON',
    'whisper_dir': 'REX_VIDEO_WHISPER_DIR',
    'assets': 'REX_VIDEO_ASSETS',
    'model': 'REX_VIDEO_MODEL',
    'model_lock': 'REX_VIDEO_MODEL_LOCK',
    'python': 'REX_VIDEO_PYTHON',
    'mlx': 'REX_VIDEO_MLX',
    'studio_modules': 'REX_VIDEO_STUDIO_MODULES',
    'remotion_modules': 'REX_VIDEO_REMOTION_MODULES',
    'font_zh': 'REX_VIDEO_FONT_ZH',
    'font_en': 'REX_VIDEO_FONT_EN',
    'mcp_python': 'MCP_PY',
    'brush': 'BRUSH',
    'chrome_path': 'CHROME_PATH',
    'playwright_path': 'PLAYWRIGHT_PATH',
    'playwright_browsers_path': 'PLAYWRIGHT_BROWSERS_PATH',
    'ffmpeg_dir': 'REX_VIDEO_FFMPEG_DIR',
}
CHOICES = {'director': ('host', 'command', 'glimmer'), 'asr': ('off', 'command', 'whisper')}


def config():
    env = os.environ
    default = Path(env.get('XDG_CONFIG_HOME') or Path.home() / '.config') / 'rex-video/config.json'
    path = Path(env.get('REX_VIDEO_CONFIG') or default).expanduser()
    if not path.is_absolute():
        raise ValueError('REX_VIDEO_CONFIG 需要绝对路径，不从项目或素材目录自动加载配置')
    cfg = {}
    if path.exists() or env.get('REX_VIDEO_CONFIG'):
        cfg = json.loads(path.read_text(encoding='utf-8'))
        if not isinstance(cfg, dict) or set(cfg) - SETTINGS.keys():
            raise ValueError('配置需要 JSON 对象，支持的字段见 rex-video config')
    for key, val in cfg.items():
        name = SETTINGS[key]
        if name in env:
            continue
        if key.endswith('_command'):
            if not isinstance(val, list) or not val or not all(isinstance(s, str) and s for s in val):
                raise ValueError(f'{key} 需要非空字符串数组')
            val = json.dumps(val, ensure_ascii=False)
        elif key == 'director_timeout':
            val = str(val)
        elif not isinstance(val, str) or not val.strip():
            raise ValueError(f'{key} 需要非空字符串')
        elif key not in CHOICES:
            val = os.path.expanduser(val)
        env[name] = val
    for key, options in CHOICES.items():
        if env.setdefault(SETTINGS[key], options[0]) not in options:
            raise ValueError(f'{key} 只支持 ' + ', '.join(options))
    for key in ('ASSETS', 'MODEL', 'PYTHON', 'MLX', 'MODEL_LOCK', 'ASR_PYTHON',
                'WHISPER_DIR', 'FONT_ZH', 'FONT_EN', 'REMOTION_MODULES'):
        if env.get('REX_VIDEO_' + key):
            env['KA_' + key] = env['REX_VIDEO_' + key]
    if env.get('REX_VIDEO_FFMPEG_DIR'):
        folder = Path(env['REX_VIDEO_FFMPEG_DIR'])
        if not folder.is_absolute() or not all(shutil.which(tool, path=str(folder)) for tool in ('ffmpeg', 'ffprobe')):
            raise ValueError('ffmpeg_dir 必须是含 ffmpeg 和 ffprobe 的绝对目录')
        env['PATH'] = str(folder) + os.pathsep + env.get('PATH','')
    if not env.get('BRUSH') and (ROOT.parents[2]/'.runtime/node_modules').is_dir():
        env['BRUSH'] = str(ROOT.parents[2]/'.runtime')
    return dict(config=str(path), loaded=path.is_file(), director=env['REX_VIDEO_DIRECTOR'],
                asr=env['REX_VIDEO_ASR'], options=CHOICES, fields=SETTINGS)


def main(args):
    try:
        settings = config()
    except (OSError, ValueError) as exc:
        print(json.dumps(dict(ok=False,state='invalid',error=str(exc)),ensure_ascii=False))
        return 2
    cmd = args[0] if args else '--help'
    if cmd == 'config':
        print(json.dumps(settings, ensure_ascii=False, indent=2))
        return 0
    python = sys.executable
    module = 'director_main.py'
    if cmd in ('catalog', 'schema', 'doctor', 'run', 'submit', 'result', 'render', 'proof', 'directions'):
        module = 'agent_cli.py'
    elif cmd == 'mcp':
        python = os.getenv('MCP_PY') or python
        module = 'mcp_stdio.py'
        args = args[1:]
    elif cmd in ('auto','forge','inspect'):
        module = {'auto':'creative/auto.py','forge':'creative/forge_run.py','inspect':'creative/review/revise.py'}[cmd]
        args = args[1:]
    elif cmd in ('-h','--help'):
        print('Rex Video | Skill · CLI · MCP\n'
              '  rex-video run "一句话" --out 新目录 [--media 原片 | --previous 作业]\n'
              '  rex-video submit 作业 --json-stdin    # 标准输入为宿主给出的决策对象\n'
              '  rex-video render shot.html --size 1080x1440 --fps 60 --format mov --out 新目录\n'
              '  rex-video render --preset glass-dashboard --out 新目录\n'
              '  rex-video directions "品牌或创作需求" [--id 行业编号]\n'
              '  rex-video proof 旧作业 --sizes 1280x720,720x960,540x960 --out 新目录\n'
              '  rex-video result 作业\n'
              '  rex-video catalog | schema | config | doctor | mcp --help | run --help\n'
              '默认由当前 AI 规划。已配置的独立命令或 Glimmer 可选。详见 SKILL.md。')
        return 0
    os.execvp(python, [python, '-EBP' if module=='creative/forge_run.py' else '-IB', str(ROOT/module), *args])


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
