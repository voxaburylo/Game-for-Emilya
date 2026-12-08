# VoxeLibre 0.92.4

Веб-сборка одиночной игры VoxeLibre на Luanti Web. Данные релиза входят в пакеты `663f7017ad2a/packs/mineclone2*.pack`. Исходники закреплены в подмодуле `upstream`. Получить их можно командой `git submodule update --init --depth 1 voxel-field/upstream`.

Публичный запуск: https://basalt-shore-voxel.bold-titan-5774.chatgpt.site/

Сервер должен отдавать `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp` и MIME `application/wasm` для WebAssembly. Требуется браузер с WebAssembly JSPI. На iPhone это Safari на iOS 27 или новее. Первый запуск загружает около 95 МиБ.

Сведения о лицензиях и исходниках перечислены в `sources.html`.
