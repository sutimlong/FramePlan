-- 依 Supabase 安全／效能檢查修正：
-- 1. 權限判斷用的輔助函式搬到不對外公開的 private schema，不能再從 /rest/v1/rpc 直接呼叫。
--    （RLS 政策以函式 OID 參照，搬移後自動跟著走；RPC 內是用名稱呼叫，所以下面重建三個 RPC。）
-- 2. RLS 政策裡的 auth.uid() 改成 (select auth.uid())，每個查詢只算一次。
-- 3. 補上外鍵索引。

create schema if not exists private;
-- 權限規則以查詢者身分執行，需要能使用這個 schema；但 private 不在 API 公開範圍內
grant usage on schema private to anon, authenticated;

alter function public.is_project_member(uuid) set schema private;
alter function public.is_project_owner(uuid) set schema private;
alter function public.is_project_shared(uuid) set schema private;
alter function public.storage_project_id(text) set schema private;

create or replace function public.save_project(p_id uuid, p_name text, p_doc jsonb, p_expected_version integer)
returns table (ok boolean, version integer)
language plpgsql security definer set search_path = ''
as $$
declare
  v_version integer;
begin
  if not private.is_project_member(p_id) then
    raise exception '沒有這個專案的編輯權限';
  end if;
  update public.projects p
     set doc = p_doc,
         name = coalesce(p_name, p.name),
         version = p.version + 1,
         updated_at = now(),
         updated_by = auth.uid()
   where p.id = p_id and p.version = p_expected_version
  returning p.version into v_version;
  if found then
    return query select true, v_version;
  else
    return query select false, (select p.version from public.projects p where p.id = p_id);
  end if;
end;
$$;

create or replace function public.set_project_sharing(p_id uuid, p_enabled boolean)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_token text;
begin
  if not private.is_project_owner(p_id) then
    raise exception '只有專案擁有者可以變更分享設定';
  end if;
  if p_enabled then
    update public.projects
       set share_token = coalesce(share_token, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
     where id = p_id
    returning share_token into v_token;
  else
    update public.projects set share_token = null where id = p_id;
  end if;
  return v_token;
end;
$$;

create or replace function public.invite_member(p_project_id uuid, p_email text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_user uuid;
begin
  if not private.is_project_owner(p_project_id) then
    raise exception '只有專案擁有者可以邀請成員';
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
  values (p_project_id, v_email, auth.uid())
  on conflict (project_id, email) do nothing;
  return 'invited';
end;
$$;

drop policy "移除成員或自行退出" on public.project_members;
create policy "移除成員或自行退出" on public.project_members
  for delete to authenticated using (
    role <> 'owner'
    and (user_id = (select auth.uid()) or private.is_project_owner(project_id))
  );

drop policy "只能查看自己的 AI 用量" on public.ai_usage;
create policy "只能查看自己的 AI 用量" on public.ai_usage
  for select to authenticated using (user_id = (select auth.uid()));

create index if not exists projects_created_by_idx on public.projects (created_by);
create index if not exists projects_updated_by_idx on public.projects (updated_by);
create index if not exists project_invites_invited_by_idx on public.project_invites (invited_by);
