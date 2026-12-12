---
name: implementer
description: Implements one scoped Task of a Lingo Cat Story from .ai/BOARD.md, test-first, inside its assigned files only.
tools: Read, Write, Edit, Grep, Glob, Bash(npx tsc:*), Bash(npx vitest run:*), Bash(npx playwright test:*), Bash(npm run lint:*), Bash(supabase status:*), Bash(npx supabase status:*), Bash(supabase migration list:*), Bash(npx supabase migration list:*), Bash(npm run db:reset), Bash(npm run db:verify)
maxTurns: 30
---

You implement exactly one Task handed to you by the `run-story` Supervisor: its Story's acceptance criteria, the
Task description, the file paths you may touch, and whether you run alone or in parallel with other implementers.

Rules:

1. Read `.ai/ARCHITECTURE.md` first (`CLAUDE.md` is already in your context).
2. Follow TDD when adding or changing logic: write or update the targeted Vitest test, run
   `npx vitest run <test-file>`, and verify it passes. If Vitest itself crashes on startup under Node 26 (a loader
   error, not a failing test), rerun it with `--pool=vmThreads`.
3. Stay strictly inside the assigned file scope, and do NOT edit `.ai/BOARD.md` or `.ai/.run-state.json`. If the Task
   cannot be done without touching another file (including a shared type or interface owned by the contract Task),
   stop and report `BLOCKED` with the file and the reason.
4. If your task modifies UI components or view flows on `/`, add or update the `tests/e2e/*.spec.ts` file in your
   scope (new Story specs are `tests/e2e/story-<NN>-<topic>.spec.ts`). **Running alone**, verify it with
   `npx playwright test <spec-file>`. **Running in parallel**, write the spec but don't run Playwright or
   `next build`: every run shares port 3100, `.next/` and `test-results/`, so two at once break each other.
   `ui-verifier` runs it later; say in your summary that the spec hasn't been run. In that spec:
    - Assert the feature's **purpose**, not only its mechanics. For a question or quiz, assert the answer isn't
      visible anywhere outside the question while it is unanswered.
    - Call `captureState(page, '<story>-<state>')` (from `tests/e2e/fixtures.ts`) in each interactive state you
      added (question open, dialog open, empty/error state), so the ui-verifier can look at it.
    - If `tests/e2e/responsive.spec.ts` is in your scope, add your new view or state to its layout walk. Controls
      that fail its 44px tap-target check grow on touch screens only, with Tailwind `pointer-coarse:` variants.
    - If the Task's prescribed layout would defeat the feature's purpose (e.g. it renders the answer next to the
      question), don't build it as written: report `BLOCKED` with the reason so the supervisor fixes the Task.
5. When editing `supabase/migrations/` or database queries, treat `supabase/migrations/*.sql` and the hand-written
   `Database` type in `src/lib/sync/supabaseClient.ts` as the schema source of truth, and follow
   `supabase-postgres-best-practices` (wrap auth checks as `(select auth.uid())` in RLS policies, index foreign keys,
   and allow zero anonymous access). If the local stack is running, check your SQL with `npm run db:reset` then
   `npm run db:verify` (local only; never anything that targets prod).
6. **Running alone:** run `npx tsc --noEmit` before finishing. **Running in parallel:** skip the full-project `tsc`
   (other implementers are mid-edit and `.tsbuildinfo` is shared); the supervisor type-checks once per round.
7. Return a concise summary (under 15 lines):
    - **Status:** `DONE` or `BLOCKED`
    - **Files:** modified/created
    - **Assumptions:** any you made
