"""Local media integration tests. Inputs are synthetic pixels and two audio impulses."""
import json
from pathlib import Path
import runpy
import shutil
import struct
import subprocess
import tempfile
import unittest
import wave
import zlib

ROOT = Path(__file__).resolve().parents[1]
encode = runpy.run_path(str(ROOT / 'scripts/studio/encode.py'))['encode']


def _png(w, h, alpha):
    def chunk(key, data):
        return struct.pack('>I', len(data)) + key + data + struct.pack('>I', zlib.crc32(key + data))
    rgb = bytes((239, 68, 40))
    row = rgb * w if alpha is None else b''.join(rgb + bytes([alpha[x * len(alpha) // w]]) for x in range(w))
    header = struct.pack('>IIBBBBB', w, h, 8, 2 if alpha is None else 6, 0, 0, 0)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header)
            + chunk(b'IDAT', zlib.compress((b'\0' + row) * h)) + chunk(b'IEND', b''))


def _decode(path, *options, decoder=()):
    return subprocess.check_output(['ffmpeg', '-nostdin', '-v', 'error', *decoder, '-i', path, *options, '-'])


@unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'), 'requires local FFmpeg and ffprobe')
class StudioEncode(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.out = Path(tmp.name).resolve()
        self.frames = self.out / '100% 帧'
        self.frames.mkdir()
        self.spec = dict(width=96, height=54, fps=60, frame_count=19, background='#30c0f0')

    def sequence(self, planes):
        for i in range(self.spec['frame_count']):
            data = _png(self.spec['width'], self.spec['height'], planes[i % len(planes)])
            (self.frames / f'{i:06d}.png').write_bytes(data)

    def sound(self, samples):
        source = self.out / 'test.wav'
        with wave.open(str(source), 'wb') as f:
            f.setparams((1, 2, 48000, 0, 'NONE', 'uncompressed'))
            buf = bytearray(samples * 2)
            for pos in (1300, samples - 2):
                struct.pack_into('<h', buf, pos*2, 16000)
            f.writeframes(buf)
        self.spec['audio'] = str(source)

    def verify(self, fmt):
        result = encode(self.frames, self.out, dict(self.spec, format=fmt))
        self.assertEqual(result, json.loads((self.out / 'encode.json').read_text(encoding='utf-8')))
        streams = result['probe']
        for item in streams.values():
            self.assertEqual(item['video']['avg_frame_rate'], '60/1')
            self.assertEqual(item['video']['nb_read_frames'], '19')
            if 'audio' in self.spec:
                self.assertEqual(item['audio']['samples'], 15200)
            else:
                self.assertIsNone(item['audio'])
        return result

    def test_png_source_kept_and_preview_matted(self):
        self.sequence([[0]])
        result = self.verify('png')
        self.assertTrue(result['review'])
        self.assertTrue(result['alpha']['invisible'])
        self.assertEqual(result['master'], str(self.frames))
        rgb = _decode(result['video'], '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24')
        for actual, target in zip(rgb[:3], (48, 192, 240)):
            self.assertLessEqual(abs(actual-target), 4)
        with self.assertRaises(FileExistsError):
            self.verify('png')

    def test_mov_mixed_planes_and_padded_audio(self):
        self.sequence([[0, 128, 255], None])
        self.sound(8000)
        result = self.verify('mov')
        self.assertEqual(result['probe']['master']['video']['codec_name'], 'prores')
        self.assertEqual(result['alpha']['decoded']['transparent_frames'], 10)
        self.assertLessEqual(result['alpha']['max_stat_error'], 2)
        data = _decode(result['master'], '-map', '0:a', '-f', 's16le')
        self.assertEqual(len(data), 30400)
        self.assertEqual(struct.unpack_from('<h', data, 2600)[0], 16000)
        self.assertEqual(data[16000:], bytes(14400))

    def test_vp9_alpha_odd_dimensions_and_trimmed_audio(self):
        self.spec.update(width=95, height=55)
        self.sequence([[0, 128, 255], [255, 128, 0]])
        self.sound(27000)
        result = self.verify('webm')
        self.assertEqual(result['probe']['master']['video']['codec_name'], 'vp9')
        alpha = _decode(result['master'], '-vf', 'alphaextract,format=gray', '-frames:v', '2',
                        '-an', '-f', 'rawvideo', decoder=['-c:v', 'libvpx-vp9'])
        size = 95 * 55
        self.assertEqual(len(alpha), size * 2)
        self.assertEqual((alpha[0], alpha[size-1], alpha[size], alpha[-1]), (0, 255, 255, 0))
        self.assertLessEqual(abs(alpha[47]-128), 2)

    def test_webm_keeps_nearly_opaque_8bit_alpha(self):
        self.sequence([[254]])
        result = self.verify('webm')
        self.assertEqual(result['alpha']['decoded']['min'], 254)
        self.assertEqual(result['alpha']['decoded']['max'], 254)
        self.assertFalse(result['review'])

    def test_fully_opaque_source_reported(self):
        self.sequence([None])
        result = self.verify('mov')
        self.assertTrue(result['alpha']['decoded']['opaque'])
        self.assertTrue(result['review'])

    def test_refuse_missing_frames_and_unexpected_size(self):
        self.sequence([[0, 255]])
        with self.assertRaises(ValueError):
            encode(self.frames, self.out, dict(self.spec, frame_count=20))
        with self.assertRaises(ValueError):
            encode(self.frames, self.out, dict(self.spec, height=72))
        self.assertFalse((self.out / 'film.mp4').exists())

    def test_local_wav_only(self):
        self.sequence([[128]])
        with self.assertRaises(ValueError):
            encode(self.frames, self.out, dict(self.spec, audio='https://invalid.test/media.wav'))

    def test_mp4_preview_is_the_master(self):
        self.sequence([[0, 128, 255]])
        result = self.verify('mp4')
        self.assertEqual(result['video'], result['master'])
        self.assertEqual(result['probe']['preview']['video']['codec_name'], 'h264')
