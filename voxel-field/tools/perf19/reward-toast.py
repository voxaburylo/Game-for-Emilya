from pathlib import Path
from playwright.sync_api import sync_playwright
import shutil
root=Path('voxel-field')
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--disable-gpu'])
    p=b.new_page(viewport={'width':390,'height':844},has_touch=True)
    p.route('**/*',lambda r:r.abort())
    p.set_content('<html><body></body></html>')
    for f in ['walk/walk.css','ui/theme.css','ui/kid-icons.css']:
        p.add_style_tag(path=root/f)
    p.add_script_tag(path=root/'walk/life-hud.js')
    p.add_script_tag(path=root/'ui/kid-hints.js')
    p.evaluate("walkNotice('⭐ 🏠 Поставь крышу','+₵ 20 · +20 опыта',3200)")
    toast=p.locator('#quest-toast')
    p.wait_for_function("document.querySelector('#quest-toast').hasAttribute('data-art')",timeout=3000)
    assert toast.is_visible()
    print('visible',toast.inner_text())
    p.wait_for_function("document.querySelector('#quest-toast').hidden",timeout=4500)
    print('after timer',toast.evaluate('(el)=>[el.hidden,getComputedStyle(el).display,el.getBoundingClientRect().height]'))
    assert not toast.is_visible()
    p.evaluate("walkNotice('⭐ Второе задание','+₵ 5',450)")
    assert toast.is_visible()
    p.wait_for_function("document.querySelector('#quest-toast').hidden",timeout=2000)
    assert not toast.is_visible()
    b.close()
