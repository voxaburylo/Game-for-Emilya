-- Accounts and friends, part 2: answering, removing and blocking.
create or replace function public.answer_friend_request(other uuid, yes boolean) returns text
language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid();
begin
  if yes then
    update public.friendships set status='accepted'
      where a=least(me,other) and b=greatest(me,other) and requester=other and status='pending';
    return case when found then 'friends' else 'gone' end;
  end if;
  delete from public.friendships where a=least(me,other) and b=greatest(me,other) and requester=other and status='pending';
  return 'declined';
end $$;
create or replace function public.remove_friend(other uuid) returns void
language sql security definer set search_path='' as $$
  delete from public.friendships where a=least(auth.uid(),other) and b=greatest(auth.uid(),other);
$$;
create or replace function public.block_player(other uuid) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid();
begin
  if me is null or other is null or other=me then return; end if;
  delete from public.friendships where a=least(me,other) and b=greatest(me,other);
  insert into public.blocks(blocker,blocked) values(me,other) on conflict do nothing;
end $$;
create or replace function public.unblock_player(other uuid) returns void
language sql security definer set search_path='' as $$
  delete from public.blocks where blocker=auth.uid() and blocked=other;
$$;
drop trigger if exists friendship_notice on public.friendships;
create trigger friendship_notice after insert or update or delete on public.friendships
  for each row execute function public.friendship_notice();
revoke all on function public.find_player(text), public.send_friend_request(uuid), public.answer_friend_request(uuid,boolean),
  public.remove_friend(uuid), public.block_player(uuid), public.unblock_player(uuid), public.friendship_notice() from public, anon;
grant execute on function public.find_player(text), public.send_friend_request(uuid), public.answer_friend_request(uuid,boolean),
  public.remove_friend(uuid), public.block_player(uuid), public.unblock_player(uuid) to authenticated;
revoke insert, update, delete, truncate on public.profiles, public.friendships, public.blocks from anon, authenticated;
revoke all on public.profiles, public.friendships, public.blocks from anon;
