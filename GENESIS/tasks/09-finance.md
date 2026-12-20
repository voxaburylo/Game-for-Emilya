# 09-finance

Проводить двойную запись по проверенному основанию, сверять остатки. Изучить `voxel-field/walk/wallet.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/09-finance` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/09-finance/` и `GENESIS/reports/09-finance.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 02-database, 03-world-server. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'09-finance'>.
Порт v1 — `settle(input: {command:Command; invoiceId:Id}): Promise<Transaction>`. Факт `finance.settled` v1, payload — результат порта по CONTRACTS.md.
Флаг `09-finance` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Сумма проводок нулевая. Двойное списание, подмена цены, отрицательное значение, переполнение и чужой счёт отвергнуты

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
