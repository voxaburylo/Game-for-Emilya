# 06-memory

Сохранять ограниченную память участника с TTL и фильтром видимости. Изучить `voxel-field/walk/town-stories.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/06-memory` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/06-memory/` и `GENESIS/reports/06-memory.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 02-database. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'06-memory'>.
Порт v1 — `recall(input: {actorId:Id; now:Tick; limit:number}): Promise<Memory[]>`. Факт `memory.recalled` v1, payload — результат порта по CONTRACTS.md.
Флаг `06-memory` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Просроченные и чужие записи исключены. Повтор eventId не занимает слот. Лимит соблюдён

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
