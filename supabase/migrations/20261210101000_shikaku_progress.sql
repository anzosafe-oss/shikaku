create table public.shikaku_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  game_state jsonb not null check (
    jsonb_typeof(game_state) = 'object'
    and game_state ?& array['index', 'placed']
    and jsonb_typeof(game_state -> 'index') = 'number'
    and jsonb_typeof(game_state -> 'placed') = 'array'
    and octet_length(game_state::text) <= 32768
  ),
  revision bigint not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now()
);

alter table public.shikaku_progress enable row level security;
revoke all on public.shikaku_progress from public, anon, authenticated;
grant select, insert, update on public.shikaku_progress to authenticated;

create policy shikaku_select_own on public.shikaku_progress for select
  to authenticated using ((select auth.uid()) = user_id);
create policy shikaku_insert_own on public.shikaku_progress for insert
  to authenticated with check ((select auth.uid()) = user_id);
create policy shikaku_update_own on public.shikaku_progress for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
