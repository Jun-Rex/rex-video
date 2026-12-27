"""Forge drawing language: a bounded interpreter for a small Python syntax subset.

Only parse syntax. Never run user statements in Python's execution environment.
Program instructions are local data tuples. Output is intentionally JSON-friendly.
"""
import ast
import math
import re
import tokenize


MAX_SOURCE = 16_384
MAX_SHAPES = 1_500
MAX_STEPS = 180_000
MAX_NUMBER = 1_000_000_000
_MAX_VARS = 128
_MAX_DEPTH = 32
_SHAPES = {"circle": 3, "line": 5, "rect": 4}
_MATH = {"sin": math.sin, "cos": math.cos, "sqrt": math.sqrt,
         "abs": abs, "floor": math.floor, "min": min, "max": max}
_RESERVED = {"t", "aspect", "pi", "range", *_SHAPES, *_MATH}
_OPS = {ast.Add: "+", ast.Sub: "-", ast.Mult: "*", ast.Div: "/",
        ast.Mod: "%", ast.Pow: "**"}
_COMPARE = {ast.Eq: "==", ast.NotEq: "!=", ast.Lt: "<", ast.Gt: ">",
            ast.LtE: "<=", ast.GtE: ">="}


class LanguageError(ValueError):
    """A script cannot be parsed, checked, or drawn within the limits."""


def _check(ok, line, message):
    if not ok:
        raise LanguageError(f"第{line}行：{message}")


def _number(value, line):
    _check(type(value) in (int, float) and -MAX_NUMBER <= value <= MAX_NUMBER,
           line, "需要有限实数，绝对值不能超过 10^9")
    return float(value)


def _screen(code):
    """Limit work *before* the Python parser sees any untrusted token stream."""
    _check(type(code) is str and 0 < len(code) <= MAX_SOURCE, 1, "脚本须为非空文本，最多 16 KiB")
    _check(len(code.encode("utf-8")) <= MAX_SOURCE and "\0" not in code, 1, "脚本过长或包含空字符")
    lines = code.splitlines(keepends=True)
    _check(len(lines) <= 512, 1, "脚本最多 512 行")
    tokens = tokenize.generate_tokens(iter(lines).__next__)
    parens = logical = 0
    last_string = False
    number_end = None
    for count, token in enumerate(tokens, 1):
        kind, text, (line, _), _, _ = token
        _check(count <= 4096, line, "脚本词元过多")
        if kind in (tokenize.NL, tokenize.COMMENT, tokenize.ENDMARKER):
            continue
        if kind == tokenize.NEWLINE:
            logical = 0
        logical += 1
        _check(logical <= 256, line, "单条语句过长")
        if kind == tokenize.NAME:
            _check(number_end != token.start, line, "数字和名称间须有运算符或空格")
            _check(re.fullmatch(r"[A-Za-z][A-Za-z0-9_]{0,31}", text)
                   and "__" not in text, line, "名称须用英文字母开头，最多 32 个字母、数字或下划线")
        elif kind == tokenize.NUMBER:
            _check(len(text) <= 24 and re.fullmatch(
                r"(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]{1,3})?", text),
                line, "只接受短十进制数")
        elif kind == tokenize.STRING:
            _check(not last_string and len(text) == 9 and text[0] in ("'", '"')
                   and text[-1] == text[0] and re.fullmatch(r"#[a-fA-F0-9]{6}", text[1:-1]),
                   line, "字符串只能为单个 '#RRGGBB' 颜色")
        elif kind == tokenize.OP:
            _check(text in ("+", "-", "*", "/", "%", "**", "(", ")", ",", ":", "=",
                            "==", "!=", ">", "<", ">=", "<=", ";"),
                   line, "不支持该运算符")
            parens += int(text == "(") - int(text == ")")
            _check(0 <= parens <= _MAX_DEPTH, line, "括号不匹配或嵌套过深")
        else:
            _check(kind in (tokenize.INDENT, tokenize.DEDENT, tokenize.NEWLINE),
                   line, "非法符号或字符串")
        last_string = kind == tokenize.STRING
        number_end = token.end if kind == tokenize.NUMBER else None


