-- 後台管理：管理員名單、使用者上線狀態、管理員專用的查詢與管理函式
--
-- 安全設計：
-- * 管理員名單放在不對外公開的 private schema，網頁端無法直接讀寫，只能用 SQL Editor 維護。
-- * 所有 admin_* 函式第一行就檢查呼叫者是否為管理員，不是就丟錯，不回傳任何資料。
-- * 不需要 Supabase service role 金鑰：停用與刪除使用者都在這些函式內完成。
-- * 管理員不能停用或刪除自己，也不能停用或刪除其他管理員（避免誤操作把自己鎖在外面）。

-- ───────────────────────── 管理員名單 ─────────────────────────

create table private.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table private.admins enable row level security;

create function private.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from private.admins where user_id = auth.uid());
$$;

create function private.assert_admin()
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception '沒有管理員權限' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function private.is_admin() from public, anon;
revoke execute on function private.assert_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.assert_admin() to authenticated;

-- 後台登入時用來確認身分（一般使用者呼叫只會得到 false）
create function public.admin_whoami()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_admin();
$$;

-- ───────────────────────── 上線狀態 ─────────────────────────

-- 網站開著時每分鐘回報一次；2 分鐘內有回報就算在線
create table public.user_activity (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last_seen_at timestamptz not null default now()
);
alter table public.user_activity enable row level security;
-- 沒有任何政策：只能透過下面的函式寫入、由管理員函式讀取

create function public.heartbeat()
returns void
language sql security definer set search_path = ''
as $$
  insert into public.user_activity (user_id, last_seen_at)
  select auth.uid(), now()
   where auth.uid() is not null
  on conflict (user_id) do update set last_seen_at = now();
$$;

-- ───────────────────────── 大小統計 ─────────────────────────

-- 每個專案的分鏡圖總大小（位元組）
create function private.project_storage_bytes()
returns table (project_id uuid, bytes bigint)
language sql stable security definer set search_path = ''
as $$
  select private.storage_project_id(o.name), coalesce(sum((o.metadata ->> 'size')::bigint), 0)
    from storage.objects o
   where o.bucket_id = 'storyboards'
   group by 1;
$$;
revoke execute on function private.project_storage_bytes() from public, anon, authenticated;

-- ───────────────────────── 查詢 ─────────────────────────

create function public.admin_overview()
returns json
language plpgsql stable security definer set search_path = ''
as $$
declare
  v json;
begin
  perform private.assert_admin();
  select json_build_object(
    'users', (select count(*) from auth.users),
    'confirmedUsers', (select count(*) from auth.users where email_confirmed_at is not null),
    'bannedUsers', (select count(*) from auth.users where banned_until > now()),
    'signups7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'online', (select count(*) from public.user_activity where last_seen_at > now() - interval '2 minutes'),
    'active24h', (select count(*) from public.user_activity where last_seen_at > now() - interval '24 hours'),
    'projects', (select count(*) from public.projects),
    'sharedProjects', (select count(*) from public.projects where share_token is not null),
    'docBytes', (select coalesce(sum(octet_length(doc::text)), 0) from public.projects),
    'storageBytes', (select coalesce(sum(bytes), 0) from private.project_storage_bytes()),
    'storageFiles', (select count(*) from storage.objects where bucket_id = 'storyboards')
  ) into v;
  return v;
end;
$$;

