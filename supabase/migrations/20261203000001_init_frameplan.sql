-- FramePlan 網站版：雲端專案、多人協作、唯讀分享、分鏡圖儲存、AI 用量限制
--
-- 權限設計重點：
-- * projects 只開放「讀取」與「刪除（限擁有者）」給使用者直接操作，
--   新增、存檔、分享、成員管理一律透過下方的 RPC，由函式內檢查權限與版本號。
-- * 判斷成員資格的函式用 security definer，避免 RLS 政策互相查詢造成無限遞迴。

-- ───────────────────────── 資料表 ─────────────────────────

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  doc jsonb not null,
  -- 樂觀鎖：每次存檔 +1，存檔時必須帶上目前的版本號
  version integer not null default 1,
  -- 非 null 表示已開啟唯讀分享
  share_token text unique,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

create table public.project_members (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'editor')),
  -- 加入時的 Email，僅供成員清單顯示
  email text not null default '',
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index project_members_user_idx on public.project_members (user_id);

-- 邀請尚未註冊的 Email：對方註冊並登入後由 accept_pending_invites() 轉成成員
create table public.project_invites (
  project_id uuid not null references public.projects (id) on delete cascade,
  email text not null check (email = lower(email)),
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (project_id, email)
);
create index project_invites_email_idx on public.project_invites (email);

-- AI 助手每日呼叫次數
create table public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count integer not null default 0,
  primary key (user_id, day)
);

alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.project_invites enable row level security;
alter table public.ai_usage enable row level security;

-- ───────────────────────── 權限判斷函式 ─────────────────────────

create function public.is_project_member(p_project_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.project_members
    where project_id = p_project_id and user_id = auth.uid()
  );
$$;

create function public.is_project_owner(p_project_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.project_members
    where project_id = p_project_id and user_id = auth.uid() and role = 'owner'
  );
$$;

-- Storage 路徑的第一層資料夾是專案 id；格式不對時回傳 null 而不是丟錯
create function public.storage_project_id(p_name text)
returns uuid
language plpgsql immutable set search_path = ''
as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then
  return null;
end;
$$;

-- 專案是否開啟分享（供 Storage 政策讓未登入者讀取分享專案的分鏡圖）
create function public.is_project_shared(p_project_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.projects where id = p_project_id and share_token is not null
  );
$$;

-- ───────────────────────── RLS 政策 ─────────────────────────

create policy "成員可讀取專案" on public.projects
  for select to authenticated using (public.is_project_member(id));

create policy "擁有者可刪除專案" on public.projects
  for delete to authenticated using (public.is_project_owner(id));

create policy "成員可查看同專案成員" on public.project_members
  for select to authenticated using (public.is_project_member(project_id));

-- 擁有者可移除其他成員；任何人可以退出自己加入的專案（擁有者除外）
create policy "移除成員或自行退出" on public.project_members
  for delete to authenticated using (
    role <> 'owner'
    and (user_id = auth.uid() or public.is_project_owner(project_id))
  );

create policy "成員可查看待接受邀請" on public.project_invites
  for select to authenticated using (public.is_project_member(project_id));

create policy "擁有者可取消邀請" on public.project_invites
  for delete to authenticated using (public.is_project_owner(project_id));

create policy "只能查看自己的 AI 用量" on public.ai_usage
  for select to authenticated using (user_id = auth.uid());

-- ───────────────────────── RPC ─────────────────────────

