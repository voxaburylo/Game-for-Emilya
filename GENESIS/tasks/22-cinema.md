# 22-cinema

Собирать обезличенные кадры из разрешённого воспроизведения. Изучить `voxel-field/walk/walk.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/22-cinema` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/22-cinema/` и `GENESIS/reports/22-cinema.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 18-graphics, 20-history. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'22-cinema'>.
Порт v1 — `frames(input: {events:WorldEvent[]; from:Tick; to:Tick}): Promise<Position[][]>`. Факт `cinema.rendered` v1, payload — результат порта по CONTRACTS.md.
Флаг `22-cinema` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Перемотка к тику воспроизводима. Скрытые участники отсутствуют. Выход возвращает управление камерой

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
