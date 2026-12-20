# 08-navigation

Строить пути на серверном графе проходов с обновлением препятствий. Изучить `voxel-field/walk/town-passage.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/08-navigation` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/08-navigation/` и `GENESIS/reports/08-navigation.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 01-architecture. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'08-navigation'>.
Порт v1 — `route(input: {from:Position; to:Position; revision:number}): Promise<Position[] | null>`. Факт `navigation.routed` v1, payload — результат порта по CONTRACTS.md.
Флаг `08-navigation` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

После закрытия дороги старый маршрут не используется. Недостижимая цель возвращает null. Высота проверена на склоне

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
