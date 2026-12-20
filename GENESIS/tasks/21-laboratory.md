# 21-laboratory

Моделировать сценарии на синтетических копиях по зерну. Изучить `voxel-field/tools/harness.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/21-laboratory` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/21-laboratory/` и `GENESIS/reports/21-laboratory.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 05-brain, 20-history. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'21-laboratory'>.
Порт v1 — `simulate(input: {seed:number; state:WorldState; ticks:number}): Promise<WorldEvent[]>`. Факт `laboratory.simulated` v1, payload — результат порта по CONTRACTS.md.
Флаг `21-laboratory` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Два запуска совпадают побайтно. Исходный снимок неизменен. Запрещены сетевые записи и импорт реальных профилей

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
