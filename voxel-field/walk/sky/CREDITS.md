# Небо

Грани неба сделаны из фото Poly Haven «Kloofendal 48d Partly Cloudy (Pure Sky)»
(Greg Zaal, Jarod Guest), лицензия CC0: https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky

Панорама повёрнута так, чтобы солнце на фото стояло там же, где солнце игры
(garden-light.js: sun.position −38, 92, 26). Ниже горизонта и у самого горизонта —
дымка цвета тумана игры (#b3b8c9). 1024 — компьютер, 512 — телефон и планшет.

## Закат, ночь и тучи

Все фото — Poly Haven, лицензия CC0. Загружаются, только когда нужны (weather.js).

- `dusk/` — «Belfast Sunset (Pure Sky)»: https://polyhaven.com/a/belfast_sunset_puresky
- `night/` — «Qwantani Night (Pure Sky)», зарево города убрано, небо наклонено, чтобы Млечный Путь
  был виден игровой камере: https://polyhaven.com/a/qwantani_night_puresky
- `cloud/` — «Overcast Soil (Pure Sky)»: https://polyhaven.com/a/overcast_soil_puresky
- `moon.jpg` — нарисована скриптом, без чужих картинок.

Пересобрать: `python3 tools/graphics-check/sky-faces.py <папка с .hdr 2K> walk/sky`.
