// База для проверки hoods.sql: то, что уже есть в Supabase, и старая функция участков.
import { readFileSync } from 'node:fs';
export const file = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
export const uid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
export const base = players => `
do $$ begin create role anon; create role authenticated; exception when duplicate_object then null; end $$;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
grant usage on schema auth to authenticated, anon;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
grant usage on schema public to authenticated, anon;
create table public.profiles(id uuid primary key references auth.users(id) on delete cascade, nick text not null);
create table public.friendships(a uuid references public.profiles(id), b uuid references public.profiles(id), requester uuid, status text, primary key(a,b), check(a<b));
create table public.world_state(id text primary key, data jsonb not null default '{}', author text, updated_at timestamptz default now());
alter table public.world_state enable row level security;
create policy "world" on public.world_state for all to anon, authenticated using (true) with check (true);
insert into auth.users select ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid from generate_series(1,${players}) i;
insert into public.profiles select id, 'p'||right(id::text,4) from auth.users;
${file('home-plots.sql')}
${file('home-plots-districts.sql')}
`;
