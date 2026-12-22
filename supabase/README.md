# База игры (Supabase)

- [Восстановление пароля и панель администратора](ACCOUNT-ACCESS.md) — настройка и проверка функции `account-access`.
- `functions/signup` — серверная функция «Создать аккаунт» (ник + пароль).
- `accounts-part2.sql` — кнопки «ответить на запрос», «удалить из друзей», «заблокировать».
  Таблицы `profiles`, `friendships`, `blocks` и правила для приватных каналов друзей
  созданы раньше (11.12.2026) теми же правилами, что описаны в `voxel-field/walk/friends.js`.
- `family.sql` — семьи и дети (`voxel-field/walk/family.js`): таблицы `families`, `family_members`, `family_invites`,
  функции «позвать в семью», «ответить», «выйти», «сохранить детей» и приватный канал семьи.
- `progress.sql`: прогресс игрока (`voxel-field/walk/progress.js`): инструменты, рюкзак, уровень, навыки, задания. Проверка: `supabase/tests/progress.mjs`.
