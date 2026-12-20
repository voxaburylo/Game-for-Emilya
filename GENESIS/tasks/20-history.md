# 20-history

Восстанавливать проекцию из снимка и упорядоченных фактов. Изучить `voxel-field/walk/net.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/20-history` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/20-history/` и `GENESIS/reports/20-history.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 02-database, 03-world-server. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'20-history'>.
Порт v1 — `replay(input: {snapshot:WorldState; events:WorldEvent[]}): Promise<WorldState>`. Факт `history.replayed` v1, payload — результат порта по CONTRACTS.md.
Флаг `20-history` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Снимок с хвостом равен полному воспроизведению. Пропуск номера и другой мир отклоняются. Повтор не создаёт новых фактов

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
