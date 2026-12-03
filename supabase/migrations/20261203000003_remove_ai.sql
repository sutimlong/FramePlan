-- 移除 AI 製片助手：刪掉每日用量表與扣用量的函式
drop function if exists public.consume_ai_quota(integer);
drop table if exists public.ai_usage;
