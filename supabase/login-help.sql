-- Подсказки на экране входа (account.js): есть ли такой ник и какой ник похож на набранный.
-- Возвращает только да/нет и один похожий ник (ники и так видны в игре всем).
create or replace function public.nick_distance(a text, b text) returns int
language plpgsql immutable set search_path = public as $$
declare
  la int := char_length(a); lb int := char_length(b);
  prev int[]; cur int[]; i int; j int; cost int;
begin
  if la = 0 then return lb; end if;
  if lb = 0 then return la; end if;
  prev := array(select generate_series(0, lb));
  for i in 1..la loop
    cur := array[i];
    for j in 1..lb loop
      cost := case when substr(a, i, 1) = substr(b, j, 1) then 0 else 1 end;
      cur := cur || least(cur[j] + 1, prev[j + 1] + 1, prev[j] + cost);
    end loop;
    prev := cur;
  end loop;
  return prev[lb + 1];
end $$;

create or replace function public.nick_hint(p_nick text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare k text := lower(btrim(coalesce(p_nick, ''))); found boolean; near text;
begin
  if char_length(k) < 2 or char_length(k) > 16 then return jsonb_build_object('exists', false, 'similar', null); end if;
  select exists(select 1 from profiles where nick_key = k) into found;
  if not found then
    select nick into near from profiles
     where abs(char_length(nick_key) - char_length(k)) <= 2
       and nick_distance(nick_key, k) <= case when char_length(k) >= 6 then 2 else 1 end
     order by nick_distance(nick_key, k), created_at limit 1;
  end if;
  return jsonb_build_object('exists', found, 'similar', near);
end $$;

revoke all on function public.nick_hint(text) from public;
grant execute on function public.nick_hint(text) to anon, authenticated;
