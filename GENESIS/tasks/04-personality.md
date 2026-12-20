# 04-personality

Вычислять устойчивые черты из профиля и зерна без персональных данных. Изучить `voxel-field/walk/town-brain.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/04-personality` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/04-personality/` и `GENESIS/reports/04-personality.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 01-architecture. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'04-personality'>.
Порт v1 — `traits(input: {npc:AutonomousNPC; seed:number}): Promise<Record<string,number>>`. Факт `personality.profiled` v1, payload — результат порта по CONTRACTS.md.
Флаг `04-personality` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Одинаковые входы дают одинаковые черты в [0,1]. Неизвестный профиль получает безопасную норму

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
