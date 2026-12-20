# 07-learning

Обновлять веса навыков по проверенным исходам действий. Изучить `voxel-field/walk/town-brain.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/07-learning` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/07-learning/` и `GENESIS/reports/07-learning.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 05-brain, 06-memory. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'07-learning'>.
Порт v1 — `learn(input: {experience:Experience; weights:Record<string,number>}): Promise<Record<string,number>>`. Факт `learning.learned` v1, payload — результат порта по CONTRACTS.md.
Флаг `07-learning` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Повтор actionId не обучает дважды. Ограничить изменение веса за тик и отвергнуть NaN. Награда не меняет права

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
