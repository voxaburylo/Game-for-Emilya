# 15-social

Проецировать отношения, согласие и взаимные ограничения. Изучить `voxel-field/walk/family.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/15-social` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/15-social/` и `GENESIS/reports/15-social.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 06-memory, 13-multiplayer. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'15-social'>.
Порт v1 — `relate(input: {current:Relationship; event:WorldEvent}): Promise<Relationship>`. Факт `social.related` v1, payload — результат порта по CONTRACTS.md.
Флаг `15-social` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Блокировка сильнее дружбы. Запоздалое приглашение не снимает запрет. Нет раскрытия частной связи третьим лицам

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
