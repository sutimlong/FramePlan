-- 即時協作頻道改成私人頻道：
-- 頻道現在會傳送編輯中的內容與游標位置，只有專案成員可以加入 project:<專案 id> 頻道、收發訊息。
-- （客戶端以 private: true 加入；另外要在 Supabase 後台 Realtime Settings 關閉「Allow public access」，
--   否則別人仍可用公開頻道的方式加入同名頻道。）
-- 可以重複執行。

-- 從頻道名稱取出專案 id；格式不對時回傳 null（is_project_member(null) 為 false）
create or replace function private.channel_project_id(p_topic text)
returns uuid
language plpgsql immutable set search_path = ''
as $$
begin
  if p_topic is null or p_topic not like 'project:%' then
    return null;
  end if;
  return substring(p_topic from 9)::uuid;
exception when others then
  return null;
end;
$$;
revoke execute on function private.channel_project_id(text) from public, anon;
grant execute on function private.channel_project_id(text) to authenticated;

drop policy if exists "專案成員可接收即時協作訊息" on realtime.messages;
create policy "專案成員可接收即時協作訊息" on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and private.is_project_member(private.channel_project_id((select realtime.topic())))
  );

drop policy if exists "專案成員可傳送即時協作訊息" on realtime.messages;
create policy "專案成員可傳送即時協作訊息" on realtime.messages
  for insert to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and private.is_project_member(private.channel_project_id((select realtime.topic())))
  );
