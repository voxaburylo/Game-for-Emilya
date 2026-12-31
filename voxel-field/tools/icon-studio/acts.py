"""Снимки дел для круглого меню у мебели (задача C4, 20.12.2026).

    python3 voxel-field/tools/icon-studio/acts.py [дела…] [--sheet DIR]   # без дел — все

Открывает настоящую игру без сети, ставит вещь на лужайку, жмёт в её меню нужное дело
(«Поспать», «Сесть», «Выбрать рецепт»…) и ждёт, пока житель сам это сделает. Потом снимает
кадр игры (тот же свет, та же модель жителя и вещи) и кладёт его в
voxel-field/walk/icons/acts/<дело>.webp 256×256, список — в walk/icons/index.json (группа acts).
object-acts.js ставит эти снимки на кнопки круга. Нужно: pip install playwright pillow, google-chrome.
"""
import base64, json, shutil, sys
from functools import partial
from http.server import ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'graphics-check'))
from capture import SETUP, QuietServer, instrument  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'walk' / 'icons'

# дело: [подпись в меню, вещь, другие вещи рядом (id, dx, dz, поворот), кадров после начала,
#        камера (вбок, вверх, вперёд, высота взгляда, сдвиг взгляда вперёд, насколько ближе)]
ACTS = {
    'sleep': ['Поспать', 'GothicBed_01', [], 70, [1.6, 1.7, 1.2, .5]],
    'nap': ['Вздремнуть', 'Sofa_01', [], 60, [.9, 1.3, 2.1, .55]],
    'sit': ['Сесть', 'dining_chair_02', [], 40, [.9, .9, 1.9, .8]],
    'sit-edge': ['Сесть на край', 'GothicBed_01', [], 40, [.9, .9, 2.4, .8]],
    'tv': ['Смотреть телевизор', 'Sofa_01', [['Television_01', 0, 2.2, 3.1416]], 60, [1.0, 1.0, -1.5, .6, 1.6, 1]],
    'eat': ['Поесть', 'dining_chair_02', [['round_wooden_table_01', 0, 1.05, 0]], 50, [1.6, 1.1, 1.9, .8, .4]],
    'read': ['Почитать книгу', 'ArmChair_01', [], 60, [.8, .9, 1.7, .9]],
    'cook': ['Выбрать рецепт', 'electric_stove', [], 60, [1.5, 1.2, 1.3, 1.0]],
    'fridge': ['Заглянуть внутрь', 'fridge_retro', [], 34, [1.4, .9, 1.8, 1.1]],
    'toilet': ['Сходить в туалет', 'bath_toilet', [], 40, [.9, .9, 1.8, .7]],
    'bath': ['Принять ванну', 'bath_tub', [], 60, [1.2, 1.4, 1.6, .5]],
    'wash': ['Помыть руки', 'bath_basin', [], 40, [1.4, .7, 1.5, 1.1]],
    'drink': ['Попить воды', 'kitchen_sink', [], 34, [1.4, .7, 1.5, 1.2]],
    'shower': ['Принять душ', 'shower_cabin', [], 60, [1.2, .9, 2.0, 1.1]],
    'game': ['Поиграть', 'computer_desk', [['dining_chair_02', 0, .55, 3.1416]], 60, [1.4, 1.0, 1.4, .9]],
    'work': ['Поработать', 'computer_desk', [['dining_chair_02', 0, .55, 3.1416]], 60, [-1.4, 1.0, 1.4, .9]],
    'toys': ['Поиграть с игрушками', 'toy_box', [], 50, [1.5, .7, 1.9, .8, .3, .85]],
    'warm': ['Погреться у печи', 'scandinavian_masonry_heater', [], 50, [2.2, .8, 1.4, 1.0, .5, .8]],
    'dress': ['Переодеться', 'painted_wooden_cabinet', [], 30, [1.5, .8, 1.9, 1.1]],
}

# Сон и дрёма на снимках почти одинаковые: в углу значок — луна (ночной сон) или солнце (днём).
MARKS = {'sleep': 'moon', 'nap': 'sun'}


def mark(im, key):
    if key not in MARKS:
        return im
    im = im.convert('RGB')
    pic = Image.open(OUT / 'pics' / f'{MARKS[key]}.webp').convert('RGBA').resize((78, 78), Image.LANCZOS)
    disc = Image.new('L', (4 * 100, 4 * 100), 0)
    ImageDraw.Draw(disc).ellipse((0, 0, 399, 399), fill=255)
    disc = disc.resize((100, 100), Image.LANCZOS)
    im.paste('#fbfaf3', (6, 150), disc)
    im.paste(pic, (17, 161), pic)
    return im


