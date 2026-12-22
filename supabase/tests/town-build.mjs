// Проверка supabase/town-build.sql на PostgreSQL в памяти (PGlite), без сети.
// Запуск из корня: NODE_PATH=<папка с @electric-sql/pglite> node supabase/tests/town-build.mjs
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
await pg.exec(readFileSync(new URL('../wallet.sql', import.meta.url), 'utf8'));
const town = readFileSync(new URL('../town-build.sql', import.meta.url), 'utf8');
await pg.exec(town);
await pg.exec(town);   // повторная вставка ничего не ломает
await pg.exec('grant usage on schema public to authenticated');

async function as(uid, sql, params = []) {
  await pg.exec(`set role none; select set_config('test.uid','${uid}',false); set role authenticated;`);
  try { return (await pg.query(sql, params)).rows; } finally { await pg.exec('reset role'); }
}
const state = async uid => (await as(uid, 'select public.town_state() r'))[0].r.builds;
const give = async (uid, stage, n) => (await as(uid, 'select public.town_give($1,$2) r', [stage, n]))[0].r;
const coins = async uid => Number((await pg.query('select coins from public.wallets where user_id=$1', [uid])).rows[0].coins);

await as(A, 'select public.wallet_open(5000,true)');
await as(B, 'select public.wallet_open(300,false)');
assert.deepEqual((await state(A)).map(b => b.goal), [1500, 2500, 4000, 6000, 8000, 10000]);

// Взнос списывает монеты и растит общую стройку, второй игрок видит то же самое.
const first = await give(A, 1, 100);
assert.equal(first.coins, 4900); assert.equal(first.took, 100);
assert.deepEqual(await give(B, 1, 50).then(r => r.coins), 250);
let s = (await state(B))[0];
assert.deepEqual([s.paid, s.mine, s.people], [150, 50, 2]);

// Нельзя: меньше 50, отрицательно, больше, чем есть монет, перепрыгнуть стройку, без аккаунта.
await assert.rejects(give(A, 1, 49), /от 50/);
await assert.rejects(give(A, 1, -100), /неверные/);
await assert.rejects(give(B, 1, 1000), /мало монет/);
await assert.rejects(give(A, 2, 100), /предыдущая/);
await assert.rejects(give(A, 9, 100), /нет такой/);
await assert.rejects(give('', 1, 100));
assert.equal(await coins(B), 250); assert.equal((await state(A))[0].paid, 150);

// Последний взнос берёт только остаток, даже если он меньше 50.
await give(A, 1, 1320);
const last = await give(A, 1, 500);
assert.equal(last.took, 30); assert.equal(last.coins, 5000 - 100 - 1320 - 30);
await assert.rejects(give(A, 1, 50), /построено/);
await give(B, 2, 100);
assert.equal((await state(A))[1].paid, 100);

// Таблицы напрямую закрыты, гость видит стройку, но не может платить.
await assert.rejects(as(A, 'update public.town_builds set paid=goal'));
await assert.rejects(as(A, 'select * from public.town_gifts'));
await pg.exec("reset role; select set_config('test.uid','',false); set role anon;");
assert.equal((await pg.query('select public.town_state() r')).rows[0].r.builds[0].paid, 1500);
await assert.rejects(pg.query('select public.town_give(2,50)'));
await pg.exec('reset role');
console.log('town-build.sql: всё в порядке');
