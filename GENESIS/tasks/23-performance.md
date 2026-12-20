# 23-performance

Измерять бюджеты тика, очередей и кадров без идентификаторов. Изучить `voxel-field/walk/render-quality.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/23-performance` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/23-performance/` и `GENESIS/reports/23-performance.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 03-world-server, 18-graphics. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'23-performance'>.
Порт v1 — `measure(input: {frameMs:number[]; tickMs:number[]; backlog:number}): Promise<{p95Frame:number; p95Tick:number; backlog:number}>`. Факт `performance.measured` v1, payload — результат порта по CONTRACTS.md.
Флаг `23-performance` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Проверить p95 на известной выборке, пустой набор и лимит буфера. При отказе от диагностики нет отправок. Качество графики не снижать

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
