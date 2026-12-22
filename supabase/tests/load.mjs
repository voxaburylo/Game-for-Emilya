// Проверка supabase/load.sql на PostgreSQL в памяти (PGlite), без сети.
// Запуск из корня: NODE_PATH=<папка с @electric-sql/pglite> node supabase/tests/load.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const req = createRequire(import.meta.url);
const { PGlite } = req('@electric-sql/pglite');
const { pgcrypto } = req('@electric-sql/pglite/contrib/pgcrypto');
const { fuzzystrmatch } = req('@electric-sql/pglite/contrib/fuzzystrmatch');
const pg = new PGlite({ extensions: { pgcrypto, fuzzystrmatch } });
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const sql = f => readFileSync(new URL(f, import.meta.url), 'utf8');
await pg.exec(`
create role anon; create role authenticated;
create schema auth; create schema extensions; create schema realtime;
create extension pgcrypto with schema extensions;
create table auth.users(id uuid primary key, last_sign_in_at timestamptz, banned_until timestamptz);
create table auth.sessions(user_id uuid, updated_at timestamptz);
create publication supabase_realtime;
create table realtime.messages(topic text, extension text);
create function realtime.topic() returns text language sql as $$ select ''::text $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
grant usage on schema auth, public to authenticated, anon;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
insert into auth.users select ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid from generate_series(1,400) i;
set check_function_bodies = off;
create function public.find_player(p_nick text) returns void language sql as $$ select $$;
create function public.send_friend_request(target uuid) returns void language sql as $$ select $$;
create function public.friendship_notice() returns trigger language plpgsql as $$ begin return null; end $$;
`);
for (const f of ['../accounts-part1.sql', '../accounts-part2.sql', '../city-layout.sql', '../home-plots.sql', '../admin-players.sql',
  '../login-help.sql', '../wallet.sql', '../progress.sql', '../town-build.sql', '../safety.sql', '../../voxel-field/supabase/perf_log.sql']) await pg.exec(sql(f));
async function as(role, uid, text, params = []) {
  await pg.exec(`reset role; select set_config('test.uid','${uid || ''}',false); set role ${role};`);
  try { return (await pg.query(text, params)).rows; } finally { await pg.exec('reset role'); }
}
const words = ['Лиса', 'Лисичка', 'Лисёнок', 'Солнышко', 'Котик', 'Котёнок', 'Emilia', 'Emily', 'Адель', 'Аделина'];
for (let i = 1; i <= 300; i++) await pg.query('insert into public.profiles(id,nick,created_at) values($1,$2,now()-make_interval(mins=>$3))',
  [id(i), (words[i % 10] + (i >= 10 ? i : '')).slice(0, 16), i]);

// Подсказка ника: ответы новой функции те же, что у прежней.
const tries = ['Лиса', 'лисса', 'Лисчка15', 'котик2', 'Emila1', 'Adel', 'Солнушко3', 'я', 'совсемдругойник', 'Аделина2', 'лс', '  Лиса  ', 'оченьдлинныйник12345', "'; drop"];
for (let i = 0; i < 60; i++) tries.push(words[i % 10].slice(1) + (i * 7 % 40), words[i % 10] + (i * 13 % 300) + 'x');
const before = [];for (const n of tries) before.push((await as('anon', '', 'select public.nick_hint($1) r', [n]))[0].r);
const money = await as('authenticated', id(1), 'select public.wallet_open(500,true) r');
await as('authenticated', id(1), "select public.progress_open('sess1',0)");
await as('authenticated', id(1), `select public.progress_save('sess1','{"riverside.walk.a":"${'я'.repeat(9000)}"}','{}')`);

const load = sql('../load.sql');
await pg.exec(load); await pg.exec(load);   // повторная вставка ничего не ломает

const after = [];for (const n of tries) after.push((await as('anon', '', 'select public.nick_hint($1) r', [n]))[0].r);
assert.deepEqual(after, before);
assert.ok(before.filter(h => h.similar).length > 20, 'похожие ники в примере есть');

