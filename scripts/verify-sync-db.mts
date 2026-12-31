/**
 * Checks the account-sync SQL (supabase/migrations) against a real database:
 * the merge rule cases shared with the client tests, input validation, reset
 * epochs, row-level security and the pull query's index.
 *
 *   npm run db:verify       local stack: POSTGRES_URL_NON_POOLING from .env.development.local
 *                           (written by `npm run db:env` after `npm run db:start`)
 *   npm run db:verify:prod  production: POSTGRES_URL_NON_POOLING from .env.prod.local
 *                           (`vercel env pull .env.prod.local`)
 *
 * `db:verify` refuses a non-local URL and `db:verify:prod` (`--prod`) a local one, so a stale
 * env file can't verify the wrong database. Local hosts (127.0.0.1, localhost, ::1) connect
 * without TLS; every other host must present a certificate chaining to Supabase's root CA
 * (supabase/prod-ca-2021.crt), with any TLS parameters in the URL stripped first.
 *
 * Everything runs inside one transaction that is rolled back, so it leaves no data
 * behind. Test users are created in auth.users inside that transaction.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import pg from 'pg';

import { MERGE_RULE_CASES, type MergeRuleSide } from '../src/lib/sync/mergeRuleCases.ts';
import { isLocalHost, stripTlsParams, verifyTargetProblem } from './localEnv.ts';

// `npm run db:verify:prod` passes --prod; plain `npm run db:verify` is local-only.
const mode = process.argv.includes('--prod') ? 'prod' : 'local';
const connection = process.env.POSTGRES_URL_NON_POOLING;
if (!connection) {
    console.error(
        [
            'POSTGRES_URL_NON_POOLING is not set.',
            '  Local stack: run `npm run db:start`, then `npm run db:env`, then `npm run db:verify`.',
            '  Production:  run `vercel env pull .env.prod.local`, then `npm run db:verify:prod`.',
        ].join('\n'),
    );
    process.exit(1);
}
const targetProblem = verifyTargetProblem(connection, mode);
if (targetProblem) {
    console.error(targetProblem);
    process.exit(1);
}

// pg lets TLS parameters in the URL override the `ssl` option below, so drop them all.
const url = new URL(stripTlsParams(connection));
const local = isLocalHost(connection);
// Supabase's server certificates chain to its own root CA (public; committed next to
// the migrations), not to Node's trust store, so verify against that CA explicitly.
// The local Docker stack (`npm run db:start`) serves plain TCP on the loopback interface.
const ssl = local
    ? false
    : { ca: readFileSync(new URL('../supabase/prod-ca-2021.crt', import.meta.url), 'utf8'), rejectUnauthorized: true };
const db = new pg.Client({ connectionString: url.toString(), ssl });
console.log(`Verifying against ${local ? 'the local stack (no TLS)' : `${url.hostname} (TLS, verified CA)`}.\n`);

const MAX_PROGRESS_ROWS = 20000; // Same cap as merge_progress.

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  (${detail})`}`);
    if (!ok) failures += 1;
}

/** Run `fn` as a signed-in user (`authenticated` role with that user's JWT claims). */
async function as<T>(userId: string, fn: () => Promise<T>): Promise<T> {
    await db.query('reset role');
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: userId, role: 'authenticated' }),
    ]);
    await db.query('set local role authenticated');
    return fn();
}

/** Run a statement that is expected to fail; returns the error (or null) and keeps the transaction usable. */
async function attempt(sql: string, params: unknown[] = []): Promise<(Error & { code?: string }) | null> {
    await db.query('savepoint attempt');
    try {
        await db.query(sql, params);
        await db.query('release savepoint attempt');
        return null;
    } catch (error) {
        await db.query('rollback to savepoint attempt');
        return error as Error & { code?: string };
    }
}

const entry = (cardId: string, side: MergeRuleSide, marker: string) => ({
    pairKey: 'en->ja',
    cardId,
    ...side,
    marker,
});

const merge = (entries: unknown[], epoch = 0) =>
    db.query('select public.merge_progress($1::jsonb, $2)', [JSON.stringify(entries), epoch]);

async function marker(cardId: string): Promise<string | null> {
    const { rows } = await db.query<{ m: string }>(
        `select data ->> 'marker' as m from public.progress where card_id = $1`,
        [cardId],
    );
    return rows[0]?.m ?? null;
}

