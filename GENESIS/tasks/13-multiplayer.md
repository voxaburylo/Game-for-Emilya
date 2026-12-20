# 13-multiplayer

Проверять сеанс и передавать разрешённые изменения мира по курсору. Изучить `voxel-field/walk/net.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/13-multiplayer` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/13-multiplayer/` и `GENESIS/reports/13-multiplayer.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 03-world-server. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'13-multiplayer'>.
Порт v1 — `resume(input: {actor:HumanPlayer; after:number}): Promise<WorldEvent[]>`. Факт `multiplayer.resumed` v1, payload — результат порта по CONTRACTS.md.
Флаг `13-multiplayer` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Разрыв потока требует снимок или догрузку. Истёкший сеанс отклонён, данные чужой зоны скрыты

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