// Кошелёк: каждый видит только свой, прогресс на месте.
await as('authenticated', id(2), 'select public.wallet_open(700,true)');
assert.equal(money[0].r.coins, 500);
assert.deepEqual((await as('authenticated', id(2), 'select coins from public.wallets')).map(r => Number(r.coins)), [700]);
assert.equal((await as('authenticated', id(3), 'select 1 from public.wallets')).length, 0);
await assert.rejects(as('authenticated', id(2), 'update public.wallets set coins=9'), /permission denied/);
const p = (await as('authenticated', id(1), "select public.progress_open('sess2',0) r"))[0].r;
assert.equal(p.data['riverside.walk.a'].length, 9000);

// Жалобы: только от своего имени, не на себя, не больше 20 в сутки.
const report = (uid, who) => as('authenticated', uid, 'insert into public.player_reports(reported,reason) values($1,$2)', [who, 'rude']);
await assert.rejects(report(id(1), id(1)), /row-level security/);
for (let i = 0; i < 20; i++) await report(id(1), id(5));
await assert.rejects(report(id(1), id(5)), /row-level security/);
await report(id(2), id(5));
await assert.rejects(as('authenticated', id(1), 'select 1 from public.player_reports'), /permission denied/);

// Сколько писать: мало игроков — всё, как раньше.
const hint = async (role = 'anon', uid = '') => (await as(role, uid, 'select public.game_load() r'))[0].r;
assert.deepEqual(await hint(), { perfFull: true, saveEvery: 20 });
const chunk = (n, times) => pg.exec(`insert into public.perf_log(session,seq,data) select lpad(to_hex(${n}),12,'0'),q,'{}' from generate_series(1,${times}) q`);
for (let i = 0; i < 39; i++) await chunk(i, 4);
for (let i = 100; i < 200; i++) await chunk(i, 1);   // по одному плохому отрезку — не в счёт
assert.equal((await hint()).perfFull, true);
await chunk(39, 4);
assert.equal((await hint()).perfFull, false);
await pg.query('insert into public.perf_full values($1)', [id(7)]);
assert.equal((await hint('authenticated', id(7))).perfFull, true, 'аккаунт из списка пишет всегда');
assert.equal((await hint('authenticated', id(8))).perfFull, false);
await assert.rejects(as('authenticated', id(8), 'select 1 from public.perf_full'), /permission denied/);
await pg.exec("update public.perf_log set created_at = now() - interval '3 minutes'");
assert.equal((await hint()).perfFull, true, 'записи закончились — снова пишут все');
// Прогресс реже только при сотнях игроков.
await pg.exec(`insert into public.player_progress(user_id) select id from auth.users on conflict do nothing`);
assert.equal((await hint()).saveEvery, 40);
await pg.exec("update public.player_progress set updated_at = now() - interval '1 hour'");
assert.equal((await hint()).saveEvery, 20);

// Удаление аккаунта и внешние ключи: индексы на месте.
const idx = (await pg.query("select indexname from pg_indexes where schemaname='public'")).rows.map(r => r.indexname);
for (const n of ['blocks_blocked', 'player_reports_reported', 'player_reports_reporter', 'town_gifts_stage']) assert.ok(idx.includes(n), n);
await pg.query('delete from auth.users where id=$1', [id(5)]);
assert.equal((await pg.query('select 1 from public.player_reports')).rows.length, 0);

// Чистка perf_log: с pg_cron задание ставится одно, даже если вставить дважды.
await pg.exec(`create schema cron; create table cron.job(jobname text primary key, schedule text, command text);
create function cron.schedule(a text,b text,c text) returns bigint language sql as $$ insert into cron.job values(a,b,c) on conflict(jobname) do update set command=excluded.command returning 1::bigint $$;`);
const job = load.match(/perform cron\.schedule\([\s\S]*?\$job\$\);/)[0];
await pg.exec(`do $$ begin ${job} ${job} end $$`);
const jobs = (await pg.query('select * from cron.job')).rows;
assert.equal(jobs.length, 1);
await pg.exec("insert into public.perf_log(session,seq,data,created_at) values('aaaaaaaaaaaa',1,'{}',now()-interval '15 days'),('aaaaaaaaaaaa',2,'{}',now()-interval '13 days')");
await pg.exec(jobs[0].command);
assert.deepEqual((await pg.query("select seq from public.perf_log where session='aaaaaaaaaaaa'")).rows, [{ seq: 2 }]);
console.log('load.sql: всё верно');
process.exit(0);