create function public.admin_list_users()
returns table (
  id uuid,
  email text,
  created_at timestamptz,
  email_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  last_seen_at timestamptz,
  banned_until timestamptz,
  is_admin boolean,
  owned_projects integer,
  member_projects integer,
  doc_bytes bigint,
  storage_bytes bigint
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.assert_admin();
  return query
  with sizes as (
    select p.id as project_id, p.created_by, octet_length(p.doc::text)::bigint as doc_bytes,
           coalesce(s.bytes, 0) as storage_bytes
      from public.projects p
      left join private.project_storage_bytes() s on s.project_id = p.id
  )
  select u.id,
         u.email::text,
         u.created_at,
         u.email_confirmed_at,
         u.last_sign_in_at,
         a.last_seen_at,
         u.banned_until,
         exists (select 1 from private.admins ad where ad.user_id = u.id),
         (select count(*)::integer from public.project_members m where m.user_id = u.id and m.role = 'owner'),
         (select count(*)::integer from public.project_members m where m.user_id = u.id and m.role = 'editor'),
         (select coalesce(sum(z.doc_bytes), 0)::bigint from sizes z where z.created_by = u.id),
         (select coalesce(sum(z.storage_bytes), 0)::bigint from sizes z where z.created_by = u.id)
    from auth.users u
    left join public.user_activity a on a.user_id = u.id
   order by u.created_at desc;
end;
$$;

create function public.admin_list_projects()
returns table (
  id uuid,
  name text,
  owner_id uuid,
  owner_email text,
  member_count integer,
  member_ids uuid[],
  day_count integer,
  version integer,
  created_at timestamptz,
  updated_at timestamptz,
  updated_by_email text,
  shared boolean,
  doc_bytes bigint,
  storage_bytes bigint
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.assert_admin();
  return query
  select p.id,
         p.name,
         p.created_by,
         (select u.email::text from auth.users u where u.id = p.created_by),
         (select count(*)::integer from public.project_members m where m.project_id = p.id),
         (select coalesce(array_agg(m.user_id), '{}') from public.project_members m where m.project_id = p.id),
         coalesce(jsonb_array_length(p.doc -> 'days'), 0),
         p.version,
         p.created_at,
         p.updated_at,
         (select u.email::text from auth.users u where u.id = p.updated_by),
         p.share_token is not null,
         octet_length(p.doc::text)::bigint,
         coalesce(s.bytes, 0)::bigint
    from public.projects p
    left join private.project_storage_bytes() s on s.project_id = p.id
   order by p.updated_at desc;
end;
$$;

-- 單一專案的完整內容與成員（後台檢視通告表用）
create function public.admin_get_project(p_id uuid)
returns json
language plpgsql stable security definer set search_path = ''
as $$
declare
  v json;
begin
  perform private.assert_admin();
  select json_build_object(
    'id', p.id,
    'name', p.name,
    'doc', p.doc,
    'version', p.version,
    'shareToken', p.share_token,
    'createdAt', p.created_at,
    'updatedAt', p.updated_at,
    'members', coalesce((
      select json_agg(json_build_object('userId', m.user_id, 'email', u.email, 'role', m.role) order by m.role desc, u.email)
        from public.project_members m
        join auth.users u on u.id = m.user_id
       where m.project_id = p.id
    ), '[]'::json),
    'invites', coalesce((
      select json_agg(i.email order by i.email) from public.project_invites i where i.project_id = p.id
    ), '[]'::json)
  ) into v
    from public.projects p
   where p.id = p_id;
  if v is null then
    raise exception '找不到這個專案';
  end if;
  return v;
end;
$$;

-- ───────────────────────── 管理動作 ─────────────────────────

-- 管理員不能對自己或其他管理員執行停用／刪除
create function private.assert_manageable_user(p_user_id uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_user_id = auth.uid() then
    raise exception '不能對自己執行這個操作';
  end if;
  if exists (select 1 from private.admins where user_id = p_user_id) then
    raise exception '不能對其他管理員執行這個操作';
  end if;
  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception '找不到這個使用者';
  end if;
end;
$$;
revoke execute on function private.assert_manageable_user(uuid) from public, anon;
grant execute on function private.assert_manageable_user(uuid) to authenticated;

-- 停用／恢復使用者：停用後無法登入，已登入的工作階段也會被登出
create function public.admin_set_user_banned(p_user_id uuid, p_banned boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.assert_admin();
  perform private.assert_manageable_user(p_user_id);
  update auth.users
     set banned_until = case when p_banned then now() + interval '100 years' else null end
   where id = p_user_id;
  if p_banned then
    delete from auth.sessions where user_id = p_user_id;
  end if;
end;
$$;

-- 刪除使用者：連同他擁有的專案一起刪除（他參與別人的專案只會移除成員資格）
-- 回傳被刪除的專案 id，後台網頁再用來清掉這些專案的分鏡圖
create function public.admin_delete_user(p_user_id uuid)
returns uuid[]
language plpgsql security definer set search_path = ''
as $$
declare
  v_projects uuid[];
begin
  perform private.assert_admin();
  perform private.assert_manageable_user(p_user_id);
  select coalesce(array_agg(id), '{}') into v_projects from public.projects where created_by = p_user_id;
  delete from auth.users where id = p_user_id;
  return v_projects;
end;
$$;

create function public.admin_disable_sharing(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.assert_admin();
  update public.projects set share_token = null where id = p_id;
end;
$$;

create function public.admin_delete_project(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.assert_admin();
  delete from public.projects where id = p_id;
end;
$$;

-- ───────────────────────── 權限 ─────────────────────────

revoke execute on function public.admin_whoami() from public, anon;
revoke execute on function public.heartbeat() from public, anon;
revoke execute on function public.admin_overview() from public, anon;
revoke execute on function public.admin_list_users() from public, anon;
revoke execute on function public.admin_list_projects() from public, anon;
revoke execute on function public.admin_get_project(uuid) from public, anon;
revoke execute on function public.admin_set_user_banned(uuid, boolean) from public, anon;
revoke execute on function public.admin_delete_user(uuid) from public, anon;
revoke execute on function public.admin_disable_sharing(uuid) from public, anon;
revoke execute on function public.admin_delete_project(uuid) from public, anon;

grant execute on function public.admin_whoami() to authenticated;
grant execute on function public.heartbeat() to authenticated;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.admin_list_projects() to authenticated;
grant execute on function public.admin_get_project(uuid) to authenticated;
grant execute on function public.admin_set_user_banned(uuid, boolean) to authenticated;
grant execute on function public.admin_delete_user(uuid) to authenticated;
grant execute on function public.admin_disable_sharing(uuid) to authenticated;
grant execute on function public.admin_delete_project(uuid) to authenticated;

-- ───────────────────────── Storage：管理員可讀取與刪除所有分鏡圖 ─────────────────────────

drop policy "成員或分享連結可讀取分鏡圖" on storage.objects;
create policy "成員、分享連結或管理員可讀取分鏡圖" on storage.objects
  for select to anon, authenticated using (
    bucket_id = 'storyboards'
    and (
      private.is_project_member(private.storage_project_id(name))
      or private.is_project_shared(private.storage_project_id(name))
      or private.is_admin()
    )
  );

drop policy "成員可刪除分鏡圖" on storage.objects;
create policy "成員或管理員可刪除分鏡圖" on storage.objects
  for delete to authenticated using (
    bucket_id = 'storyboards'
    and (private.is_project_member(private.storage_project_id(name)) or private.is_admin())
  );

-- 讀取政策對未登入者也會呼叫 is_admin（未登入時回傳 false）
grant execute on function private.is_admin() to anon;
