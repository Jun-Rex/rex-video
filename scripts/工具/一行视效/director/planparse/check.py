"""Conservative repair of Rex Video sculpt rows. Keep raw model text separate."""
import json
import math


def _object(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError('JSON 含重复键，不能保真解析')
    return obj


def _number(token):
    v = float(token)
    if not math.isfinite(v):
        raise ValueError('需要有限数值')
    return v


_JSON = json.JSONDecoder(object_pairs_hook=_object, parse_constant=_number, parse_float=_number)


def _read(raw):
    obj = _JSON.decode(raw)
    if not isinstance(obj, dict):
        raise ValueError('需要一个 JSON 对象')
    return obj


def _shape(row, field):
    def numbers(seq, size):
        return isinstance(seq, list) and len(seq) == size and all(type(v) in (int, float) for v in seq)

    if not isinstance(row, list) or len(row) < 3 or not all(isinstance(x, str) for x in row[:2]):
        return False
    if field == 'move':
        keys = row[2] if len(row) == 3 else row[2:]
        return (isinstance(keys, list) and 2 <= len(keys) <= 12
                and (numbers(keys, len(keys)) or all(numbers(k, 2) for k in keys)))
    return (5 <= len(row) <= 8 and isinstance(row[2], str)
            and numbers(row[3], 3) and numbers(row[4], 3)
            and (len(row) < 6 or isinstance(row[5], str))
            and (len(row) < 7 or numbers(row[6], 3))
            and (len(row) < 8 or isinstance(row[7], str)))


class _Scan:
    """Walk only root.scenes[i].prompt. Delegate strings, numbers and rows to JSONDecoder."""
    def __init__(self, raw):
        self.raw = raw
        self.pos = 0
        self.fixes = []

    def peek(self):
        while self.pos < len(self.raw) and self.raw[self.pos] in ' \t\r\n':
            self.pos += 1
        if self.pos == len(self.raw):
            raise ValueError('模型回答截断，拒绝补写')
        return self.raw[self.pos]

    def expect(self, ch):
        if self.peek() != ch:
            raise ValueError(f'第 {self.pos} 字符不能确定缺失的标点')
        self.pos += 1

    def value(self):
        self.peek()
        value, self.pos = _JSON.raw_decode(self.raw, self.pos)
        return value

    def object(self, level=0, scene=None):
        self.expect('{')
        while self.peek() != '}':
            key = self.value()
            if not isinstance(key, str):
                raise ValueError('对象键必须是字符串')
            self.expect(':')
            if level == 0 and key == 'scenes':
                self.expect('[')
                index = 0
                while self.peek() != ']':
                    if index:
                        self.expect(',')
                    self.object(1, index)
                    index += 1
                self.expect(']')
            elif level == 1 and key == 'prompt' and self.peek() == '{':
                self.object(2, scene)
            elif level == 2 and key in ('parts', 'move'):
                self.rows(scene, key)
            else:
                self.value()
            if self.peek() == '}':
                break
            self.expect(',')
        self.expect('}')

    def rows(self, scene, field):
        # Adapted from jsonrepair parseArray (ISC, see LICENSE.jsonrepair).
        # Only insert at a known row boundary. Never synthesize a value or a closing token.
        self.expect('[')
        rows, changes = [], []
        while self.peek() != ']':
            path = ['scenes', scene, 'prompt', field, len(rows)]
            if rows:
                if self.peek() == '[':
                    changes.append(dict(offset=self.pos, insert=',', path=path))
                else:
                    self.expect(',')
            if self.peek() == '"':
                changes.append(dict(offset=self.pos, insert='[', path=path))
                row, length = _JSON.raw_decode('[' + self.raw[self.pos:])
                self.pos += length - 1
            else:
                row = self.value()
            rows.append(row)
        self.expect(']')
        if changes:
            if (len(rows) > (64 if field == 'parts' else 128)
                    or all(f['insert'] == '[' for f in changes) and len(changes) == len(rows)
                    or not all(_shape(row, field) for row in rows)):
                raise ValueError('缺少完整同行参照或行结构不明确')
            self.fixes.extend(changes)


def apply_fixes(raw, fixes):
    """Apply only recorded row punctuation at offsets in the original Unicode string."""
    pieces, start = [], 0
    for f in fixes:
        i, token = f['offset'], f['insert']
        if (type(i) != int or not start < i < len(raw) or token not in ('[', ',')
                or raw[i] != ('"' if token == '[' else '[')):
            raise ValueError('行标点记录与原文不一致')
        pieces.extend((raw[start:i], token))
        start = i
    return ''.join([*pieces, raw[start:]])


def parse(raw):
    """Return (plan, fixes) or fail. A valid JSON object bypasses all repair rules."""
    try:
        return _read(raw), []
    except json.JSONDecodeError as original:
        scan = _Scan(raw)
        try:
            scan.object()
            if not scan.fixes:
                raise original
            obj = _read(apply_fixes(raw, scan.fixes))
        except ValueError as exc:
            raise ValueError(f'{original}。未找到唯一可验证的缺失行标点') from exc
        for fix in scan.fixes:
            scene = obj['scenes'][fix['path'][1]]
            if scene.get('route') != 'sculpt':
                raise ValueError('只允许修复 sculpt 结构化表格')
        return obj, scan.fixes
