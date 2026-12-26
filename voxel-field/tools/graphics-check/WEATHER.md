# Перевірка погоди

У сцені лишаються штатні джерела світла. Краплі, сніг і небесна сфера використовують наявні геометрії. Кола від дощу обчислюються в матеріалі калюжі. Для дахів беруться вже завантажені панорама та канали Snow 02 із soil-detail-snow.webp. Карта долини, накопичення вологи й снігу на землі та висота снігу під ногами не змінені.

## Джерела

Перевірено [Three.js r160, MIT](https://github.com/mrdoob/three.js/blob/r160/LICENSE), [приклад частинок](https://github.com/mrdoob/three.js/blob/r160/examples/webgl_points_sprites.html) і [Sky.js](https://github.com/mrdoob/three.js/blob/r160/examples/jsm/objects/Sky.js). Для збереження фотографічної панорами та наявного освітлення доопрацьовано шейдери гри. Нових залежностей і копій сторонніх шейдерів немає. Фактура [Snow 02](https://polyhaven.com/a/snow_02) — Rob Tuytel, Poly Haven, CC0.

## Як повторити

Запускати з кореня репозиторію, коли інші заміри й тести не навантажують процесор. Потрібен Chromium та Python із Playwright. Для порівняння з іншою версією додати `--root /path/to/checkout/voxel-field`. Для повтору лише у снігопад додати `--weather snow`.

```sh
python3 voxel-field/tools/graphics-check/weather.py /tmp/weather-phone --views home city
python3 voxel-field/tools/graphics-check/weather.py /tmp/weather-sky --views sky --frames 1
python3 voxel-field/tools/graphics-check/weather.py /tmp/weather-pc --views home city --device pc --frames 1
```

Скрипт створює окремий локальний профіль, забороняє зовнішні й API-запити та WebSocket, зупиняє автоматичний цикл і викликає справжній кадр гри з фіксованим кроком 33,333 мс. Положення камери, час і послідовність погоди фіксовані. Перемикання годинника та стан покриття задаються тільки в тестовій відповіді сервера. Вимірюється час повного кадру разом з очікуванням одного пікселя GPU. Тому отриманий FPS не можна прирівнювати до FPS у звичайному режимі. Результати — JPEG та frames.json, окремо п’ять кадрів прогріву й за замовчуванням 30 вимірів.

Тести логіки — `node --test voxel-field/tests/weather*.js`. На фізичному пристрої перевірити час кадру, тривале нагрівання та плавність біля порога будинку. В ігровій адресі для ручної перевірки доступні `?online=0&hour=12&weather=rain`, `?online=0&hour=12&weather=snow`, `?online=0&hour=6.4&weather=clear` та `?online=0&hour=23&weather=clear`.