class _Program:
    __slots__ = ("_body", "max_steps", "max_shapes")

    def __init__(self, body, steps, shapes):
        self._body = body
        self.max_steps = steps
        self.max_shapes = shapes


def _name(node, active):
    line = node.lineno
    _check(isinstance(node, ast.Name), line, "赋值和循环目标必须为单个变量名")
    _check(node.id not in _RESERVED and node.id not in active, line, "不能改写常量、函数或循环下标")
    return node.id


def _expr(node, scope, depth=0):
    """Return (instruction, type, worst-case operations), never a callable."""
    line = node.lineno
    _check(depth <= _MAX_DEPTH, line, "表达式嵌套过深")

    def part(n, required="num"):
        ins, kind, cost = _expr(n, scope, depth + 1)
        _check(required is None or kind == required, n.lineno, "颜色和数值不能混用")
        return ins, cost

    if isinstance(node, ast.Constant):
        if type(node.value) is str:
            _check(re.fullmatch(r"#[a-fA-F0-9]{6}", node.value), line, "颜色必须为 #RRGGBB")
            return ("const", line, node.value), "color", 1
        return ("const", line, _number(node.value, line)), "num", 1
    if isinstance(node, ast.Name):
        _check(node.id in scope, line, "变量未定义或并非在所有分支都赋值：" + node.id)
        return ("read", line, node.id), scope[node.id], 1
    if isinstance(node, ast.BinOp) and type(node.op) in _OPS:
        op = _OPS[type(node.op)]
        a, ca = part(node.left)
        b, cb = part(node.right)
        if op == "**":
            exponent = node.right
            if isinstance(exponent, ast.UnaryOp) and isinstance(exponent.op, (ast.UAdd, ast.USub)):
                exponent = exponent.operand
            if isinstance(exponent, ast.Constant):
                _check(abs(exponent.value) <= 8, line, "幂指数须在 -8 到 8 之间")
        return (op, line, a, b), "num", 1 + ca + cb
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub, ast.Not)):
        op = {ast.UAdd: "pos", ast.USub: "neg", ast.Not: "not"}[type(node.op)]
        a, cost = part(node.operand)
        return (op, line, a), "num", 1 + cost
    if isinstance(node, ast.Call):
        _check(isinstance(node.func, ast.Name) and node.func.id in _MATH
               and not node.keywords, line, "仅支持白名单数学函数和位置参数")
        name = node.func.id
        count = len(node.args)
        _check(2 <= count <= 8 if name in ("min", "max") else count == 1,
               line, name + " 参数数量不正确")
        args, costs = zip(*(part(arg) for arg in node.args))
        return ("math", line, name, args), "num", 1 + sum(costs)
    if isinstance(node, ast.Compare):
        _check(all(type(op) in _COMPARE for op in node.ops), line, "比较符不支持")
        args, costs = zip(*(part(n) for n in [node.left, *node.comparators]))
        signs = tuple(_COMPARE[type(op)] for op in node.ops)
        return ("cmp", line, signs, args), "num", 1 + sum(costs)
    if isinstance(node, ast.BoolOp) and isinstance(node.op, (ast.And, ast.Or)):
        args, costs = zip(*(part(n) for n in node.values))
        return ("and" if isinstance(node.op, ast.And) else "or", line, args), "num", 1 + sum(costs)
    if isinstance(node, ast.IfExp):
        cond, cc = part(node.test)
        yes, kind, cy = _expr(node.body, scope, depth + 1)
        no, cn = part(node.orelse, kind)
        return ("select", line, cond, yes, no), kind, 1 + cc + max(cy, cn)
    raise LanguageError(f"第{line}行：不支持此表达式")


def _shape_arg(value, shape, index, line):
    if index < (4 if shape == "line" else 2):
        _check(-300 <= value <= 400, line, "坐标须在 -300 到 400 之间")
    elif index < _SHAPES[shape]:
        _check(0 <= value <= 200, line, "尺寸须在 0 到 200 之间")
    elif index > _SHAPES[shape]:
        _check(0 <= value <= 1, line, "透明度须在 0 到 1 之间")


