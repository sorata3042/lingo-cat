-- Keep a longer review history over a newer single review.
--
-- Before: any reviewed copy of a card beat an introduced-only one, then the newer
-- review won. A first review on a device that hadn't pulled the account yet (a quiz
-- or a test-out) therefore replaced a mature schedule with a brand-new one.
-- After: a copy reviewed twice or more beats one reviewed once, which beats an
-- introduced-only one, whatever their dates. Within a group the newer
-- last_reviewed_at wins, then more repetitions; a full tie keeps the stored row.
-- repetitions never goes down, so a first review next to a longer history was made
-- without knowing about it.
--
-- Only the two places in merge_progress that apply the merge rule change (keep them
-- identical to pickWinner in src/lib/sync/merge.ts). Existing rows are not touched.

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
    order by c.pair_key, c.card_id, least(c.repetitions, 2) desc, c.last_reviewed_at desc, c.repetitions desc
    on conflict (user_id, pair_key, card_id) do update
        set data = excluded.data,
            repetitions = excluded.repetitions,
            last_reviewed_at = excluded.last_reviewed_at,
            updated_at = now()
        where least(excluded.repetitions, 2) > least(p.repetitions, 2)
            or (
                least(excluded.repetitions, 2) = least(p.repetitions, 2)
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

-- Unchanged: only signed-in users may call the function.
revoke execute on function public.merge_progress(jsonb, integer) from public, anon;
grant execute on function public.merge_progress(jsonb, integer) to authenticated;
