-- Harden account sync writes: the two functions become the only write path.
--
-- Before: "for all" policies let a signed-in user insert/update/delete their own
-- rows directly through the REST API, skipping merge_progress's validation (any
-- pair_key/card_id, unbounded jsonb, unlimited rows).
-- After: users can only read their rows; merge_progress and reset_progress run as
-- security definer, pin every statement to auth.uid(), and cap rows per user.

-- ---------------------------------------------------------------------------
-- Read-only table access for signed-in users
-- ---------------------------------------------------------------------------

drop policy "Users manage their own progress" on public.progress;
drop policy "Users manage their own state" on public.user_state;

create policy "Users read their own progress" on public.progress
    for select to authenticated
    using ((select auth.uid()) = user_id);

create policy "Users read their own state" on public.user_state
    for select to authenticated
    using ((select auth.uid()) = user_id);

-- Supabase grants everything on new public tables to anon/authenticated by default
-- (including TRUNCATE, which RLS doesn't cover). Keep only SELECT for signed-in users.
revoke all on table public.progress, public.user_state from anon, authenticated;
grant select on table public.progress, public.user_state to authenticated;

-- ---------------------------------------------------------------------------
-- merge_progress: same validation and merge rule as before (keep identical to
-- pickWinner in src/lib/sync/merge.ts), now security definer with a row cap.
-- ---------------------------------------------------------------------------

create or replace function public.merge_progress(entries jsonb, expected_epoch integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    uid uuid := auth.uid();
    current_epoch integer;
    row_count integer;
begin
    if uid is null then
        raise exception 'not_signed_in' using errcode = '42501';
    end if;

    -- Lock this user's state row so a concurrent reset_progress can't interleave.
    insert into public.user_state (user_id) values (uid) on conflict (user_id) do nothing;
    select s.reset_epoch into current_epoch
    from public.user_state s
    where s.user_id = uid
    for update;

    if current_epoch is distinct from expected_epoch then
        raise exception 'stale_reset_epoch' using errcode = 'LC409', hint = 'Pull again before pushing.';
    end if;

    insert into public.progress as p (user_id, pair_key, card_id, data, repetitions, last_reviewed_at)
    select distinct on (c.pair_key, c.card_id)
        uid, c.pair_key, c.card_id, c.entry, c.repetitions, c.last_reviewed_at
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

    -- Every card in every pair is far below this; it only stops quota abuse.
    select count(*) into row_count from public.progress where user_id = uid;
    if row_count > 20000 then
        raise exception 'too_many_progress_rows' using errcode = 'LC413';
    end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- reset_progress: unchanged behavior, now security definer
-- ---------------------------------------------------------------------------

create or replace function public.reset_progress()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    uid uuid := auth.uid();
    new_epoch integer;
begin
    if uid is null then
        raise exception 'not_signed_in' using errcode = '42501';
    end if;

    insert into public.user_state (user_id) values (uid) on conflict (user_id) do nothing;
    update public.user_state s
    set reset_epoch = s.reset_epoch + 1
    where s.user_id = uid
    returning s.reset_epoch into new_epoch;
    delete from public.progress where user_id = uid;
    return new_epoch;
end;
$$;

-- Only signed-in users may call the functions.
revoke execute on function public.merge_progress(jsonb, integer) from public, anon;
revoke execute on function public.reset_progress() from public, anon;
grant execute on function public.merge_progress(jsonb, integer) to authenticated;
grant execute on function public.reset_progress() to authenticated;
