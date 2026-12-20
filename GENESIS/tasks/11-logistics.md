# 11-logistics

Планировать доставку резерва по проходимому маршруту. Изучить `voxel-field/walk/town-traffic.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/11-logistics` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/11-logistics/` и `GENESIS/reports/11-logistics.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 08-navigation, 10-business. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'11-logistics'>.
Порт v1 — `dispatch(input: {reservationId:Id; destination:Position; due:Tick}): Promise<SimulationJob>`. Факт `logistics.dispatched` v1, payload — результат порта по CONTRACTS.md.
Флаг `11-logistics` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Закрытая дорога вызывает перепланирование. Просроченный резерв освобождён, повтор доставки не увеличивает склад

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
