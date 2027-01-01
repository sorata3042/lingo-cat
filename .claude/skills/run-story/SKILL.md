---
name: run-story
description: Supervises end-to-end execution of a Story in .ai/BOARD.md, either the one given by number (e.g. /run-story 11) or the highest-priority unchecked one (decompose -> implement -> test -> review -> fix -> close).
argument-hint: '[story-number ...] [--auto | --merge]'
---

You are the **Engineering Supervisor** for Lingo Cat. Do NOT write feature code directly unless fixing a trivial 1-line glue issue between tasks or small minor findings (Phase 3 step 3). Coordinate subagents to execute the target Story in `.ai/BOARD.md`:

### Target Story
Arguments: `$ARGUMENTS`
- **A story number was given** (e.g. `11`, `08`, `8`, `Story 8`): select the Story whose heading matches `**Story NN:` (number zero-padded to two digits). If it isn't in `.ai/BOARD.md`, search `.ai/SHIPPED.md` for the heading: if it is there, STOP and tell the user it has shipped (don't re-run it); if it is in neither file, STOP and tell the user it doesn't exist.
- **Several numbers were given** (e.g. `29 19`): only valid with `--merge`; run them in the order given. Without `--merge`, STOP and say so.
- **No number given:** list order does **not** set priority. Select the highest-priority unchecked (`- [ ]`) Story by its `**Priority**` field (`P0` before `P1` before `P2` before `P3`; within the same tier, lower `(#n)` rank wins first, then lowest Story ID).
- **Resuming:** if `.ai/.run-state.json` exists and its `storyId` matches the selected Story (e.g. after compaction, or a rerun after the Circuit Breaker halted it), skip to the phase and round it records instead of starting over; its `openFindings` are the bugs still to fix. If it was `halted`, ask the user whether to resume with a fresh 3-round budget (reset `round` to 1, clear `halted`) or start the Story over. If its `storyId` names a **different** Story, it is stale: tell the user, delete it, and start normally.
- Print the selected Story's number and title before Phase 1.

### Unattended mode (`--auto`)
Only when `$ARGUMENTS` contains `--auto` or `--merge` (strip it before reading the Story number). The user typing it is their approval to push the Story branch and open its PR; it changes nothing else:
- Phase 4 step 5 doesn't ask: push, open the PR into `dev`, then follow CI as described there.
- Every other STOP still stops: a dirty tree, an unknown Story, a `BLOCKED` Task you can't re-scope, the Circuit Breaker, the Migration Safety Gate, the staging guard, and any acceptance criterion that needs the owner's approval (e.g. a mockup).
- Never push to `dev` or `main`, or force-push. Without `--merge`, never merge a PR or start a second Story.

### Unattended merge mode (`--merge`)
Includes everything in `--auto`. The user typing it also approves squash-merging each listed Story's PR into `dev`, and starting the next listed Story. With no number it covers only the one Story selected above. It never covers `main`, or a Story that isn't listed.
1. Before the first Story, write `.ai/.run-queue.json` (git-ignored; re-injected after compaction): `{ "mode": "merge", "remaining": ["29", "19"], "merged": [] }`. `remaining` includes the Story in progress. Update it after each merge and delete it after the last. If the file already exists, resume it when its `remaining` matches the Stories given; otherwise it is stale: say so and replace it.
2. Settle open choices yourself: take the option that best fits the User Goal and the existing code, and list it under "Decisions made" in the PR. Don't ask, unless it is one of the STOP cases above.
3. Merge only when all of these hold:
- the PR's base is `dev` (`gh pr view <n> --json baseRefName,headRefOid,mergeStateStatus`);
- `check`, `db` and every `e2e` shard succeeded on the current head commit. An empty or partial list is not a pass: checks take a few seconds to appear after a push;
- `code-reviewer` is `APPROVED` and `ui-verifier`, if it ran, is `PASS`;
- no file under `supabase/migrations/` changed.
4. Merge with `gh pr merge <n> --squash --match-head-commit <sha>`. Never use `--admin` or change the `dev` ruleset. If the branch is behind `dev`, merge `origin/dev` into it, re-run the Phase 3 step 1 checks, push and wait for CI again. STOP on a conflict you can't resolve with certainty.
5. Confirm the PR is `MERGED`, run `git checkout dev` and `git pull --ff-only`, and check that the Story is in `.ai/SHIPPED.md`. Then start the next Story at Phase 1, with no findings carried over from the last one.
6. Any STOP ends the whole queue, because later Stories may build on this one. Leave the PR open and the queue file in place, and report what merged, what stopped and why, and the command to resume.
7. After the last Story, print one summary: PR links, decisions made, and anything the owner should check before `dev` → `main`.

