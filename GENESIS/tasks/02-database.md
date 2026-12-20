# 02-database

Хранить журнал, снимки, квитанции и очередь публикации в изолированной PostgreSQL. Изучить `supabase/wallet.sql` и AUDIT.md. Существующее поведение использовать через адаптер.

Ветка `genesis/02-database` от genesis/develop после принятия 01. Менять только
`GENESIS/modules/02-database/` и `GENESIS/reports/02-database.md`. SQL принадлежит 02. Миграции и rollback в migrations/ внутри модуля.

Зависимости — 01-architecture. До их готовности внедрять тестовые реализации портов.
Экспортировать именованный `create` из index.ts по Factory<'02-database'>.
Порт v1 — `commit(input: {command:Command; event:WorldEvent; revision:number}): Promise<WorldEvent>`. Факт `database.committed` v1, payload — результат порта по CONTRACTS.md.
Флаг `02-database` выключен по умолчанию. Доверенный контекст выдаёт хост.
Проверять вход, права и принадлежность миру. Не публиковать приватную проекцию.

## Приёмка

Две конкурентные записи одной команды дают один факт. Откат не оставляет записи outbox. Чужой мир недоступен через RLS

Добавить тесты *.test.mjs рядом с index.ts по TESTING.md, включая отключение и неверный ввод.
Выполнить npm run check из GENESIS и общий прогон из корня. Отчёт по AGENTS.md.
PR только в genesis/develop без самостоятельного слияния.
