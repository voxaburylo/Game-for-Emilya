# 17-dialogues

Подбирать разрешённые реплики по ключам локализации и правилам общения. Изучить `voxel-field/walk/town-stories.js` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/17-dialogues` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/17-dialogues/` и `GENESIS/reports/17-dialogues.md`. SQL принадлежит 02. Предложение схемы оставить в своём schema-request.md.

Зависимости — 15-social, 16-ai. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'17-dialogues'>.
Порт v1 — `reply(input: {relationship:Relationship; locale:string; intent:Id}): Promise<{phraseId:Id} | null>`. Факт `dialogues.replied` v1, payload — результат порта по CONTRACTS.md.
Флаг `17-dialogues` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Блокировка возвращает null. Удалять запросы контактов и ссылок. Проверить украинские и русские варианты без публикации сырого текста

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
