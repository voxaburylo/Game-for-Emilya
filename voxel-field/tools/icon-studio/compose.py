"""Составные значки из готовых снимков студии (запускает shoot.py после своих групп).

wild/mushroom-rule.webp — «белый гриб берём, мухомор не трогаем» одной картинкой для подсказки
на «Грибной горе» (T4 №11): белый гриб крупно слева сверху, перечёркнутый мухомор справа снизу.
"""
from pathlib import Path
from PIL import Image

ICONS = Path(__file__).resolve().parents[2] / 'walk' / 'icons'


def compose():
    wild = ICONS / 'wild'
    if not (wild / 'porcini.webp').exists() or not (wild / 'amanita-no.webp').exists():
        return
    out = Image.new('RGBA', (256, 256), (0, 0, 0, 0))
    porcini = Image.open(wild / 'porcini.webp').convert('RGBA').resize((176, 176), Image.LANCZOS)
    amanita = Image.open(wild / 'amanita-no.webp').convert('RGBA').resize((150, 150), Image.LANCZOS)
    out.alpha_composite(porcini, (0, 0))
    out.alpha_composite(amanita, (106, 106))
    out.save(wild / 'mushroom-rule.webp', quality=90)


if __name__ == '__main__':
    compose()