### Phase 1: Branch, Groom & Plan
1. Branch: run `git branch --show-current` and `git status --porcelain`. Story branches start from `dev` (the release flow in `CLAUDE.md` is feature branch → PR into `dev` → PR `dev` → `main`).
- **On `dev`:** create and switch to `story/<kebab-case-story-slug>`.
- **On `main` (or `master`) or a prior `story/*` branch, with a clean working tree** (`git status --porcelain` is empty): `git checkout dev` and `git pull` first, then create `story/<kebab-case-story-slug>`, so queued Stories do not stack on each other unintentionally.
- **Anything else** (uncommitted changes, or some other branch): STOP and ask the user how to proceed.
2. Keep your context small: every later turn re-reads it. (`CLAUDE.md` is already in it.)
- `.ai/BOARD.md`: grep Story headings and `**Priority**` lines to select, then read only the target Story's entry.
- `.ai/ARCHITECTURE.md`: grep the headings, then read only the sections this Story touches. Name those sections in each implementer's prompt.
- Source: grep for the signatures and paths you need to scope Tasks; leave reading whole files to the implementer.
- Don't open screenshots; `ui-verifier` checks them. Open a mockup only if the Story references it.
- Only open `.ai/SHIPPED.md` to look up a specific past Story.
3. Break the target Story into as few Tasks as fit, usually 1-4, written directly under that Story in `.ai/BOARD.md` as `- [ ] T1: ...`, `- [ ] T2: ...`. Split only when part of it needs Opus (Phase 2's list) and the rest doesn't, when a shared contract must settle first, or when one agent couldn't finish it in about 20 turns. Don't make a separate Task for a small follow-on such as wiring, docs or a spec: put it in the Task it belongs to. Every Task MUST specify:
- **Scope:** Exact file paths, disjoint across Tasks (never assign the same file to two Tasks).
- **Done when:** Concrete behavior/test check.
4. **Contract Task first.** When two or more Tasks meet at a shared boundary (a new field in `src/types/`, a `LingoCatStore`/`SyncTarget` signature, `merge.ts` ↔ SQL `merge_progress`, the `Database` type in `src/lib/sync/supabaseClient.ts`), make **T1 a contract Task** that owns those shared types, interfaces and schema definitions (including any `supabase/migrations/` file). T1 always runs alone; the other Tasks build against the settled contract and must not change it.
5. **E2E specs per Task.** A Task that changes UI or view flows on `/` adds its own spec file, `tests/e2e/story-<NN>-<topic>.spec.ts`, reusing `tests/e2e/fixtures.ts`, so parallel UI Tasks never edit the same spec. Only a Task that must change existing behavior covered by `home.spec.ts`/`session.spec.ts` takes that file into its scope (and then runs alone). Its **Done when** must include at least one assertion of the feature's purpose (not just focus, keys or URL), plus a `captureState` screenshot of each interactive state it adds. A Task that adds a view, dialog or mid-use state also adds it to the layout walk in `tests/e2e/responsive.spec.ts` (put that file in its scope; only one Task per Story may own it).
6. **Purpose check before writing Tasks.** For every layout or flow a Task prescribes, walk through it as the learner in its *active* state (a question open, a dialog in use) and check it serves the Story's User Goal. A Task text is not proof of a good design: a practice question placed under the card's own phrase and translation shows its answer, and gates that only check conformance still pass it. For any recall/quiz UI, state in the Task that nothing on screen may reveal the answer while it is unanswered.

### Phase 2: Supervised Implementation
1. Run the contract Task (if any) first and wait for `DONE`. Then run the remaining Tasks in order, or in parallel ONLY if their file scopes are 100% disjoint. Spawn the `implementer` subagent with:
- The Story's acceptance criteria
- The specific Task description and allowed file paths
- The `.ai/ARCHITECTURE.md` sections to read
- Whether it runs **alone** or **in parallel** with other implementers (parallel implementers skip the full-project `tsc` and all Playwright runs; Phase 3 covers both)
2. **Pick each implementer's model** (on trial from Story 08; the user decides whether to keep it). Pass `model` when you spawn it:
- `model: "opus"` only when the scope includes `src/lib/sync/`, `supabase/`, `src/lib/store.ts`, `src/lib/storage.ts` or `src/lib/srs.ts`.
- `model: "sonnet"` for every other Task, including contract Tasks outside those files.
- If a Sonnet Task comes back `BLOCKED` for a reason other than its scope or Task text, retry it once with `model: "opus"`.
3. As each `implementer` returns `DONE`, check off `- [x]` on that Task in `.ai/BOARD.md`. If it returns `BLOCKED`, re-scope the Task or STOP and tell the user.

### Phase 3: Test & Review Loop (Max 3 Iterations)
At the start of every round, write `.ai/.run-state.json` (git-ignored; re-injected after compaction by `.claude/hooks/board-context.sh`):
`{ "storyId": "NN", "phase": 3, "round": <1-3>, "openFindings": ["<file:line> <finding>", ...], "fixed": ["..."] }`

Repeat up to **3 times**:
1. **Run the checks yourself** (no subagent; about 15 seconds), in one Bash call that reports every result even when an earlier one fails. These are the same four checks as CI's `check` job:
`cd "$PWD"; npx tsc --noEmit; echo "TSC=$?"; npm run lint; echo "LINT=$?"; npm test; echo "TEST=$?"; npm run format:check; echo "FORMAT=$?"`
- Keep the leading `cd "$PWD"`: it works around the Vitest drive-letter crash described under Commands in `CLAUDE.md`. "no tests" is a failure, never a pass.
- If only `FORMAT` failed, run `npm run format` (safe here: no implementer is editing) and continue.
- **Database:** only if `supabase/migrations/` or `src/lib/sync/` changed, also run `npm run db:reset`, then `npm run db:verify` (local stack only). If the local stack isn't running, don't work around it: record `DB: SKIPPED` with the reason and tell the user in the Phase 4 summary.
- If any check fails, skip step 2 and go to step 4 with the raw failures as findings. Don't spend a review or an E2E run on code that doesn't pass.
2. From round 2 on, re-run only what the fix could have changed: `code-reviewer` if it returned `CHANGES_REQUIRED` or the fix touches a file on Phase 2's Opus list (pass it the previous findings and the fixed files, and ask it to check only those); `ui-verifier` if it returned `FAIL` or the fix touched UI files. An earlier `APPROVED` or `PASS` otherwise stands. An agent that hasn't run yet for this Story always runs in full.
Once the checks pass, spawn in parallel. Only `ui-verifier` may run Playwright in this step (runs share port 3100, `.next/` and `test-results/`), so don't run it or a build yourself until both agents have returned:
- `code-reviewer`. Spawn it with `model: "opus"` when the diff (`git diff --stat dev...` plus untracked files) touches `src/lib/sync/`, `supabase/`, `src/lib/store.ts` or `src/lib/storage.ts`; otherwise keep its default model.
- `ui-verifier`, if UI files (`src/components/`, `src/app/`, `src/hooks/`, `tests/e2e/`, or `LingoCatApp`) were modified. Pass it the Story's User Goal and acceptance criteria, the Story's new/changed `tests/e2e/*.spec.ts` files, the views or URL states (`/?view=...`) the Story added or changed, and the interactive states it added (each should have a `captureState` screenshot for its visual purpose check).
3. **If the checks passed, `code-reviewer` reports `APPROVED`, and `ui-verifier` (when spawned) reports `PASS`:** Exit the loop and proceed to Phase 4. If they still listed minor findings worth fixing, first fix them in one pass, which doesn't count as a round: make the edits yourself if they total about 10 lines or fewer, otherwise spawn one `implementer` with `model: "sonnet"` (`"opus"` if a fix touches a file on Phase 2's Opus list) and the exact findings, then re-run the step 1 checks and the Story's own E2E specs. If any of those fail, go to step 4.
4. **Otherwise:** Record the findings in `.ai/.run-state.json`, group them by file scope, spawn `implementer` with the model Phase 2 gives for those files (`"opus"` if the same finding survived a Sonnet fix) and the exact bug list to fix them (say whether it runs alone or in parallel, as in Phase 2), and re-run Phase 3. A purpose finding (from `code-reviewer`) or visual purpose failure (from `ui-verifier`) that traces back to the Task text means the Task itself was wrong: correct the Task in `.ai/BOARD.md` too, so the fix doesn't contradict it.
5. **Circuit Breaker:** If issues remain after 3 iterations, set `"halted": true` in `.ai/.run-state.json` (keep the file so a later `/run-story NN` can resume from its `openFindings`), then STOP and present the remaining blockers to the user for human review instead of burning more tokens. Tell the user to delete `.ai/.run-state.json` if they abandon the Story.

