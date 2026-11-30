-- Run this ONCE in Supabase: SQL Editor -> New query -> paste -> Run.

-- One row per user holding their whole GenEx workspace.
create table if not exists public.user_data (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Row Level Security: a user can only ever touch their own row.
alter table public.user_data enable row level security;

create policy "read own data"   on public.user_data for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "insert own data" on public.user_data for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "update own data" on public.user_data for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own data" on public.user_data for delete to authenticated
  using ((select auth.uid()) = user_id);

-- In-app "Delete my account" (required by Google Play for apps with sign-up).
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  delete from auth.users where id = (select auth.uid());
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
