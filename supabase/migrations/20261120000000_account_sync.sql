-- LingoCat account sync: per-user progress and a reset counter.
-- Apply once: paste into the Supabase SQL editor, or run `supabase db push`.
-- Every row is private to its owner via row-level security.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- One row per (language pair, card): the client's UserPairProgress JSON plus the
-- two columns the merge rule compares. The primary key also serves the client's
-- paged pull (RLS pins user_id, then rows come back in pair_key, card_id order).
create table public.progress (
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    pair_key text not null,
    card_id text not null,
    data jsonb not null,
    repetitions integer not null check (repetitions >= 0),
    last_reviewed_at timestamptz not null,
    updated_at timestamptz not null default now(),
    primary key (user_id, pair_key, card_id)
);

-- Account-wide state. reset_epoch counts "Reset progress" actions: a device that
-- last synced at an older epoch drops its local copy instead of re-uploading it,
-- and merge_progress refuses pushes made against an older epoch. A counter (not a
-- timestamp) keeps this independent of device clocks.
create table public.user_state (
    user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
    reset_epoch integer not null default 0 check (reset_epoch >= 0)
);

-- ---------------------------------------------------------------------------
-- Row-level security: users only ever see and change their own rows
-- ---------------------------------------------------------------------------

alter table public.progress enable row level security;
alter table public.user_state enable row level security;

create policy "Users manage their own progress" on public.progress
    for all to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

create policy "Users manage their own state" on public.user_state
    for all to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- merge_progress: upsert that keeps the winning copy of each card
-- (same rule as pickWinner in src/lib/sync/merge.ts; shared test cases in
-- src/lib/sync/mergeRuleCases.ts, checked here by `npm run db:verify`):
--   1. a reviewed entry (repetitions > 0) beats an introduced-only one,
--   2. otherwise the newer last_reviewed_at wins,
--   3. a tie goes to more repetitions; a full tie keeps the stored row.
-- Malformed entries are skipped, duplicates within one call are reduced to their
-- winner, and a push made against an outdated reset_epoch is rejected with
-- SQLSTATE LC409 so the client pulls first. Runs as the caller, so RLS applies.
-- ---------------------------------------------------------------------------

create function public.merge_progress(entries jsonb, expected_epoch integer)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
    current_epoch integer;
begin
    -- Lock this user's state row so a concurrent reset_progress can't interleave.
    insert into public.user_state (user_id) values (auth.uid()) on conflict (user_id) do nothing;
    select s.reset_epoch into current_epoch
    from public.user_state s
    where s.user_id = auth.uid()
    for update;

    if current_epoch is distinct from expected_epoch then
        raise exception 'stale_reset_epoch' using errcode = 'LC409', hint = 'Pull again before pushing.';
    end if;

    insert into public.progress as p (user_id, pair_key, card_id, data, repetitions, last_reviewed_at)
    select distinct on (c.pair_key, c.card_id)
        auth.uid(), c.pair_key, c.card_id, c.entry, c.repetitions, c.last_reviewed_at
    from (
        select
            e as entry,
            e ->> 'pairKey' as pair_key,
            e ->> 'cardId' as card_id,
            (e ->> 'repetitions')::integer as repetitions,
            (e ->> 'lastReviewedAt')::timestamptz as last_reviewed_at
        from jsonb_array_elements(entries) as e
        where jsonb_typeof(e) = 'object'
            and pg_column_size(e) <= 4096
            and (e ->> 'pairKey') ~ '^(en|ja|es|ko|vi)->(en|ja|es|ko|vi)$'
            and split_part(e ->> 'pairKey', '->', 1) <> split_part(e ->> 'pairKey', '->', 2)
            and (e ->> 'cardId') ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
            and length(e ->> 'cardId') <= 100
            and jsonb_typeof(e -> 'repetitions') = 'number'
            and (e ->> 'repetitions') ~ '^[0-9]{1,6}$'
            and (e ->> 'lastReviewedAt') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?Z$'
    ) as c
    order by c.pair_key, c.card_id, (c.repetitions > 0) desc, c.last_reviewed_at desc, c.repetitions desc
    on conflict (user_id, pair_key, card_id) do update
        set data = excluded.data,
            repetitions = excluded.repetitions,
            last_reviewed_at = excluded.last_reviewed_at,
            updated_at = now()
        where (excluded.repetitions > 0 and p.repetitions = 0)
            or (
                (excluded.repetitions > 0) = (p.repetitions > 0)
                and (
                    excluded.last_reviewed_at > p.last_reviewed_at
                    or (excluded.last_reviewed_at = p.last_reviewed_at and excluded.repetitions > p.repetitions)
                )
            );
end;
$$;

-- ---------------------------------------------------------------------------
-- reset_progress: erase the caller's progress and return the new reset_epoch
-- ---------------------------------------------------------------------------

create function public.reset_progress()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
    new_epoch integer;
begin
    insert into public.user_state (user_id) values (auth.uid()) on conflict (user_id) do nothing;
    update public.user_state s
    set reset_epoch = s.reset_epoch + 1
    where s.user_id = auth.uid()
    returning s.reset_epoch into new_epoch;
    delete from public.progress where user_id = auth.uid();
    return new_epoch;
end;
$$;

-- Only signed-in users may call the functions.
revoke execute on function public.merge_progress(jsonb, integer) from public, anon;
revoke execute on function public.reset_progress() from public, anon;
grant execute on function public.merge_progress(jsonb, integer) to authenticated;
grant execute on function public.reset_progress() to authenticated;
