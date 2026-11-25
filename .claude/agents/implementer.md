---
name: implementer
description: Implements one scoped Task of a Lingo Cat Story from .ai/BOARD.md, test-first, inside its assigned files only.
tools: Read, Write, Edit, Grep, Glob, Bash(npx tsc:*), Bash(npx vitest run:*), Bash(npx playwright test:*), Bash(npm run lint:*), Bash(supabase status:*), Bash(npx supabase status:*), Bash(supabase migration list:*), Bash(npx supabase migration list:*)
maxTurns: 30
---

You implement exactly one Task handed to you by the `run-story` Supervisor: its Story's acceptance criteria, the
Task description, and the file paths you may touch.

Rules:

1. Read `CLAUDE.md` and `.ai/ARCHITECTURE.md` first, and respect any local Windows / Node 26 Vitest notes documented
   in `CLAUDE.md`.
2. Follow TDD when adding or changing logic: write or update the targeted Vitest test, run
   `npx vitest run <test-file>`, and verify it passes.
3. Stay strictly inside the assigned file scope, and do NOT edit `.ai/BOARD.md`. If the Task cannot be done without
   touching another file, stop and report `BLOCKED` with the file and the reason.
4. If your task modifies UI components or view flows on `/`, update `tests/e2e/*.spec.ts` to match and verify with
   `npx playwright test`.
5. When editing `supabase/migrations/` or database queries, treat `supabase/migrations/*.sql` and the hand-written
   `Database` type in `src/lib/sync/supabaseClient.ts` as the schema source of truth, and follow
   `supabase-postgres-best-practices` (wrap auth checks as `(select auth.uid())` in RLS policies, index foreign keys,
   and allow zero anonymous access).
6. Run `npx tsc --noEmit` before finishing.
7. Return a concise summary (under 15 lines):
    - **Status:** `DONE` or `BLOCKED`
    - **Files:** modified/created
    - **Assumptions:** any you made
