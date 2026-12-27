"""本机匿名分镜表。每四条视频一页，标号与源时码写进像素。"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import hashlib, json, subprocess, sys

def boards(manifest, folder, windows=False):
    clips=json.loads(manifest.read_text())['clips']
    if not 1<=len(clips)<=12:
        raise ValueError('视觉抽帧模式一次接受 1 至 12 条视频')
    folder.mkdir()
    rows=[]
    for index,c in enumerate(clips):
        if index%4==0:
            sheet=Image.new('RGB',(1008,672),(28,29,31))
            draw=ImageDraw.Draw(sheet)
        row=index%4
        cells=[]
        path=Path(c['path'])
        for col,progress in enumerate((.08,.50,.92)):
            spot=c['sample_at'][col] if windows or 'offset' in c and 'sample_at' in c else c['duration']*progress
            sec=max(0,min(c.get('origin_duration',c['duration'])-.05,spot))
            cmd=['ffmpeg','-nostdin','-v','error','-threads','2','-protocol_whitelist','file','-ss',str(sec),
                 '-i',str(path),'-map','0:v:0','-frames:v','1','-vf',
                 'scale=332:164:force_original_aspect_ratio=decrease,pad=332:164:(ow-iw)/2:(oh-ih)/2,format=rgb24',
                 '-f','rawvideo','pipe:1']
            pixels=subprocess.check_output(cmd)
            img=Image.frombytes('RGB',(332,164),pixels)
            x,y=col*336+2,row*168+2
            sheet.paste(img,(x,y))
            label=f'{chr(65+index)}  {sec:.2f}s'
            draw.rectangle((x,y,x+104,y+25),fill='#080d17')
            draw.text((x+5,y+2),label,font=ImageFont.load_default(size=18),fill='white')
            cells.append(dict(seek=round(sec,5),rgb_sha256=hashlib.sha256(pixels).hexdigest()))
        name=f"board-{index//4+1}.png"
        rows.append(dict(page=name,row=row+1,mark=chr(65+index),id=c['id'],cells=cells))
        if row==3 or index==len(clips)-1:sheet.save(folder/name)
    (folder/'rows.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
if __name__=='__main__':boards(Path(sys.argv[1]),Path(sys.argv[2]),'--windows' in sys.argv[3:])
