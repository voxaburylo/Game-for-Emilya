#!/usr/bin/env python3
"""Сжатые двойники (KTX2, UASTC) картинок людей: walk/mh/*.webp и атласы тел из
walk/models/{resident,mark,lina,ilya}.glb. UASTC почти не отличается от оригинала
(PSNR ~45 дБ), а в видеокарте занимает вчетверо меньше.
Нужны Pillow и toktx из KTX-Software 4.4 (github.com/KhronosGroup/KTX-Software/releases).
Запуск: python3 tools/people-ktx2.py          — только новые или изменённые картинки
        python3 tools/people-ktx2.py --all    — все заново"""
import io,json,struct,subprocess,sys,tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

walk=Path(__file__).resolve().parent.parent/'walk'

def pack(image,target,linear,threads='1'):
    with tempfile.TemporaryDirectory() as tmp:
        png=Path(tmp)/'picture.png';image.save(png)
        subprocess.run(['toktx','--t2','--genmipmap','--threads',threads,'--assign_oetf','linear' if linear else 'srgb',
            '--encode','uastc','--uastc_quality','2','--uastc_rdo_l','1','--zcmp','18',str(target),str(png)],check=True)

def cloth(path):
    # Видеокарта не умеет переворачивать сжатую картинку, поэтому двойник уже перевёрнут.
    image=Image.open(path).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    w,h=(max(4,(n+3)//4*4) for n in image.size)
    if (w,h)!=image.size:image=image.resize((w,h),Image.Resampling.LANCZOS)
    pack(image,path.with_suffix('.ktx2'),path.stem.endswith('-nrm'))

def atlas(name):
    data=(walk/f'models/{name}.glb').read_bytes()
    size=struct.unpack('<I',data[12:16])[0]
    info=json.loads(data[20:20+size]);body=data[28+size:]
    view=info['bufferViews'][info['images'][0]['bufferView']];at=view.get('byteOffset',0)
    pack(Image.open(io.BytesIO(body[at:at+view['byteLength']])),walk/f'models/{name}-atlas.ktx2',False,'4')

every='--all' in sys.argv
def stale(source,twin):return every or not twin.exists() or twin.stat().st_mtime<source.stat().st_mtime
with ThreadPoolExecutor(3) as pool:
    list(pool.map(cloth,[p for p in sorted((walk/'mh').glob('*.webp')) if stale(p,p.with_suffix('.ktx2'))]))
for name in ('resident','mark','lina','ilya'):
    if stale(walk/f'models/{name}.glb',walk/f'models/{name}-atlas.ktx2'):atlas(name)
