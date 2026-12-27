"""Optional one-shot director. Only the user's trusted environment selects a command."""
import hashlib
import json
import math
import os
import signal
import subprocess
import time
from datetime import datetime
from pathlib import Path

PROTOCOL = 'rex-video.director/1'


def _save(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False) + '\n',
                    encoding='utf-8')


def _settings():
    try:
        cmd = json.loads(os.environ.get('REX_VIDEO_DIRECTOR_COMMAND', ''))
    except ValueError:
        cmd = None
    if not (isinstance(cmd, list) and cmd and
            all(isinstance(a, str) and '\0' not in a for a in cmd) and cmd[0].strip()):
        raise ValueError('REX_VIDEO_DIRECTOR_COMMAND 应为非空的 JSON 字符串数组')
    if os.path.dirname(cmd[0]) and not os.path.isabs(cmd[0]):
        raise ValueError('请用导演命令的绝对路径或 PATH 中的命令名')
    try:
        timeout = float(os.getenv('REX_VIDEO_DIRECTOR_TIMEOUT', '120'))
        if not math.isfinite(timeout) or timeout <= 0:
            raise ValueError()
    except ValueError:
        raise ValueError('REX_VIDEO_DIRECTOR_TIMEOUT 应为大于零的秒数') from None
    return cmd, timeout


def _object(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError('重复字段')
    return obj


def _decode(stdout, output_format):
    try:
        raw = stdout.decode('utf-8')
        data = json.loads(raw, object_pairs_hook=_object)
        if not isinstance(data, dict):
            raise ValueError()
        # Reject non-finite values and invalid Unicode, including escaped lone surrogates.
        json.dumps(data, allow_nan=False, ensure_ascii=False).encode('utf-8')
    except (ValueError, RecursionError):
        raise ValueError('导演命令 stdout 必须只含一个有效的 UTF-8 JSON 对象') from None
    if output_format == 'kav':
        if set(data) != {'source'} or not isinstance(data['source'], str) or not data['source'].strip():
            raise ValueError('kav 输出应为含非空 source 字符串的 JSON 对象')
        return data['source']
    return raw


def _invoke(cmd, timeout, payload):
    posix = os.name == 'posix'
    try:
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                stderr=subprocess.DEVNULL, start_new_session=posix)
    except OSError:
        raise ValueError('无法启动导演命令，请核对可执行文件与权限') from None
    try:
        stdout, _ = proc.communicate(payload, timeout=timeout)
    except subprocess.TimeoutExpired:
        try:
            if posix:
                os.killpg(proc.pid, signal.SIGKILL)
            else:
                proc.kill()
        except ProcessLookupError:
            pass
        proc.communicate()
        raise RuntimeError(f'导演命令超过 {timeout:g} 秒，已停止') from None
    if proc.returncode:
        raise RuntimeError(f'导演命令失败，退出码 {proc.returncode}')
    return stdout


def _run(job, prompt, system, images, limit, output_format):
    if output_format not in ('json', 'kav'):
        raise ValueError('未知导演输出格式')
    if (job/'output.txt').exists() or (job/'provider.json').exists():
        raise FileExistsError('请使用新的导演作业目录')
    start = time.monotonic()
    record = dict(provider='command', model=None, protocol=PROTOCOL,
                  start=datetime.now().astimezone().isoformat(), ok=False)
    try:
        cmd, timeout = _settings()
        record['executable'] = Path(cmd[0]).name
        paths = [Path(path).resolve(strict=True) for path in images]
        payload = dict(protocol=PROTOCOL, system=system, prompt=prompt,
                       images=[str(p) for p in paths], max_tokens=limit, output_format=output_format)
        message = (json.dumps(payload, ensure_ascii=False, allow_nan=False)+'\n').encode('utf-8')
        record['request_sha256'] = hashlib.sha256(message).hexdigest()
        if paths:
            # This records what was sent, not a claim that a vision model inspected it.
            _save(job/'vision.json', dict(provider='command', inputs=[
                dict(name=p.name, sha256=hashlib.sha256(p.read_bytes()).hexdigest()) for p in paths]))
        stdout = _invoke(cmd, timeout, message)
        record['stdout_sha256'] = hashlib.sha256(stdout).hexdigest()
        answer = _decode(stdout, output_format)
        content = answer.encode('utf-8')
        (job/'output.txt').write_bytes(content)
        record.update(ok=True, sha256=hashlib.sha256(content).hexdigest())
        return answer
    finally:
        record['elapsed'] = round(time.monotonic() - start, 3)
        _save(job/'provider.json', record)
        _save(job/'elapsed.json', record)


def generate(job, runtime):
    """Read the director's prepared request. The model runtime is deliberately unused."""
    job = Path(job)
    req = json.loads((job/'request.json').read_text(encoding='utf-8'))
    system = req['messages'][0]['content']
    prompt = (job/'prompt.txt').read_text(encoding='utf-8')
    boards = job.parent/'boards'
    images = []
    for name in req.get('boards', []):
        if not isinstance(name, str) or Path(name).name != name:
            raise ValueError('无效的抽帧图名')
        image = boards/name
        if boards.is_symlink() or image.is_symlink() or not image.is_file():
            raise ValueError('抽帧图必须是作业 boards 下的文件')
        images.append(image)
    return _run(job, prompt, system, images, req.get('max_tokens', 1400), 'json')


def ask(folder, prompt, system, images=(), limit=1400, *, output_format='json'):
    """Creative tasks use the same protocol, including visual review and Forge source."""
    folder = Path(folder).resolve()
    folder.mkdir(parents=True)
    (folder/'prompt.txt').write_text(prompt, encoding='utf-8')
    _save(folder/'request.json', dict(system=system, prompt=prompt, images=list(map(str, images)),
                                     max_tokens=limit, output_format=output_format))
    return _run(folder, prompt, system, images, limit, output_format)
