-- Участки в районах (walk/homestead.js, homeEstates). Вставить целиком в Supabase → SQL Editor → Run.
-- Нужно после home-plots.sql. Кроме 12 участков в долине («home-<столбец>-<ряд>»)
-- теперь есть по 4 участка в 8 районах: «d<район 1–8>-<столбец 0–1>-<ряд 0–1>».
-- Докупать можно только соседний участок в той же долине или том же районе, всего не больше 4.

alter table public.home_plots drop constraint if exists home_plots_plot_check;
alter table public.home_plots add constraint home_plots_plot_check
  check (plot ~ '^(home-[0-3]-[0-2]|d[1-8]-[0-1]-[0-1])$');

create or replace function public.claim_home_plot(p_room text, p_plot text)
returns boolean
language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  r text := lower(p_room);
  mine int;
  g text; c int; w int;
begin
  if me is null then raise exception 'нужен аккаунт'; end if;
  if p_plot !~ '^(home-[0-3]-[0-2]|d[1-8]-[0-1]-[0-1])$' then raise exception 'нет такого участка'; end if;
  if exists(select 1 from public.home_plots where room=r and plot=p_plot) then
    return exists(select 1 from public.home_plots where room=r and plot=p_plot and owner=me);
  end if;
  select count(*) into mine from public.home_plots where room=r and owner=me;
  if mine >= 4 then raise exception 'не больше 4 участков'; end if;
  if mine > 0 then
    g := split_part(p_plot,'-',1); c := split_part(p_plot,'-',2)::int; w := split_part(p_plot,'-',3)::int;
    if not exists(select 1 from public.home_plots where room=r and owner=me
        and split_part(plot,'-',1)=g
        and abs(split_part(plot,'-',2)::int-c)+abs(split_part(plot,'-',3)::int-w)=1) then
      raise exception 'докупать можно только соседний участок';
    end if;
  end if;
  insert into public.home_plots(room,plot,owner) values(r,p_plot,me) on conflict do nothing;
  return exists(select 1 from public.home_plots where room=r and plot=p_plot and owner=me);
end $$;

grant execute on function public.claim_home_plot(text,text) to authenticated;
