# 12-market

Сопоставлять заявки по цене, времени и ID с расчётом и доставкой. Изучить `voxel-field/walk/economy.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/12-market` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/12-market/` и `GENESIS/reports/12-market.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 09-finance, 10-business, 11-logistics. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'12-market'>.
Порт v1 — `match(input: {order:MarketOrder; command:Command}): Promise<Transaction[]>`. Факт `market.matched` v1, payload — результат порта по CONTRACTS.md.
Флаг `12-market` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Частичное исполнение сохраняет объём. Самосделка запрещена. Ошибка расчёта откатывает товары и деньги

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
