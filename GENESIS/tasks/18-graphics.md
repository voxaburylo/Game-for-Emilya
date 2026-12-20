# 18-graphics

Проецировать видимых акторов в существующий пул Three.js с интерполяцией. Изучить `voxel-field/walk/town-crowd.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/18-graphics` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/18-graphics/` и `GENESIS/reports/18-graphics.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 13-multiplayer. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'18-graphics'>.
Порт v1 — `project(input: {actors:Actor[]; tick:Tick; budget:number}): Promise<Position[]>`. Факт `graphics.projected` v1, payload — результат порта по CONTRACTS.md.
Флаг `18-graphics` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

При повторном снимке нет двойника. Соблюсти лимит видимых тел, проверить смену ориентации и освобождение ресурсов

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