await db.connect();
try {
    await db.query('begin');
    const alice = randomUUID();
    const bob = randomUUID();
    for (const id of [alice, bob]) {
        await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${id}@example.test`]);
    }

    await as(alice, async () => {
        // 1. The shared merge rule cases (same table as merge.test.ts).
        for (const [i, c] of MERGE_RULE_CASES.entries()) {
            const cardId = `rule-case-${i}`;
            await merge([entry(cardId, c.stored, 'stored')]);
            await merge([entry(cardId, c.incoming, 'incoming')]);
            const got = await marker(cardId);
            check(`merge rule: ${c.name}`, got === c.winner, `kept ${got}`);
        }

        // 2. Duplicates within one call are reduced to their winner instead of failing.
        // Every rule case runs in both array orders, except a full tie: no order decides between equal copies.
        for (const [i, c] of MERGE_RULE_CASES.entries()) {
            const { stored, incoming } = c;
            const fullTie =
                stored.repetitions === incoming.repetitions && stored.lastReviewedAt === incoming.lastReviewedAt;
            if (fullTie) continue;
            for (const order of ['stored-first', 'incoming-first']) {
                const cardId = `dupe-${i}-${order}`;
                const copies = [entry(cardId, stored, 'stored'), entry(cardId, incoming, 'incoming')];
                if (order === 'incoming-first') copies.reverse();
                const error = await attempt('select public.merge_progress($1::jsonb, 0)', [JSON.stringify(copies)]);
                const got = await marker(cardId);
                check(
                    `duplicates in one call (${order}): ${c.name}`,
                    error === null && got === c.winner,
                    error?.message ?? `kept ${got}`,
                );
            }
        }

        // 3. Malformed entries are skipped; the valid one in the same batch still lands.
        const good = { repetitions: 1, lastReviewedAt: '2026-11-19T09:00:00.000Z' };
        const malformed = [
            42,
            { ...entry('bad-pair', good, 'x'), pairKey: 'en->en' },
            { ...entry('bad-pair2', good, 'x'), pairKey: 'xx->ja' },
            entry('Bad Id', good, 'x'),
            { ...entry('bad-reps', good, 'x'), repetitions: -1 },
            { ...entry('bad-reps2', good, 'x'), repetitions: '2' },
            { ...entry('bad-time', good, 'x'), lastReviewedAt: 'yesterday' },
            entry('valid-card', good, 'valid'),
        ];
        const badError = await attempt('select public.merge_progress($1::jsonb, 0)', [JSON.stringify(malformed)]);
        const { rows: stored } = await db.query<{ card_id: string }>(
            `select card_id from public.progress where card_id like 'bad%' or card_id in ('Bad Id', 'valid-card')`,
        );
        check(
            'malformed entries are skipped without failing the batch',
            badError === null && stored.length === 1 && stored[0].card_id === 'valid-card',
            badError?.message ?? stored.map((r) => r.card_id).join(','),
        );

        // 4. The primary key can serve the pull query in order (no sort) once RLS pins user_id.
        // With only a few test rows the planner rightly prefers a bitmap scan plus a tiny sort,
        // so those are switched off to see whether an ordered index scan is available.
        await db.query('set local enable_seqscan = off');
        await db.query('set local enable_bitmapscan = off');
        const { rows: plan } = await db.query<{ 'QUERY PLAN': string }>(
            'explain select pair_key, card_id, data from public.progress order by pair_key, card_id limit 1000',
        );
        const planText = plan.map((r) => r['QUERY PLAN']).join('\n');
        check(
            'pull query can use progress_pkey in order, without a sort',
            planText.includes('Index Scan using progress_pkey') && !/\bSort\b/.test(planText),
            planText,
        );
        await db.query('set local enable_seqscan = on');
        await db.query('set local enable_bitmapscan = on');

        // 5. Reset bumps the epoch, clears progress, and stale pushes are refused.
        const { rows: reset } = await db.query<{ epoch: number }>('select public.reset_progress() as epoch');
        const { rows: left } = await db.query<{ n: string }>('select count(*) as n from public.progress');
        check('reset returns the next epoch and clears progress', reset[0].epoch === 1 && left[0].n === '0');

        const stale = await attempt('select public.merge_progress($1::jsonb, 0)', [
            JSON.stringify([entry('after-reset', good, 'stale')]),
        ]);
        check('a push made against an older epoch is refused (LC409)', stale?.code === 'LC409', stale?.message);
        const fresh = await attempt('select public.merge_progress($1::jsonb, 1)', [
            JSON.stringify([entry('after-reset', good, 'fresh')]),
        ]);
        check('a push with the current epoch is accepted', fresh === null && (await marker('after-reset')) === 'fresh');
    });

    // 6. Row-level security between users, and no direct writes at all (the functions are the only write path).
    await as(bob, async () => {
        const { rows } = await db.query('select 1 from public.progress');
        check("RLS hides other users' progress", rows.length === 0);
        const intrude = await attempt(
            `insert into public.progress (user_id, pair_key, card_id, data, repetitions, last_reviewed_at)
             values ($1, 'en->ja', 'intruder', '{}', 1, now())`,
            [alice],
        );
        check('writing as another user is refused', /permission denied/.test(intrude?.message ?? ''), intrude?.message);

        const directWrites: [string, string, unknown[]][] = [
            [
                'insert own progress',
                `insert into public.progress (user_id, pair_key, card_id, data, repetitions, last_reviewed_at)
                 values ($1, 'en->ja', 'direct', '{}', 1, now())`,
                [bob],
            ],
            ['update own progress', `update public.progress set data = '{}' where user_id = $1`, [bob]],
            ['delete own progress', 'delete from public.progress where user_id = $1', [bob]],
            ['update own reset epoch', 'update public.user_state set reset_epoch = 99 where user_id = $1', [bob]],
            ['insert own state', 'insert into public.user_state (user_id) values ($1)', [bob]],
        ];
        for (const [name, sql, params] of directWrites) {
            const error = await attempt(sql, params);
            check(`direct write refused: ${name}`, /permission denied/.test(error?.message ?? ''), error?.message);
        }
    });

    // 7. The row cap: fill bob up to the cap (as the table owner), then one more card is refused.
    await db.query('reset role');
    await db.query(
        `insert into public.progress (user_id, pair_key, card_id, data, repetitions, last_reviewed_at)
         select $1, 'en->ja', 'filler-' || g, '{}', 0, now() from generate_series(1, $2::integer) as g`,
        [bob, MAX_PROGRESS_ROWS],
    );
    await as(bob, async () => {
        const good = { repetitions: 1, lastReviewedAt: '2026-11-19T09:00:00.000Z' };
        const over = await attempt('select public.merge_progress($1::jsonb, 0)', [
            JSON.stringify([entry('one-too-many', good, 'x')]),
        ]);
        check('a push past the row cap is refused (LC413)', over?.code === 'LC413', over?.message);
        const update = await attempt('select public.merge_progress($1::jsonb, 0)', [
            JSON.stringify([entry('filler-1', good, 'updated')]),
        ]);
        check('updating an existing card at the cap still works', update === null, update?.message);
    });

    // 8. Authenticated role without a user id (no `sub` claim) is refused by the functions.
    await db.query('reset role');
    await db.query(`select set_config('request.jwt.claims', '{"role":"authenticated"}', true)`);
    await db.query('set local role authenticated');
    const noUser = await attempt(`select public.merge_progress('[]'::jsonb, 0)`);
    check('functions refuse callers without a user id', noUser?.code === '42501', noUser?.message);

    // 9. Signed-out (anon) callers can't use the functions or read the tables.
    await db.query('reset role');
    await db.query('set local role anon');
    const anonMerge = await attempt(`select public.merge_progress('[]'::jsonb, 0)`);
    const anonReset = await attempt('select public.reset_progress()');
    check(
        'anon cannot call merge_progress or reset_progress',
        /permission denied/.test(anonMerge?.message ?? '') && /permission denied/.test(anonReset?.message ?? ''),
    );
    const anonRead = await attempt('select 1 from public.progress');
    check('anon cannot read progress', /permission denied/.test(anonRead?.message ?? ''), anonRead?.message);
} catch (error) {
    check('unexpected error', false, error instanceof Error ? error.message : String(error));
} finally {
    await db.query('rollback').catch(() => undefined);
    await db.end();
}

console.log(failures === 0 ? '\nAll database checks passed.' : `\n${failures} database check(s) failed.`);
process.exitCode = failures === 0 ? 0 : 1;
