// Проверка supabase/wallet.sql на PostgreSQL в памяти (PGlite), без сети.
// Запуск из корня: NODE_PATH=<папка с @electric-sql/pglite> node supabase/tests/wallet.mjs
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
await pg.exec('grant usage on schema public to authenticated');

async function as(uid, sql, params = []) {
  await pg.exec(`set role none; select set_config('test.uid','${uid}',false); set role authenticated;`);
  try { return (await pg.query(sql, params)).rows; } finally { await pg.exec('reset role'); }
}
const open = async (uid, device, claim) => (await as(uid, 'select public.wallet_open($1,$2) r', [device, claim]))[0].r;
const sync = async (uid, base, coins) => (await as(uid, 'select public.wallet_sync($1,$2) r', [base, coins]))[0].r;

// Первый вход: монеты с устройства переносятся.
assert.deepEqual(await open(A, 1234, true), { coins: 1234, created: true });
// Второй вход (другое устройство с другим числом) не меняет баланс сервера.
assert.deepEqual(await open(A, 99999, true), { coins: 1234, created: false });
// Устройство уже отдано другому аккаунту: старт 300.
assert.deepEqual(await open(B, 5000, false), { coins: 300, created: true });

// Трата всегда проходит.
assert.equal((await sync(A, 1234, 1000)).coins, 1000);
// Два устройства: каждое шлёт свою разницу, обе учитываются.
assert.equal((await sync(A, 1000, 1050)).coins, 1050);   // устройство 1 заработало 50
assert.equal((await sync(A, 1000, 980)).coins, 1030);    // устройство 2 потратило 20
// Нельзя уйти ниже нуля.
assert.equal((await sync(B, 300, 0)).coins, 0);
assert.equal((await sync(B, 300, 0)).coins, 0);

// Резкий «заработок» срезается: в запасе ~2000 (стартовая копилка скорости).
const big = await sync(A, 1030, 1030 + 50000);
assert.ok(big.coins < 1030 + 2100 && big.coins >= 1030 + 1900, JSON.stringify(big));
assert.ok(big.cut > 47000);
const log = await pg.query("select kind,note from public.wallet_log where user_id=$1 and kind='sync'", [A]);
assert.ok(log.rows.some(r => /срезано/.test(r.note)));

// Без аккаунта — нельзя.
await assert.rejects(as('', 'select public.wallet_sync(1,2)'));
// Игра не может писать в таблицу напрямую и вызывать wallet_add.
await assert.rejects(as(A, `update public.wallets set coins=999999 where user_id='${A}'`));
await assert.rejects(as(A, `select public.wallet_add('${A}', 1000, 'x')`));
// Видна только своя строка.
assert.equal((await as(A, 'select user_id from public.wallets')).length, 1);
await assert.rejects(as(A, 'select * from public.wallet_log'));

// Серверная функция (лавка) может списать и зачислить, но не уйти в минус.
assert.equal((await pg.query(`select public.wallet_add('${A}', -30, 'shop-buy') n`)).rows[0].n, big.coins - 30);
await assert.rejects(pg.query(`select public.wallet_add('${B}', -1, 'shop-buy')`), /мало монет/);
await assert.rejects(pg.query(`select public.wallet_add('00000000-0000-4000-8000-0000000000ff', 5, 'x')`), /нет кошелька/);
// Синхронизация устройства после серверной покупки не затирает её.
assert.equal((await sync(A, big.coins, big.coins - 5)).coins, big.coins - 30 - 5);

// ===== Копилка на сервере (21.12) =====
const piggy = async (uid, move, claim = 0) => (await as(uid, 'select public.wallet_piggy($1,$2) r', [move, claim]))[0].r;
const coinsA = (await pg.query(`select coins from public.wallets where user_id='${A}'`)).rows[0].coins;
// Первый вызов переносит копилку устройства, один раз.
let r = await piggy(A, 0, 150);
assert.equal(r.piggy, 150); assert.equal(Number(r.coins), Number(coinsA));
r = await piggy(A, 0, 999);
assert.equal(r.piggy, 150, 'второй перенос с устройства не прибавляет');
// Положить и забрать: монеты и копилка меняются вместе, ничего не теряется.
r = await piggy(A, 50);
assert.equal(r.piggy, 200); assert.equal(Number(r.coins), Number(coinsA) - 50);
r = await piggy(A, -200);
assert.equal(r.piggy, 0); assert.equal(Number(r.coins), Number(coinsA) + 150);
await assert.rejects(piggy(A, -1), /мало в копилке/);
await assert.rejects(piggy(A, 10 ** 12), /неверные числа|мало монет/);
// Чужая копилка не видна: у B своя, пустая, и копилка устройства уже не переносится второму аккаунту,
// если игра не передала её (p_claim=0, устройство отдано A).
r = await piggy(B, 0, 0);
assert.equal(r.piggy, 0);
// Проценты по времени сервера: прошло 5 дней — считаются только 3, +3% на первые 2000.
await piggy(A, 1000);
await pg.query(`update public.wallets set piggy_day = piggy_day - 5 where user_id='${A}'`);
r = await piggy(A, 0);
assert.equal(r.grew, 30 + 30 + 31); assert.equal(r.piggy, 1091);
// Тот же день — второй раз не растёт (перевод часов на телефоне ничего не даёт: дата сервера).
r = await piggy(A, 0);
assert.equal(r.grew, 0);
await assert.rejects(as('', 'select public.wallet_piggy(0,0)'));
console.log('wallet.sql: всё в порядке');
