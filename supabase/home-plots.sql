-- Участки для домов в долине (walk/homestead.js). Вставить целиком в Supabase → SQL Editor → Run.
-- Долина у реки поделена на 12 участков (сетка 4 × 3, id «home-<столбец>-<ряд>»).
-- У каждого участка один хозяин. Первый участок берёшь бесплатно, дальше можно
-- докупать только соседние со своими (монеты списывает игра), не больше 4 штук.
-- Всё меняется только через функцию claim_home_plot: она проверяет правила.

create table if not exists public.home_plots(
  room text not null check (room ~ '^[a-z0-9-]{1,40}$'),
  plot text not null check (plot ~ '^home-[0-3]-[0-2]$'),
  owner uuid not null references public.profiles(id) on delete cascade,
  claimed_at timestamptz not null default now(),
  primary key(room,plot)
);
create index if not exists home_plots_owner on public.home_plots(owner);
alter table public.home_plots enable row level security;
drop policy if exists "everyone sees plots" on public.home_plots;
create policy "everyone sees plots" on public.home_plots for select to anon, authenticated using (true);

-- Кто где живёт, с никами (ники видят и гости: только ник хозяина участка).
create or replace function public.home_plot_list(p_room text)
returns table(plot text, owner uuid, nick text)
language sql stable security definer set search_path='' as $$
  select h.plot, h.owner, p.nick from public.home_plots h join public.profiles p on p.id=h.owner
  where h.room = lower(p_room)
$$;

create or replace function public.claim_home_plot(p_room text, p_plot text)
returns boolean
language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  r text := lower(p_room);
  mine int;
  c int; w int;
begin
  if me is null then raise exception 'нужен аккаунт'; end if;
  if p_plot !~ '^home-[0-3]-[0-2]$' then raise exception 'нет такого участка'; end if;
  if exists(select 1 from public.home_plots where room=r and plot=p_plot) then
    return exists(select 1 from public.home_plots where room=r and plot=p_plot and owner=me);
  end if;
  select count(*) into mine from public.home_plots where room=r and owner=me;
  if mine >= 4 then raise exception 'не больше 4 участков'; end if;
  if mine > 0 then
    c := split_part(p_plot,'-',2)::int; w := split_part(p_plot,'-',3)::int;
    if not exists(select 1 from public.home_plots where room=r and owner=me
        and abs(split_part(plot,'-',2)::int-c)+abs(split_part(plot,'-',3)::int-w)=1) then
      raise exception 'докупать можно только соседний участок';
    end if;
  end if;
  insert into public.home_plots(room,plot,owner) values(r,p_plot,me) on conflict do nothing;
  return exists(select 1 from public.home_plots where room=r and plot=p_plot and owner=me);
end $$;

grant execute on function public.claim_home_plot(text,text) to authenticated;
grant execute on function public.home_plot_list(text) to anon, authenticated;
