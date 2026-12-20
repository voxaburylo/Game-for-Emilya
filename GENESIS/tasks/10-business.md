# 10-business

Управлять правами владельцев, сменами и резервом товаров. Изучить `voxel-field/walk/property.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/10-business` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/10-business/` и `GENESIS/reports/10-business.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 09-finance. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'10-business'>.
Порт v1 — `reserve(input: {command:Command; business:Business; itemId:Id; quantity:number}): Promise<Inventory>`. Факт `business.reserved` v1, payload — результат порта по CONTRACTS.md.
Флаг `10-business` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Один из двух запросов на последнюю единицу проходит. Отмена возвращает резерв один раз. Смена проверяет роль

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
