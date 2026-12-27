"""Request a new procedural component. The answer is text, never a Python module."""
from pathlib import Path
import runpy,argparse
api=runpy.run_path(str(Path(__file__).with_name('local.py')))
SPEC="""你是平面动态图形动画师。为这一句新要求设计完整原创的二维画面，用受限的绘图脚本编写新动画。只输出脚本文本。无 Markdown、无标题、无导入或函数、禁止任何外部素材、字符和第三方参考。脚本从头运行一次画一帧。内置 t 从0到1，aspect=宽除高，pi 已有。画布横竖均坐标0到100，左上(0,0)，中心(50,50)，向下y增大，背景为深黑蓝 #101523。尽量留出5%边距，按时间构思一个明晰的主动作，确保首、中、尾均有可见内容。画面有大中小层次、主光和细节，主色与背景高对比，有条理的运动。
只用以下语法。变量单独赋值、算术 + - * / % **（小整数次幂）、比较、if/else、for i in range(正整数常量) 加缩进，禁止增强赋值。内置数学函数 sin cos sqrt abs min max floor。无列表、元组、文本、随机数、math.、颜色拼接、方法、注释、return、调色函数。仅支持固定十六进制颜色字符串 '#rrggbb'，透明度0到1。绘制调用 circle(x,y,半径,颜色,透明度)；line(x1,y1,x2,y2,线宽,颜色,透明度)；rect(左,上,宽,高,颜色,透明度)。半径和线宽以短边百分比为单位，其他为横或纵百分比。圆角度的垂直半径应把水平半径乘 aspect。图形按顺序覆盖，每帧最多500个图形，每层循环不超过80次，尽量少于45行。"""
def write_code(dir,prompt,repair='',images=()):
    raw=api['ask'](dir,prompt,SPEC+repair,images,limit=1800,output_format='kav')
    code=raw.strip()
    if code.startswith('```') and code.endswith('```'):code='\n'.join(code.splitlines()[1:-1])
    (dir/'source.kav').write_text(code+'\n')
    return code
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('prompt');p.add_argument('--out',type=Path,required=True);a=p.parse_args()
    write_code(a.out/'model',a.prompt)
