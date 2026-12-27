"""Optional second inspection with measured defects. Same renderer and fixed parts."""
import json,sys,runpy,os,argparse,hashlib
from pathlib import Path
api=runpy.run_path(str(Path(__file__).with_name('revise.py')))
def refine(job,measurements,dst):
    record=json.loads((job/'review.json').read_text())
    src=json.loads((job/'after/decision.json').read_text())
    ka=Path(os.environ.get('KA_ENGINE_ROOT',Path(__file__).resolve().parents[2]))
    text='原要求：'+record['input']+'\n图一为最初，图二为首次修改，均按左至右、从上至下。测量结果由复核人提供：'+measurements+'\n图二的参数：'+json.dumps(src['scenes'][0]['prompt'],ensure_ascii=False,separators=(',',':'))
    system="""你是三维动画监督。目标是修复图二并保留动作。用图与实测数据计算合理数值。x向右，y向上，z朝观众。size 全宽高深，pos 世界坐标中心。cyl 长轴是局部 Y 轴，尺寸先于旋转。move 的数值是等间距绝对值，动画轨覆盖对应初始轴。需要换转轴时用可选 axis 数组，每项 [id,"旧旋转轴","新旋转轴"]，仅限 rx ry rz。输出 JSON 对象。observation 写问题证据、部件关系与改法，parts 为按现有 id 键的对象，只改需调整部件的 size、pos 或 rot 字段，每项长度3数组。move 只列出要更改的完整轨道，更新后的轴名，关键帧数量不改。不动的字段省略。保持主体及动作，检查一遍改后的尺寸、位置关系再输出。不指定客观测量之外的身份。"""
    dst.mkdir(parents=True)
    for stage in ('model','revision'):
        raw=api['local']['ask'](dst/stage,text,system,[job/'before/frames.jpg',job/'after/frames.jpg'],1250)
        try:
            reply=json.loads(raw)
            base=json.loads(json.dumps(src))
            for name,orig,new in reply.pop('axis',[]):
                if not {orig,new}<={'rx','ry','rz'}:raise ValueError('只可调换角度轴')
                row=next(v for v in base['scenes'][0]['prompt']['move'] if v[:2]==[name,orig])
                row[1]=new
            edited=api['patch'](base,reply)
        except (ValueError,TypeError,KeyError,StopIteration) as ex:
            if stage=='revision':raise
            system+=' 上次答复有误：'+str(ex)+'。禁止加新轨道，须保留所有关键帧的数量。';continue
        api['render'](ka,dst,edited)
        actual=hashlib.sha256((dst/'job/render/S01/capture/scene.mjs').read_bytes()).hexdigest()
        if actual!=record['same_engine_sha256']:raise ValueError('与上次执行器不同')
        api['write'](dst/'review.json',dict(stage=stage,same_engine_sha256=actual,human_feedback=measurements,observation=reply['observation']));return
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('job',type=Path);p.add_argument('feedback');p.add_argument('--out',type=Path,required=True);a=p.parse_args();refine(a.job,a.feedback,a.out)
