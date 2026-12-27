# SPDX-License-Identifier: GPL-3.0-or-later
"""Local-only helper for the installed eSpeak NG formant synthesizer. No SSML or voice files supplied by a plan."""
import ctypes as C
import hashlib
import json
import os
from pathlib import Path
import sys
import wave


# eSpeak NG speak_lib.h espeak_EVENT. Only WORD events are read.
class Event(C.Structure):
    _fields_ = [('type', C.c_int), ('unique_identifier', C.c_uint),
                ('text_position', C.c_int), ('length', C.c_int),
                ('audio_position', C.c_int), ('sample', C.c_int),
                ('user_data', C.c_void_p), ('id', C.c_uint64)]


def locate():
    if os.getenv('KA_ESPEAK_DIR'):
        roots = [Path(os.environ['KA_ESPEAK_DIR']).expanduser()]
    else:
        runtime = Path.home()/'Library/Application Support/VoiceStudio/runtime/project/.venv/lib'
        roots = sorted(runtime.glob('python*/site-packages/espeakng_loader'))
    for root in roots:
        if (root/'libespeak-ng.dylib').is_file() and (root/'espeak-ng-data/cmn_dict').is_file():
            return root.resolve()
    raise ValueError('未找到本地 eSpeak NG 普通话运行库，请改用授权逐句 WAV')


def main(folder, lines):
    home = locate()
    binary = home/'libespeak-ng.dylib'
    lib = C.CDLL(str(binary))
    lib.espeak_Info.restype = C.c_char_p
    lib.espeak_Info.argtypes = [C.POINTER(C.c_char_p)]
    lib.espeak_Initialize.argtypes = [C.c_int, C.c_int, C.c_char_p, C.c_int]
    # Synchronous callback only. DONT_EXIT reports missing dictionary errors.
    rate = lib.espeak_Initialize(2, 0, os.fsencode(home), 0x8000)
    actual = C.c_char_p()
    version = lib.espeak_Info(C.byref(actual)).decode()
    if rate <= 0 or not actual.value or Path(os.fsdecode(actual.value)).resolve() != (home/'espeak-ng-data').resolve():
        raise ValueError('eSpeak NG 没有加载指定的离线词典')
    callback = C.CFUNCTYPE(C.c_int, C.c_void_p, C.c_int, C.c_void_p)
    lib.espeak_SetSynthCallback.argtypes = [callback]
    lib.espeak_SetSynthCallback.restype = None
    lib.espeak_SetVoiceByName.argtypes = [C.c_char_p]
    lib.espeak_SetParameter.argtypes = [C.c_int]*3
    lib.espeak_Synth.argtypes = [C.c_char_p,C.c_size_t,C.c_uint,C.c_int,C.c_uint,C.c_uint,
                                C.c_void_p,C.c_void_p]
    chunks, starts, words = [], [], {}

    @callback
    def collect(buf, n, payload):
        events = C.cast(payload, C.POINTER(Event))
        i = 0
        while events and events[i].type:
            event = events[i]
            if event.type == 1:
                starts.append([event.text_position-1, event.length, event.audio_position])
            i += 1
        if buf and n:
            chunks.append(C.string_at(buf, 2*n))
        return 0

    lib.espeak_SetSynthCallback(collect)
    if lib.espeak_SetVoiceByName(b'cmn') or lib.espeak_SetParameter(1, 198, 0):
        raise ValueError('本机 eSpeak NG 缺少普通话支持')
    for i, line in enumerate(lines,1):
        if not line:
            continue
        chunks.clear()
        starts.clear()
        text = line.encode('utf8')
        if lib.espeak_Synth(text, len(text)+1, 0, 1, 0, 1, None, None) or not chunks:
            raise ValueError(f'第 {i} 句合成失败')
        words[f'{i:02}.wav'] = starts.copy()
        with wave.open(str(folder/f'{i:02}.wav'),'wb') as stream:
            stream.setparams((1,2,rate,0,'NONE',''))
            stream.writeframes(b''.join(chunks))
    lib.espeak_Terminate()
    digest = lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
    print(json.dumps(dict(engine='eSpeak NG',version=version,voice='cmn',rate=rate,wpm=198,word_events=words,
                          binary_sha256=digest(binary),dict_sha256=digest(home/'espeak-ng-data/cmn_dict'))))


if __name__ == '__main__':
    main(Path(sys.argv[1]), json.load(sys.stdin))
