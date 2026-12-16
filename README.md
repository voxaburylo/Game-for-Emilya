# Прибрежный район

Браузерная игра в духе The Sims: житель, участок у реки, стройка дома, мебель, обои,
огород, рыбалка и игра по сети с другими игроками.

- Играть: https://pribrezhny-rayon.vercel.app/
- Код игры: `voxel-field/walk/` (Three.js, без сборки).
- Игра по сети: Supabase (realtime-канал и таблица `world_state`), см. `voxel-field/walk/net.js`.
- Модели и лицензии: `voxel-field/walk/models/CREDITS.md`.

Запуск на компьютере:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory voxel-field
```

Затем откройте `http://127.0.0.1:8000/` (параметр `?online=0` отключает сеть).

[План развития](STAGE-1.md)

[Владения семьи, аренда и предприятия](PROPERTY.md)
