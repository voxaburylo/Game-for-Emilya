# Фотостудия значков (A1)

Снимает настоящие 3D-модели и фактуры игры для кнопок меню. Один свет (небо Poly Haven, как в
`walk/sky-light.js`), один светлый фон, один ракурс, один размер — webp 256×256.

Пересъёмка всего одной командой из корня репозитория:

    pip install playwright        # один раз; нужен google-chrome
    python3 voxel-field/tools/icon-studio/shoot.py
    python3 voxel-field/tools/icon-studio/shoot.py furniture roofs      # только эти группы
    python3 voxel-field/tools/icon-studio/shoot.py --sheet /tmp/sheets  # ещё листы «все значки» и «было/стало»

Группы: furniture, foundations, walls, floors, wallpaper, roofs, cars, machines, flowers (клумбы, игра сама сажает цветы в клетку рядом с жителем), garden («Вскопать» — грядка, снятая прямо в мире; «Собрать» — корзинка garden/basket.glb).
Снимки: `voxel-field/walk/icons/<группа>/<id>.webp`, список с путями — `voxel-field/walk/icons/index.json`.
Новая вещь в `furniture/catalog.json`, `decor-data.js` или `roof.js` получает снимок при следующем запуске;
тест `voxel-field/tests/icon-studio.test.js` падает, если у вещи нет снимка.

Как устроено: `shoot.py` открывает игру в Chrome без окна (без сети и базы), `studio.js` берёт
вещь из кода игры (мебель — `furnitureShop.preview`, стены и полы — материалы из сцены, обои —
`decorTexture`, крыши — `walkRoofs.swatch`, машины и трактор — сами объекты мира) и фотографирует её.
Чтобы добавить новую группу (например, домики «Комната/Терраса» для B1), допишите её в `SUBJECTS` в `shoot.py`.