-- 建立專案並把自己設為擁有者
create function public.create_project(p_name text, p_doc jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception '請先登入';
  end if;
  insert into public.projects (name, doc, created_by, updated_by)
  values (coalesce(p_name, ''), p_doc, v_uid, v_uid)
  returning id into v_id;
  insert into public.project_members (project_id, user_id, role, email)
  values (v_id, v_uid, 'owner', coalesce((select email from auth.users where id = v_uid), ''));
  return v_id;
end;
$$;

-- 存檔：版本號相符才寫入，否則回傳 ok=false 與雲端目前的版本號
create function public.save_project(p_id uuid, p_name text, p_doc jsonb, p_expected_version integer)
returns table (ok boolean, version integer)
language plpgsql security definer set search_path = ''
as $$
declare
  v_version integer;
begin
  if not public.is_project_member(p_id) then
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

-- 開啟／關閉唯讀分享（限擁有者）；回傳分享碼，關閉時回傳 null
create function public.set_project_sharing(p_id uuid, p_enabled boolean)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_token text;
begin
  if not public.is_project_owner(p_id) then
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

-- 唯讀分享：未登入也可以用分享碼讀取
create function public.get_shared_project(p_token text)
returns table (id uuid, name text, doc jsonb, updated_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.name, p.doc, p.updated_at
    from public.projects p
   where p.share_token is not null and p.share_token = p_token;
$$;

-- 邀請成員（限擁有者）：已註冊的 Email 直接加入，未註冊的先建立邀請
create function public.invite_member(p_project_id uuid, p_email text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_user uuid;
begin
  if not public.is_project_owner(p_project_id) then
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

-- 登入後呼叫：把寄給自己 Email 的邀請轉成成員資格（只認已驗證的 Email）
create function public.accept_pending_invites()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_count integer;
begin
  select lower(email) into v_email
    from auth.users
   where id = v_uid and email_confirmed_at is not null;
  if v_email is null then
    return 0;
  end if;
  insert into public.project_members (project_id, user_id, role, email)
  select i.project_id, v_uid, 'editor', v_email
    from public.project_invites i
   where i.email = v_email
  on conflict (project_id, user_id) do nothing;
  get diagnostics v_count = row_count;
  delete from public.project_invites where email = v_email;
  return v_count;
end;
$$;

-- AI 助手用量：今天還沒超過上限就 +1 並回傳 true
create function public.consume_ai_quota(p_daily_limit integer)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
begin
  if v_uid is null then
    return false;
  end if;
  insert into public.ai_usage (user_id, day, count)
  values (v_uid, current_date, 1)
  on conflict (user_id, day) do update
    set count = public.ai_usage.count + 1
    where public.ai_usage.count < p_daily_limit
  returning count into v_count;
  return v_count is not null;
end;
$$;

-- 函式預設開放給 public（含未登入），這裡收回後只開放給需要的角色
revoke execute on all functions in schema public from public, anon;
-- Storage 的讀取政策對未登入者也會呼叫，未登入時固定回傳 false
grant execute on function public.is_project_member(uuid) to anon, authenticated;
grant execute on function public.is_project_owner(uuid) to authenticated;
grant execute on function public.storage_project_id(text) to anon, authenticated;
grant execute on function public.is_project_shared(uuid) to anon, authenticated;
grant execute on function public.create_project(text, jsonb) to authenticated;
grant execute on function public.save_project(uuid, text, jsonb, integer) to authenticated;
grant execute on function public.set_project_sharing(uuid, boolean) to authenticated;
grant execute on function public.get_shared_project(text) to anon, authenticated;
grant execute on function public.invite_member(uuid, text) to authenticated;
grant execute on function public.accept_pending_invites() to authenticated;
grant execute on function public.consume_ai_quota(integer) to authenticated;

-- ───────────────────────── Storage：分鏡圖 ─────────────────────────
-- 路徑格式：{project_id}/{asset_id}.jpg

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('storyboards', 'storyboards', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

create policy "成員或分享連結可讀取分鏡圖" on storage.objects
  for select to anon, authenticated using (
    bucket_id = 'storyboards'
    and (
      public.is_project_member(public.storage_project_id(name))
      or public.is_project_shared(public.storage_project_id(name))
    )
  );

create policy "成員可上傳分鏡圖" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'storyboards' and public.is_project_member(public.storage_project_id(name))
  );

create policy "成員可更新分鏡圖" on storage.objects
  for update to authenticated using (
    bucket_id = 'storyboards' and public.is_project_member(public.storage_project_id(name))
  );

create policy "成員可刪除分鏡圖" on storage.objects
  for delete to authenticated using (
    bucket_id = 'storyboards' and public.is_project_member(public.storage_project_id(name))
  );
