# LingoCat Agent Workflow & Harness

LingoCat is built with a story-driven workflow. A planning board in `.ai/` feeds one Claude Code skill (`/run-story`),
which hands the work to three subagents in `.claude/`. Git branches, CI and Vercel deploys sit around that.

---

## 1. Planning files (`.ai/`)

- **`BOARD.md`** is the backlog. Each Story keeps a permanent ID, a user goal, acceptance criteria and a priority
  from `P0` to `P3`, with an optional `(#n)` rank to break ties. Where a Story sits in the list doesn't set its
  priority. It lists open work only.
- **`SHIPPED.md`** archives finished Stories (checked `[x]`) with their criteria and Tasks. Agents search it for one
  past Story when they need to, and don't read it otherwise.
- **`ARCHITECTURE.md`** describes the system as it is today: stack, environments, data flow, database tables,
  finished user flows and known debt. Agents read it before working and update it when the schema, routes or flows
  change.
- **`mockups/`** holds UI reference images that Stories point to.

**`/new-story <idea>`** (`.claude/skills/new-story/SKILL.md`) turns a rough idea, bug or debt finding into a groomed Story
in `BOARD.md`: it checks for duplicates, reads the code involved, asks only about choices that change the result, and
writes testable criteria.

**`/review-comments [files]`** (`.claude/skills/review-comments/SKILL.md`) checks the comments a diff adds before a commit:
it deletes narration and keeps notes on outside constraints. `/run-story` follows it before committing.

## 2. The `/run-story [n ...] [--auto | --merge]` skill (`.claude/skills/run-story/SKILL.md`)

This skill is a supervisor. It coordinates the subagents and writes no feature code itself, apart from trivial
one-line fixes between tasks.

1. **Branch, groom and plan.** It picks Story `n`, or the highest-priority unchecked Story if no number is given. It
   branches `story/<slug>` from `dev` and stops if the working tree is dirty or you're on another branch. It then
   writes as few Tasks as fit, usually 1–4 (`T1:`, `T2:` …), under the Story in `BOARD.md`. Each Task gets its own files, never shared with
   another Task, plus a "Done when" check.
    - **Contract Task:** when Tasks meet at a shared boundary (types, store or `SyncTarget` signatures, `merge.ts` ↔
      SQL, the `Database` type, migrations), T1 owns those definitions and runs alone first.
    - **E2E specs per Task:** a UI Task adds its own `tests/e2e/story-<NN>-<topic>.spec.ts`, so parallel UI Tasks
      never share a spec file.
2. **Implement.** One `implementer` subagent runs per Task, the contract Task first. The rest only run in parallel
   when they touch no common files; parallel implementers skip the full-project `tsc` and Playwright. Finished Tasks get checked off
   on the board. If a Task comes back `BLOCKED`, the supervisor re-scopes it or stops and asks you.
