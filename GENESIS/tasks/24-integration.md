# 24-integration

Связать адаптеры в изолированной игре и обеспечить выключение без записи в старый мир. Изучить `voxel-field/walk/walk.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/24-integration` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/24-integration/` и `GENESIS/reports/24-integration.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 03-world-server, 13-multiplayer. Опционально 07-learning, 12-market, 14-offline, 17-dialogues, 19-dashboard, 21-laboratory, 22-cinema, 23-performance. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'24-integration'>.
Порт v1 — `connect(input: {world:WorldState; actor:HumanPlayer}): Promise<{cursor:number; connected:boolean}>`. Факт `integration.connected` v1, payload — результат порта по CONTRACTS.md.
Флаг `24-integration` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

При потере сети повторить команду без второй оплаты. Проверить вход, доставку, выход, восстановление и возврат к классическому режиму без изменения сохранения

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
