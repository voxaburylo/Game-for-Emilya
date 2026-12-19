-- Подробный чёрный ящик (walk/blackbox.js): куски записи игры раз в 30 секунд.
-- Игра может только добавлять строки; читать их может только владелец (через панель/SQL).
create table if not exists public.perf_log(
    id bigint generated always as identity primary key,
    created_at timestamptz not null default now(),
    session text not null check (session ~ '^[0-9a-f]{12}$'),
    seq integer not null check (seq between 0 and 100000),
    data jsonb not null check (octet_length(data::text) < 65000)
);
create index if not exists perf_log_created on public.perf_log(created_at desc);
alter table public.perf_log enable row level security;
drop policy if exists perf_log_insert on public.perf_log;
create policy perf_log_insert on public.perf_log for insert to anon, authenticated with check (true);
revoke all on public.perf_log from anon, authenticated;
grant insert on public.perf_log to anon, authenticated;
