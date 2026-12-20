# 05-brain

Выбирать доступное действие по расписанию, потребностям и пути. Изучить `voxel-field/walk/town-brain.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/05-brain` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/05-brain/` и `GENESIS/reports/05-brain.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 04-personality, 06-memory, 08-navigation. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'05-brain'>.
Порт v1 — `decide(input: {actor:AutonomousNPC; options:Action[]; traits:Record<string,number>; memories:Memory[]}): Promise<Decision | null>`. Факт `brain.decided` v1, payload — результат порта по CONTRACTS.md.
Флаг `05-brain` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Недостижимая цель исключена. При равенстве сортировать по ID. При пустом выборе вернуть null

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