3. **Test and review loop, up to 3 rounds.** Each round's number and open findings are saved to
   `.ai/.run-state.json` (git-ignored), so the loop resumes in place after compaction.
    - The supervisor first runs `tsc`, lint, Vitest and `format:check` itself (the same checks as CI's `check` job).
      When migrations or `src/lib/sync/` changed, it also runs `npm run db:reset` + `npm run db:verify` against the
      local stack. If anything fails, it goes straight to fixing and skips the agents for that round.
    - Once those pass, `code-reviewer` runs, in parallel with `ui-verifier` when UI files changed. Only
      `ui-verifier` runs Playwright: two runs at once share port 3100 and `test-results/` and break each other.
    - `code-reviewer` is upgraded to Opus when the diff touches `src/lib/sync/`, `supabase/`, `store.ts` or
      `storage.ts`.
    - `ui-verifier` gets the Story's own spec files and changed views.
    - Any failures or findings go back to `implementer`, grouped by file. The supervisor makes minor fixes of about 10
      lines or fewer itself once the gates pass.
    - From round 2, only the agents whose result the fix could have changed run again.
    - After 3 rounds it stops, marks the run state `halted` (kept, so `/run-story <n>` can resume from its open
      findings), and hands the remaining problems to you. A run state left over for a different Story is treated as
      stale and deleted.
4. **Close out.**
    - Any change under `supabase/migrations/` waits for your approval.
    - It updates `ARCHITECTURE.md` if tables, sync behavior or core views changed, then checks the Story off and
      moves it from `BOARD.md` to `SHIPPED.md`.
    - It checks that nothing secret or generated is staged (`.env*`, credentials, `.claude/settings.local.json`,
      Playwright output), deletes the run state, then commits `feat(<area>): <title>` with a
      `Story: NN` footer.
    - It asks before pushing and opening a PR into `dev` (`gh pr create --base dev`), then reminds you to run
      `/clear`.
    - With `--auto` it pushes and opens that PR without asking, watches CI and tries up to 2 fixes. It still stops for
      migrations, blocked Tasks, the 3-round limit and anything that needs your approval, and it never merges.
    - With `--merge` it does all of that, squash-merges the PR into `dev` once every CI job is green and the reviews
      pass, and moves on to the next Story you listed (`/run-story 29 19 --merge`). The queue is saved in
      `.ai/.run-queue.json` (git-ignored). Any stop ends the whole queue. It never touches `main`.

## 3. Subagents (`.claude/agents/`)

| Agent           | Model                    | Role                                                                                                                     | What it returns                  |
| --------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| `implementer`   | sonnet by default; Opus for Tasks and fixes in sync, DB, store, storage or SRS files, and for a finding that survived a Sonnet fix (on trial from Story 08) | Writes the test first, edits only its assigned files, never edits `BOARD.md`, runs `tsc` and Playwright only when running alone, updates its own E2E spec when the UI changes | `DONE` or `BLOCKED`              |
| `code-reviewer` | sonnet (Opus for sync/DB diffs) | Never edits or runs tests. Reviews the diff and new files against the Story's criteria and the project rules (below)              | `APPROVED` or `CHANGES_REQUIRED` |
| `ui-verifier`   | sonnet                   | Runs the full Playwright suite once (it includes the Story's specs) against a production build, with a long timeout so no `next start` is left on :3100; flags listed views with no test. Never edits app code | `PASS` or `FAIL`                 |

The project rules `code-reviewer` enforces are:

- **Offline sync safety:** new state survives the 2s push debounce, the 15s refocus pull and offline resets
  (`resetPending`, `reset_epoch`), and `merge.ts` stays identical to SQL `merge_progress`.
- **Database access:** clients can only `select` their own rows (`auth.uid()`), with no anonymous access. Every write
  goes through the existing `security definer` functions; any new insert/update/delete policy or grant is a finding.
- **Static home page:** `/` stays static. Session URLs change only through `history.pushState`/`replaceState` +
  `popstate`, never `useSearchParams` or router navigation.

## 4. Settings, hooks and MCP (`.claude/settings.json`, `.mcp.json`)

**Permissions**

- The default mode is `acceptEdits`.
- Allowed without asking: tests, `tsc`, lint, format, Playwright, `git status`/`diff`/`add`/`commit`, read-only
  Supabase commands (`status`, `migration list`, `db diff`), and the local-only `npm run db:reset` and
  `npm run db:verify` (exact matches, so `db:verify:prod` isn't covered). Also pushing `story/*`
  branches, opening PRs into `dev`, reading PR checks and runs, and squash-merging a PR at a named commit (the pattern
  can't check the base branch; `run-story` does).
- Denied: reading or editing `.env*`, force pushes (`--force`, `-f` or a `+ref`, anywhere in `git push`), `rm -rf`, `supabase db push`/`db reset`/`link`, and
  `npm run db:verify:prod`.
- `.claude/settings.local.json` holds per-machine extras and is git-ignored.

**Hooks**

- After every Edit or Write: `.claude/hooks/format-file.mjs` formats only the edited file through Prettier's API (no
  whole-repo run, so it never touches another Task's files). Files in `.prettierignore` (including `*.md`) are
  skipped.
- On Stop: plays a beep through PowerShell.
- On SessionStart after compaction: `.claude/hooks/board-context.sh` re-injects the Story in progress (the unchecked
  Story with `T1:`/`T2:` task lines) from `BOARD.md`, plus `.ai/.run-state.json` when a review loop is running, so
  the supervisor keeps its place. It also prints the `--merge` queue, if there is one.

**MCP:** `.mcp.json` is per-machine and git-ignored, so a fresh clone has no MCP servers configured. Add context7
(library docs) to your own `.mcp.json` and enable it in `.claude/settings.local.json`.

## 5. Branches, CI and deploys

- **Branches:** each `story/*` branch gets a PR into `dev`, which deploys a guest-only Vercel Preview
  (`lingo-cat-git-dev-sorata3042.vercel.app`). A PR from `dev` into `main` deploys Production
  (`lingo-cat.vercel.app`) with sign-in and sync.
- **CI** (`.github/workflows/ci.yml`, on PRs and pushes to `main`/`dev`) runs three jobs:
    - `check`: lint, `tsc`, Vitest and `format:check` on Node 26.
    - `db`: starts a local Supabase (Postgres + Auth only) and runs `db:verify`.
    - `e2e`: Playwright on desktop and mobile Chromium, uploading the report on failure.
- **Merge gate:** a GitHub ruleset on `dev` requires `check`, `db` and `e2e (1)` to `e2e (6)` on an up-to-date branch, and
  blocks force pushes and deletion, for everyone. When the number of E2E shards changes, update its list of checks too.
- **Migrations:** add a timestamped file, test it locally with `db:reset` and `db:verify`, merge, apply to prod by
  hand, then run `db:verify:prod`.
