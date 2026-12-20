# 19-dashboard

Строить обезличенные сводки для авторизованного оператора. Изучить `voxel-field/api/performance.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/19-dashboard` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/19-dashboard/` и `GENESIS/reports/19-dashboard.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 03-world-server. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'19-dashboard'>.
Порт v1 — `summarize(input: {worldId:Id; from:Tick; to:Tick}): Promise<Record<string,number>>`. Факт `dashboard.summarized` v1, payload — результат порта по CONTRACTS.md.
Флаг `19-dashboard` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Пользователь без роли получает отказ. Малые группы подавлены. Нет идентификаторов, имён и сообщений в выдаче

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
