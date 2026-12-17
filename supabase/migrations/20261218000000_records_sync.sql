-- LifeOS server schema: one generic record table per user (DECISIONS.md D-040).
-- The rules here mirror packages/data/src/memory-server.ts, which is tested.
-- Run once in the Supabase SQL editor (or `supabase db push`).

create table if not exists public.records (
  user_id    uuid   not null default auth.uid() references auth.users (id) on delete cascade,
  id         text   not null,
  kind       text   not null,
  data       jsonb  not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  device_id  text   not null,
  server_seq bigint not null default 0,
  primary key (user_id, id)
);

create sequence if not exists public.records_server_seq;

create or replace function public.records_bump_seq()
returns trigger
language plpgsql
as $$
begin
  new.server_seq := nextval('public.records_server_seq');
  return new;
end;
$$;

drop trigger if exists records_bump_seq on public.records;
create trigger records_bump_seq
  before insert or update on public.records
  for each row execute function public.records_bump_seq();

create index if not exists records_user_seq on public.records (user_id, server_seq);

-- Row-level security: every user sees and writes only their own rows.
alter table public.records enable row level security;

drop policy if exists "records: own rows (select)" on public.records;
create policy "records: own rows (select)" on public.records
  for select using (user_id = auth.uid());

drop policy if exists "records: own rows (insert)" on public.records;
create policy "records: own rows (insert)" on public.records
  for insert with check (user_id = auth.uid());

drop policy if exists "records: own rows (update)" on public.records;
create policy "records: own rows (update)" on public.records
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
-- No delete policy: rows are soft-deleted. Deleting the account removes them (on delete cascade).

-- Push a batch of rows with last-write-wins. Returns [{ id, status: 'applied' | 'stale' }].
-- Runs as the caller (security invoker), so RLS applies; user_id always comes from auth.uid().
create or replace function public.sync_push(rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  r jsonb;
  cur public.records%rowtype;
  inc_updated bigint;
  inc_device text;
  newer boolean;
  results jsonb := '[]'::jsonb;
  ts bigint;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 500 then
    raise exception 'rows must be an array of at most 500 records' using errcode = '22023';
  end if;

  -- Serialise pushes per user so server_seq order equals commit order (pull cursors never skip a row).
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));

  for r in select value from jsonb_array_elements(rows) loop
    inc_updated := (r->>'updatedAt')::bigint;
    inc_device := r->>'deviceId';

    select * into cur from public.records where user_id = uid and id = r->>'id' for update;

    if not found then
      newer := true;
    else
      newer := inc_updated > cur.updated_at
        or (inc_updated = cur.updated_at and inc_device collate "C" > cur.device_id collate "C");
    end if;

    if not newer then
      results := results || jsonb_build_object('id', r->>'id', 'status', 'stale');
      continue;
    end if;

    -- Overwriting a version this device never saw: keep it as a conflict copy.
    if found
       and coalesce((r->>'keepConflicts')::boolean, false)
       and cur.deleted_at is null
       and cur.device_id <> inc_device
       and (r->>'baseUpdatedAt') is distinct from cur.updated_at::text then
      ts := greatest((extract(epoch from clock_timestamp()) * 1000)::bigint, inc_updated + 1);
      insert into public.records (user_id, id, kind, data, created_at, updated_at, deleted_at, device_id)
      values (
        uid, gen_random_uuid()::text, 'conflict_copy',
        jsonb_build_object('kind', cur.kind, 'recordId', cur.id, 'data', cur.data,
                           'updatedAt', cur.updated_at, 'deviceId', cur.device_id),
        ts, ts, null, 'server'
      );
    end if;

    insert into public.records (user_id, id, kind, data, created_at, updated_at, deleted_at, device_id)
    values (
      uid, r->>'id', r->>'kind', r->'data',
      (r->>'createdAt')::bigint, inc_updated, (r->>'deletedAt')::bigint, inc_device
    )
    on conflict (user_id, id) do update set
      kind = excluded.kind,
      data = excluded.data,
      created_at = excluded.created_at,
      updated_at = excluded.updated_at,
      deleted_at = excluded.deleted_at,
      device_id = excluded.device_id;

    results := results || jsonb_build_object('id', r->>'id', 'status', 'applied');
  end loop;

  return results;
end;
$$;

revoke all on function public.sync_push(jsonb) from public, anon;
grant execute on function public.sync_push(jsonb) to authenticated;

-- Keep-alive target for the GitHub Action (free projects pause after a week idle). Returns no data.
create or replace function public.keepalive()
returns text
language sql
security invoker
as $$ select 'ok'::text $$;

grant execute on function public.keepalive() to anon, authenticated;