def _block(nodes, scope, active=(), level=0):
    steps = shapes = 0
    instructions = []
    for node in nodes:
        line = node.lineno
        _check(level <= 8, line, "语句嵌套过深")
        steps += 1
        if isinstance(node, ast.Assign) and len(node.targets) == 1:
            name = _name(node.targets[0], active)
            value, kind, cost = _expr(node.value, scope)
            _check(scope.get(name, kind) == kind, line, "变量不能在数字和颜色之间改型")
            scope[name] = kind
            _check(len(scope) <= _MAX_VARS, line, "变量过多")
            steps += cost
            instructions.append(("set", line, name, value))
        elif isinstance(node, ast.Expr) and isinstance(node.value, ast.Call):
            call = node.value
            _check(isinstance(call.func, ast.Name) and call.func.id in _SHAPES
                   and not call.keywords, line, "语句只允许调用 circle、line、rect")
            shape = call.func.id
            n = _SHAPES[shape]
            _check(len(call.args) in (n + 1, n + 2), line, shape + " 参数数量不正确")
            args = []
            for i, raw in enumerate(call.args):
                value, kind, cost = _expr(raw, scope)
                required = "color" if i == n else "num"
                _check(kind == required, line, "图形的颜色或数值参数类型不匹配")
                if kind == "num":
                    if value[0] == "const":
                        _shape_arg(value[2], shape, i, line)
                    elif value[0] in ("neg", "pos") and value[2][0] == "const":
                        sign = -1 if value[0] == "neg" else 1
                        _shape_arg(sign * value[2][2], shape, i, line)
                steps += cost
                args.append(value)
            instructions.append(("shape", line, shape, tuple(args)))
            shapes += 1
        elif isinstance(node, ast.If):
            cond, kind, cost = _expr(node.test, scope)
            _check(kind == "num", line, "条件只能比较数值")
            a, b = scope.copy(), scope.copy()
            yes, cy, sy = _block(node.body, a, active, level + 1)
            no, cn, sn = _block(node.orelse, b, active, level + 1)
            for name in a.keys() & b.keys():
                _check(a[name] == b[name], line, "分支之间类型不一致")
                scope[name] = a[name]
            steps += cost + max(cy, cn)
            shapes += max(sy, sn)
            instructions.append(("if", line, cond, yes, no))
        elif isinstance(node, ast.For):
            index = _name(node.target, active)
            loop = node.iter
            _check(not node.orelse and isinstance(loop, ast.Call) and isinstance(loop.func, ast.Name)
                   and loop.func.id == "range" and len(loop.args) == 1 and not loop.keywords
                   and isinstance(loop.args[0], ast.Constant) and type(loop.args[0].value) is int,
                   line, "循环仅支持 for i in range(整数字面量)")
            count = loop.args[0].value
            _check(0 <= count <= MAX_SHAPES and len(active) < 4, line, "循环次数或层数超出预算")
            inner = scope.copy()
            inner[index] = "num"
            _check(len(inner) <= _MAX_VARS, line, "变量过多")
            body, cost, size = _block(node.body, inner, (*active, index), level + 1)
            if count:
                inner.pop(index)
                scope.update(inner)
            steps += count * (1 + cost)
            shapes += count * size
            instructions.append(("for", line, index, count, body))
        else:
            raise LanguageError(f"第{line}行：只支持赋值、for、if 和图形调用")
        _check(shapes <= MAX_SHAPES, line, "每帧最多 1500 个图形")
        _check(steps <= MAX_STEPS, line, "单帧计算量过大")
    return tuple(instructions), steps, shapes


def compile_source(code: str):
    """Parse once, returning an opaque, reusable description for draw()."""
    try:
        _screen(code)
        tree = ast.parse(code)
        scope = {"pi": "num", "t": "num", "aspect": "num"}
        body, steps, shapes = _block(tree.body, scope)
        _check(shapes > 0, 1, "脚本须至少包含一个可能绘制的图形")
        return _Program(body, steps, shapes)
    except LanguageError:
        raise
    except (SyntaxError, tokenize.TokenError, ValueError, RecursionError, OverflowError) as exc:
        line = getattr(exc, "lineno", None) or 1
        raise LanguageError(f"第{line}行：语法错误、编码异常或表达式过深") from None


