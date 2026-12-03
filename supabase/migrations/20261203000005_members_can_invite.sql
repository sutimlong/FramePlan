-- 共同編輯：專案成員（不只擁有者）都可以邀請別人、取消尚未接受的邀請。
-- 移除成員、開關分享、刪除專案仍然只有擁有者可以做。

create or replace function public.invite_member(p_project_id uuid, p_email text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_user uuid;
begin
  if not private.is_project_member(p_project_id) then
    raise exception '只有專案成員可以邀請別人';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Email 格式不正確';
  end if;
  select id into v_user from auth.users where lower(email) = v_email;
  if v_user is not null then
    insert into public.project_members (project_id, user_id, role, email)
    values (p_project_id, v_user, 'editor', v_email)
    on conflict (project_id, user_id) do nothing;
    return 'added';
  end if;
  insert into public.project_invites (project_id, email, invited_by)
  values (p_project_id, v_email, (select auth.uid()))
  on conflict (project_id, email) do nothing;
  return 'invited';
end;
$$;

drop policy if exists "擁有者可取消邀請" on public.project_invites;
drop policy if exists "成員可取消邀請" on public.project_invites;
create policy "成員可取消邀請" on public.project_invites
  for delete to authenticated using ((select private.is_project_member(project_id)));
