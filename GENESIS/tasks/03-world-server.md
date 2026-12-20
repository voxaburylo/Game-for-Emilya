# 03-world-server

Вести монотонные часы и аренду регионов, выполнять ограниченный пакет задач. Изучить `voxel-field/walk/town-life.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/03-world-server` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/03-world-server/` и `GENESIS/reports/03-world-server.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 02-database. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'03-world-server'>.
Порт v1 — `advance(input: {state:WorldState; jobs:SimulationJob[]; until:Tick}): Promise<WorldState>`. Факт `world-server.advanced` v1, payload — результат порта по CONTRACTS.md.
Флаг `03-world-server` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

После остановки и смены лидера нет повторного тика. Старый владелец аренды не может записать результат. Пустой мир работает без браузеров

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