### Phase 4: Close Out & Commit
1. **Migration Safety Gate:** If any file under `supabase/migrations/` was created or modified, STOP before committing and ask the user to inspect and approve the SQL migration (local `db:verify` already ran in Phase 3; this gate is for the SQL that will later reach prod). Continue only after they approve.
2. Update `.ai/ARCHITECTURE.md` if database tables, sync behavior, or core views changed.
3. Mark the parent Story `- [x]` and move its whole entry from `.ai/BOARD.md` to `.ai/SHIPPED.md`, in Story ID order, so `.ai/BOARD.md` only lists open work.
4. **Staging guard:** first read `.claude/skills/review-comments/SKILL.md` and follow it on the Story's diff; if it changed code, re-run the Phase 3 step 1 checks. Then run `git status --short`. Nothing secret or generated may be staged: `.env*`, credentials, `.claude/settings.local.json`, `playwright-report/`, `test-results/`, `blob-report/`. If any of these show up as untracked (`??`) or modified, STOP and fix `.gitignore` or the working tree first. Then delete `.ai/.run-state.json` (git-ignored, so it never shows in `git status`) and commit following **Commits** in `CLAUDE.md`: `git add -A`, then `git commit` with `feat(<area>): <short-story-title>` (the main area the Story touches, never `story`), a short body on what the learner gets, and a `Story: NN` footer.
5. **Pull request (ask first):** ask the user whether to push the branch and open a PR (skip the question in `--auto` and `--merge`). Only on a yes, or in those modes, run `git push -u origin <branch>` and `gh pr create --base dev` with a title in the same `feat(<area>): …` format (it becomes the squash commit on `dev`) and a body listing the Story's acceptance criteria, the Tasks, and any `.ai/ARCHITECTURE.md` changes.
- **In `--auto` and `--merge`**, then run `gh pr checks --watch --fail-fast` in the background. If a check fails, read its log (`gh run view <run-id> --log-failed`), fix the cause as in Phase 3 step 4, re-run the Phase 3 step 1 checks, commit and push. After 2 failed fixes, STOP and report the failing check. Never skip, retry-until-green or weaken a test.
- **In `--merge`**, then merge and continue as described under **Unattended merge mode**.
6. Print a concise summary of all completed tasks and review fixes applied. For the model trial, also list each Task with the model that built it, the number of Phase 3 rounds, and which Task each finding came from. Then remind the user to run `/clear`.
