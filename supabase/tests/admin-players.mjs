// Проверка supabase/admin-players.sql на PostgreSQL в памяти (PGlite + pgcrypto), без сети.
// Запуск из корня: NODE_PATH=<папка с @electric-sql/pglite> node supabase/tests/admin-players.mjs
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const req = createRequire(import.meta.url);
const { PGlite } = req('@electric-sql/pglite');
const { pgcrypto } = req('@electric-sql/pglite/contrib/pgcrypto');
const pg = new PGlite({ extensions: { pgcrypto } });
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b',
  C = '00000000-0000-4000-8000-00000000000c', D = '00000000-0000-4000-8000-00000000000d';
await pg.exec(`
create role anon; create role authenticated;
create schema extensions; create extension pgcrypto schema extensions;
create schema auth;
create table auth.users(id uuid primary key, email text, encrypted_password text, raw_user_meta_data jsonb,
  last_sign_in_at timestamptz, banned_until timestamptz, updated_at timestamptz);
create table auth.identities(user_id uuid, provider text, identity_data jsonb, updated_at timestamptz);
create table auth.sessions(id serial, user_id uuid, updated_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
grant usage on schema auth to authenticated, anon;
create table public.profiles(id uuid primary key references auth.users(id), nick text not null,
  nick_key text generated always as (lower(nick)) stored unique, created_at timestamptz default now());
create table public.home_plots(room text, plot text, owner uuid references public.profiles(id), primary key(room,plot));
create table public.city_devs(user_id uuid primary key);
insert into auth.users(id,email,last_sign_in_at) values
 ('${A}','a@x',now()),('${B}','b@x',now()-interval '40 days'),('${C}','c@x',now()),('${D}','d@x',now());
insert into auth.identities values ('${B}','email','{"email":"b@x"}',now());
insert into auth.sessions(user_id,updated_at) values ('${B}',now()-interval '30 days'),('${C}',now());
insert into public.profiles(id,nick) values ('${A}','Админ'),('${B}','Соня'),('${C}','Петя'),('${D}','Второй');
insert into public.home_plots values ('riverside','home-2-0','${B}'),('riverside','home-2-1','${B}'),('riverside','home-3-0','${C}');
insert into public.city_devs values ('${A}'),('${D}');
grant select on all tables in schema public to authenticated;
`);
const sql = readFileSync('supabase/admin-players.sql', 'utf8');
await pg.exec(sql); await pg.exec(sql); // повторный запуск не ломает
const as = async (uid, q, args = []) => {
  await pg.exec(`set role authenticated; select set_config('test.uid','${uid}',false);`);
  try { return (await pg.query(q, args)).rows; } finally { await pg.exec('reset role'); }
};
// Обычный игрок: ничего нельзя.
assert.deepEqual(await as(C, 'select public.admin_me() a'), [{ a: false }]);
await assert.rejects(as(C, 'select * from public.admin_players()'), /нет прав/);
await assert.rejects(as(C, 'select public.admin_set_password($1,$2)', [B, 'qwerty1']), /нет прав/);
await assert.rejects(as(C, 'select public.admin_free_plots($1)', [B]), /нет прав/);
await assert.rejects(as(C, 'select public.admin_guard()'), /permission denied/);
// Админ видит всех, давно не заходившие — первыми.
assert.deepEqual(await as(A, 'select public.admin_me() a'), [{ a: true }]);
const list = await as(A, 'select * from public.admin_players()');
assert.equal(list.length, 4); assert.equal(list[0].nick, 'Соня');
assert.deepEqual(list[0].plots, ['riverside:home-2-0', 'riverside:home-2-1']);
assert.ok(Date.now() - new Date(list[0].last_seen) > 29 * 864e5);
// Пароль.
await assert.rejects(as(A, 'select public.admin_set_password($1,$2)', [B, '123']), /от 6/);
await as(A, 'select public.admin_set_password($1,$2)', [B, 'новый-пароль']);
const ok = (await pg.query(`select encrypted_password = extensions.crypt('новый-пароль', encrypted_password) ok from auth.users where id='${B}'`)).rows[0].ok;
assert.equal(ok, true);
await assert.rejects(as(A, 'select public.admin_set_password($1,$2)', [D, 'qwerty1']), /другой админ/);
// Ник: почта входа совпадает с тем, что считает account.js (sha256 ника в нижнем регистре).
await assert.rejects(as(A, 'select public.admin_rename($1,$2)', [B, 'петя']), /уже есть/);
await assert.rejects(as(A, 'select public.admin_rename($1,$2)', [B, '<b>']), /ник/);
assert.deepEqual(await as(A, 'select public.admin_rename($1,$2) n', [B, '  Соня   Лучик ']), [{ n: 'Соня Лучик' }]);
const mail = 'p' + createHash('sha256').update('соня лучик').digest('hex').slice(0, 32) + '@players.riverside-game.app';
const u = (await pg.query(`select email, raw_user_meta_data->>'nick' n from auth.users where id='${B}'`)).rows[0];
assert.equal(u.email, mail); assert.equal(u.n, 'Соня Лучик');
assert.equal((await pg.query(`select identity_data->>'email' e from auth.identities where user_id='${B}'`)).rows[0].e, mail);
// Участки: один или все.
assert.deepEqual(await as(A, 'select public.admin_free_plots($1,$2) k', [B, 'home-2-1']), [{ k: 1 }]);
assert.deepEqual(await as(A, 'select public.admin_free_plots($1) k', [B]), [{ k: 1 }]);
assert.equal((await pg.query(`select count(*)::int k from public.home_plots where owner='${B}'`)).rows[0].k, 0);
assert.equal((await pg.query(`select count(*)::int k from public.home_plots`)).rows[0].k, 1);
// Закрыть / открыть вход.
await assert.rejects(as(A, 'select public.admin_block($1,true)', [A]), /себя/);
await as(A, 'select public.admin_block($1,true)', [C]);
assert.equal((await as(A, 'select blocked from public.admin_players() where nick=$1', ['Петя']))[0].blocked, true);
assert.equal((await pg.query(`select count(*)::int k from auth.sessions where user_id='${C}'`)).rows[0].k, 0);
await as(A, 'select public.admin_block($1,false)', [C]);
assert.equal((await as(A, 'select blocked from public.admin_players() where nick=$1', ['Петя']))[0].blocked, false);
await pg.close();
console.log('PASS: права, список, пароль, ник+почта входа, участки, блокировка');
