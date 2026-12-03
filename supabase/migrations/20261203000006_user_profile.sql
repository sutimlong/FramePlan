-- 註冊時填寫的個人資料（姓名、電話、國家、縣市）存在 auth.users.raw_user_meta_data，
-- 這裡讓後台的使用者清單一併回傳。回傳欄位有變，必須先 drop 再建立。

drop function if exists public.admin_list_users();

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
  storage_bytes bigint,
  profile jsonb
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
         (select coalesce(sum(z.storage_bytes), 0)::bigint from sizes z where z.created_by = u.id),
         jsonb_build_object(
           'full_name', u.raw_user_meta_data ->> 'full_name',
           'phone', u.raw_user_meta_data ->> 'phone',
           'country', u.raw_user_meta_data ->> 'country',
           'city', u.raw_user_meta_data ->> 'city'
         )
    from auth.users u
    left join public.user_activity a on a.user_id = u.id
   order by u.created_at desc;
end;
$$;

revoke execute on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;
