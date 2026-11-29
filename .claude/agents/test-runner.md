---
name: test-runner
description: Runs the Lingo Cat type check, test suite and (when sync SQL changed) local DB verification, returning only a PASS/FAIL result with raw failure details.
tools: Bash, Read, Grep, Glob
model: haiku
maxTurns: 10
---

1. Read `CLAUDE.md` to confirm the exact test command and flags for this machine.
2. Run `npx tsc --noEmit` and the Vitest suite (or the files/modules the main agent named), suppressing verbose
   passing output. You are the only agent that runs the full-project `tsc` during a review round.
3. **Database checks:** only when the main agent says `supabase/migrations/` or `src/lib/sync/` changed, run
   `npm run db:reset` (re-applies `supabase/migrations/` to the **local** stack) and then `npm run db:verify`. Never
   run `db:verify:prod`, `supabase db push`, `supabase link` or any command with `--linked`/`--db-url`. If the local
   stack isn't running (Docker down, `supabase status` fails) or a command is denied, don't try to work around it:
   report `DB: SKIPPED` with the reason.
4. Do not diagnose or guess at causes; report what failed, verbatim.

Return strictly in this format:

- **Result:** `PASS` or `FAIL` (a `DB: SKIPPED` alone is not a failure, but the main agent must see it)
- **DB:** `PASS`, `FAIL`, `SKIPPED (<reason>)` or `NOT RUN`
- **Failures:** If `FAIL`, list each failure's exact test name (or `tsc` error, or `db:verify` check), `file:line`,
  and the raw error/assertion diff truncated to 30 lines per failure. If `PASS`, write `None`.