def _compare(op, a, b):
    if op == "<":
        return a < b
    if op == "<=":
        return a <= b
    if op == ">":
        return a > b
    if op == ">=":
        return a >= b
    if op == "==":
        return a == b
    return a != b


class _Frame:
    def __init__(self, t, aspect):
        self.values = {"pi": math.pi, "t": t, "aspect": aspect}
        self.shapes = []
        self.remaining = MAX_STEPS

    def _step(self, line):
        self.remaining -= 1
        if self.remaining < 0:
            raise LanguageError(f"第{line}行：已超过单帧计算预算")

    def value(self, ins):
        op, line, a = ins[:3]
        self._step(line)
        if op == "const":
            return a
        if op == "read":
            return self.values[a]
        if op == "select":
            return self.value(ins[3] if self.value(a) else ins[4])
        if op == "cmp":
            args = ins[3]
            left = self.value(args[0])
            for sign, arg in zip(a, args[1:]):
                right = self.value(arg)
                if not _compare(sign, left, right):
                    return 0.0
                left = right
            return 1.0
        if op in ("and", "or"):
            for arg in a:
                v = self.value(arg)
                if bool(v) == (op == "or"):
                    return v
            return v
        if op == "math":
            args = [self.value(arg) for arg in ins[3]]
            try:
                return _number(_MATH[a](*args), line)
            except LanguageError:
                raise
            except (ValueError, ArithmeticError):
                raise LanguageError(f"第{line}行：{a} 的输入超出定义域") from None
        x = self.value(a)
        if op == "pos":
            return x
        if op == "neg":
            return -x
        if op == "not":
            return float(not x)
        y = self.value(ins[3])
        try:
            if op == "+":
                result = x + y
            elif op == "-":
                result = x - y
            elif op == "*":
                result = x * y
            elif op == "/":
                result = x / y
            elif op == "%":
                result = x % y
            elif op == "**":
                _check(-8 <= y <= 8, line, "幂指数须在 -8 到 8 之间")
                result = math.pow(x, y)
            else:
                raise LanguageError(f"第{line}行：运算符不支持")
        except LanguageError:
            raise
        except (ArithmeticError, ValueError):
            raise LanguageError(f"第{line}行：请检查除零、溢出或非实数幂") from None
        return _number(result, line)

    def block(self, instructions):
        for ins in instructions:
            op, line, name = ins[:3]
            self._step(line)
            if op == "set":
                self.values[name] = self.value(ins[3])
            elif op == "if":
                self.block(ins[3] if self.value(name) else ins[4])
            elif op == "for":
                old = self.values.get(name)
                for i in range(ins[3]):
                    self._step(line)
                    self.values[name] = float(i)
                    self.block(ins[4])
                if old is None:
                    self.values.pop(name, None)
                else:
                    self.values[name] = old
            elif op == "shape":
                _check(len(self.shapes) < MAX_SHAPES, line, "每帧最多 1500 个图形")
                args = [self.value(expr) for expr in ins[3]]
                if len(args) == _SHAPES[name] + 1:
                    args.append(1.0)
                for index, arg in enumerate(args):
                    _shape_arg(arg, name, index, line)
                self.shapes.append([name, *args])
            else:
                raise LanguageError(f"第{line}行：未知指令")


def draw(program, t: float, aspect: float) -> list[list]:
    """Interpret one normalized time point in isolation, returning painter-order rows."""
    if type(program) is not _Program:
        raise LanguageError("请传入 compile_source 返回的程序")
    t, aspect = _number(t, 1), _number(aspect, 1)
    _check(0 <= t <= 1, 1, "t 必须在 0 到 1 之间")
    _check(0.1 <= aspect <= 10, 1, "aspect 必须在 0.1 到 10 之间")
    frame = _Frame(t, aspect)
    frame.block(program._body)
    return frame.shapes
