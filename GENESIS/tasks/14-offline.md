# 14-offline

Выполнять разрешённые поручения отсутствующего игрока по явному согласию. Изучить `voxel-field/walk/family.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/14-offline` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/14-offline/` и `GENESIS/reports/14-offline.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 03-world-server, 13-multiplayer. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'14-offline'>.
Порт v1 — `schedule(input: {actor:OfflinePlayer; grants:Permission[]; now:Tick}): Promise<SimulationJob[]>`. Факт `offline.scheduled` v1, payload — результат порта по CONTRACTS.md.
Флаг `14-offline` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Без согласия список пуст. Возврат игрока и отзыв политики отменяют следующие действия. Нет покупок и сообщений от имени ребёнка

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
