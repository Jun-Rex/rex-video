"""Read a single explicitly provided local visual for the 3D mockup engine."""
import subprocess,sys,hashlib
from pathlib import Path

def load(source):
    result=subprocess.run([sys.executable,'-EBP',Path(__file__),Path(source)],capture_output=True)
    if result.returncode:raise ValueError(result.stderr.decode()[-500:])
    return result.stdout.decode()

if __name__=='__main__':
    import base64,io
    from PIL import Image,ImageOps
    with Image.open(sys.argv[1],formats=('JPEG','PNG','WEBP')) as original:
        photo=ImageOps.exif_transpose(original).convert('RGBA')
    base=Image.new('RGB',photo.size,'white')
    base.paste(photo,mask=photo.getchannel('A'))
    for side in (1280,1024,800,640,480,320,240):
        base.thumbnail((side,side),Image.Resampling.LANCZOS)
        data=io.BytesIO()
        base.save(data,format='JPEG',quality=88,optimize=True)
        if data.tell()<=40960:break
    if data.tell()>40960:raise ValueError('无法在贴图上限内保留原画')
    print('data:image/jpeg;base64,'+base64.b64encode(data.getvalue()).decode(),end='')
