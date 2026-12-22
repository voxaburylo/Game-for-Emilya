// Проверка supabase/progress.sql на PostgreSQL в памяти (PGlite), без сети.
// Запуск из корня: NODE_PATH=<папка с @electric-sql/pglite> node supabase/tests/progress.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const req = createRequire(import.meta.url);
const { PGlite } = req('@electric-sql/pglite');
const pg = new PGlite();
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
await pg.exec(`
create role anon; create role authenticated;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
grant usage on schema auth to authenticated, anon;
insert into auth.users values ('${A}'),('${B}');
-- Как в Supabase: новые таблицы и функции по умолчанию открыты anon/authenticated.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
`);
await pg.exec(readFileSync(new URL('../progress.sql', import.meta.url), 'utf8'));
await pg.exec('grant usage on schema public to authenticated');

async function as(uid, sql, params = []) {
  await pg.exec(`set role none; select set_config('test.uid','${uid}',false); set role authenticated;`);
  try { return (await pg.query(sql, params)).rows; } finally { await pg.exec('reset role'); }
}

// Первый вход: монеты с устройства переносятся.
const open = async (uid, session, known = 0) => (await as(uid, 'select public.progress_open($1,$2) r', [session, known]))[0].r;
const save = async (uid, session, set, del = []) => (await as(uid, 'select public.progress_save($1,$2,$3) r', [session, set, del]))[0].r;
const K = 'riverside.walk.skills.v1', Q = 'riverside.walk.quests.v1';

// Новый аккаунт: на сервере пусто.
assert.deepEqual(await open(A, 'phone1'), { rev: 0, data: null });
assert.deepEqual(await save(A, 'phone1', { [K]: '{"a":1}', [Q]: '[]' }), { rev: 1 });
// То же, что уже знаем, второй раз не присылаем.
assert.deepEqual(await open(A, 'phone1', 1), { rev: 1, data: null });
// Планшет получает записи и становится главным, телефон больше не сохраняет.
assert.deepEqual(await open(A, 'tablet'), { rev: 1, data: { [K]: '{"a":1}', [Q]: '[]' } });
assert.deepEqual(await save(A, 'phone1', { [K]: 'старое' }), { taken: true });
assert.deepEqual(await save(A, 'tablet', { [K]: '{"a":2}' }, [Q]), { rev: 2 });
assert.deepEqual((await open(A, 'phone2')).data, { [K]: '{"a":2}' });
// Второй аккаунт чужого не видит.
assert.deepEqual(await open(B, 'phone1'), { rev: 0, data: null });
// Копии: одна в сутки, не больше пяти.
assert.equal((await pg.query('select 1 from public.player_progress_old')).rows.length, 1);
for (let i = 0; i < 7; i++) {
  await pg.exec("update public.player_progress_old set at = at - interval '1 day'");
  await save(A, 'phone2', { [K]: String(i) }); await open(A, 'phone2');
}
assert.equal((await pg.query('select 1 from public.player_progress_old')).rows.length, 5);
// Без аккаунта, мимо функций и с чужими записями — нельзя.
await assert.rejects(as('', "select public.progress_open('phone1',0)"));
await assert.rejects(as(A, 'select * from public.player_progress'));
await assert.rejects(as(A, "update public.player_progress set rev=9"));
await assert.rejects(save(A, 'phone2', { 'other.key': 'x' }));
await assert.rejects(save(A, 'phone2', { [K]: { a: 1 } }));
await assert.rejects(save(A, 'phone2', { [K]: 'x'.repeat(3100000) }));
// Повторный запуск скрипта безопасен.
await pg.exec(readFileSync(new URL('../progress.sql', import.meta.url), 'utf8'));
assert.equal((await open(A, 'phone2')).rev, 9);
console.log('progress.sql: всё хорошо');
