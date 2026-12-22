"""Снимки трасс для окна «Гонки» (race/cards/<id>.webp) — из самой игры, машины на старте.
python3 voxel-field/tools/race-cards.py [id ...]   — без списка снимает все гонки из raceEvents."""
import base64
import io
import shutil
import sys
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from PIL import Image
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / 'graphics-check'))
import capture

ROOT = HERE.parent
OUT = ROOT / 'walk/race/cards'
# Где стоит машина: решётка старта с соперниками или точка круга f (0…1) с поворотом кузова turn.
# Камера cam: [вбок, вперёд, вверх] от машины; aim — куда смотрит. Так похожие трассы не путаются.
SHOTS = {
    'dirt': dict(f=.13, turn=.12, cam=[4.6, 8.5, 2.3], aim=[0, -3, .9]),
    'gravel': dict(f=.42, turn=0, cam=[-7, -11, 5.5], aim=[0, 7, .5]),
    'ridge': dict(f=.33, turn=0, cam=[13, -17, 13], aim=[0, 12, 0]),
    'slide': dict(f=.56, turn=.75, cam=[-3.2, 9, 2.6], aim=[0, -2, .6]),
    'drift': dict(cam=[-3, -13, 6.5], aim=[7, 3, .6]),
}
PLACE = """([id,o])=>{
    const t=raceTracks[id],s=t.start;
    if(o.f===undefined)return [s.x,s.z,s.yaw];
    const p=t.at(o.f),yaw=Math.atan2(p.tx,p.tz);
    walkAutos.place(p.x,p.z,yaw+o.turn);
    return [p.x,p.z,yaw];
}"""
VIEW = """([[x,z,a],o])=>{
    const at=([side,ahead,up])=>{
        const px=x+Math.cos(a)*side+Math.sin(a)*ahead,pz=z-Math.sin(a)*side+Math.cos(a)*ahead;
        return [px,Math.max(walkCardGround(px,pz)+.8,walkCardGround(x,z)+up),pz];
    };
    return [x,z,a,.3,.6,[...at(o.cam),...at(o.aim)]];
}"""


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    script = capture.instrument(ROOT).replace('let detailCamera;', 'let detailCamera;window.walkCardGround=(x,z)=>floor(x,z);', 1)
    handler = partial(capture.QuietServer, directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        origin = f'http://127.0.0.1:{server.server_port}'
        browser = pw.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chromium'),
                                     args=['--enable-unsafe-swiftshader', '--no-sandbox'])
        ctx = browser.new_context(viewport=dict(width=960, height=640), service_workers='block')

        def route(r):
            u = r.request.url
            if not u.startswith(origin + '/'):
                return r.abort()
            if u.split('?')[0].endswith('/walk/walk.js'):
                return r.fulfill(content_type='application/javascript', body=script)
            r.continue_()
        ctx.route('**/*', route)
        page = ctx.new_page()
        page.set_default_timeout(180000)
        page.on('pageerror', lambda e: print('pageerror', e))
        page.add_init_script(capture.SETUP)
        page.goto(origin + '/walk/?online=0&season=summer&hour=13&weather=clear', wait_until='domcontentloaded')
        page.wait_for_function('!!window.captureView')
        ids = sys.argv[1:] or page.evaluate('Object.keys(raceEvents)')
        gate = page.evaluate('[raceGate.x,raceGate.z]')
        for _ in range(40):
            page.evaluate('v=>void captureView(v)', [*gate, 1.5, .3, .6])
            page.wait_for_timeout(500)
            if page.evaluate("walkAutos.board('hatchback')"):
                break
        for name in ids:
            shot = SHOTS.get(name, dict(cam=[5.5, -13, 5.2], aim=[-1, 9, .6]))
            page.evaluate("([id,mode])=>RaceTrack.begin(id,mode)", [name, 'solo' if 'f' in shot else 'npc'])
            view = page.evaluate(VIEW, [page.evaluate(PLACE, [name, shot]), shot])
            page.evaluate('for(let i=0;i<40;i++)walkAutos.update(.05)')   # житель сел, дверь закрыта
            for _ in range(7):
                page.evaluate('v=>void captureView(v)', view)
                page.wait_for_timeout(700)
            print(name, page.evaluate('[RaceTrack.active,walkAutos.car?.model]'))
            data = page.evaluate("v=>{captureView(v);return document.querySelector('#scene canvas').toDataURL('image/png')}", view)
            im = Image.open(io.BytesIO(base64.b64decode(data.split(',')[1]))).convert('RGB')
            im.resize((480, 320), Image.LANCZOS).save(OUT / f'{name}.webp', quality=80)
            page.evaluate('RaceTrack.stop()')
        browser.close()


if __name__ == '__main__':
    main()