HOOK = r"""
let actClock=1000;
window.actShot=async([label,id,extra,frames,view])=>{
    const x=-17,z=31,y=floor(x,z);
    acts.cancel?.();acts.wake?.();garden.resumeWalk();reset();
    await furniture.ready;
    const list=[{id,x,z,y,rot:0},...extra.map(([e,dx,dz,r])=>({id:e,x:x+dx,z:z+dz,y,rot:r}))];
    localStorage.setItem(furniture.storage,JSON.stringify(list));
    await furniture.reload();
    const item=furniture.items.find(i=>i.id===id);
    if(!item)return {err:'нет вещи'};
    resident.position.set(x+1.1,floor(x+1.1,z+1.6),z+1.6);resident.rotation.set(0,0,0);yaw=0;
    earth.family.satiety[person.model]=50;earth.family.harvest.bilberry=2;
    Object.assign(earth.family.harvest,{carrot:2,tomato:2,cabbage:2});
    const draw=renderer.render;renderer.render=()=>{};
    try{
        for(let i=0;i<6;i++)frame(actClock+=50);
        const opt=acts.optionsFor(item).find(o=>o.label===label);
        if(!opt)return {err:'нет дела в меню'};
        opt.fn();
        // «Выбрать рецепт» открывает список блюд: берём первое, на которое хватает продуктов.
        document.querySelector('#object-acts.recipes > button:enabled')?.click();
        for(let i=0;i<160&&!acts.acting;i++)frame(actClock+=50);
        if(!acts.acting)return {err:'житель не дошёл: '+document.querySelector('#hint').textContent};
        for(let i=0;i<frames;i++)frame(actClock+=50);
    }finally{renderer.render=draw;}
    const [sx,up,fw,ty,tz=0,k=.7]=view,h=new THREE.Vector3(x,y+ty,z+tz);
    // Поближе: на кнопке 66 px житель и вещь должны быть крупными.
    detailCamera=[h.x+sx*k,h.y+up*k,h.z+(fw-tz)*k,h.x,h.y,h.z];
    frame(actClock+=50);
    return {url:renderer.domElement.toDataURL('image/png')};
};
"""


def main():
    sheet = Path(sys.argv[sys.argv.index('--sheet') + 1]) if '--sheet' in sys.argv else None
    source = instrument(ROOT)
    assert source.count('frame(1000);') == 1
    script = source.replace('frame(1000);', HOOK + 'frame(1000);')
    handler = partial(QuietServer, directory=str(ROOT))
    (OUT / 'acts').mkdir(parents=True, exist_ok=True)
    index = json.loads((OUT / 'index.json').read_text())
    only = [a for a in sys.argv[1:] if a in ACTS]
    index['acts'] = index.get('acts', {}) if only else {}
    shots = []
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        origin = f'http://127.0.0.1:{server.server_port}'
        browser = pw.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chromium'),
                                     args=['--enable-unsafe-swiftshader', '--disable-background-networking'])
        ctx = browser.new_context(viewport={'width': 512, 'height': 512}, device_scale_factor=1, service_workers='block')

        def route(r):
            path = urlsplit(r.request.url).path
            if not r.request.url.startswith(origin + '/') or path.startswith('/api/') or r.request.method != 'GET':
                return r.abort()
            if path == '/walk/walk.js':
                return r.fulfill(content_type='application/javascript', body=script)
            r.continue_()
        ctx.route('**/*', route)
        ctx.route_web_socket('**/*', lambda ws: ws.close())
        page = ctx.new_page()
        page.set_default_timeout(180000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)[:300]))
        page.clock.set_fixed_time('2026-06-15T12:00:00Z')
        page.add_init_script(SETUP + "localStorage.setItem('riverside.graphics.v1','high');")
        page.goto(origin + '/walk/?online=0', wait_until='domcontentloaded')
        page.wait_for_function("document.querySelector('#status').hidden || document.querySelector('#status button')")
        page.wait_for_load_state('networkidle')
        for key, spec in ACTS.items():
            if only and key not in only:
                continue
            r = page.evaluate('actShot', spec)
            # networkidle после загрузки страницы отвечает сразу и новых картинок не ждёт:
            # столешница и плитка выходили чёрными.
            page.wait_for_timeout(4000)
            if r.get('url'):   # картинки вещи могли догрузиться — снимаем ещё раз
                r = page.evaluate('actShot', spec)
            if r.get('err'):
                print('  пропуск', key, r['err'], flush=True)
                continue
            im = Image.open(BytesIO(base64.b64decode(r['url'].split(',', 1)[1]))).convert('RGB').resize((256, 256), Image.LANCZOS)
            im = mark(im, key)
            im.save(OUT / 'acts' / f'{key}.webp', quality=88)
            index['acts'][key] = {'name': spec[0], 'file': f'icons/acts/{key}.webp'}
            shots.append((spec[0], im))
            print(key, 'готово', flush=True)
        browser.close()
        server.shutdown()
    (OUT / 'index.json').write_text(json.dumps(index, ensure_ascii=False, indent=1) + '\n')
    print('снимков', len(shots), 'ошибки', errors[:3])
    if sheet and shots:
        sheet.mkdir(parents=True, exist_ok=True)
        cols = 6
        s = Image.new('RGB', (cols * 160, ((len(shots) + cols - 1) // cols) * 160), 'white')
        for i, (_, im) in enumerate(shots):
            s.paste(im.resize((156, 156)), ((i % cols) * 160 + 2, (i // cols) * 160 + 2))
        s.save(sheet / 'снимки-дел.png')


if __name__ == '__main__':
    main()
